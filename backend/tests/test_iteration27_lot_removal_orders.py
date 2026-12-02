# Iteration 27: lot register removed - PO okay without grey/lot, order list filters, ETA/stage fields, stage status -> order status
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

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
    s = {"enq": [], "reverse": []}
    yield s
    for e in s["reverse"]:
        # reset any started job ops before reverse
        for j in admin.get(f"{PPT}/jobs", params={"enquiry_id": e}).json():
            for o in j["ops"]:
                if o["status"] != "planned":
                    admin.put(f"{PPT}/jobs/{j['id']}/ops/{o['id']}", json={"status": "planned"})
        admin.post(f"{PP}/po-okay/{e}/reverse")
    for e in s["enq"]:
        admin.delete(f"{API}/enquiries/{e}")


def new_enq(admin, st):
    r = admin.post(f"{API}/enquiries", json={"customer_name": f"TEST_Cust_{TAG}", "fabric_type": "Cotton Drill"})
    assert r.status_code == 200, r.text
    st["enq"].append(r.json()["id"])
    return r.json()["id"]


# New PO okay body: no grey_received / lot_id
def body(rows, delivery=25):
    return {"po_no": f"TEST_PO_{TAG}", "width": 58, "quality": "Cotton Drill", "gsm": 280,
            "delivery_date": iso(delivery), "designs": rows}


@pytest.fixture(scope="module")
def po(admin, st):
    eid = new_enq(admin, st)
    rows = [{"design_no": f"TEST_O1_{TAG}", "colourway": "Red", "order_qty": 500},
            {"design_no": f"TEST_O2_{TAG}", "colourway": "", "order_qty": 300}]
    r = admin.post(f"{PP}/po-okay/{eid}", json=body(rows))
    assert r.status_code == 200, r.text
    st["reverse"].append(eid)
    return eid, r.json()


class TestPoOkayNoLot:
    def test_po_okay_creates_orders_and_jobs(self, admin, po):
        eid, d = po
        assert len(d["designs"]) == 2 and len(d["jobs"]) == 2, d
        assert d["total_meters"] == 800
        assert all(x["lot_id"] == "" for x in d["designs"])
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert e["status"] == "closed" and e["po_meters"] == 800

    def test_designs_fields(self, admin, po):
        eid, _ = po
        rows = admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json()
        assert len(rows) == 2
        for v in rows:
            for k in ("eta_date", "is_late", "ops_done", "ops_total", "current_stage", "status", "line_job_id"):
                assert k in v, k
            assert v["status"] == "Planned"
            assert v["line_job_id"] and v["ops_total"] > 0 and v["ops_done"] == 0
            assert v["eta_date"] and v["eta_date"] <= iso(25)
            assert v["is_late"] is False
            assert v["current_stage"]

    def test_status_filters(self, admin, po):
        eid, d = po
        ids = {x["id"] for x in d["designs"]}
        open_ids = {v["id"] for v in admin.get(f"{PP}/designs", params={"status": "Open"}).json()}
        assert ids <= open_ids
        assert not ids & {v["id"] for v in admin.get(f"{PP}/designs", params={"status": "Late"}).json()}
        assert not ids & {v["id"] for v in admin.get(f"{PP}/designs", params={"status": "No line job"}).json()}
        assert not ids & {v["id"] for v in admin.get(f"{PP}/designs", params={"status": "Completed"}).json()}
        assert ids <= {v["id"] for v in admin.get(f"{PP}/designs", params={"status": "Planned"}).json()}
        for v in admin.get(f"{PP}/designs", params={"status": "Completed"}).json():
            assert v["status"] == "Completed"
        for v in admin.get(f"{PP}/designs", params={"status": "Late"}).json():
            assert v["is_late"] and v["status"] != "Completed"

    def test_search(self, admin, po):
        r = admin.get(f"{PP}/designs", params={"search": f"TEST_O1_{TAG}"}).json()
        assert len(r) == 1 and r[0]["colourway"] == "Red"

    def test_stage_progress_updates_order_status(self, admin, po):
        eid, d = po
        did = d["designs"][0]["id"]
        v = next(x for x in admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json() if x["id"] == did)
        job = admin.get(f"{PPT}/jobs/{v['line_job_id']}").json()
        op0 = sorted(job["ops"], key=lambda o: o["seq"])[0]
        r = admin.put(f"{PPT}/jobs/{job['id']}/ops/{op0['id']}", json={"status": "in_progress"})
        assert r.status_code == 200, r.text
        v = next(x for x in admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json() if x["id"] == did)
        assert v["status"] == "In progress"
        r = admin.put(f"{PPT}/jobs/{job['id']}/ops/{op0['id']}", json={"status": "done"})
        assert r.status_code == 200
        v = next(x for x in admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json() if x["id"] == did)
        assert v["ops_done"] == 1
        assert did in {x["id"] for x in admin.get(f"{PP}/designs", params={"status": "In progress"}).json()}
        # reverse blocked while started
        rr = admin.post(f"{PP}/po-okay/{eid}/reverse")
        assert rr.status_code == 400 and "started" in rr.json()["detail"]
        admin.put(f"{PPT}/jobs/{job['id']}/ops/{op0['id']}", json={"status": "planned"})

    def test_late_when_delivery_too_soon(self, admin, st):
        eid = new_enq(admin, st)
        r = admin.post(f"{PP}/po-okay/{eid}", json=body([{"design_no": f"TEST_LATE_{TAG}", "order_qty": 200000}], delivery=1))
        assert r.status_code == 200, r.text
        st["reverse"].append(eid)
        v = admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json()[0]
        assert v["is_late"] is True
        assert v["id"] in {x["id"] for x in admin.get(f"{PP}/designs", params={"status": "Late"}).json()}

    def test_reverse(self, admin, st, po):
        eid, _ = po
        rr = admin.post(f"{PP}/po-okay/{eid}/reverse")
        assert rr.status_code == 200, rr.text
        st["reverse"].remove(eid)
        assert admin.get(f"{PP}/designs", params={"enquiry_id": eid}).json() == []
        assert admin.get(f"{PPT}/jobs", params={"enquiry_id": eid}).json() == []
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert e["status"] == "open" and not e.get("po_okay")
