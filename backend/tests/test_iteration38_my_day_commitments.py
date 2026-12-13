# Iteration 38: My Day Plan (per-customer commitments, lock, carry forward, done count) + Commitments report
import os
from datetime import datetime, timedelta, timezone
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
load_dotenv("/app/frontend/.env")
U = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{U}/api/reports/stage-eta"
ADMIN_ID = "69d90b2dde4fac0d6b3d87e9"
SALES_ID = "6b17c0c214376ffccebc2cce"
STAGE1 = "d52e64418a92bed66b542951"  # Sales dept first stage, assigned to admin
CA, CB = "TEST_MD38 Cust A", "TEST_MD38 Cust B"
TODAY = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
YDAY = (TODAY - timedelta(days=1)).isoformat()
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def _login(email, pw):
    s = requests.Session()
    r = s.post(f"{U}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}")
    return s


@pytest.fixture(scope="module")
def ctx():
    a = _login("admin@example.com", "admin123")
    s = _login("sales.test@example.com", "sales123")
    cust_ids = []
    for n, su in ((CA, [SALES_ID]), (CB, [])):
        r = a.post(f"{U}/api/customers", json={"name": n, "sales_users": su})
        assert r.status_code in (200, 201), r.text
        cust_ids.append(r.json().get("id"))
    fabric = (a.get(f"{U}/api/fabric-types").json() or [{"name": "Cotton Drill"}])[0]["name"]
    e = a.post(f"{U}/api/enquiries", json={"customer_name": CA, "fabric_type": fabric, "department": "Sales", "style_no": "TEST_MD38"})
    assert e.status_code in (200, 201), e.text
    enq = e.json()
    # seed yesterday's records (carry forward source)
    seeds = [{"user_id": ADMIN_ID, "date": YDAY, "customer_name": CA, "user_name": "Admin", "committed": 3, "carried_in": 0},
             {"user_id": SALES_ID, "date": YDAY, "customer_name": CA, "user_name": "Sales Tester", "committed": 2, "carried_in": 0}]
    mdb.day_commitments.insert_many([dict(x) for x in seeds])
    yield {"a": a, "s": s, "enq": enq}
    for uid in (ADMIN_ID, SALES_ID):
        for d in (YDAY, TODAY.isoformat()):
            for c in (CA, CB):
                mdb.day_commitments.delete_one({"user_id": uid, "date": d, "customer_name": c})
    a.delete(f"{U}/api/enquiries/{enq['id']}")
    for cid in cust_ids:
        if cid:
            a.delete(f"{U}/api/customers/{cid}")


def _cust(sess, name, uid=None):
    r = sess.get(f"{API}/my-day", params={"user_id": uid} if uid else None)
    assert r.status_code == 200, r.text
    return next((c for c in r.json()["customers"] if c["customer_name"] == name), None)


class TestMyDay:
    def test_01_admin_pending_and_carry(self, ctx):
        c = _cust(ctx["a"], CA)
        assert c is not None
        assert c["pending"] == 1 and c["late"] == 0
        assert c["carried_in"] == 3 and c["committed"] is None and c["locked"] is False and c["target"] == 3
        assert c["enquiries"][0]["enquiry_id"] == ctx["enq"]["id"]

    def test_02_sales_cannot_view_other(self, ctx):
        assert ctx["s"].get(f"{API}/my-day", params={"user_id": ADMIN_ID}).status_code == 403

    def test_03_sales_carry_visible_without_pending(self, ctx):
        # Sales has no pending (stage assigned to admin) but had an unmet commitment yesterday
        c = _cust(ctx["s"], CA)
        assert c is not None and c["carried_in"] == 2, f"carry-forward hidden when no pending today: {c}"

    def test_04_sales_unassigned_customer_403(self, ctx):
        r = ctx["s"].post(f"{API}/my-day", json={"items": [{"customer_name": CB, "committed": 1}]})
        assert r.status_code == 403

    def test_05_validation(self, ctx):
        for v in (501, -1):
            r = ctx["a"].post(f"{API}/my-day", json={"items": [{"customer_name": CA, "committed": v}]})
            assert r.status_code == 422

    def test_06_sales_commit_then_locked(self, ctx):
        r = ctx["s"].post(f"{API}/my-day", json={"items": [{"customer_name": CA, "committed": 2}]})
        assert r.status_code == 200 and r.json()["saved"] == [CA]
        c = _cust(ctx["s"], CA)
        assert c["locked"] and c["committed"] == 2 and c["carried_in"] == 2 and c["target"] == 4
        r2 = ctx["s"].post(f"{API}/my-day", json={"items": [{"customer_name": CA, "committed": 9}]})
        assert r2.status_code == 403 and "only admin" in r2.json()["detail"]

    def test_07_sales_post_for_other_403(self, ctx):
        r = ctx["s"].post(f"{API}/my-day", json={"user_id": ADMIN_ID, "items": [{"customer_name": CA, "committed": 1}]})
        assert r.status_code == 403

    def test_08_admin_changes_sales_commit(self, ctx):
        r = ctx["a"].post(f"{API}/my-day", json={"user_id": SALES_ID, "items": [{"customer_name": CA, "committed": 5}]})
        assert r.status_code == 200
        c = _cust(ctx["s"], CA)
        assert c["committed"] == 5 and c["carried_in"] == 2 and c["target"] == 7
        c2 = _cust(ctx["a"], CA, SALES_ID)
        assert c2["committed"] == 5

    def test_09_admin_commit_and_done_today(self, ctx):
        a = ctx["a"]
        assert a.post(f"{API}/my-day", json={"items": [{"customer_name": CA, "committed": 1}]}).status_code == 200
        c = _cust(a, CA)
        assert c["target"] == 4 and c["done_today"] == 0
        # admin can re-save own
        assert a.post(f"{API}/my-day", json={"items": [{"customer_name": CA, "committed": 1}]}).status_code == 200
        r = a.put(f"{U}/api/enquiries/{ctx['enq']['id']}", json={"stage_values": {STAGE1: {"value": TODAY.isoformat()}}})
        assert r.status_code == 200, r.text
        c = _cust(a, CA)
        # next Sales-dept stage ('test stage') is also assigned to admin -> enquiry stays pending on next stage
        assert c is not None and c["done_today"] == 1 and c["locked"]
        assert c["pending"] == 1 and c["enquiries"][0]["stage_name"] == "test stage"


class TestCommitmentsReport:
    def test_10_admin_rows(self, ctx):
        r = ctx["a"].get(f"{API}/commitments", params={"date_from": YDAY, "date_to": TODAY.isoformat()})
        assert r.status_code == 200
        d = r.json()
        rows = {(x["user_id"], x["date"]): x for x in d["rows"] if x["customer_name"] == CA}
        t = rows[(ADMIN_ID, TODAY.isoformat())]
        assert (t["target"], t["done"], t["fulfilled"], t["short"], t["pct"], t["today"]) == (4, 1, 1, 0, 25, True)
        y = rows[(ADMIN_ID, YDAY)]
        assert (y["target"], y["done"], y["short"], y["pct"]) == (3, 0, 3, 0)
        st = rows[(SALES_ID, TODAY.isoformat())]
        assert st["target"] == 7 and st["done"] == 0
        bc = next(x for x in d["by_customer"] if x["customer_name"] == CA)
        assert bc["target"] == 3 + 2 and bc["short"] == 5  # today is still running, scored from tomorrow
        assert any(x["person"] == "Admin" for x in d["by_person"])
        assert len(d["weekly"]) >= 1 and "week" in d["weekly"][0]

    def test_11_sales_sees_only_own(self, ctx):
        d = ctx["s"].get(f"{API}/commitments", params={"date_from": YDAY, "user_id": ADMIN_ID}).json()
        assert d["rows"] and all(x["user_id"] == SALES_ID for x in d["rows"])

    def test_12_admin_filter_user(self, ctx):
        d = ctx["a"].get(f"{API}/commitments", params={"date_from": YDAY, "user_id": SALES_ID}).json()
        assert d["rows"] and all(x["user_id"] == SALES_ID for x in d["rows"])
