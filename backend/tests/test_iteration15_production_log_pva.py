# PPT Planner iteration 15: stage production log (PUT/DELETE), legacy log synthesis, plan-vs-actual, enquiry job annotation
import os
import uuid

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
START = "2026-03-02"  # Monday


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json=ADMIN)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code}")
    return s


@pytest.fixture(scope="module")
def st(admin):
    s = {"machines": [], "jobs": [], "enquiries": []}
    yield s
    for j in s["jobs"]:
        admin.delete(f"{API}/jobs/{j}")
    for m in s["machines"]:
        admin.delete(f"{API}/machines/{m}")
    for e in s["enquiries"]:
        admin.delete(f"{BASE_URL}/api/enquiries/{e}")


@pytest.fixture(scope="module")
def machines(admin, st):
    out = []
    for n in ("M1", "M2"):
        r = admin.post(f"{API}/machines", json={"name": f"TEST_{n}_{TAG}", "process": f"TESTPROC_{n}_{TAG}",
                                                "daily_capacity": 100, "off_days": [], "order": 99})
        assert r.status_code == 200, r.text
        st["machines"].append(r.json()["id"])
        out.append(r.json())
    return out


@pytest.fixture(scope="module")
def job(admin, st, machines):
    r = admin.post(f"{API}/jobs", json={"design_no": f"TEST_D_{TAG}", "metres": 250, "start_date": START,
                                        "route": [m["id"] for m in machines]})
    assert r.status_code == 200, r.text
    st["jobs"].append(r.json()["id"])
    return r.json()


def _op(job, i):
    return job["ops"][i]


# ---- production log ----
class TestProductionLog:
    def test_plan_shape(self, job):
        assert [p["date"] for p in _op(job, 0)["planned"]] == ["2026-03-02", "2026-03-03", "2026-03-04"]
        assert _op(job, 1)["planned"][0]["date"] == "2026-03-05"

    def test_append_log_entries(self, admin, job):
        oid = _op(job, 0)["id"]
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2026-03-02", "log_metres": 80})
        assert r.status_code == 200, r.text
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2026-03-03", "log_metres": 100})
        assert r.status_code == 200
        op = next(o for o in r.json()["ops"] if o["id"] == oid)
        assert op["actual_metres"] == 180
        assert [e["metres"] for e in op["actual_log"]] == [80, 100]
        g = admin.get(f"{API}/jobs/{job['id']}").json()
        gop = next(o for o in g["ops"] if o["id"] == oid)
        assert gop["actual_metres"] == 180 and len(gop["actual_log"]) == 2
        assert gop["actual_log"][0]["date"] == "2026-03-02" and gop["actual_log"][0]["by"]

    def test_invalid_log_metres(self, admin, job):
        oid = _op(job, 0)["id"]
        for v in (0, -5):
            r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2026-03-02", "log_metres": v})
            assert r.status_code == 422
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "bad", "log_metres": 5})
        assert r.status_code == 400

    def test_future_log_rejected(self, admin, job):
        oid = _op(job, 0)["id"]
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2099-01-01", "log_metres": 5})
        assert r.status_code == 400

    def test_status_remarks_still_saved(self, admin, job):
        oid = _op(job, 0)["id"]
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"status": "in_progress", "remarks": "TEST_rem"})
        assert r.status_code == 200
        op = next(o for o in admin.get(f"{API}/jobs/{job['id']}").json()["ops"] if o["id"] == oid)
        assert op["status"] == "in_progress" and op["remarks"] == "TEST_rem"
        assert op["actual_metres"] == 180 and len(op["actual_log"]) == 2

    def test_add_then_delete_log(self, admin, job):
        oid = _op(job, 0)["id"]
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2026-03-10", "log_metres": 20})
        assert next(o for o in r.json()["ops"] if o["id"] == oid)["actual_metres"] == 200
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2026-03-04", "log_metres": 5})
        op = next(o for o in r.json()["ops"] if o["id"] == oid)
        assert op["actual_metres"] == 205 and len(op["actual_log"]) == 4
        eid = op["actual_log"][3]["id"]
        d = admin.delete(f"{API}/jobs/{job['id']}/ops/{oid}/log/{eid}")
        assert d.status_code == 200
        op = next(o for o in admin.get(f"{API}/jobs/{job['id']}").json()["ops"] if o["id"] == oid)
        assert op["actual_metres"] == 200 and [e["metres"] for e in op["actual_log"]] == [80, 100, 20]

    def test_delete_log_out_of_range(self, admin, job):
        oid = _op(job, 0)["id"]
        assert admin.delete(f"{API}/jobs/{job['id']}/ops/{oid}/log/99").status_code == 404
        assert admin.delete(f"{API}/jobs/{job['id']}/ops/{oid}/log/-1").status_code == 404
        assert admin.delete(f"{API}/jobs/{job['id']}/ops/nope/log/0").status_code == 404

    def test_legacy_op_synthetic_entry(self, admin, job):
        oid = _op(job, 1)["id"]
        db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
        db.ppt_jobs.update_one({"id": job["id"], "ops.id": oid},
                               {"$set": {"ops.$.actual_metres": 40, "ops.$.updated_at": "2026-03-06T10:00:00+00:00"},
                                "$unset": {"ops.$.actual_log": ""}})
        op = next(o for o in admin.get(f"{API}/jobs/{job['id']}").json()["ops"] if o["id"] == oid)
        assert op["actual_log"] == [{"id": "legacy", "date": "2026-03-06", "metres": 40}]
        r = admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"log_date": "2026-03-07", "log_metres": 10})
        op = next(o for o in r.json()["ops"] if o["id"] == oid)
        assert op["actual_metres"] == 50 and len(op["actual_log"]) == 2


# ---- plan vs actual ----
class TestPlanVsActual:
    def test_pva_values(self, admin, job, machines):
        r = admin.get(f"{API}/plan-vs-actual", params={"start": "2026-03-04", "weeks": 2})  # Wed -> snaps Monday
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["weeks"] == ["2026-03-02", "2026-03-09"]
        rows = {m["id"]: m for m in d["machines"]}
        m1, m2 = rows[machines[0]["id"]], rows[machines[1]["id"]]
        assert m1["weeks"][0] == {"planned": 250, "actual": 180, "variance": -70, "pct": 72}
        assert m1["weeks"][1]["planned"] == 0 and m1["weeks"][1]["actual"] == 20 and m1["weeks"][1]["pct"] is None
        assert m1["planned"] == 250 and m1["actual"] == 200 and m1["pct"] == 80
        assert m2["weeks"][0]["planned"] == 250 and m2["weeks"][0]["actual"] == 50 and m2["weeks"][0]["pct"] == 20
        assert len(d["totals"]) == 2
        assert d["totals"][0]["planned"] >= 500 and d["totals"][0]["actual"] >= 230

    def test_pva_done_ops_still_planned(self, admin, job, machines):
        oid = _op(job, 0)["id"]
        admin.put(f"{API}/jobs/{job['id']}/ops/{oid}", json={"status": "done"})
        d = admin.get(f"{API}/plan-vs-actual", params={"start": START, "weeks": 1}).json()
        m1 = next(m for m in d["machines"] if m["id"] == machines[0]["id"])
        assert m1["weeks"][0]["planned"] == 250

    def test_pva_validation(self, admin):
        assert admin.get(f"{API}/plan-vs-actual", params={"start": START, "weeks": 0}).status_code == 422
        assert admin.get(f"{API}/plan-vs-actual", params={"start": START, "weeks": 27}).status_code == 422
        assert admin.get(f"{API}/plan-vs-actual", params={"start": "xx"}).status_code == 400
        assert admin.get(f"{API}/plan-vs-actual").status_code == 422

    def test_pva_requires_auth(self):
        assert requests.get(f"{API}/plan-vs-actual", params={"start": START}).status_code == 401


# ---- enquiry-linked jobs annotation ----
class TestEnquiryJobs:
    def test_enquiry_filter_annotated(self, admin, st, machines):
        e = admin.post(f"{BASE_URL}/api/enquiries", json={"customer_name": f"TEST_Cust_{TAG}", "fabric_type": "TEST_fab", "department": "Sales"})
        assert e.status_code in (200, 201), e.text
        eid = e.json()["id"]
        st["enquiries"].append(eid)
        r = admin.post(f"{API}/jobs", json={"design_no": f"TEST_E_{TAG}", "metres": 50, "start_date": START,
                                            "enquiry_id": eid, "route": [machines[0]["id"]]})
        assert r.status_code == 200
        jid = r.json()["id"]
        st["jobs"].append(jid)
        assert r.json()["enquiry_number"] == e.json().get("enquiry_number")
        admin.put(f"{API}/jobs/{jid}/ops/{r.json()['ops'][0]['id']}", json={"log_date": "2026-03-02", "log_metres": 30})
        lst = admin.get(f"{API}/jobs", params={"enquiry_id": eid}).json()
        assert [j["id"] for j in lst] == [jid]
        op = lst[0]["ops"][0]
        assert op["machine_name"] == machines[0]["name"]
        assert op["actual_log"][0]["metres"] == 30 and op["actual_metres"] == 30
        assert "is_late" in lst[0] and "projected_end" in lst[0] and lst[0]["ops_done"] == 0
