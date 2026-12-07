# Iteration 33: PO view page API, reverse whole PO (admin, all-or-nothing), lot_no on board/daily allocations
import os
import uuid
from datetime import date, timedelta
from urllib.parse import quote

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
PP = f"{API}/pp"
PPT = f"{API}/ppt"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
CUST = f"TEST_POV_{TAG}"
FAB = "Cotton Drill"
PO = f"TEST/PO/{TAG}"
ENC = quote(PO, safe="")


def iso(n):
    return (date.today() + timedelta(days=n)).isoformat()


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
    s = {"enq": [], "users": []}
    yield s
    for e in s["enq"]:
        admin.post(f"{PP}/po-okay/{e}/reverse")
    for e in s["enq"]:
        admin.delete(f"{API}/enquiries/{e}")
    for u in s["users"]:
        admin.delete(f"{API}/users/{u}")


# ---- setup: 2 enquiries sharing one PO with '/' in its number ----
def test_setup_shared_po(admin, st):
    ids = []
    for _ in range(2):
        r = admin.post(f"{API}/enquiries", json={"customer_name": CUST, "fabric_type": FAB, "department": "Sales"})
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
        st["enq"].append(r.json()["id"])
    r = admin.post(f"{PP}/po-okay/{ids[0]}", json={
        "po_no": PO, "width": 58, "quality": FAB, "gsm": 200, "delivery_date": iso(40), "designs": [
            {"design_no": f"TEST_A_{TAG}", "order_qty": 100},
            {"enquiry_id": ids[1], "design_no": f"TEST_B_{TAG}", "order_qty": 50}]})
    assert r.status_code == 200, r.text
    st["ids"] = ids


# ---- PO view ----
def test_po_view_structure(admin, st):
    r = admin.get(f"{PP}/po/{ENC}")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["po_no"] == PO and d["customer_name"] == CUST
    assert d["quality"] == FAB and d["width"] == 58 and d["gsm"] == 200
    assert d["delivery_date"] == iso(40)
    assert d["total_meters"] == 150
    assert d["jobs_total"] == 2 and d["jobs_done"] == 0
    assert {e["id"] for e in d["enquiries"]} == set(st["ids"])
    assert len(d["designs"]) == 2
    ends = []
    for row in d["designs"]:
        j = row["job"]
        assert j and j["job_no"].startswith("PPT-")
        for k in ["status", "ops_done", "ops_total", "current_stage", "projected_end", "lot_no"]:
            assert k in j
        ends.append(j["projected_end"])
    assert d["eta_date"] == max(ends)
    assert isinstance(d["is_late"], bool)
    assert "_id" not in d and all("_id" not in x for x in d["designs"] + d["enquiries"])
    st["designs"] = d["designs"]


def test_po_view_case_and_raw_slash(admin):
    assert admin.get(f"{PP}/po/{quote(PO.lower(), safe='')}").status_code == 200
    assert admin.get(f"{PP}/po/{PO}").status_code == 200


def test_po_view_unknown_404(admin):
    assert admin.get(f"{PP}/po/{quote('NOPE/' + TAG, safe='')}").status_code == 404


def test_po_view_requires_auth():
    assert requests.get(f"{PP}/po/{ENC}").status_code == 401


# ---- lot_no flows into PO view, board and daily ----
def test_lot_no_on_board_and_daily(admin, st):
    job = st["designs"][0]["job"]
    lot = f"TEST_LOT_{TAG}"
    r = admin.put(f"{PPT}/jobs/{job['id']}", json={"lot_no": lot})
    assert r.status_code == 200, r.text
    full = admin.get(f"{PPT}/jobs/{job['id']}").json()
    days = sorted(p["date"] for o in full["ops"] for p in o.get("planned", []))
    assert days
    b = admin.get(f"{PPT}/board", params={"start": days[0], "days": 1}).json()
    items = [it for c in b["cells"].values() for it in c["items"] if it["job_id"] == job["id"]]
    assert items and all(it["lot_no"] == lot for it in items)
    dl = admin.get(f"{PPT}/daily", params={"day": days[0]}).json()
    items = [it for m in dl for it in m["items"] if it["job_id"] == job["id"]]
    assert items and all(it["lot_no"] == lot for it in items)
    pv = admin.get(f"{PP}/po/{ENC}").json()
    assert next(x for x in pv["designs"] if x["id"] == st["designs"][0]["id"])["job"]["lot_no"] == lot


# ---- reverse whole PO ----
def test_reverse_non_admin_403(admin, st):
    email = f"test_sales_{TAG}@example.com"
    r = admin.post(f"{API}/users", json={"email": email, "password": "Test1234!", "name": f"TEST_Sales_{TAG}", "role": "sales"})
    assert r.status_code == 200, r.text
    st["users"].append(r.json()["_id"])
    s = requests.Session()
    assert s.post(f"{API}/auth/login", json={"email": email, "password": "Test1234!"}).status_code == 200
    assert s.get(f"{PP}/po/{ENC}").status_code == 200
    assert s.post(f"{PP}/po/{ENC}/reverse").status_code == 403
    assert _db().enquiries.count_documents({"id": {"$in": st["ids"]}, "po_okay": {"$exists": True}}) == 2


def test_reverse_blocked_when_printed(admin, st):
    did = st["designs"][1]["id"]
    assert admin.put(f"{PP}/designs/{did}", json={"printed_meters": 5}).status_code == 200
    r = admin.post(f"{PP}/po/{ENC}/reverse")
    assert r.status_code == 400 and "printed" in r.json()["detail"].lower()
    db = _db()
    assert db.enquiries.count_documents({"id": {"$in": st["ids"]}, "po_okay": {"$exists": True}}) == 2
    assert db.pp_designs.count_documents({"po_no": PO}) == 2
    _db().pp_designs.update_one({"id": did}, {"$set": {"printed_meters": 0, "print_date": ""}})


def test_reverse_blocked_when_job_started(admin, st):
    job = admin.get(f"{PPT}/jobs/{st['designs'][1]['job']['id']}").json()
    op = job["ops"][0]
    assert admin.put(f"{PPT}/jobs/{job['id']}/ops/{op['id']}", json={"status": "in_progress"}).status_code == 200
    r = admin.post(f"{PP}/po/{ENC}/reverse")
    assert r.status_code == 400 and job["job_no"] in r.json()["detail"]
    db = _db()
    assert db.enquiries.count_documents({"id": {"$in": st["ids"]}, "po_okay": {"$exists": True}}) == 2
    assert db.ppt_jobs.count_documents({"enquiry_id": {"$in": st["ids"]}}) == 2
    assert admin.put(f"{PPT}/jobs/{job['id']}/ops/{op['id']}", json={"status": "planned"}).status_code == 200


def test_reverse_whole_po_success(admin, st):
    r = admin.post(f"{PP}/po/{ENC}/reverse")
    assert r.status_code == 200, r.text
    assert len(r.json()["enquiries"]) == 2
    db = _db()
    assert db.pp_designs.count_documents({"po_no": PO}) == 0
    assert db.ppt_jobs.count_documents({"enquiry_id": {"$in": st["ids"]}}) == 0
    for eid in st["ids"]:
        e = admin.get(f"{API}/enquiries/{eid}").json()
        assert e["status"] == "open" and not e.get("po_no") and not e.get("po_okay")
    assert admin.get(f"{PP}/po/{ENC}").status_code == 404
    assert admin.post(f"{PP}/po/{ENC}/reverse").status_code == 404
