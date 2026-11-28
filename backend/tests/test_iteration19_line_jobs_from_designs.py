# Iteration 19: line jobs from design register (design_id link, for_line filter, 409/404) + admin-only PPT setup APIs
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
PP = f"{BASE_URL}/api/pp"
PPT = f"{BASE_URL}/api/ppt"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
TODAY = date.today()


def iso(n):
    return (TODAY + timedelta(days=n)).isoformat()


def _login(creds):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json=creds)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code}")
    return s


@pytest.fixture(scope="module")
def admin():
    return _login(ADMIN)


@pytest.fixture(scope="module")
def st(admin):
    s = {"lots": [], "jobs": [], "user_id": None}
    lot = admin.post(f"{PP}/lots", json={"inward_date": iso(-1), "party": f"TEST_Party_{TAG}", "quality": f"TEST_Q_{TAG}",
                                          "width": 44, "meters_received": 3000, "delivery_date": iso(10), "priority": "Normal",
                                          "pt_done": "Online", "files_ok": True, "sample_approved": True})
    assert lot.status_code == 200, lot.text
    s["lots"].append(lot.json()["id"])
    s["lot"] = lot.json()
    r = admin.post(f"{PP}/designs/bulk", json={"lot_id": lot.json()["id"], "rows": [
        {"design_no": f"TEST_D1_{TAG}", "order_meters": 1000}, {"design_no": f"TEST_D2_{TAG}", "order_meters": 500}]})
    assert r.status_code == 200
    ds = admin.get(f"{PP}/designs", params={"lot_id": lot.json()["id"]}).json()
    s["d"] = {d["design_no"]: d for d in ds}
    s["route"] = [admin.get(f"{PPT}/machines").json()[0]["id"]]
    yield s
    for j in s["jobs"]:
        admin.delete(f"{PPT}/jobs/{j}")
    for l in s["lots"]:
        admin.delete(f"{PP}/lots/{l}")
    if s["user_id"]:
        admin.delete(f"{BASE_URL}/api/users/{s['user_id']}")


def _ids(admin, **params):
    return {d["id"] for d in admin.get(f"{PP}/designs", params=params).json()}


class TestDesignLineJobFields:
    def test_fields_present(self, admin, st):
        ds = admin.get(f"{PP}/designs", params={"search": TAG}).json()
        assert len(ds) == 2
        for d in ds:
            assert d["line_job_id"] == "" and d["line_job_no"] == ""

    def test_for_line_initial(self, admin, st):
        ids = _ids(admin, for_line="true", search=TAG)
        assert ids == {d["id"] for d in st["d"].values()}

    def test_for_line_excludes_printed(self, admin, st):
        d2 = st["d"][f"TEST_D2_{TAG}"]
        r = admin.put(f"{PP}/designs/{d2['id']}", json={"printed_meters": 500})
        assert r.status_code == 200
        all_ids = _ids(admin, search=TAG)
        assert d2["id"] in all_ids
        assert d2["id"] not in _ids(admin, for_line="true", search=TAG)
        full = admin.get(f"{PP}/designs", params={"for_line": "true"}).json()
        assert all(d["status"] != "Printed" and not d["line_job_id"] for d in full)


class TestCreateFromDesign:
    def test_create_link_409_delete(self, admin, st):
        d1 = st["d"][f"TEST_D1_{TAG}"]
        body = {"design_no": d1["design_no"], "customer_name": d1["party"], "fabric_type": d1.get("quality", ""),
                "metres": d1["balance"], "start_date": iso(1), "due_date": iso(10), "route": st["route"], "design_id": d1["id"]}
        r = admin.post(f"{PPT}/jobs", json=body)
        assert r.status_code == 200, r.text
        job = r.json()
        st["jobs"].append(job["id"])
        assert job["design_id"] == d1["id"] and job["job_no"].startswith("PPT-")
        # design shows the link
        d = next(x for x in admin.get(f"{PP}/designs", params={"search": TAG}).json() if x["id"] == d1["id"])
        assert d["line_job_id"] == job["id"] and d["line_job_no"] == job["job_no"]
        assert d1["id"] not in _ids(admin, for_line="true", search=TAG)
        # duplicate
        r2 = admin.post(f"{PPT}/jobs", json=body)
        assert r2.status_code == 409 and "already" in r2.json()["detail"]
        # delete -> design back
        assert admin.delete(f"{PPT}/jobs/{job['id']}").status_code == 200
        st["jobs"].remove(job["id"])
        assert d1["id"] in _ids(admin, for_line="true", search=TAG)
        d = next(x for x in admin.get(f"{PP}/designs", params={"search": TAG}).json() if x["id"] == d1["id"])
        assert d["line_job_id"] == ""

    def test_unknown_design_404(self, admin, st):
        r = admin.post(f"{PPT}/jobs", json={"design_no": "TEST_X", "metres": 10, "start_date": iso(1),
                                            "route": st["route"], "design_id": "nope_" + TAG})
        assert r.status_code == 404

    def test_no_design_id_still_works(self, admin, st):
        r = admin.post(f"{PPT}/jobs", json={"design_no": f"TEST_plain_{TAG}", "metres": 10, "start_date": iso(1), "route": st["route"]})
        assert r.status_code == 200
        st["jobs"].append(r.json()["id"])
        assert r.json()["design_id"] == ""


class TestNonAdminSetup:
    def test_non_admin_blocked_from_setup_writes(self, admin, st):
        email = f"test_staff_{TAG}@example.com"
        r = admin.post(f"{BASE_URL}/api/users", json={"email": email, "password": "staff123", "name": f"TEST_Staff_{TAG}", "role": "sales"})
        assert r.status_code == 200, r.text
        st["user_id"] = r.json()["_id"]
        u = _login({"email": email, "password": "staff123"})
        assert u.post(f"{PPT}/machines", json={"name": f"TEST_m_{TAG}", "daily_capacity": 10}).status_code == 403
        assert u.post(f"{PPT}/holidays", json={"date": iso(30), "name": "TEST_h"}).status_code == 403
        assert u.put(f"{PP}/settings", json=admin.get(f"{PP}/settings").json()).status_code == 403
        # staff can still read & create line jobs from designs
        assert u.get(f"{PP}/designs", params={"for_line": "true", "search": TAG}).status_code == 200
