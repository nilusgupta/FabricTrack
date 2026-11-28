# Iteration 17: daily print runs (pp_runs) mirrored as machine-planner line jobs (ppt_jobs source=print_run),
# printer-op move guard, /pp/runs/sync, /pp/lots?enquiry_id= with next_run_date + designs
import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
PARTY = f"TEST_RS_{TAG}"
Q = f"TEST_Q_{TAG}"
KEY = f"{PARTY} | {Q} | 44in | Padded"
D = date(2032, 5, 10)  # far future, no other load
ENQ = "20d2d397c7f4c40bec6da732"


def iso(d, n=0):
    return (d + timedelta(days=n)).isoformat()


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json=ADMIN)
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def st(admin):
    s = {"runs": [], "lots": [], "designs": [], "holidays": []}
    yield s
    for r in s["runs"]:
        admin.delete(f"{API}/pp/runs/{r}")
    for d in s["designs"]:
        admin.delete(f"{API}/pp/designs/{d}")
    for l in s["lots"]:
        admin.delete(f"{API}/pp/lots/{l}")
    for h in s["holidays"]:
        admin.delete(f"{API}/ppt/holidays/{h}")


@pytest.fixture(scope="module")
def roles(admin):
    ms = [m for m in admin.get(f"{API}/ppt/machines").json() if m["is_active"]]
    return {r: next(m for m in ms if m.get("role") == r) for r in ["printer", "steamer", "washer", "stenter"]}


def job(admin, run_id):
    r = admin.get(f"{API}/ppt/jobs/run-{run_id}")
    if r.status_code == 404:
        return None
    assert r.status_code == 200, r.text
    return r.json()


def mk_run(admin, st, day, m, **kw):
    r = admin.post(f"{API}/pp/runs", json={"date": day, "group_key": KEY, "planned_meters": m, **kw})
    assert r.status_code == 200, r.text
    st["runs"].append(r.json()["id"])
    return r.json()


class TestRunSync:
    def test_create_mirrors_job(self, admin, st, roles):
        run = mk_run(admin, st, iso(D), 5000)
        st["r1"] = run
        j = job(admin, run["id"])
        assert j and j["source"] == "print_run" and j["run_id"] == run["id"]
        assert j["job_no"] == f"RUN {D.strftime('%d/%m')} #{run['seq']}"
        assert j["metres"] == 5000 and j["customer_name"] == PARTY and j["fabric_type"] == Q
        assert [o["machine_id"] for o in j["ops"]] == [roles[r]["id"] for r in ["printer", "steamer", "washer", "stenter"]]
        assert j["ops"][0]["planned"] == [{"date": iso(D), "metres": 5000}]
        assert j["ops"][1]["planned"] == [{"date": iso(D, 1), "metres": 5000}]
        assert j["ops"][2]["planned"][0]["date"] == iso(D, 2)
        assert j["ops"][3]["planned"][0]["date"] == iso(D, 3)
        listed = [x for x in admin.get(f"{API}/ppt/jobs").json() if x["id"] == f"run-{run['id']}"]
        assert len(listed) == 1 and listed[0]["source"] == "print_run"

    def test_capacity_split(self, admin, st, roles):
        cap = roles["steamer"]["daily_capacity"]
        run = mk_run(admin, st, iso(D), cap - 1000)  # steamer D+1 now holds 5000 + cap-1000 > cap
        st["r2"] = run
        steam = job(admin, run["id"])["ops"][1]["planned"]
        assert steam[0] == {"date": iso(D, 1), "metres": cap - 5000}, steam
        assert steam[1]["date"] == iso(D, 2) and steam[1]["metres"] == 4000, steam
        assert job(admin, run["id"])["job_no"].endswith("#2")

    def test_update_planned_and_date(self, admin, st):
        rid = st["r1"]["id"]
        r = admin.put(f"{API}/pp/runs/{rid}", json={"planned_meters": 6000})
        assert r.status_code == 200
        j = job(admin, rid)
        assert j["metres"] == 6000 and j["ops"][0]["planned"] == [{"date": iso(D), "metres": 6000}]
        r = admin.put(f"{API}/pp/runs/{rid}", json={"date": iso(D, 20)})
        assert r.status_code == 200
        j = job(admin, rid)
        assert j["ops"][0]["planned"][0]["date"] == iso(D, 20)
        assert j["ops"][1]["planned"][0]["date"] == iso(D, 21)
        assert j["job_no"].startswith(f"RUN {(D + timedelta(days=20)).strftime('%d/%m')}")

    def test_actual_and_clear(self, admin, st):
        rid = st["r1"]["id"]
        assert admin.put(f"{API}/pp/runs/{rid}", json={"actual_meters": 5500}).status_code == 200
        j = job(admin, rid)
        p = j["ops"][0]
        assert p["status"] == "done" and p["actual_metres"] == 5500 and p["actual_log"][0]["metres"] == 5500
        assert j["metres"] == 5500 and sum(x["metres"] for x in j["ops"][1]["planned"]) == 5500
        assert admin.put(f"{API}/pp/runs/{rid}", json={"clear_actual": True}).status_code == 200
        j = job(admin, rid)
        p = j["ops"][0]
        assert p["status"] == "planned" and p["actual_metres"] == 0 and p.get("actual_log") == []
        assert j["metres"] == 6000 and sum(x["metres"] for x in j["ops"][1]["planned"]) == 6000

    def test_move_guard(self, admin, st):
        rid = st["r2"]["id"]
        j = job(admin, rid)
        r = admin.put(f"{API}/ppt/jobs/run-{rid}/ops/{j['ops'][0]['id']}/move", json={"date": iso(D, 5), "cascade": True})
        assert r.status_code == 400 and "Daily print plan" in r.json()["detail"]
        r = admin.put(f"{API}/ppt/jobs/run-{rid}/ops/{j['ops'][2]['id']}/move", json={"date": iso(D, 8), "cascade": True})
        assert r.status_code == 200, r.text
        j2 = job(admin, rid)
        assert j2["ops"][2]["planned"][0]["date"] == iso(D, 8)
        assert j2["ops"][3]["planned"][0]["date"] == iso(D, 9)

    def test_reorder_and_auto_sequence(self, admin, st):
        r3 = mk_run(admin, st, iso(D), 1000)
        ids = [r3["id"], st["r2"]["id"]]
        assert admin.post(f"{API}/pp/runs/reorder", json={"date": iso(D), "ids": ids}).status_code == 200
        assert job(admin, r3["id"])["job_no"].endswith("#1")
        assert job(admin, st["r2"]["id"])["job_no"].endswith("#2")
        assert admin.post(f"{API}/pp/runs/auto-sequence", params={"day": iso(D)}).status_code == 200
        runs = admin.get(f"{API}/pp/runs", params={"day": iso(D)}).json()["runs"]
        for r in runs:
            assert job(admin, r["id"])["job_no"].endswith(f"#{r['seq']}")

    def test_holiday_respected(self, admin, st, roles):
        day = D + timedelta(days=40)
        h = admin.post(f"{API}/ppt/holidays", json={"date": iso(day, 1), "name": f"TEST_hol_{TAG}"})
        assert h.status_code == 200, h.text
        st["holidays"].append(h.json()["id"])
        run = mk_run(admin, st, iso(day), 2000)
        j = job(admin, run["id"])
        assert j["ops"][0]["planned"][0]["date"] == iso(day)
        assert j["ops"][1]["planned"][0]["date"] == iso(day, 2)

    def test_sync_admin(self, admin, st):
        assert requests.post(f"{API}/pp/runs/sync").status_code == 401
        r = admin.post(f"{API}/pp/runs/sync")
        assert r.status_code == 200 and r.json() == {"ok": True}
        assert job(admin, st["r2"]["id"])["source"] == "print_run"

    def test_delete_removes_job(self, admin, st):
        rid = st["r1"]["id"]
        assert admin.delete(f"{API}/pp/runs/{rid}").status_code == 200
        st["runs"].remove(rid)
        assert job(admin, rid) is None


class TestLotsByEnquiry:
    def test_filter_next_run_designs(self, admin, st):
        r = admin.post(f"{API}/pp/lots", json={"inward_date": "2026-11-20", "party": PARTY, "quality": Q, "width": 44, "meters_received": 3000,
                                                "pt_done": "Y", "files_ok": True, "sample_approved": True, "enquiry_id": ENQ})
        assert r.status_code == 200, r.text
        lot = r.json()
        st["lots"].append(lot["id"])
        d = admin.post(f"{API}/pp/designs", json={"lot_id": lot["id"], "design_no": f"TEST_D_{TAG}", "order_meters": 1000})
        assert d.status_code == 200
        st["designs"].append(d.json()["id"])
        res = admin.get(f"{API}/pp/lots", params={"enquiry_id": ENQ}).json()
        assert all(v["enquiry_id"] == ENQ for v in res)
        v = next(x for x in res if x["id"] == lot["id"])
        assert v["group_key"] == KEY
        runs_dates = sorted(admin.get(f"{API}/pp/runs", params={"day": iso(D)}).json()["runs"], key=lambda x: x["seq"])
        assert runs_dates, "expected runs on D"
        assert v["next_run_date"] == iso(D)
        assert [x["design_no"] for x in v["designs"]] == [f"TEST_D_{TAG}"]
        other = admin.get(f"{API}/pp/lots", params={"enquiry_id": "nope"}).json()
        assert other == []
