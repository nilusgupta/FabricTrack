# Iteration 39: Day sheet per stage+customer commitments (day-commits GET/POST, lock, carry, done_today, commitments report). Run with -p no:xdist (order-dependent)
import os
from datetime import datetime, timedelta, timezone
import uuid
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
load_dotenv("/app/frontend/.env")
BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api/reports/stage-eta"
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
IST = timezone(timedelta(hours=5, minutes=30))
TODAY = datetime.now(IST).date()
YDAY = (TODAY - timedelta(days=1)).isoformat()
ADMIN_ID = "69d90b2dde4fac0d6b3d87e9"
S1 = "d52e64418a92bed66b542951"   # Strike off Receipt date (Sales dept, admin assigned)
S2 = "7d822ba369e3154207a91707"   # test stage
SUF = uuid.uuid4().hex[:6]
CA, CB = f"TEST_I39A {SUF}", f"TEST_I39B {SUF}"
STATE = {}


def _login(email, pw):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return s


@pytest.fixture(scope="module")
def admin():
    return _login("admin@example.com", "admin123")


@pytest.fixture(scope="module", autouse=True)
def setup(admin):
    email = f"test_i39_{SUF}@example.com"
    u = admin.post(f"{BASE_URL}/api/users", json={"email": email, "password": "Pass1234!", "name": f"TEST_I39 Sales {SUF}", "role": "sales"})
    assert u.status_code == 200, u.text
    STATE["sales_id"] = u.json()["_id"]
    STATE["cust"] = [admin.post(f"{BASE_URL}/api/customers", json={"name": n, "sales_users": [STATE["sales_id"]] if n == CA else []}).json()["id"] for n in (CA, CB)]
    fab = admin.get(f"{BASE_URL}/api/fabric-types").json()[0]["name"]
    e = admin.post(f"{BASE_URL}/api/enquiries", json={"customer_name": CA, "fabric_type": fab, "department": "Sales", "style_no": f"TEST_I39{SUF}"})
    assert e.status_code == 200, e.text
    STATE["enq"] = e.json()["id"]
    STATE["sales"] = _login(email, "Pass1234!")
    mdb.stages.update_many({"id": {"$in": [S1, S2]}}, {"$addToSet": {"assigned_users": STATE["sales_id"]}})
    yield
    mdb.stages.update_many({"id": {"$in": [S1, S2]}}, {"$pull": {"assigned_users": STATE["sales_id"]}})
    mdb.day_commitments.delete_many({"customer_name": {"$in": [CA, CB]}, "user_id": {"$in": [ADMIN_ID, STATE["sales_id"]]}})
    admin.delete(f"{BASE_URL}/api/enquiries/{STATE['enq']}")
    for c in STATE["cust"]:
        admin.delete(f"{BASE_URL}/api/customers/{c}")
    admin.delete(f"{BASE_URL}/api/users/{STATE['sales_id']}")


def _item(data, sid, cust):
    return next((i for i in data["items"] if i["stage_id"] == sid and i["customer_name"] == cust), None)


# My Day removed
def test_my_day_removed(admin):
    assert admin.get(f"{API}/my-day").status_code == 404


# GET structure
def test_get_day_commits_admin(admin):
    r = admin.get(f"{API}/day-commits")
    assert r.status_code == 200
    d = r.json()
    assert d["date"] == TODAY.isoformat() and d["user_id"] == ADMIN_ID and isinstance(d["items"], list)


def test_non_admin_other_user_403():
    assert STATE["sales"].get(f"{API}/day-commits", params={"user_id": ADMIN_ID}).status_code == 403


def test_unknown_stage_400(admin):
    r = admin.post(f"{API}/day-commits", json={"items": [{"stage_id": "nope", "customer_name": CA, "committed": 1}]})
    assert r.status_code == 400


@pytest.mark.parametrize("n", [-1, 501])
def test_out_of_range_422(admin, n):
    r = admin.post(f"{API}/day-commits", json={"items": [{"stage_id": S1, "customer_name": CA, "committed": n}]})
    assert r.status_code == 422


def test_sales_unassigned_customer_403():
    r = STATE["sales"].post(f"{API}/day-commits", json={"items": [{"stage_id": S1, "customer_name": CB, "committed": 1}]})
    assert r.status_code == 403
    assert mdb.day_commitments.count_documents({"user_id": STATE["sales_id"], "customer_name": CB}) == 0


def test_sales_commit_then_locked():
    s = STATE["sales"]
    r = s.post(f"{API}/day-commits", json={"items": [{"stage_id": S1, "customer_name": CA, "committed": 4}]})
    assert r.status_code == 200 and r.json()["saved"] == [CA]
    it = _item(s.get(f"{API}/day-commits").json(), S1, CA)
    assert it and it["committed"] == 4 and it["locked"] is True and it["target"] == 4
    r2 = s.post(f"{API}/day-commits", json={"items": [{"stage_id": S1, "customer_name": CA, "committed": 6}]})
    assert r2.status_code == 403
    assert _item(s.get(f"{API}/day-commits").json(), S1, CA)["committed"] == 4


def test_mixed_batch_atomic():
    # one already-locked item + one new item -> 403 and the new one must not be written
    r = STATE["sales"].post(f"{API}/day-commits", json={"items": [{"stage_id": S2, "customer_name": CA, "committed": 2},
                                                                  {"stage_id": S1, "customer_name": CA, "committed": 9}]})
    assert r.status_code == 403
    assert mdb.day_commitments.count_documents({"user_id": STATE["sales_id"], "stage_id": S2, "customer_name": CA}) == 0


def test_admin_overwrite_for_sales(admin):
    r = admin.post(f"{API}/day-commits", json={"user_id": STATE["sales_id"], "items": [{"stage_id": S1, "customer_name": CA, "committed": 7}]})
    assert r.status_code == 200
    it = _item(admin.get(f"{API}/day-commits", params={"user_id": STATE["sales_id"]}).json(), S1, CA)
    assert it["committed"] == 7 and it["locked"] is True
    doc = mdb.day_commitments.find_one({"user_id": STATE["sales_id"], "date": TODAY.isoformat(), "stage_id": S1, "customer_name": CA})
    assert doc["stage_name"] == "Strike off Receipt date" and doc["updated_by"] == "Admin"


def test_admin_can_resave_own(admin):
    for n in (3, 5):
        assert admin.post(f"{API}/day-commits", json={"items": [{"stage_id": S1, "customer_name": CA, "committed": n}]}).status_code == 200
    assert _item(admin.get(f"{API}/day-commits").json(), S1, CA)["committed"] == 5


def test_carry_forward_from_yesterday(admin):
    mdb.day_commitments.insert_one({"user_id": ADMIN_ID, "date": YDAY, "stage_id": S2, "customer_name": CA, "committed": 3, "carried_in": 0,
                                    "user_name": "Admin", "stage_name": "test stage"})
    it = _item(admin.get(f"{API}/day-commits").json(), S2, CA)
    assert it and it["carried_in"] == 3 and it["committed"] is None and it["locked"] is False and it["target"] == 3
    # committing today persists carried_in and target = committed + carried
    assert admin.post(f"{API}/day-commits", json={"items": [{"stage_id": S2, "customer_name": CA, "committed": 2}]}).status_code == 200
    it = _item(admin.get(f"{API}/day-commits").json(), S2, CA)
    assert it["carried_in"] == 3 and it["target"] == 5 and it["committed"] == 2


def test_done_today_increments(admin):
    before = (_item(admin.get(f"{API}/day-commits").json(), S1, CA) or {}).get("done_today", 0)
    r = admin.put(f"{BASE_URL}/api/enquiries/{STATE['enq']}", json={"stage_values": {S1: {"value": TODAY.isoformat()}}})
    assert r.status_code == 200, r.text
    it = _item(admin.get(f"{API}/day-commits").json(), S1, CA)
    assert it["done_today"] == before + 1
    # sales user's done count unaffected (done by admin)
    assert _item(admin.get(f"{API}/day-commits", params={"user_id": STATE["sales_id"]}).json(), S1, CA)["done_today"] == 0


def test_commitments_report_admin(admin):
    r = admin.get(f"{API}/commitments")
    assert r.status_code == 200
    d = r.json()
    for k in ("rows", "by_person", "by_customer", "by_stage", "weekly"):
        assert k in d
    mine = [x for x in d["rows"] if x["customer_name"] == CA]
    assert {x["user_id"] for x in mine} == {ADMIN_ID, STATE["sales_id"]}
    yrow = next(x for x in mine if x["date"] == YDAY)
    assert yrow["today"] is False and yrow["short"] == 3 and yrow["stage_name"] == "test stage"
    trow = next(x for x in mine if x["date"] == TODAY.isoformat() and x["stage_id"] == S1 and x["user_id"] == ADMIN_ID)
    assert trow["today"] is True and trow["short"] == 0
    cust = next(x for x in d["by_customer"] if x["customer_name"] == CA)
    assert cust["target"] == 3 and cust["short"] == 3  # only yesterday's row counted


def test_commitments_report_sales_own_only():
    d = STATE["sales"].get(f"{API}/commitments").json()
    assert d["rows"] and all(x["user_id"] == STATE["sales_id"] for x in d["rows"])
    d2 = STATE["sales"].get(f"{API}/commitments", params={"user_id": ADMIN_ID}).json()
    assert all(x["user_id"] == STATE["sales_id"] for x in d2["rows"])


def test_unique_index():
    idx = mdb.day_commitments.index_information()
    assert idx["user_id_1_date_1_stage_id_1_customer_name_1"]["unique"] is True


def test_unassigned_stage_and_duplicates(admin):
    s = STATE["sales"]
    other = next(x["id"] for x in mdb.stages.find({"id": {"$nin": [S1, S2]}}, {"id": 1}) if STATE["sales_id"] not in (x.get("assigned_users") or []))
    assert s.post(f"{API}/day-commits", json={"items": [{"stage_id": other, "customer_name": CA, "committed": 1}]}).status_code == 403
    dup = [{"stage_id": S2, "customer_name": CA, "committed": 1}] * 2
    assert admin.post(f"{API}/day-commits", json={"items": dup}).status_code == 400
