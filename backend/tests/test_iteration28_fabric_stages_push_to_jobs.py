# Fabric line stages edits pushed to existing PPT line jobs (jobs_updated, keep started stages, forward re-plan from today)
import os
import uuid
from datetime import date, timedelta

import pytest
pytestmark = pytest.mark.skip(reason="Retired: routes are named presets; edits apply to new jobs only (iteration 37)")
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
TAG = uuid.uuid4().hex[:5].upper()
FAB = f"TEST_FAB_{TAG}"
OTHER = f"TEST_OTHER_{TAG}"
SING, PRE, PRN, STM, WSH, STN = ("599afad2199127c1", "099d26588185438d", "8d64690a162aeff9",
                                 "6fcae6b2b5b114ea", "3938baed9f391776", "1e2f33d1a7c6ea2a")
TODAY = date.today()


@pytest.fixture(scope="module")
def s():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def st(s):
    st = {"jobs": [], "tpls": [], "machines": []}
    yield st
    for t in st["tpls"]:
        s.delete(f"{API}/templates/{t}")
    for j in st["jobs"]:
        s.delete(f"{API}/jobs/{j}")
    for m in st["machines"]:
        s.delete(f"{API}/machines/{m}")


def _job(s, st, fabric, route, start=None, metres=500):
    r = s.post(f"{API}/jobs", json={"design_no": f"TEST_D_{TAG}", "fabric_type": fabric, "metres": metres,
                                    "start_date": (start or TODAY).isoformat(), "route": route})
    assert r.status_code == 200, r.text
    st["jobs"].append(r.json()["id"])
    return r.json()


def _get(s, jid):
    r = s.get(f"{API}/jobs/{jid}")
    assert r.status_code == 200
    return r.json()


class TestPushStages:
    def test_setup_and_create_template(self, s, st):
        a = _job(s, st, FAB, [SING, PRE, PRN])
        b = _job(s, st, FAB.lower() + " ", [SING, PRE, PRN])  # case-insensitive / whitespace
        c = _job(s, st, OTHER, [SING, PRE, PRN])
        d = _job(s, st, FAB, [SING])
        # A: first stage done; D: fully done
        r = s.put(f"{API}/jobs/{a['id']}/ops/{a['ops'][0]['id']}", json={"status": "done"})
        assert r.status_code == 200
        r = s.put(f"{API}/jobs/{d['id']}/ops/{d['ops'][0]['id']}", json={"status": "done"})
        assert r.json()["status"] == "completed"
        st.update(a=a, b=b, c=c, d=d)
        r = s.post(f"{API}/templates", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRE, PRN, STM]})
        assert r.status_code == 200, r.text
        st["tpls"].append(r.json()["id"])
        st["tpl"] = r.json()["id"]
        assert r.json()["jobs_updated"] == 2

    def test_started_job_keeps_done_stage(self, s, st):
        a = _get(s, st["a"]["id"])
        assert [o["machine_id"] for o in a["ops"]] == [SING, PRE, PRN, STM]
        assert a["ops"][0]["id"] == st["a"]["ops"][0]["id"] and a["ops"][0]["status"] == "done"
        assert [o["seq"] for o in a["ops"]] == [0, 1, 2, 3]
        for o in a["ops"][1:]:
            assert o["status"] == "planned" and o["planned"]
            assert min(p["date"] for p in o["planned"]) >= TODAY.isoformat()
        assert a.get("plan_mode", "") == ""

    def test_case_insensitive_job_updated(self, s, st):
        b = _get(s, st["b"]["id"])
        assert [o["machine_id"] for o in b["ops"]] == [SING, PRE, PRN, STM]

    def test_other_and_completed_unchanged(self, s, st):
        c = _get(s, st["c"]["id"])
        assert [o["id"] for o in c["ops"]] == [o["id"] for o in st["c"]["ops"]]
        d = _get(s, st["d"]["id"])
        assert [o["machine_id"] for o in d["ops"]] == [SING] and d["status"] == "completed"

    def test_same_stages_again_zero(self, s, st):
        r = s.put(f"{API}/templates/{st['tpl']}", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRE, PRN, STM]})
        assert r.status_code == 200 and r.json()["jobs_updated"] == 0

    def test_put_new_route_drops_done_machine(self, s, st):
        r = s.put(f"{API}/templates/{st['tpl']}", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRN, WSH, STN]})
        assert r.status_code == 200 and r.json()["jobs_updated"] == 2
        a = _get(s, st["a"]["id"])
        assert [o["machine_id"] for o in a["ops"]] == [SING, PRN, WSH, STN]
        assert a["ops"][0]["status"] == "done"
        b = _get(s, st["b"]["id"])
        assert [o["machine_id"] for o in b["ops"]] == [SING, PRN, WSH, STN]

    def test_in_progress_stage_kept(self, s, st):
        a = _get(s, st["a"]["id"])
        r = s.put(f"{API}/jobs/{a['id']}/ops/{a['ops'][1]['id']}", json={"status": "in_progress"})
        assert r.status_code == 200
        r = s.put(f"{API}/templates/{st['tpl']}", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRN, STM, WSH]})
        assert r.json()["jobs_updated"] == 2
        a2 = _get(s, a["id"])
        assert [o["machine_id"] for o in a2["ops"]] == [SING, PRN, STM, WSH]
        assert a2["ops"][1]["id"] == a["ops"][1]["id"] and a2["ops"][1]["status"] == "in_progress"

    def test_future_start_date_respected(self, s, st):
        # Job planned to start in 30 days should not be pulled earlier than its start date
        start = TODAY + timedelta(days=30)
        f = _job(s, st, FAB, [SING, PRN, STM, WSH], start=start)
        r = s.put(f"{API}/templates/{st['tpl']}", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRN, STM, STN]})
        assert r.status_code == 200
        f2 = _get(s, f["id"])
        assert [o["machine_id"] for o in f2["ops"]] == [SING, PRN, STM, STN]
        first = min(p["date"] for p in f2["ops"][0]["planned"])
        assert first >= start.isoformat(), f"re-planned to {first} before start_date {start}"


class TestSelfLoad:
    def test_own_old_stage_load_not_blocking(self, s, st):
        # Old (removed) stages of the same job must not occupy capacity when re-planning
        r = s.post(f"{API}/machines", json={"name": f"TEST_M_{TAG}", "process": f"TEST_P_{TAG}", "daily_capacity": 100, "off_days": []})
        assert r.status_code == 200, r.text
        mid = r.json()["id"]
        st["machines"].append(mid)
        fab = f"TEST_SL_{TAG}"
        j = _job(s, st, fab, [mid], metres=100)
        d0 = j["ops"][0]["planned"][0]["date"]
        r = s.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": [mid, STM]})
        st["tpls"].append(r.json()["id"])
        assert r.json()["jobs_updated"] == 1
        j2 = _get(s, j["id"])
        assert j2["ops"][0]["planned"][0]["date"] == d0, f"first stage pushed from {d0} to {j2['ops'][0]['planned'][0]['date']} by its own old load"
