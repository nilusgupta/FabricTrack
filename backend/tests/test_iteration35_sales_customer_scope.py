# Iteration 35: sales-person customer scoping (customers, enquiries, dashboard, reports, PP, PPT)
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
SALES_ID = "6b17c0c214376ffccebc2cce"
SCOPED_ENQ = "222faec246013829c44d9106"
OTHER_ENQ = "62848b293983bb6093cb4bd3"
SCOPED = "TEST Scoped Cust"
OTHER = "TEST Other Cust"


def _login(email, pw):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}: {r.status_code}")
    tok = r.json().get("token") or r.json().get("access_token")
    if tok:
        s.headers["Authorization"] = f"Bearer {tok}"
    return s


@pytest.fixture(scope="module")
def admin():
    return _login("admin@example.com", "admin123")


@pytest.fixture(scope="module")
def sales():
    return _login("sales.test@example.com", "sales123")


@pytest.fixture(scope="module")
def created():
    ids = {"customers": [], "enquiries": []}
    yield ids


@pytest.fixture(scope="module", autouse=True)
def cleanup(created):
    yield
    a = _login("admin@example.com", "admin123")
    for e in created["enquiries"]:
        a.delete(f"{BASE_URL}/api/enquiries/{e}")
    for c in created["customers"]:
        a.delete(f"{BASE_URL}/api/customers/{c}")


def _names(rows, key="customer_name"):
    return {r.get(key) for r in rows}


# Customers
class TestCustomers:
    def test_sales_sees_only_assigned(self, sales, admin):
        r = sales.get(f"{BASE_URL}/api/customers")
        assert r.status_code == 200
        names = _names(r.json(), "name")
        assert SCOPED in names and OTHER not in names
        for c in r.json():
            assert SALES_ID in c.get("sales_users", [])
        all_names = _names(admin.get(f"{BASE_URL}/api/customers").json(), "name")
        assert OTHER in all_names and SCOPED in all_names

    def test_sales_cannot_change_sales_users(self, sales):
        c = next(c for c in sales.get(f"{BASE_URL}/api/customers").json() if c["name"] == SCOPED)
        r = sales.put(f"{BASE_URL}/api/customers/{c['id']}", json={"sales_users": []})
        assert r.status_code == 403

    def test_sales_cannot_edit_other_customer(self, sales, admin):
        c = next(c for c in admin.get(f"{BASE_URL}/api/customers").json() if c["name"] == OTHER)
        r = sales.put(f"{BASE_URL}/api/customers/{c['id']}", json={"team": c.get("team") or None, "name": OTHER})
        assert r.status_code == 403

    def test_sales_create_auto_assigned_and_delete_admin_only(self, sales, created):
        r = sales.post(f"{BASE_URL}/api/customers", json={"name": "TEST_SalesAuto Cust", "sales_users": []})
        assert r.status_code == 200, r.text
        c = r.json()
        created["customers"].append(c["id"])
        assert c["sales_users"] == [SALES_ID]
        assert "TEST_SalesAuto Cust" in _names(sales.get(f"{BASE_URL}/api/customers").json(), "name")
        assert sales.delete(f"{BASE_URL}/api/customers/{c['id']}").status_code == 403

    def test_assign_sales_admin_only_and_works(self, admin, sales, created):
        r = admin.post(f"{BASE_URL}/api/customers", json={"name": "TEST_AssignBulk Cust"})
        assert r.status_code == 200, r.text
        cid = r.json()["id"]
        created["customers"].append(cid)
        assert r.json()["sales_users"] == []
        assert sales.post(f"{BASE_URL}/api/customers/assign-sales", json={"customer_ids": [cid], "user_id": SALES_ID}).status_code == 403
        r = admin.post(f"{BASE_URL}/api/customers/assign-sales", json={"customer_ids": [cid], "user_id": SALES_ID})
        assert r.status_code == 200 and r.json()["updated"] == 1
        assert "TEST_AssignBulk Cust" in _names(sales.get(f"{BASE_URL}/api/customers").json(), "name")
        # idempotent addToSet
        r = admin.post(f"{BASE_URL}/api/customers/assign-sales", json={"customer_ids": [cid], "user_id": SALES_ID})
        assert r.json()["updated"] == 0
        r = admin.post(f"{BASE_URL}/api/customers/assign-sales", json={"customer_ids": [cid], "user_id": SALES_ID, "remove": True})
        assert r.json()["updated"] == 1
        assert "TEST_AssignBulk Cust" not in _names(sales.get(f"{BASE_URL}/api/customers").json(), "name")

    def test_admin_put_sales_users(self, admin, created):
        cid = created["customers"][-1]
        r = admin.put(f"{BASE_URL}/api/customers/{cid}", json={"sales_users": [SALES_ID]})
        assert r.status_code == 200 and r.json()["sales_users"] == [SALES_ID]
        r = admin.put(f"{BASE_URL}/api/customers/{cid}", json={"sales_users": []})
        assert r.status_code == 200 and r.json()["sales_users"] == []


# Enquiries
class TestEnquiries:
    def test_list_scoped(self, sales):
        r = sales.get(f"{BASE_URL}/api/enquiries", params={"page_size": 100})
        assert r.status_code == 200
        d = r.json()
        rows = d.get("enquiries") or d.get("items") or d.get("data") or []
        assert rows, d.keys()
        assert _names(rows) <= set(_names(sales.get(f"{BASE_URL}/api/customers").json(), "name"))
        assert OTHER not in _names(rows)
        r = sales.get(f"{BASE_URL}/api/enquiries", params={"status": "open", "search": "TEST"})
        rows = r.json().get("enquiries") or r.json().get("items") or []
        assert OTHER not in _names(rows)

    def test_detail(self, sales):
        assert sales.get(f"{BASE_URL}/api/enquiries/{SCOPED_ENQ}").status_code == 200
        assert sales.get(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}").status_code == 403

    def test_mutations_on_other_403(self, sales):
        assert sales.put(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}", json={"style_no": "x"}).status_code == 403
        assert sales.put(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}/close", json={}).status_code == 403
        assert sales.put(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}/reopen", json={}).status_code == 403
        assert sales.post(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}/comments", json={"stage_id": "x", "text": "x", "comment": "x"}).status_code == 403
        assert sales.delete(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}").status_code == 403

    def test_move_own_enquiry_to_other_customer_403(self, sales):
        assert sales.put(f"{BASE_URL}/api/enquiries/{SCOPED_ENQ}", json={"customer_name": OTHER}).status_code == 403

    def test_create_for_unassigned_403(self, sales, created):
        r = sales.post(f"{BASE_URL}/api/enquiries", json={"customer_name": OTHER, "fabric_type": "TEST", "style_no": "TEST_X", "department": "TEST"})
        assert r.status_code == 403
        r = sales.post(f"{BASE_URL}/api/enquiries/bulk", json={"customer_name": OTHER, "items": []})
        assert r.status_code in (403, 422)


# Dashboard + reports
class TestReports:
    def test_dashboard(self, sales, admin):
        s = sales.get(f"{BASE_URL}/api/dashboard").json()
        a = admin.get(f"{BASE_URL}/api/dashboard").json()
        assert s["total_enquiries"] < a["total_enquiries"]
        assert OTHER not in _names(s["recent_enquiries"])

    def test_report_enquiries(self, sales):
        r = sales.get(f"{BASE_URL}/api/reports/enquiries")
        assert r.status_code == 200
        d = r.json()
        rows = d if isinstance(d, list) else (d.get("enquiries") or d.get("rows") or d.get("items") or [])
        assert OTHER not in _names(rows)
        assert SCOPED in _names(rows)

    @pytest.mark.parametrize("ep", ["stage-summary", "department", "pending-stages", "user-stages", "user-performance"])
    def test_other_reports_ok(self, sales, ep):
        r = sales.get(f"{BASE_URL}/api/reports/{ep}")
        assert r.status_code == 200, r.text
        assert OTHER not in r.text

    @pytest.mark.parametrize("ep", ["reports/export-excel", "reports/user-stages/export-excel", "pp/pos/export"])
    def test_exports(self, sales, ep):
        r = sales.get(f"{BASE_URL}/api/{ep}")
        assert r.status_code == 200, r.text[:200]
        assert len(r.content) > 100

    def test_stage_eta(self, sales, admin):
        r = sales.get(f"{BASE_URL}/api/reports/stage-eta")
        assert r.status_code == 200, r.text[:200]
        assert OTHER not in r.text
        ra = admin.get(f"{BASE_URL}/api/reports/stage-eta")
        assert ra.status_code == 200

    def test_pp_ppt(self, sales):
        for ep in ["pp/pos", "pp/designs", "ppt/jobs", "ppt/reports/line-stages"]:
            r = sales.get(f"{BASE_URL}/api/{ep}")
            assert r.status_code == 200, (ep, r.text[:200])
            assert OTHER not in r.text, ep

    def test_po_view_other_403(self, sales, admin):
        pos = admin.get(f"{BASE_URL}/api/pp/pos", params={"status": "all"}).json()
        mine = set(_names(sales.get(f"{BASE_URL}/api/customers").json(), "name"))
        other = next((p for p in pos if p["customer_name"] not in mine), None)
        if not other:
            pytest.skip("no PO for other customers")
        assert sales.get(f"{BASE_URL}/api/pp/po/{other['po_no']}").status_code == 403
        assert admin.get(f"{BASE_URL}/api/pp/po/{other['po_no']}").status_code == 200

    def test_admin_unscoped(self, admin):
        r = admin.get(f"{BASE_URL}/api/enquiries/{OTHER_ENQ}")
        assert r.status_code == 200
