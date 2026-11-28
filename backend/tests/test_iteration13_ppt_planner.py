# PPT Planner (Production Planning & Tracking) regression tests: machines, jobs, scheduling, board, daily, export
import io
import os
import uuid
from datetime import date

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
def state(admin):
    st = {"machines": [], "jobs": [], "user_id": None}
    yield st
    for j in st["jobs"]:
        admin.delete(f"{API}/jobs/{j}")
    for m in st["machines"]:
        admin.delete(f"{API}/machines/{m}")
    if st["user_id"]:
        admin.delete(f"{BASE_URL}/api/users/{st['user_id']}")


def _mk_machine(admin, state, name, cap, process="TESTPROC", off=None):
    body = {"name": f"TEST_{name}_{TAG}", "process": process, "daily_capacity": cap, "order": 99}
    if off is not None:
        body["off_days"] = off
    r = admin.post(f"{API}/machines", json=body)
    assert r.status_code == 200, r.text
    m = r.json()
    state["machines"].append(m["id"])
    return m


def _mk_job(admin, state, route, metres, start, **kw):
    body = {"design_no": f"TEST_DSN_{TAG}", "metres": metres, "start_date": start, "route": route, **kw}
    r = admin.post(f"{API}/jobs", json=body)
    assert r.status_code == 200, r.text
    j = r.json()
    state["jobs"].append(j["id"])
    return j


# ---------- Machines ----------
class TestMachines:
    def test_unauth_401(self):
        assert requests.get(f"{API}/machines").status_code == 401

    def test_list_seeded(self, admin):
        r = admin.get(f"{API}/machines")
        assert r.status_code == 200
        names = [m["name"] for m in r.json()]
        # sample Kornit machines were intentionally replaced by seeded line stages (iteration 16)
        assert any("printer" in n.lower() for n in names)
        assert all("_id" not in m for m in r.json())

    def test_create_update_dup(self, admin, state):
        m = _mk_machine(admin, state, "A", 500)
        assert m["off_days"] == [6] and m["daily_capacity"] == 500
        st["A"] = m
        r = admin.post(f"{API}/machines", json={"name": m["name"], "daily_capacity": 10})
        assert r.status_code == 400
        r = admin.put(f"{API}/machines/{m['id']}", json={"name": m["name"], "process": "TESTPROC", "daily_capacity": 500, "off_days": [6], "order": 98})
        assert r.status_code == 200 and r.json()["order"] == 98
        assert admin.put(f"{API}/machines/nonexist", json={"name": "x", "daily_capacity": 1}).status_code == 404
        assert admin.post(f"{API}/machines", json={"name": "TEST_zero", "daily_capacity": 0}).status_code in (400, 422)
        st["B"] = _mk_machine(admin, state, "B", 1000)

    def test_non_admin_forbidden(self, admin, state):
        email = f"test_ppt_{TAG}@example.com"
        r = admin.post(f"{BASE_URL}/api/users", json={"email": email, "password": "Test12345!", "name": "TEST_ppt", "role": "user", "department": ""})
        if r.status_code != 200:
            pytest.skip(f"cannot create user: {r.text}")
        state["user_id"] = r.json()["_id"]
        u = _login({"email": email, "password": "Test12345!"})
        assert u.get(f"{API}/machines").status_code == 200
        assert u.post(f"{API}/machines", json={"name": "TEST_x", "daily_capacity": 5}).status_code == 403
        assert u.delete(f"{API}/machines/{st['A']['id']}").status_code == 403


st = {}


# ---------- Scheduling ----------
class TestScheduling:
    def test_create_job_split_and_offday(self, admin, state):
        A, B = st["A"], st["B"]
        j = _mk_job(admin, state, [A["id"], B["id"]], 1200, "2027-03-04", due_date="2027-03-20", customer_name="TEST_Cust")
        assert j["job_no"].startswith("PPT-")
        a, b = j["ops"]
        assert a["planned"] == [{"date": "2027-03-04", "metres": 500}, {"date": "2027-03-05", "metres": 500}, {"date": "2027-03-06", "metres": 200}]
        # next op starts day after (Sun 3/7 off) -> Mon 3/8
        assert b["planned"] == [{"date": "2027-03-08", "metres": 1000}, {"date": "2027-03-09", "metres": 200}]
        assert j["projected_end"] == "2027-03-09" and j["status"] == "planned" and j["is_late"] is False
        st["J1"] = j

    def test_shared_capacity(self, admin, state):
        j = _mk_job(admin, state, [st["A"]["id"]], 600, "2027-03-04")
        assert j["ops"][0]["planned"] == [{"date": "2027-03-06", "metres": 300}, {"date": "2027-03-08", "metres": 300}]
        st["J2"] = j

    def test_list_filters_search(self, admin):
        r = admin.get(f"{API}/jobs", params={"search": f"TEST_DSN_{TAG}"})
        assert r.status_code == 200 and len(r.json()) >= 2
        r = admin.get(f"{API}/jobs", params={"status": "planned", "search": TAG})
        assert all(x["status"] == "planned" for x in r.json())
        assert admin.get(f"{API}/jobs/{st['J1']['id']}").json()["ops_done"] == 0

    def test_search_special_chars_no_500(self, admin):
        r = admin.get(f"{API}/jobs", params={"search": "("})
        assert r.status_code != 500, "unescaped regex -> 500"

    def test_op_update_and_done_cannot_move(self, admin):
        j = st["J1"]
        op = j["ops"][0]
        r = admin.put(f"{API}/jobs/{j['id']}/ops/{op['id']}", json={"status": "in_progress", "actual_metres": 300, "remarks": "TEST r"})
        assert r.status_code == 200 and r.json()["status"] == "in_progress"
        assert admin.put(f"{API}/jobs/{j['id']}/ops/{op['id']}", json={"status": "bogus"}).status_code == 400
        r = admin.put(f"{API}/jobs/{j['id']}/ops/{op['id']}", json={"status": "done", "actual_metres": 1200})
        assert r.json()["ops_done"] == 1
        r = admin.put(f"{API}/jobs/{j['id']}/ops/{op['id']}/move", json={"date": "2027-03-10"})
        assert r.status_code == 400

    def test_load_includes_jobs_with_done_ops(self, admin, state):
        # J1 op A done; J1 op B still holds 1000 m on B Mon 3/8. A new job on B must not overbook.
        j = _mk_job(admin, state, [st["B"]["id"]], 500, "2027-03-08")
        assert j["ops"][0]["planned"][0]["date"] != "2027-03-08", \
            f"overbooked: {j['ops'][0]['planned']} (_loads ignores jobs having any done op)"

    def test_move_cascade(self, admin):
        j = st["J2"]
        op = j["ops"][0]
        r = admin.put(f"{API}/jobs/{j['id']}/ops/{op['id']}/move", json={"date": "2027-03-15", "machine_id": st["A"]["id"], "cascade": True})
        assert r.status_code == 200
        assert r.json()["ops"][0]["planned"] == [{"date": "2027-03-15", "metres": 500}, {"date": "2027-03-16", "metres": 100}]
        g = admin.get(f"{API}/jobs/{j['id']}").json()
        assert g["projected_end"] == "2027-03-16"
        assert admin.put(f"{API}/jobs/{j['id']}/ops/{op['id']}/move", json={"date": "2027-03-15", "machine_id": "nope"}).status_code == 400

    def test_complete_job(self, admin):
        j = st["J1"]
        r = admin.put(f"{API}/jobs/{j['id']}/ops/{j['ops'][1]['id']}", json={"status": "done"})
        assert r.json()["status"] == "completed"
        r = admin.get(f"{API}/jobs", params={"status": "completed", "search": TAG})
        assert any(x["id"] == j["id"] for x in r.json())

    def test_reschedule_from_today_and_late(self, admin, state):
        today = date.today().isoformat()
        j = _mk_job(admin, state, [st["A"]["id"]], 2000, "2026-01-05", due_date="2026-01-06")
        r = admin.post(f"{API}/jobs/{j['id']}/reschedule")
        assert r.status_code == 200
        d = r.json()
        assert min(p["date"] for p in d["ops"][0]["planned"]) >= today
        assert d["is_late"] is True
        r = admin.get(f"{API}/jobs", params={"status": "late", "search": TAG})
        assert any(x["id"] == j["id"] for x in r.json())
        r = admin.put(f"{API}/jobs/{j['id']}/ops/{j['ops'][0]['id']}", json={"status": "on_hold"})
        assert r.json()["status"] == "on_hold"

    def test_delete_machine_blocked(self, admin):
        r = admin.delete(f"{API}/machines/{st['A']['id']}")
        assert r.status_code == 400


# ---------- Board / Daily / Export ----------
class TestBoardDaily:
    def test_board(self, admin):
        r = admin.get(f"{API}/board", params={"start": "2027-03-14", "days": 7})
        assert r.status_code == 200
        d = r.json()
        assert len(d["days"]) == 7 and d["days"][0] == "2027-03-14"
        c = d["cells"].get(f"{st['A']['id']}|2027-03-15")
        assert c and c["load"] >= 500 and any(i["job_id"] == st["J2"]["id"] for i in c["items"])
        assert admin.get(f"{API}/board", params={"start": "bad"}).status_code == 400
        assert admin.get(f"{API}/board", params={"start": "2027-03-14", "days": 100}).status_code == 422

    def test_daily_and_export(self, admin):
        r = admin.get(f"{API}/daily", params={"day": "2027-03-15"})
        assert r.status_code == 200
        blk = next(m for m in r.json() if m["id"] == st["A"]["id"])
        assert blk["load"] >= 500 and blk["items"]
        r = admin.get(f"{API}/daily/export", params={"day": "2027-03-15"})
        assert r.status_code == 200 and "spreadsheetml" in r.headers["content-type"]
        from openpyxl import load_workbook
        wb = load_workbook(io.BytesIO(r.content))
        vals = [c for row in wb.active.iter_rows(values_only=True) for c in row if c]
        assert any(st["J2"]["job_no"] == v for v in vals)
