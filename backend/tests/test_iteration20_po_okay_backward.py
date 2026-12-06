# Iteration 20: PO okay (grey rec yes/no, backward planning, fabric line stages master), set lot later
import os
import uuid
from datetime import date, timedelta

import pytest
import requests
pytestmark = pytest.mark.skip(reason="Lot/grey-received PO flow retired; covered by later PO okay order-list tests")

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
PP = f"{API}/pp"
PPT = f"{API}/ppt"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
TODAY = date.today()


def iso(n):
    return (TODAY + timedelta(days=n)).isoformat()


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json=ADMIN)
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def st(admin):
    s = {"enq": [], "jobs": [], "designs": [], "lots": [], "tpls": []}
    yield s
    for j in s["jobs"]:
        admin.delete(f"{PPT}/jobs/{j}")
    for d in s["designs"]:
        admin.delete(f"{PP}/designs/{d}")
    for l in s["lots"]:
        admin.delete(f"{PP}/lots/{l}")
    for t in s["tpls"]:
        admin.delete(f"{PPT}/templates/{t}")
    for e in s["enq"]:
        admin.delete(f"{API}/enquiries/{e}")


def new_enq(admin, st, fabric="TEST_fab"):
    r = admin.post(f"{API}/enquiries", json={"customer_name": f"TEST_Cust_{TAG}", "fabric_type": fabric, "department": "Sales"})
    assert r.status_code == 200, r.text
    st["enq"].append(r.json()["id"])
    return r.json()["id"]


def new_lot(admin, st):
    r = admin.post(f"{PP}/lots", json={"inward_date": iso(-1), "party": f"TEST_Party_{TAG}", "quality": f"TEST_Q_{TAG}",
                                       "width": 44, "meters_received": 3000, "delivery_date": iso(20), "priority": "Normal",
                                       "pt_done": "Online", "files_ok": True, "sample_approved": True})
    assert r.status_code == 200, r.text
    st["lots"].append(r.json()["id"])
    return r.json()


def body(**kw):
    b = {"po_no": f"TEST_PO_{TAG}", "design_no": f"TEST_D_{TAG}", "colourway": "Red", "grey_received": False,
         "width": 58, "quality": "Cotton Drill", "gsm": 280, "order_qty": 1000, "delivery_date": iso(20), "lot_id": ""}
    b.update(kw)
    return b


def track(st, r):
    d = r.json()
    st["designs"].append(d["design"]["id"])
    return d


def find_job(admin, enq_id):
    jobs = admin.get(f"{PPT}/jobs").json()
    jobs = jobs.get("jobs", jobs) if isinstance(jobs, dict) else jobs
    return next((j for j in jobs if j.get("enquiry_id") == enq_id), None)


def machines(admin):
    return {m["id"]: m for m in admin.get(f"{PPT}/machines").json()}


class TestPoOkay:
    def test_validation(self, admin, st):
        eid = new_enq(admin, st)
        assert admin.post(f"{PP}/po-okay/{eid}", json=body(grey_received=True)).status_code == 400
        assert admin.post(f"{PP}/po-okay/{eid}", json=body(width=0)).status_code == 422
        assert admin.post(f"{PP}/po-okay/{eid}", json=body(order_qty=0)).status_code in (400, 422)  # legacy body: order_qty 0 -> 400 since iter21
        assert admin.post(f"{PP}/po-okay/{eid}", json=body(delivery_date="2026-13-45")).status_code == 400
        assert admin.post(f"{PP}/po-okay/{eid}", json=body(grey_received=True, lot_id="nope")).status_code == 404
        assert admin.post(f"{PP}/po-okay/nonexistent", json=body()).status_code == 404
        # enquiry still open after failed attempts
        assert admin.get(f"{API}/enquiries/{eid}").json()["status"] == "open"

    def test_grey_no_backward(self, admin, st):
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(design_no=f"TEST_AG_{TAG}"))
        assert r.status_code == 200, r.text
        d = track(st, r)
        assert d["design"]["lot_id"] == "" and d["lot_no"] == ""
        assert d["plan_mode"] == "backward" and d["is_late"] is False
        assert d["job_no"].startswith("PPT-")
        assert d["eta_date"] <= iso(20)
        st["ag_design"] = d["design"]["id"]
        assert admin.get(f"{API}/enquiries/{eid}").json()["status"] == "closed"
        # design in register
        allv = admin.get(f"{PP}/designs").json()
        mine = next(v for v in allv if v["id"] == d["design"]["id"])
        assert mine["status"] == "Awaiting grey" and mine["line_job_no"] == d["job_no"]
        aw = admin.get(f"{PP}/designs", params={"status": "Awaiting grey"}).json()
        assert any(v["id"] == d["design"]["id"] for v in aw)
        # job backward plan: last stage ends on delivery, stage gaps respect lead
        job = find_job(admin, eid)
        assert job, "job not found"
        st["jobs"].append(job["id"])
        assert job["plan_mode"] == "backward" and job["design_id"] == d["design"]["id"]
        ms = machines(admin)
        ops = job["ops"]
        ends = [max(p["date"] for p in o["planned"]) for o in ops]
        starts = [min(p["date"] for p in o["planned"]) for o in ops]
        assert ends[-1] <= iso(20)
        for i in range(1, len(ops)):
            lead = ms[ops[i - 1]["machine_id"]].get("lead_time_days", 1)
            gap = (date.fromisoformat(starts[i]) - date.fromisoformat(ends[i - 1])).days
            assert gap >= lead, f"stage {i} gap {gap} < lead {lead}"
        assert starts[0] >= TODAY.isoformat()
        assert all(sum(p["metres"] for p in o["planned"]) == pytest.approx(1000) for o in ops)
        # already closed
        r2 = admin.post(f"{PP}/po-okay/{eid}", json=body())
        assert r2.status_code == 400

    def test_backward_failed(self, admin, st):
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(design_no=f"TEST_LATE_{TAG}", delivery_date=iso(1), order_qty=9000))
        assert r.status_code == 200, r.text
        d = track(st, r)
        assert d["plan_mode"] == "backward_failed" and d["is_late"] is True
        job = find_job(admin, eid)
        st["jobs"].append(job["id"])
        assert job["plan_mode"] == "backward_failed" and job["is_late"] is True
        assert min(p["date"] for p in job["ops"][0]["planned"]) == TODAY.isoformat()

    def test_grey_yes_with_lot(self, admin, st):
        lot = new_lot(admin, st)
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(design_no=f"TEST_GY_{TAG}", grey_received=True, lot_id=lot["id"]))
        assert r.status_code == 200, r.text
        d = track(st, r)
        assert d["design"]["lot_id"] == lot["id"] and d["lot_no"] == lot["lot_no"]
        job = find_job(admin, eid)
        st["jobs"].append(job["id"])
        v = next(v for v in admin.get(f"{PP}/designs", params={"lot_id": lot["id"]}).json() if v["id"] == d["design"]["id"])
        assert v["status"] != "Awaiting grey"

    def test_fabric_template_route(self, admin, st):
        ms = [m for m in admin.get(f"{PPT}/machines").json() if m.get("is_active")]
        route = [ms[0]["id"], ms[-1]["id"]]
        fab = f"TEST_Fab_{TAG}"
        t = admin.post(f"{PPT}/templates", json={"name": f"TEST_Tpl_{TAG}", "fabric_type": fab, "route": route})
        assert t.status_code == 200, t.text
        st["tpls"].append(t.json()["id"])
        assert any(x["id"] == t.json()["id"] and x["fabric_type"] == fab for x in admin.get(f"{PPT}/templates").json())
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(design_no=f"TEST_TPL_{TAG}", quality=fab.lower()))
        assert r.status_code == 200, r.text
        d = track(st, r)
        assert d["route_name"] == f"TEST_Tpl_{TAG}"
        job = find_job(admin, eid)
        st["jobs"].append(job["id"])
        assert [o["machine_id"] for o in job["ops"]] == route

    def test_default_route_when_no_template(self, admin, st):
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(design_no=f"TEST_DEF_{TAG}", quality=f"ZZ_nomatch_{TAG}"))
        d = track(st, r)
        assert d["route_name"] == ""
        job = find_job(admin, eid)
        st["jobs"].append(job["id"])
        ms = machines(admin)
        procs = [ms[o["machine_id"]].get("process") for o in job["ops"]]
        assert len(procs) == len(set(procs))


class TestSetLot:
    def test_set_lot(self, admin, st):
        did = st.get("ag_design")
        if not did:
            pytest.skip("no awaiting design")
        assert admin.put(f"{PP}/designs/{did}", json={"lot_id": "nope"}).status_code == 404
        lot = new_lot(admin, st)
        r = admin.put(f"{PP}/designs/{did}", json={"lot_id": lot["id"]})
        assert r.status_code == 200, r.text
        assert r.json()["lot_id"] == lot["id"]
        v = next(v for v in admin.get(f"{PP}/designs").json() if v["id"] == did)
        assert v["lot_no"] == lot["lot_no"] and v["status"] != "Awaiting grey"
        r2 = admin.put(f"{PP}/designs/{did}", json={"lot_id": lot["id"]})
        assert r2.status_code == 400 and "already has a lot" in r2.json()["detail"]
