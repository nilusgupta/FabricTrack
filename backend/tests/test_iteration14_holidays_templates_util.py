# PPT Planner iteration 14: factory holidays (scheduler skip + replan), route templates CRUD, machine utilisation
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]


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
    s = {"machines": [], "jobs": [], "holidays": [], "templates": [], "user_id": None}
    yield s
    for h in s["holidays"]:
        admin.delete(f"{API}/holidays/{h}")
    for t in s["templates"]:
        admin.delete(f"{API}/templates/{t}")
    for j in s["jobs"]:
        admin.delete(f"{API}/jobs/{j}")
    for m in s["machines"]:
        admin.delete(f"{API}/machines/{m}")
    if s["user_id"]:
        admin.delete(f"{BASE_URL}/api/users/{s['user_id']}")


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
def user(admin, st):
    email = f"test_ppt14_{TAG}@example.com"
    r = admin.post(f"{BASE_URL}/api/users", json={"email": email, "password": "Test12345!", "name": "TEST_ppt14",
                                                  "role": "user", "department": ""})
    if r.status_code not in (200, 201):
        pytest.skip(f"cannot create user {r.status_code} {r.text}")
    st["user_id"] = r.json().get("_id") or r.json().get("id")
    return _login({"email": email, "password": "Test12345!"})


def _job(admin, st, route, metres, start):
    r = admin.post(f"{API}/jobs", json={"design_no": f"TEST_DSN_{TAG}", "metres": metres, "start_date": start, "route": route})
    assert r.status_code == 200, r.text
    st["jobs"].append(r.json()["id"])
    return r.json()


def _hol(admin, st, **body):
    r = admin.post(f"{API}/holidays", json=body)
    if r.status_code == 200:
        st["holidays"].append(r.json()["id"])
    return r


def _dates(job, seq=0):
    return [p["date"] for p in job["ops"][seq]["planned"]]


# ---------- holidays ----------
class TestHolidays:
    def test_end_before_start_400(self, admin, st):
        r = _hol(admin, st, date="2029-01-10", end_date="2029-01-05", name=f"TEST_bad_{TAG}", replan=False)
        assert r.status_code == 400

    def test_non_admin_forbidden(self, user, admin, st):
        r = user.post(f"{API}/holidays", json={"date": "2029-02-01", "name": f"TEST_x_{TAG}", "replan": False})
        assert r.status_code in (401, 403)
        assert user.get(f"{API}/holidays").status_code == 200

    def test_machine_holiday_replans_job(self, admin, st, machines):
        m1, m2 = machines
        j = _job(admin, st, [m1["id"]], 300, "2029-01-01")
        assert _dates(j) == ["2029-01-01", "2029-01-02", "2029-01-03"]
        jo = _job(admin, st, [m2["id"]], 200, "2029-01-01")
        r = _hol(admin, st, date="2029-01-02", name=f"TEST_maint_{TAG}", machine_ids=[m1["id"]], replan=True)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["end_date"] == "2029-01-02"
        assert j["job_no"] in body["replanned_jobs"]
        assert jo["job_no"] not in body["replanned_jobs"]
        g = admin.get(f"{API}/jobs/{j['id']}").json()
        assert _dates(g) == ["2029-01-01", "2029-01-03", "2029-01-04"]
        g2 = admin.get(f"{API}/jobs/{jo['id']}").json()
        assert _dates(g2) == ["2029-01-01", "2029-01-02"]

    def test_whole_factory_holiday_skipped_on_create(self, admin, st, machines):
        m2 = machines[1]
        r = _hol(admin, st, date="2029-01-08", end_date="2029-01-09", name=f"TEST_fest_{TAG}", machine_ids=[], replan=False)
        assert r.status_code == 200, r.text
        assert r.json()["replanned_jobs"] == []
        j = _job(admin, st, [m2["id"]], 150, "2029-01-08")
        assert _dates(j) == ["2029-01-10", "2029-01-11"]

    def test_replan_false_leaves_jobs(self, admin, st, machines):
        m1 = machines[0]
        j = _job(admin, st, [m1["id"]], 100, "2029-01-22")
        assert _dates(j) == ["2029-01-22"]
        r = _hol(admin, st, date="2029-01-22", name=f"TEST_norp_{TAG}", machine_ids=[m1["id"]], replan=False)
        assert r.status_code == 200
        assert admin.get(f"{API}/jobs/{j['id']}").json()["ops"][0]["planned"][0]["date"] == "2029-01-22"

    def test_board_holidays_map(self, admin, st, machines):
        r = admin.get(f"{API}/board", params={"start": "2029-01-01", "days": 14})
        assert r.status_code == 200
        h = r.json()["holidays"]
        assert h["2029-01-02"]["machine_ids"] == [machines[0]["id"]]
        assert h["2029-01-08"]["machine_ids"] == [] and h["2029-01-09"]["name"] == f"TEST_fest_{TAG}"
        assert "2029-01-05" not in h

    def test_overlapping_holidays_both_apply(self, admin, st, machines):
        """Whole-factory + machine-specific holiday on the same day: factory closure must still apply to all."""
        m1, m2 = machines
        r1 = _hol(admin, st, date="2029-03-05", name=f"TEST_ovA_{TAG}", machine_ids=[], replan=False)
        r2 = _hol(admin, st, date="2029-03-05", name=f"TEST_ovB_{TAG}", machine_ids=[m1["id"]], replan=False)
        assert r1.status_code == 200 and r2.status_code == 200
        j = _job(admin, st, [m2["id"]], 100, "2029-03-05")
        assert _dates(j) == ["2029-03-06"], f"m2 scheduled on factory holiday: {_dates(j)}"

    def test_delete_holiday(self, admin, st):
        r = _hol(admin, st, date="2029-05-01", name=f"TEST_del_{TAG}", replan=False)
        hid = r.json()["id"]
        assert admin.delete(f"{API}/holidays/{hid}").status_code == 200
        ids = [h["id"] for h in admin.get(f"{API}/holidays").json()]
        assert hid not in ids


# ---------- utilisation ----------
class TestUtilisation:
    def test_week_snap_and_capacity(self, admin, st, machines):
        m1 = machines[0]
        r = admin.get(f"{API}/utilisation", params={"start": "2029-01-03", "weeks": 2})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["weeks"] == ["2029-01-01", "2029-01-08"]
        row = next(x for x in d["machines"] if x["id"] == m1["id"])
        w0, w1 = row["weeks"]
        assert w0["capacity"] == 600 and w0["load"] == 300 and w0["idle"] == 300 and w0["pct"] == 50
        assert w1["capacity"] == 500 and w1["load"] == 0
        assert row["avg_pct"] == round(300 / 1100 * 100)

    def test_bottleneck(self, admin, st, machines):
        m2 = machines[1]
        _job(admin, st, [m2["id"]], 700, "2029-04-02")
        d = admin.get(f"{API}/utilisation", params={"start": "2029-04-04", "weeks": 1}).json()
        row = next(x for x in d["machines"] if x["id"] == m2["id"])
        assert row["weeks"][0]["pct"] == 100 and row["avg_pct"] == 100
        assert d["bottleneck_id"] == m2["id"]

    def test_weeks_bounds(self, admin):
        assert admin.get(f"{API}/utilisation", params={"start": "2029-01-01", "weeks": 27}).status_code == 422
        assert admin.get(f"{API}/utilisation", params={"start": "bad", "weeks": 2}).status_code == 400


# ---------- templates ----------
class TestTemplates:
    def test_crud_and_validation(self, admin, user, st, machines):
        m1, m2 = machines
        body = {"name": f"TEST_tpl_{TAG}", "fabric_type": "TESTcotton", "quality": "60s", "route": [m1["id"], m2["id"]]}
        assert user.post(f"{API}/templates", json=body).status_code in (401, 403)
        r = admin.post(f"{API}/templates", json=body)
        assert r.status_code == 200, r.text
        t = r.json()
        st["templates"].append(t["id"])
        assert t["route"] == [m1["id"], m2["id"]] and "_id" not in t
        assert any(x["id"] == t["id"] for x in admin.get(f"{API}/templates").json())
        assert admin.post(f"{API}/templates", json={**body, "name": f"TEST_e_{TAG}", "route": []}).status_code == 422
        assert user.put(f"{API}/templates/{t['id']}", json={**body, "route": [m2["id"]]}).status_code in (401, 403)
        u = admin.put(f"{API}/templates/{t['id']}", json={**body, "route": [m2["id"]], "quality": "40s"})
        assert u.status_code == 200 and u.json()["route"] == [m2["id"]] and u.json()["quality"] == "40s"
        assert admin.put(f"{API}/templates/nonexistent", json={**body, "name": f"TEST_zz_{TAG}"}).status_code == 404
        # A fabric can have several named routes; names are unique.
        r2 = admin.post(f"{API}/templates", json={**body, "name": f"TEST_tpl2_{TAG}"})
        assert r2.status_code == 200
        st["templates"].append(r2.json()["id"])
        ids = [x["id"] for x in admin.get(f"{API}/templates").json()]
        assert r2.json()["id"] in ids and t["id"] in ids
        assert admin.post(f"{API}/templates", json={**body, "name": f"test_tpl2_{TAG}"}).status_code == 400
        assert admin.delete(f"{API}/templates/{t['id']}").status_code == 200
        t = r2.json()
        assert user.delete(f"{API}/templates/{t['id']}").status_code in (401, 403)
        assert admin.delete(f"{API}/templates/{t['id']}").status_code == 200
        assert all(x["id"] != t["id"] for x in admin.get(f"{API}/templates").json())
