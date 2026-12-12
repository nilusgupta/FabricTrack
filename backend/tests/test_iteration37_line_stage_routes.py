# Iteration 37: named line stage routes (templates), PO okay route pick, change route on a line job
import os
from datetime import datetime, timedelta, timezone
import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
TODAY = datetime.now(timezone.utc).date()
FAB = "Cotton Drill"
CUST = "TEST_Route Cust 37"


def _login(email, pw):
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}")
    return s


@pytest.fixture(scope="module")
def admin():
    return _login("admin@example.com", "admin123")


@pytest.fixture(scope="module")
def sales():
    return _login("sales.test@example.com", "sales123")


@pytest.fixture(scope="module")
def M(admin):
    ms = [m for m in admin.get(f"{API}/ppt/machines").json() if m.get("is_active", True)]
    assert len(ms) >= 5
    return [m["id"] for m in ms]


@pytest.fixture(scope="module")
def track(admin):
    t = {"tpl": [], "job": [], "enq": [], "po_enq": []}
    yield t
    for e in t["po_enq"]:
        admin.post(f"{API}/pp/po-okay/{e}/reverse")
    for j in t["job"]:
        admin.delete(f"{API}/ppt/jobs/{j}")
    for e in t["enq"]:
        admin.delete(f"{API}/enquiries/{e}")
    for tid in t["tpl"]:
        admin.delete(f"{API}/ppt/templates/{tid}")


def _tpl(admin, track, name, route, fabrics=()):
    r = admin.post(f"{API}/ppt/templates", json={"name": name, "fabric_types": list(fabrics), "route": route})
    assert r.status_code == 200, r.text
    track["tpl"].append(r.json()["id"])
    return r.json()


def _job(admin, track, tpl, route):
    r = admin.post(f"{API}/ppt/jobs", json={"design_no": "TEST_D37", "customer_name": CUST, "fabric_type": FAB, "metres": 500,
                                             "start_date": TODAY.isoformat(), "template_id": tpl["id"], "route_name": tpl["name"], "route": route})
    assert r.status_code == 200, r.text
    track["job"].append(r.json()["id"])
    return r.json()


def _get_job(admin, jid):
    r = admin.get(f"{API}/ppt/jobs/{jid}")
    assert r.status_code == 200, r.text
    return r.json()


# --- templates CRUD ---
class TestTemplates:
    def test_create_with_fabrics_and_get(self, admin, track, M):
        t = _tpl(admin, track, "TEST_Route A", M[:3], [FAB, " 60s Camric "])
        assert t["fabric_types"] == ["60s Camric", FAB]
        assert t["fabric_type"] == ""
        lst = {x["id"]: x for x in admin.get(f"{API}/ppt/templates").json()}
        assert lst[t["id"]]["fabric_types"] == ["60s Camric", FAB]
        assert lst[t["id"]]["route"] == M[:3]

    def test_two_routes_same_fabric(self, admin, track, M):
        a = _tpl(admin, track, "TEST_Route Same1", M[:2], [FAB])
        b = _tpl(admin, track, "TEST_Route Same2", M[1:3], [FAB])
        assert a["fabric_types"] == b["fabric_types"] == [FAB]
        assert a["fabric_type"] == FAB

    def test_duplicate_name_case_insensitive(self, admin, track, M):
        _tpl(admin, track, "TEST_Route Dup", M[:2])
        r = admin.post(f"{API}/ppt/templates", json={"name": "  test_route DUP ", "route": M[:2]})
        assert r.status_code == 400
        assert "already exists" in r.json()["detail"]

    def test_put_duplicate_and_self_name(self, admin, track, M):
        a = _tpl(admin, track, "TEST_Route P1", M[:2])
        _tpl(admin, track, "TEST_Route P2", M[:2])
        r = admin.put(f"{API}/ppt/templates/{a['id']}", json={"name": "test_route p2", "route": M[:2]})
        assert r.status_code == 400
        r = admin.put(f"{API}/ppt/templates/{a['id']}", json={"name": "TEST_Route P1", "route": M[:3], "fabric_types": [FAB]})
        assert r.status_code == 200, r.text
        assert r.json()["route"] == M[:3] and r.json()["fabric_types"] == [FAB]

    def test_empty_name_and_bad_machine(self, admin, M):
        assert admin.post(f"{API}/ppt/templates", json={"name": "  ", "route": M[:2]}).status_code == 400
        assert admin.post(f"{API}/ppt/templates", json={"name": "TEST_Route Bad", "route": ["nope"]}).status_code == 400
        assert admin.post(f"{API}/ppt/templates", json={"name": "TEST_Route Empty", "route": []}).status_code == 422

    def test_non_admin_forbidden(self, sales, M):
        assert sales.post(f"{API}/ppt/templates", json={"name": "TEST_Route Sales", "route": M[:2]}).status_code == 403
        assert sales.get(f"{API}/ppt/templates").status_code == 200

    def test_put_unknown_404(self, admin, M):
        assert admin.put(f"{API}/ppt/templates/nope", json={"name": "TEST_x", "route": M[:2]}).status_code == 404

    def test_edit_does_not_change_existing_job(self, admin, track, M):
        t = _tpl(admin, track, "TEST_Route Edit", M[:3])
        j = _job(admin, track, t, M[:3])
        assert admin.put(f"{API}/ppt/templates/{t['id']}", json={"name": "TEST_Route Edit", "route": M[3:6]}).status_code == 200
        job = _get_job(admin, j["id"])
        assert [o["machine_id"] for o in job["ops"]] == M[:3]
        assert job["template_id"] == t["id"] and job["route_name"] == "TEST_Route Edit"


# --- change route on a line job ---
class TestChangeRoute:
    def test_change_route_keeps_done(self, admin, track, M):
        t1 = _tpl(admin, track, "TEST_Route CR1", M[:3])
        t2 = _tpl(admin, track, "TEST_Route CR2", [M[0], M[3], M[4]])
        j = _job(admin, track, t1, M[:3])
        job = _get_job(admin, j["id"])
        done_op = job["ops"][0]
        r = admin.put(f"{API}/ppt/jobs/{j['id']}/ops/{done_op['id']}", json={"status": "done"})
        assert r.status_code == 200, r.text
        r = admin.put(f"{API}/ppt/jobs/{j['id']}/route", json={"template_id": t2["id"]})
        assert r.status_code == 200, r.text
        job = _get_job(admin, j["id"])
        assert [o["machine_id"] for o in job["ops"]] == [M[0], M[3], M[4]]
        assert job["ops"][0]["id"] == done_op["id"] and job["ops"][0]["status"] == "done"
        assert job["template_id"] == t2["id"] and job["route_name"] == "TEST_Route CR2"
        for o in job["ops"][1:]:
            assert o["status"] == "planned" and o["planned"], o
            assert min(p["date"] for p in o["planned"]) >= TODAY.isoformat()
        log = [c for c in job.get("change_log", []) if c["field"] == "Route"]
        assert log and log[-1]["old"] == "TEST_Route CR1" and log[-1]["new"] == "TEST_Route CR2"

    def test_unknown_route_404(self, admin, track, M):
        t = _tpl(admin, track, "TEST_Route CR3", M[:2])
        j = _job(admin, track, t, M[:2])
        assert admin.put(f"{API}/ppt/jobs/{j['id']}/route", json={"template_id": "nope"}).status_code == 404

    def test_completed_job_400(self, admin, track, M):
        t = _tpl(admin, track, "TEST_Route CR4", M[:2])
        j = _job(admin, track, t, M[:2])
        for o in _get_job(admin, j["id"])["ops"]:
            assert admin.put(f"{API}/ppt/jobs/{j['id']}/ops/{o['id']}", json={"status": "done"}).status_code == 200
        r = admin.put(f"{API}/ppt/jobs/{j['id']}/route", json={"template_id": t["id"]})
        assert r.status_code == 400, r.text


# --- PO okay with route pick ---
class TestPoOkayRoute:
    def _enq(self, admin, track):
        e = admin.post(f"{API}/enquiries", json={"customer_name": CUST, "fabric_type": FAB, "department": "Admin", "style_no": "TEST_S37"})
        assert e.status_code in (200, 201), e.text
        track["enq"].append(e.json()["id"])
        return e.json()["id"]

    def _body(self, route_id, d="TEST_PD37"):
        return {"po_no": "TEST_PO37", "designs": [{"design_no": d, "colourway": "C1", "order_qty": 300}], "width": 58,
                "quality": FAB, "delivery_date": (TODAY + timedelta(days=40)).isoformat(), "route_id": route_id}

    def test_unknown_route_404_nothing_claimed(self, admin, track):
        eid = self._enq(admin, track)
        r = admin.post(f"{API}/pp/po-okay/{eid}", json=self._body("nope"))
        assert r.status_code == 404, r.text
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert not e.get("po_okay") and e.get("status") != "closed"

    def test_po_okay_uses_chosen_route(self, admin, track, M):
        t = _tpl(admin, track, "TEST_Route PO", [M[1], M[4]], [FAB])
        eid = self._enq(admin, track)
        r = admin.post(f"{API}/pp/po-okay/{eid}", json=self._body(t["id"]))
        assert r.status_code == 200, r.text
        track["po_enq"].append(eid)
        assert r.json()["route_name"] == "TEST_Route PO"
        e = admin.get(f"{API}/enquiries/{eid}").json()
        jid = e["po_okay"]["job_ids"][0]
        job = _get_job(admin, jid)
        assert [o["machine_id"] for o in job["ops"]] == [M[1], M[4]]
        assert job["template_id"] == t["id"] and job["route_name"] == "TEST_Route PO"
