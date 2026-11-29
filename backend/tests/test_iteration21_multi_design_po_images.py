# Iteration 21: multi-design PO okay, reverse removing all designs/jobs, live enquiry images on line jobs/board/daily
import os
import uuid
from datetime import date, timedelta

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
PP = f"{API}/pp"
PPT = f"{API}/ppt"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
TODAY = date.today()
ENQ2_ID = "7c742eb390d7dc5fc2d0b240"


def iso(n):
    return (TODAY + timedelta(days=n)).isoformat()


def _db():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json=ADMIN)
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def st(admin):
    s = {"enq": [], "jobs": [], "designs": [], "reverse": []}
    yield s
    for e in s["reverse"]:
        admin.post(f"{PP}/po-okay/{e}/reverse")
    for j in s["jobs"]:
        admin.delete(f"{PPT}/jobs/{j}")
    for d in s["designs"]:
        admin.delete(f"{PP}/designs/{d}")
    for e in s["enq"]:
        admin.delete(f"{API}/enquiries/{e}")


def new_enq(admin, st):
    r = admin.post(f"{API}/enquiries", json={"customer_name": f"TEST_Cust_{TAG}", "fabric_type": "TEST_fab"})
    assert r.status_code == 200, r.text
    st["enq"].append(r.json()["id"])
    return r.json()["id"]


def body(**kw):
    b = {"po_no": f"TEST_PO_{TAG}", "grey_received": False, "width": 58, "quality": "Cotton Drill", "gsm": 280,
         "delivery_date": iso(25), "lot_id": ""}
    b.update(kw)
    return b


def jobs_for(admin, eid):
    return admin.get(f"{PPT}/jobs", params={"enquiry_id": eid}).json()


class TestMultiDesignPo:
    def test_validation(self, admin, st):
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=[]))
        assert r.status_code == 400 and "at least one design" in r.json()["detail"]
        dup = [{"design_no": "TEST_A", "colourway": "Red", "order_qty": 100}, {"design_no": "test_a ", "colourway": "red", "order_qty": 50}]
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=dup))
        assert r.status_code == 400 and "twice" in r.json()["detail"]
        # same design different colourway OK in principle -> validated by success case; qty 0 row -> 422
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=[{"design_no": "TEST_A", "order_qty": 0}]))
        assert r.status_code == 422
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=[{"design_no": "", "order_qty": 10}]))
        assert r.status_code == 422
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert e["status"] == "open" and not e.get("po_okay")

    def test_multi_create_and_reverse(self, admin, st):
        eid = new_enq(admin, st)
        rows = [{"design_no": f"TEST_M1_{TAG}", "colourway": "Red", "order_qty": 800},
                {"design_no": f"TEST_M1_{TAG}", "colourway": "Blue", "order_qty": 400.5},
                {"design_no": f"TEST_M2_{TAG}", "colourway": "", "order_qty": 300}]
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=rows))
        assert r.status_code == 200, r.text
        st["reverse"].append(eid)
        d = r.json()
        assert len(d["designs"]) == 3 and len(d["jobs"]) == 3
        assert d["total_meters"] == pytest.approx(1500.5)
        assert [x["order_meters"] for x in d["designs"]] == [800, 400.5, 300]
        assert all(j["job_no"].startswith("PPT-") for j in d["jobs"])
        assert len({j["job_no"] for j in d["jobs"]}) == 3
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert e["status"] == "closed" and e["po_meters"] == pytest.approx(1500.5)
        ids = {x["id"] for x in d["designs"]}
        reg = admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json()
        assert {v["id"] for v in reg} == ids
        assert all(v["status"] == "Awaiting grey" and v["line_job_no"] for v in reg)
        js = jobs_for(admin, eid)
        assert len(js) == 3 and {j["design_id"] for j in js} == ids
        for j in js:
            assert j["plan_mode"] == "backward"
            assert max(p["date"] for o in j["ops"] for p in o["planned"]) <= iso(25)
            dm = next(x for x in d["designs"] if x["id"] == j["design_id"])
            assert all(sum(p["metres"] for p in o["planned"]) == pytest.approx(dm["order_meters"]) for o in j["ops"])
        # second PO okay blocked
        assert admin.post(f"{PP}/po-okay/{eid}", json=body(designs=rows[:1])).status_code == 400
        # reverse
        rr = admin.post(f"{PP}/po-okay/{eid}/reverse")
        assert rr.status_code == 200, rr.text
        st["reverse"].remove(eid)
        assert admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json() == []
        assert jobs_for(admin, eid) == []
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert e["status"] == "open" and not e.get("po_okay") and not e.get("po_meters")

    def test_legacy_single_body(self, admin, st):
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(design_no=f"TEST_L_{TAG}", colourway="Red", order_qty=700))
        assert r.status_code == 200, r.text
        st["reverse"].append(eid)
        d = r.json()
        assert len(d["designs"]) == 1 and d["design"]["design_no"] == f"TEST_L_{TAG}"
        assert d["total_meters"] == 700 and d["job_no"].startswith("PPT-")
        assert admin.get(f"{API}/enquiries/{eid}").json()["po_meters"] == 700

    def test_reverse_blocked_printed(self, admin, st):
        eid = new_enq(admin, st)
        rows = [{"design_no": f"TEST_P1_{TAG}", "order_qty": 500}, {"design_no": f"TEST_P2_{TAG}", "order_qty": 500}]
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=rows))
        assert r.status_code == 200, r.text
        st["reverse"].append(eid)
        did = r.json()["designs"][1]["id"]
        assert admin.put(f"{PP}/designs/{did}", json={"printed_meters": 50}).status_code == 200
        rr = admin.post(f"{PP}/po-okay/{eid}/reverse")
        assert rr.status_code == 400 and "Already printed" in rr.json()["detail"]
        assert len(admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json()) == 2
        assert len(jobs_for(admin, eid)) == 2
        admin.put(f"{PP}/designs/{did}", json={"printed_meters": 0})

    def test_reverse_blocked_started(self, admin, st):
        eid = new_enq(admin, st)
        rows = [{"design_no": f"TEST_S1_{TAG}", "order_qty": 500}, {"design_no": f"TEST_S2_{TAG}", "order_qty": 500}]
        r = admin.post(f"{PP}/po-okay/{eid}", json=body(designs=rows))
        assert r.status_code == 200, r.text
        st["reverse"].append(eid)
        job = jobs_for(admin, eid)[0]
        op = job["ops"][0]["id"]
        assert admin.put(f"{PPT}/jobs/{job['id']}/ops/{op}", json={"status": "in_progress"}).status_code == 200
        rr = admin.post(f"{PP}/po-okay/{eid}/reverse")
        assert rr.status_code == 400 and "Line job started" in rr.json()["detail"]
        assert len(jobs_for(admin, eid)) == 2
        admin.put(f"{PPT}/jobs/{job['id']}/ops/{op}", json={"status": "planned"})


class TestLiveImages:
    def test_job_board_daily_image(self, admin, st):
        enq2 = admin.get(f"{API}/enquiries/{ENQ2_ID}")
        if enq2.status_code != 200 or not enq2.json().get("image_path"):
            pytest.skip("enquiry #2 has no image")
        img = enq2.json()["image_path"]
        ms = [m for m in admin.get(f"{PPT}/machines").json() if m.get("is_active")]
        r = admin.post(f"{PPT}/jobs", json={"design_no": f"TEST_IMG_{TAG}", "metres": 200, "start_date": iso(1),
                                            "enquiry_id": ENQ2_ID, "route": [ms[0]["id"]]})
        assert r.status_code == 200, r.text
        jid = r.json()["id"]
        st["jobs"].append(jid)
        # blank the stored copy -> APIs must take image live from enquiry
        _db().ppt_jobs.update_one({"id": jid}, {"$set": {"image_path": ""}})
        lst = admin.get(f"{PPT}/jobs", params={"search": f"TEST_IMG_{TAG}"}).json()
        assert lst and lst[0]["image_path"] == img
        job = admin.get(f"{PPT}/jobs", params={"enquiry_id": ENQ2_ID}).json()
        mine = next(j for j in job if j["id"] == jid)
        day = mine["ops"][0]["planned"][0]["date"]
        b = admin.get(f"{PPT}/board", params={"start": day, "days": 3}).json()
        items = [i for c in b["cells"].values() for i in c["items"] if i["job_id"] == jid]
        assert items and all(i["image_path"] == img for i in items)
        dl = admin.get(f"{PPT}/daily", params={"day": day}).json()
        items = [i for m in dl for i in m["items"] if i["job_id"] == jid]
        assert items and items[0]["image_path"] == img
        single = admin.get(f"{PPT}/jobs/{jid}").json()
        print("single job image:", single.get("image_path"))
