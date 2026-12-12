# Iteration 30: template POST/PUT return jobs_report {updated, already_same, completed, own_stages, nothing_left} + jobs_updated
import os
import uuid
from datetime import date

import pytest
pytestmark = pytest.mark.skip(reason="Retired: routes are named presets; edits apply to new jobs only (iteration 37)")
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
TAG = uuid.uuid4().hex[:5].upper()
FAB = f"TEST_RP_{TAG}"
DRILL = f"{FAB} Drill"
SING, PRE, PRN, STM, WSH = ("599afad2199127c1", "099d26588185438d", "8d64690a162aeff9",
                            "6fcae6b2b5b114ea", "3938baed9f391776")
KEYS = {"updated", "already_same", "completed", "own_stages", "nothing_left"}


@pytest.fixture(scope="module")
def s():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def st(s):
    st = {"jobs": [], "tpls": []}
    yield st
    for t in st["tpls"]:
        s.delete(f"{API}/templates/{t}")
    for j in st["jobs"]:
        s.delete(f"{API}/jobs/{j}")


def _job(s, st, fabric, route):
    r = s.post(f"{API}/jobs", json={"design_no": f"TEST_D_{TAG}", "fabric_type": fabric, "metres": 300,
                                    "start_date": date.today().isoformat(), "route": route})
    assert r.status_code == 200, r.text
    st["jobs"].append(r.json()["id"])
    return r.json()


def _get(s, jid):
    r = s.get(f"{API}/jobs/{jid}")
    assert r.status_code == 200
    return r.json()


def _done(s, j, idx):
    r = s.put(f"{API}/jobs/{j['id']}/ops/{j['ops'][idx]['id']}", json={"status": "done"})
    assert r.status_code == 200, r.text


class TestJobsReport:
    def test_setup_and_post_report(self, s, st):
        st["upd"] = _job(s, st, FAB, [SING, PRE])                 # not started -> updated
        comp = _job(s, st, f"{FAB} Comp", [SING])                  # all done -> completed
        _done(s, comp, 0)
        st["comp"] = comp
        nl = _job(s, st, f"{FAB} NL", [SING, PRE])                 # first done; route only SING -> nothing_left
        _done(s, nl, 0)
        st["nl"] = nl
        st["drill"] = _job(s, st, DRILL, [SING, PRE])              # own exact template -> own_stages
        r = s.post(f"{API}/templates", json={"name": DRILL, "fabric_type": DRILL, "route": [SING, PRE]})
        assert r.status_code == 200, r.text
        st["tpls"].append(r.json()["id"])
        assert r.json()["jobs_report"]["already_same"] == [st["drill"]["job_no"]]

        r = s.post(f"{API}/templates", json={"name": FAB, "fabric_type": FAB, "route": [SING]})
        assert r.status_code == 200, r.text
        d = r.json()
        st["tpls"].append(d["id"])
        st["tpl"] = d["id"]
        rep = d["jobs_report"]
        assert set(rep) == KEYS
        print(rep)
        # upd job [SING,PRE] -> [SING] is a change
        assert rep["updated"] == [st["upd"]["job_no"]]
        assert rep["completed"] == [comp["job_no"]]
        assert rep["nothing_left"] == [nl["job_no"]]
        assert rep["own_stages"] == [st["drill"]["job_no"]]
        assert rep["already_same"] == []
        assert d["jobs_updated"] == len(rep["updated"]) == 1
        assert [o["machine_id"] for o in _get(s, st["upd"]["id"])["ops"]] == [SING]

    def test_put_new_route_updated(self, s, st):
        r = s.put(f"{API}/templates/{st['tpl']}", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRN, STM]})
        assert r.status_code == 200, r.text
        rep = r.json()["jobs_report"]
        assert st["upd"]["job_no"] in rep["updated"]
        # nl job: SING done, rest PRN,STM -> updated now
        assert st["nl"]["job_no"] in rep["updated"]
        assert r.json()["jobs_updated"] == len(rep["updated"]) == 2
        assert [o["machine_id"] for o in _get(s, st["upd"]["id"])["ops"]] == [SING, PRN, STM]
        j = _get(s, st["upd"]["id"])
        assert all(o["planned"] for o in j["ops"])

    def test_put_same_again_already_same(self, s, st):
        r = s.put(f"{API}/templates/{st['tpl']}", json={"name": FAB, "fabric_type": FAB, "route": [SING, PRN, STM]})
        assert r.status_code == 200, r.text
        rep = r.json()["jobs_report"]
        assert rep["updated"] == [] and r.json()["jobs_updated"] == 0
        assert sorted(rep["already_same"]) == sorted([st["upd"]["job_no"], st["nl"]["job_no"]])
        assert rep["completed"] == [st["comp"]["job_no"]]
        assert rep["own_stages"] == [st["drill"]["job_no"]]
        assert [o["machine_id"] for o in _get(s, st["drill"]["id"])["ops"]] == [SING, PRE]

    def test_no_match_empty_report(self, s, st):
        fab = f"TEST_NOMATCH_{TAG}"
        r = s.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": [WSH]})
        assert r.status_code == 200, r.text
        st["tpls"].append(r.json()["id"])
        rep = r.json()["jobs_report"]
        assert set(rep) == KEYS and all(v == [] for v in rep.values())
        assert r.json()["jobs_updated"] == 0

    def test_put_404(self, s):
        r = s.put(f"{API}/templates/nonexistent_{TAG}", json={"name": "x", "fabric_type": "x", "route": [SING]})
        assert r.status_code == 404
