# Retest of iteration 28 fixes: admin-only template writes, substring fabric matching, exact-template guard, nothing-left-to-plan guard, future start date
import os
import uuid
from datetime import date, timedelta

import pytest
pytestmark = pytest.mark.skip(reason="Retired: routes are named presets; edits apply to new jobs only (iteration 37)")
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
TAG = uuid.uuid4().hex[:5].upper()
COT = f"TEST_COT_{TAG}"
DRILL = f"{COT} Drill"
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
    st = {"jobs": [], "tpls": [], "users": []}
    yield st
    for t in st["tpls"]:
        s.delete(f"{API}/templates/{t}")
    for j in st["jobs"]:
        s.delete(f"{API}/jobs/{j}")
    for u in st["users"]:
        s.delete(f"{BASE_URL}/api/users/{u}")


def _job(s, st, fabric, route, start=None, metres=300):
    r = s.post(f"{API}/jobs", json={"design_no": f"TEST_D_{TAG}", "fabric_type": fabric, "metres": metres,
                                    "start_date": (start or TODAY).isoformat(), "route": route})
    assert r.status_code == 200, r.text
    st["jobs"].append(r.json()["id"])
    return r.json()


def _get(s, jid):
    r = s.get(f"{API}/jobs/{jid}")
    assert r.status_code == 200
    return r.json()


# Fix 3: template create/update admin-only
class TestAdminOnly:
    def test_non_admin_403(self, s, st):
        email = f"test_planner_{TAG.lower()}@example.com"
        r = s.post(f"{BASE_URL}/api/users", json={"email": email, "password": "Test1234!", "name": f"TEST_User_{TAG}",
                                                 "role": "user", "department": ""})
        assert r.status_code == 200, r.text
        st["users"].append(r.json()["_id"])
        u = requests.Session()
        lr = u.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": "Test1234!"})
        assert lr.status_code == 200, lr.text
        r = u.post(f"{API}/templates", json={"name": f"TEST_NA_{TAG}", "fabric_type": f"TEST_NA_{TAG}", "route": [SING]})
        assert r.status_code == 403, r.text
        # create one as admin and try PUT as non-admin
        r = s.post(f"{API}/templates", json={"name": f"TEST_NA_{TAG}", "fabric_type": f"TEST_NA_{TAG}", "route": [SING]})
        assert r.status_code == 200
        st["tpls"].append(r.json()["id"])
        r = u.put(f"{API}/templates/{r.json()['id']}", json={"name": f"TEST_NA_{TAG}", "fabric_type": f"TEST_NA_{TAG}", "route": [SING, STM]})
        assert r.status_code == 403
        assert u.get(f"{API}/templates").status_code == 200


# Fix 4: substring fabric matching vs exact template; Fix 5: nothing left to plan
class TestFabricMatch:
    def test_substring_job_updated(self, s, st):
        drill = _job(s, st, DRILL, [SING, PRE, PRN])
        st["drill"] = drill
        r = s.post(f"{API}/templates", json={"name": COT, "fabric_type": COT, "route": [SING, PRE, PRN]})
        assert r.status_code == 200, r.text
        st["tpls"].append(r.json()["id"])
        st["cot"] = r.json()["id"]
        assert r.json()["jobs_updated"] == 0
        r = s.put(f"{API}/templates/{st['cot']}", json={"name": COT, "fabric_type": COT, "route": [SING, PRN, STM]})
        assert r.status_code == 200 and r.json()["jobs_updated"] == 1, r.text
        assert [o["machine_id"] for o in _get(s, drill["id"])["ops"]] == [SING, PRN, STM]

    def test_exact_template_not_touched(self, s, st):
        r = s.post(f"{API}/templates", json={"name": DRILL, "fabric_type": DRILL, "route": [SING, PRN, WSH]})
        assert r.status_code == 200, r.text
        st["tpls"].append(r.json()["id"])
        assert r.json()["jobs_updated"] == 1
        assert [o["machine_id"] for o in _get(s, st["drill"]["id"])["ops"]] == [SING, PRN, WSH]
        r = s.put(f"{API}/templates/{st['cot']}", json={"name": COT, "fabric_type": COT, "route": [SING, STN]})
        assert r.status_code == 200 and r.json()["jobs_updated"] == 0, r.text
        assert [o["machine_id"] for o in _get(s, st["drill"]["id"])["ops"]] == [SING, PRN, WSH]

    def test_nothing_left_to_plan_unchanged(self, s, st):
        fab = f"TEST_NL_{TAG}"
        j = _job(s, st, fab, [SING, PRE])
        r = s.put(f"{API}/jobs/{j['id']}/ops/{j['ops'][0]['id']}", json={"status": "done"})
        assert r.status_code == 200
        before = _get(s, j["id"])
        r = s.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": [SING]})
        assert r.status_code == 200
        st["tpls"].append(r.json()["id"])
        assert r.json()["jobs_updated"] == 0
        after = _get(s, j["id"])
        assert after["status"] == before["status"] and after["status"] != "completed"
        assert [o["id"] for o in after["ops"]] == [o["id"] for o in before["ops"]]


# Fix 1: future start date kept, past start re-planned from today, after done stage uses its end+lead
class TestStartDates:
    def test_future_start_kept_on_first_stage(self, s, st):
        fab = f"TEST_FS_{TAG}"
        start = TODAY + timedelta(days=20)
        j = _job(s, st, fab, [SING, PRE], start=start)
        r = s.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": [SING, PRN, STM]})
        assert r.status_code == 200
        st["tpls"].append(r.json()["id"])
        assert r.json()["jobs_updated"] == 1
        j2 = _get(s, j["id"])
        for o in j2["ops"]:
            assert min(p["date"] for p in o["planned"]) >= start.isoformat()
        # stage order respected
        ends = [max(p["date"] for p in o["planned"]) for o in j2["ops"]]
        starts = [min(p["date"] for p in o["planned"]) for o in j2["ops"]]
        for i in range(1, len(starts)):
            assert starts[i] > ends[i - 1] or starts[i] >= ends[i - 1]

    def test_past_start_replanned_from_today(self, s, st):
        fab = f"TEST_PS_{TAG}"
        j = _job(s, st, fab, [SING, PRE], start=TODAY - timedelta(days=10))
        r = s.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": [PRN, STM]})
        assert r.status_code == 200
        st["tpls"].append(r.json()["id"])
        assert r.json()["jobs_updated"] == 1
        j2 = _get(s, j["id"])
        assert min(p["date"] for p in j2["ops"][0]["planned"]) >= TODAY.isoformat()
