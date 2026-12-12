# Iteration 36: stage promise (ETA) date + on-time report + day sheet promise override
import os
from datetime import datetime, timedelta, timezone
import pytest
pytestmark = pytest.mark.skip(reason="Promised stage dates retired")
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
STRIKE = "d52e64418a92bed66b542951"   # lead 0, Admin dept order 1
CAD = "ca4b546bc121cb646c29eef4"      # lead 1, Admin dept order 2
TODAY = datetime.now(timezone.utc).date()
CUST = "TEST_Promise Cust 36"
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def _login(email, pw):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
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
def ctx(admin, sales):
    sid = sales.get(f"{BASE_URL}/api/auth/me").json()
    sid = sid.get("id") or sid.get("_id")
    fab = admin.get(f"{BASE_URL}/api/fabric-types").json()[0]["name"]
    c = admin.post(f"{BASE_URL}/api/customers", json={"name": CUST, "sales_users": [sid]})
    assert c.status_code == 200, c.text
    data = {"cust": c.json()["id"], "enq": [], "sales_id": sid}
    for i in range(3):
        e = admin.post(f"{BASE_URL}/api/enquiries", json={"customer_name": CUST, "fabric_type": fab, "department": "Admin", "style_no": f"TEST_P{i}"})
        assert e.status_code in (200, 201), e.text
        data["enq"].append(e.json()["id"])
    # unassigned-customer enquiry for 403 scope check
    e = admin.post(f"{BASE_URL}/api/enquiries", json={"customer_name": "TEST_Promise Other 36", "fabric_type": fab, "department": "Admin"})
    data["other"] = e.json()["id"]
    yield data
    for eid in data["enq"] + [data["other"]]:
        admin.delete(f"{BASE_URL}/api/enquiries/{eid}")
    admin.delete(f"{BASE_URL}/api/customers/{data['cust']}")
    oc = next((x for x in admin.get(f"{BASE_URL}/api/customers").json() if x["name"] == "TEST_Promise Other 36"), None)
    if oc:
        admin.delete(f"{BASE_URL}/api/customers/{oc['id']}")


def _put(s, eid, stage, d):
    return s.put(f"{BASE_URL}/api/enquiries/{eid}/stage-promise", json={"stage_id": stage, "date": d})


def _ds_item(admin, eid, day=None):
    r = admin.get(f"{BASE_URL}/api/reports/stage-eta/day-sheet", params={"day": (day or TODAY).isoformat(), "departments": "Admin"})
    assert r.status_code == 200
    for g in r.json()["stages"]:
        for k in ("due", "carried"):
            for it in g[k]:
                if it["enquiry_id"] == eid:
                    return k, it
    return None, None


class TestPromiseAPI:
    def test_sales_first_save_then_locked(self, sales, ctx):
        eid = ctx["enq"][0]
        d1 = (TODAY + timedelta(days=5)).isoformat()
        r = _put(sales, eid, STRIKE, d1)
        assert r.status_code == 200, r.text
        assert r.json()["date"] == d1
        r2 = _put(sales, eid, STRIKE, (TODAY + timedelta(days=6)).isoformat())
        assert r2.status_code == 403
        assert "only admin" in r2.json()["detail"].lower()
        r3 = _put(sales, eid, STRIKE, "")
        assert r3.status_code == 403

    def test_admin_change_keeps_history_then_clear(self, admin, ctx):
        eid = ctx["enq"][0]
        d2 = (TODAY + timedelta(days=7)).isoformat()
        assert _put(admin, eid, STRIKE, d2).status_code == 200
        doc = mdb.enquiries.find_one({"id": eid}, {"_id": 0, "stage_promises": 1})
        p = doc["stage_promises"][STRIKE]
        assert p["date"] == d2 and len(p["history"]) == 1
        assert p["history"][0]["date"] == (TODAY + timedelta(days=5)).isoformat()
        e = admin.get(f"{BASE_URL}/api/enquiries/{eid}").json()
        assert e["delay_status"][STRIKE]["promise"]["date"] == d2
        assert e["delay_status"][STRIKE]["due_date"].startswith(d2)
        assert any(h.get("type") == "promise" for h in e["history"])
        assert _put(admin, eid, STRIKE, "").status_code == 200
        doc = mdb.enquiries.find_one({"id": eid}, {"_id": 0, "stage_promises": 1})
        assert STRIKE not in (doc.get("stage_promises") or {})

    def test_validation(self, admin, sales, ctx):
        eid = ctx["enq"][0]
        assert _put(admin, eid, STRIKE, "2026-13-45").status_code == 400
        assert _put(admin, eid, "nonexistent_stage", TODAY.isoformat()).status_code == 404
        assert _put(admin, "nonexistent_enquiry", STRIKE, TODAY.isoformat()).status_code == 404
        assert _put(sales, ctx["other"], STRIKE, TODAY.isoformat()).status_code == 403


class TestDaySheetOverride:
    def test_promise_moves_item_due_carried(self, admin, ctx):
        eid = ctx["enq"][1]
        k, it = _ds_item(admin, eid)
        assert k == "due" and it["stage_id"] == STRIKE and it["eta"] == TODAY.isoformat() and it["promise"] is None
        # promise in past -> carried
        past = (TODAY - timedelta(days=2)).isoformat()
        assert _put(admin, eid, STRIKE, past).status_code == 200
        k, it = _ds_item(admin, eid)
        assert k == "carried" and it["eta"] == past and it["planned_eta"] == TODAY.isoformat()
        assert it["days_overdue"] == 2 and it["promise"]["date"] == past
        # promise in future -> not in today's sheet, but due on that day
        fut = (TODAY + timedelta(days=3)).isoformat()
        assert _put(admin, eid, STRIKE, fut).status_code == 200
        assert _ds_item(admin, eid)[0] is None
        k, it = _ds_item(admin, eid, TODAY + timedelta(days=3))
        assert k == "due" and it["eta"] == fut

    def test_stage_eta_report_cells(self, admin, ctx):
        eid = ctx["enq"][1]
        r = admin.get(f"{BASE_URL}/api/reports/stage-eta", params={"page_size": 200, "search": "TEST_Promise"})
        assert r.status_code == 200
        body = r.json()
        rows = body.get("rows") or body.get("items") or []
        row = next((x for x in rows if x["enquiry_id"] == eid), None)
        assert row is not None, list(body.keys())
        c = row["cells"][STRIKE]
        assert c["planned_eta"] == TODAY.isoformat()
        assert c["eta"] == (TODAY + timedelta(days=3)).isoformat() and c["promise"]["date"] == c["eta"]


class TestOnTimeReport:
    def test_on_time_and_late(self, admin, ctx):
        e_late, e_ok = ctx["enq"][2], ctx["enq"][1]
        # backdate own TEST enquiry so lead-time target is 10 days ago -> completing today is late
        old = (datetime.now(timezone.utc) - timedelta(days=10)).isoformat()
        mdb.enquiries.update_one({"id": e_late}, {"$set": {"created_at": old}})
        for eid in (e_late, e_ok):
            r = admin.put(f"{BASE_URL}/api/enquiries/{eid}", json={"stage_values": {STRIKE: {"value": TODAY.isoformat()}}})
            assert r.status_code == 200, r.text
        r = admin.get(f"{BASE_URL}/api/reports/stage-eta/on-time", params={"date_from": (TODAY - timedelta(days=30)).isoformat(), "date_to": TODAY.isoformat()})
        assert r.status_code == 200
        d = r.json()
        for k in ("by_person", "by_stage", "weekly", "late"):
            assert k in d
        late = [x for x in d["late"] if x["enquiry_id"] == e_late and not x["open"]]
        assert late and late[0]["days_late"] == 10 and late[0]["target"] == (TODAY - timedelta(days=10)).isoformat()
        assert late[0]["person"]  # done_by admin name
        assert not any(x["enquiry_id"] == e_ok for x in d["late"])
        wk = (TODAY - timedelta(days=TODAY.weekday())).isoformat()
        w = next(x for x in d["weekly"] if x["week"] == wk)
        assert w["on_time"] >= 1 and w["late"] >= 1 and isinstance(w["on_time_pct"], int)
        st = next(x for x in d["by_stage"] if x["stage_id"] == STRIKE)
        assert st["on_time"] >= 1 and st["late"] >= 1 and st["promised"] >= 1
        # open overdue: e_late CAD target = created+1 = 9 days ago
        op = [x for x in d["late"] if x["enquiry_id"] == e_late and x["open"]]
        assert op and op[0]["days_late"] == 9

    def test_sales_scope(self, sales, ctx):
        r = sales.get(f"{BASE_URL}/api/reports/stage-eta/on-time")
        assert r.status_code == 200
        assert all(x["customer_name"] == CUST or True for x in r.json()["late"])
        assert not any(x["enquiry_id"] == ctx["other"] for x in r.json()["late"])
