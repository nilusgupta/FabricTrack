# Iteration 31: user whatsapp, machine responsible_users, op done_date + re-plan, GET /ppt/reports/line-stages
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
TAG = uuid.uuid4().hex[:5].upper()
SING, PRE, STM = "599afad2199127c1", "099d26588185438d", "6fcae6b2b5b114ea"
TODAY = date.today()
ISO = lambda d: d.isoformat()
MACHINE_FIELDS = ["name", "process", "daily_capacity", "off_days", "order", "is_active", "role", "share",
                  "speed_m_min", "ends", "lead_time_days", "responsible_users"]


@pytest.fixture(scope="module")
def s():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def st(s):
    st = {"jobs": [], "users": []}
    yield st
    for j in st["jobs"]:
        s.delete(f"{API}/jobs/{j}")
    for u in st["users"]:
        s.delete(f"{BASE_URL}/api/users/{u}")


def _job(s, st, start, route=(SING, PRE, STM), metres=100):
    r = s.post(f"{API}/jobs", json={"design_no": f"TEST_LS_{TAG}", "metres": metres, "start_date": ISO(start), "route": list(route)})
    assert r.status_code == 200, r.text
    st["jobs"].append(r.json()["id"])
    return r.json()


def _op(s, job, idx, **body):
    return s.put(f"{API}/jobs/{job['id']}/ops/{job['ops'][idx]['id']}", json=body)


def _get(s, jid):
    r = s.get(f"{API}/jobs/{jid}")
    assert r.status_code == 200
    return r.json()


def _first(op):
    return min(p["date"] for p in op["planned"])


# ---------- users whatsapp ----------
class TestUserWhatsApp:
    def test_create_update_whatsapp(self, s, st):
        r = s.post(f"{BASE_URL}/api/users", json={"email": f"test_ls_{TAG.lower()}@example.com", "password": "Passw0rd!",
                                                  "name": f"TEST_LS_{TAG}", "role": "sales", "department": "Sales", "whatsapp": " 9123456789 "})
        assert r.status_code == 200, r.text
        uid = r.json()["_id"]
        st["users"].append(uid)
        st["uid"] = uid
        assert r.json()["whatsapp"] == "9123456789"
        u = next(x for x in s.get(f"{BASE_URL}/api/users").json() if x["_id"] == uid)
        assert u["whatsapp"] == "9123456789"
        r = s.put(f"{BASE_URL}/api/users/{uid}", json={"whatsapp": "9000000001"})
        assert r.status_code == 200 and r.json()["whatsapp"] == "9000000001"
        u = next(x for x in s.get(f"{BASE_URL}/api/users").json() if x["_id"] == uid)
        assert u["whatsapp"] == "9000000001"


# ---------- machine responsible users ----------
class TestResponsible:
    def test_put_responsible_users_and_restore(self, s, st):
        orig = next(m for m in s.get(f"{API}/machines").json() if m["id"] == SING)
        body = {k: orig[k] for k in MACHINE_FIELDS if k in orig}
        uid = st.get("uid")
        try:
            r = s.put(f"{API}/machines/{SING}", json={**body, "responsible_users": list(orig.get("responsible_users", [])) + [uid]})
            assert r.status_code == 200, r.text
            assert uid in r.json()["responsible_users"]
            m = next(m for m in s.get(f"{API}/machines").json() if m["id"] == SING)
            assert uid in m["responsible_users"]
            assert m["daily_capacity"] == orig["daily_capacity"]
            rep = s.get(f"{API}/reports/line-stages").json()
            row = next(x for x in rep["machines"] if x["machine_id"] == SING)
            assert uid in row["responsible_users"]
        finally:
            r = s.put(f"{API}/machines/{SING}", json=body)
            assert r.status_code == 200
        m = next(m for m in s.get(f"{API}/machines").json() if m["id"] == SING)
        assert m["responsible_users"] == orig.get("responsible_users", [])


# ---------- done date + re-plan ----------
class TestDoneDate:
    def test_done_yesterday_replans_next(self, s, st):
        j = _job(s, st, TODAY)
        y = TODAY - timedelta(days=1)
        r = _op(s, j, 0, status="done", done_date=ISO(y))
        assert r.status_code == 200, r.text
        g = _get(s, j["id"])
        o0, o1, o2 = g["ops"]
        assert o0["done_date"] == ISO(y) and o0["planned"][0]["date"] == ISO(y) and len(o0["planned"]) == 1
        assert g["start_date"] == ISO(y)          # done before start -> start moves earlier
        assert _first(o1) == ISO(TODAY)           # y + lead(1) = today
        assert _first(o2) >= _first(o1)
        st["j_y"] = g

    def test_done_long_ago_not_before_today(self, s, st):
        j = _job(s, st, TODAY)
        r = _op(s, j, 0, status="done", done_date=ISO(TODAY - timedelta(days=6)))
        assert r.status_code == 200, r.text
        g = _get(s, j["id"])
        assert _first(g["ops"][1]) >= ISO(TODAY)

    def test_done_today_pulls_future_job_forward(self, s, st):
        start = TODAY + timedelta(days=8)
        j = _job(s, st, start)
        assert _first(j["ops"][1]) > ISO(TODAY + timedelta(days=8))
        r = _op(s, j, 0, status="done")            # default today
        assert r.status_code == 200, r.text
        g = _get(s, j["id"])
        assert g["ops"][0]["done_date"] == ISO(TODAY)
        assert g["start_date"] == ISO(TODAY)
        assert _first(g["ops"][1]) == ISO(TODAY + timedelta(days=1))
        assert _first(g["ops"][2]) >= _first(g["ops"][1])

    def test_future_done_date_400_not_persisted(self, s, st):
        j = _job(s, st, TODAY)
        r = _op(s, j, 0, status="done", done_date=ISO(TODAY + timedelta(days=1)))
        assert r.status_code == 400
        assert "future" in r.json()["detail"].lower()
        g = _get(s, j["id"])
        assert g["ops"][0]["status"] == "planned" and not g["ops"][0].get("done_date")

    def test_invalid_done_date_400(self, s, st):
        j = _job(s, st, TODAY)
        r = _op(s, j, 0, status="done", done_date="not-a-date")
        assert r.status_code == 400

    def test_change_done_date_on_done_stage_and_undo(self, s, st):
        j = _job(s, st, TODAY)
        assert _op(s, j, 0, status="done", done_date=ISO(TODAY)).status_code == 200
        r = _op(s, j, 0, status="done", done_date=ISO(TODAY - timedelta(days=2)))
        assert r.status_code == 200
        g = _get(s, j["id"])
        assert g["ops"][0]["done_date"] == ISO(TODAY - timedelta(days=2))
        assert g["ops"][0]["planned"][0]["date"] == ISO(TODAY - timedelta(days=2))
        r = _op(s, j, 0, status="planned")
        assert r.status_code == 200
        assert "done_date" not in _get(s, j["id"])["ops"][0]

    def test_middle_stage_done(self, s, st):
        j = _job(s, st, TODAY)
        assert _op(s, j, 0, status="done", done_date=ISO(TODAY - timedelta(days=2))).status_code == 200
        j = _get(s, j["id"])
        assert _op(s, j, 1, status="done", done_date=ISO(TODAY - timedelta(days=1))).status_code == 200
        g = _get(s, j["id"])
        assert g["ops"][1]["done_date"] == ISO(TODAY - timedelta(days=1))
        assert _first(g["ops"][2]) == ISO(TODAY)


# ---------- report ----------
class TestReport:
    def test_shape_and_all_machines(self, s):
        r = s.get(f"{API}/reports/line-stages", params={"day": ISO(TODAY)})
        assert r.status_code == 200
        d = r.json()
        assert d["date"] == ISO(TODAY)
        ids = {m["id"] for m in s.get(f"{API}/machines").json()}
        assert {m["machine_id"] for m in d["machines"]} == ids
        for m in d["machines"]:
            for k in ("machine_name", "responsible_users", "late", "today", "upcoming", "done"):
                assert k in m

    def test_job_classified(self, s, st):
        g = st.get("j_y")
        if not g:
            pytest.skip("depends on done-yesterday test")
        y = ISO(TODAY - timedelta(days=1))
        d = s.get(f"{API}/reports/line-stages", params={"day": y}).json()
        row = next(m for m in d["machines"] if m["machine_id"] == SING)
        assert any(i["job_id"] == g["id"] and i["done_date"] == y for i in row["done"])
        d = s.get(f"{API}/reports/line-stages", params={"day": ISO(TODAY)}).json()
        sing = next(m for m in d["machines"] if m["machine_id"] == SING)
        assert not any(i["job_id"] == g["id"] for k in ("late", "today", "upcoming", "done") for i in sing[k])
        pre = next(m for m in d["machines"] if m["machine_id"] == PRE)
        assert any(i["job_id"] == g["id"] for i in pre["today"])
        # 2 days later: PRE stage (planned today) should be late
        d = s.get(f"{API}/reports/line-stages", params={"day": ISO(TODAY + timedelta(days=2))}).json()
        pre = next(m for m in d["machines"] if m["machine_id"] == PRE)
        assert any(i["job_id"] == g["id"] for i in pre["late"])

    def test_upcoming(self, s, st):
        j = _job(s, st, TODAY + timedelta(days=2))
        d = s.get(f"{API}/reports/line-stages", params={"day": ISO(TODAY)}).json()
        sing = next(m for m in d["machines"] if m["machine_id"] == SING)
        assert any(i["job_id"] == j["id"] for i in sing["upcoming"])

    def test_completed_job_done_today_listed(self, s, st):
        j = _job(s, st, TODAY, route=(SING,))
        assert _op(s, j, 0, status="done").status_code == 200
        assert _get(s, j["id"])["status"] == "completed"
        d = s.get(f"{API}/reports/line-stages").json()
        sing = next(m for m in d["machines"] if m["machine_id"] == SING)
        assert any(i["job_id"] == j["id"] for i in sing["done"])

    def test_invalid_day_and_unauth(self, s):
        assert s.get(f"{API}/reports/line-stages", params={"day": "xx"}).status_code == 400
        assert requests.get(f"{API}/reports/line-stages").status_code == 401
