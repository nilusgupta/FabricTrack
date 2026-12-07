# Iteration 32: one PO for multiple enquiries (same customer + fabric type) – siblings, po_okay, rollback, reverse
import os
import uuid
from datetime import date, timedelta

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
PP = f"{API}/pp"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
CUST = f"TEST_Cust_{TAG}"
FAB = "Cotton Drill"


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
    s = {"enq": []}
    yield s
    for e in s["enq"]:
        admin.post(f"{PP}/po-okay/{e}/reverse")
    for e in s["enq"]:
        admin.delete(f"{API}/enquiries/{e}")


def new_enq(admin, st, cust=CUST, fab=FAB):
    r = admin.post(f"{API}/enquiries", json={"customer_name": cust, "fabric_type": fab, "department": "Sales"})
    assert r.status_code == 200, r.text
    st["enq"].append(r.json()["id"])
    return r.json()


def body(designs, **kw):
    b = {"po_no": f"TEST_PO_{TAG}", "width": 58, "quality": FAB, "gsm": 200, "delivery_date": iso(40), "designs": designs}
    b.update(kw)
    return b


def enq(admin, eid):
    r = admin.get(f"{API}/enquiries/{eid}")
    assert r.status_code == 200
    return r.json()


# ---- siblings ----
def test_siblings_filtering(admin, st):
    a = new_enq(admin, st)
    b = new_enq(admin, st, cust=f"  {CUST.upper()} ", fab=" cotton drill ")
    c = new_enq(admin, st, cust=f"TEST_Other_{TAG}")
    d = new_enq(admin, st, fab="60s Camric")
    e = new_enq(admin, st)
    # close e
    db = _db()
    db.enquiries.update_one({"id": e["id"]}, {"$set": {"status": "closed"}})
    st.update(a=a, b=b, c=c, d=d, e=e)
    r = admin.get(f"{PP}/po-okay/{a['id']}/siblings")
    assert r.status_code == 200
    ids = [x["id"] for x in r.json()]
    assert b["id"] in ids
    assert a["id"] not in ids and c["id"] not in ids and d["id"] not in ids and e["id"] not in ids
    assert all("_id" not in x for x in r.json())
    assert admin.get(f"{PP}/po-okay/nonexistent/siblings").status_code == 404


# ---- rejects ----
@pytest.mark.parametrize("key", ["c", "d", "e"])
def test_reject_bad_sibling(admin, st, key):
    a, other = st["a"], st[key]
    r = admin.post(f"{PP}/po-okay/{a['id']}", json=body([
        {"design_no": f"TEST_D1_{TAG}", "order_qty": 100},
        {"enquiry_id": other["id"], "design_no": f"TEST_D2_{TAG}", "order_qty": 50}]))
    assert r.status_code == 400, r.text
    print(key, r.json())
    db = _db()
    assert db.pp_designs.count_documents({"enquiry_id": {"$in": [a["id"], other["id"]]}}) == 0
    assert db.ppt_jobs.count_documents({"enquiry_id": {"$in": [a["id"], other["id"]]}}) == 0
    assert "po_okay" not in db.enquiries.find_one({"id": a["id"]})
    assert enq(admin, a["id"])["status"] != "closed"


# ---- multi PO okay ----
def test_multi_po_okay(admin, st):
    a, b, f = st["a"], st["b"], new_enq(admin, st)
    st["f"] = f
    r = admin.post(f"{PP}/po-okay/{a['id']}", json=body([
        {"enquiry_id": "", "design_no": f"TEST_A1_{TAG}", "order_qty": 100},
        {"enquiry_id": a["id"], "design_no": f"TEST_A2_{TAG}", "order_qty": 20},
        {"enquiry_id": b["id"], "design_no": f"TEST_B1_{TAG}", "order_qty": 50},
        {"enquiry_id": f["id"], "design_no": f"TEST_F1_{TAG}", "colourway": "Red", "order_qty": 30}]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["enquiries"] == 3
    assert len(d["designs"]) == 4 and len(d["jobs"]) == 4
    assert d["total_meters"] == 200
    db = _db()
    exp = {a["id"]: (120, 2), b["id"]: (50, 1), f["id"]: (30, 1)}
    for eid, (m, n) in exp.items():
        e = db.enquiries.find_one({"id": eid}, {"_id": 0})
        assert e["status"] == "closed"
        assert e["po_meters"] == m
        assert len(e["po_okay"]["design_ids"]) == n and len(e["po_okay"]["job_ids"]) == n
        ds = list(db.pp_designs.find({"id": {"$in": e["po_okay"]["design_ids"]}}))
        assert all(x["enquiry_id"] == eid for x in ds)
        js = list(db.ppt_jobs.find({"id": {"$in": e["po_okay"]["job_ids"]}}))
        assert len(js) == n and all(j["enquiry_id"] == eid for j in js)
        h = db.enquiry_history.find_one({"enquiry_id": eid, "new_value": "closed"}, sort=[("changed_at", -1)])
        assert "same PO as enquiry" in h["notes"], h["notes"]
    # siblings of closed enquiry none from group
    r = admin.get(f"{PP}/po-okay/{st['c']['id']}/siblings")
    assert r.status_code == 200


def test_reject_already_po_okayed(admin, st):
    g = new_enq(admin, st)
    r = admin.post(f"{PP}/po-okay/{g['id']}", json=body([
        {"design_no": f"TEST_G1_{TAG}", "order_qty": 10},
        {"enquiry_id": st["b"]["id"], "design_no": f"TEST_G2_{TAG}", "order_qty": 10}]))
    assert r.status_code == 400
    db = _db()
    assert "po_okay" not in db.enquiries.find_one({"id": g["id"]})
    assert db.pp_designs.count_documents({"enquiry_id": g["id"]}) == 0
    st["g"] = g


def test_reverse_one_only(admin, st):
    a, b, f = st["a"], st["b"], st["f"]
    db = _db()
    bdes = db.enquiries.find_one({"id": b["id"]})["po_okay"]["design_ids"]
    adés = db.enquiries.find_one({"id": a["id"]})["po_okay"]["design_ids"]
    r = admin.post(f"{PP}/po-okay/{b['id']}/reverse")
    assert r.status_code == 200, r.text
    assert enq(admin, b["id"])["status"] == "open"
    assert db.pp_designs.count_documents({"id": {"$in": bdes}}) == 0
    assert db.ppt_jobs.count_documents({"design_id": {"$in": bdes}}) == 0
    assert db.pp_designs.count_documents({"id": {"$in": adés}}) == 2
    assert enq(admin, a["id"])["status"] == "closed" and enq(admin, f["id"])["status"] == "closed"
    # b re-appears as sibling for g
    ids = [x["id"] for x in admin.get(f"{PP}/po-okay/{st['g']['id']}/siblings").json()]
    assert b["id"] in ids


def test_single_po_okay_unchanged(admin, st):
    g = st["g"]
    r = admin.post(f"{PP}/po-okay/{g['id']}", json=body([{"design_no": f"TEST_S1_{TAG}", "order_qty": 75}]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["enquiries"] == 1 and len(d["jobs"]) == 1
    e = _db().enquiries.find_one({"id": g["id"]})
    assert e["status"] == "closed" and e["po_meters"] == 75
    h = _db().enquiry_history.find_one({"enquiry_id": g["id"], "new_value": "closed"})
    assert "same PO" not in h["notes"]
    # legacy body (no designs)
    h2 = new_enq(admin, st)
    r = admin.post(f"{PP}/po-okay/{h2['id']}", json=body([], design_no=f"TEST_L_{TAG}", order_qty=40))
    assert r.status_code == 200, r.text


def test_duplicate_design_across_enquiries_allowed_same_enquiry_rejected(admin, st):
    x, y = new_enq(admin, st), new_enq(admin, st)
    r = admin.post(f"{PP}/po-okay/{x['id']}", json=body([
        {"design_no": "TEST_DUP", "order_qty": 10}, {"enquiry_id": x["id"], "design_no": "test_dup", "order_qty": 5}]))
    assert r.status_code == 400
    r = admin.post(f"{PP}/po-okay/{x['id']}", json=body([
        {"design_no": "TEST_DUP", "order_qty": 10}, {"enquiry_id": y["id"], "design_no": "TEST_DUP", "order_qty": 5}]))
    assert r.status_code == 200, r.text
    assert r.json()["enquiries"] == 2


def test_unknown_enquiry_id_404(admin, st):
    x = new_enq(admin, st)
    r = admin.post(f"{PP}/po-okay/{x['id']}", json=body([
        {"design_no": "TEST_U1", "order_qty": 10}, {"enquiry_id": "doesnotexist", "design_no": "TEST_U2", "order_qty": 5}]))
    assert r.status_code == 404
    assert "po_okay" not in _db().enquiries.find_one({"id": x["id"]})
