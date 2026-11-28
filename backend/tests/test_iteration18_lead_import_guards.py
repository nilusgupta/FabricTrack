# Iteration 18: line-stage lead time, bulk designs, customer excel import, run-job guards,
# sync keeps manual downstream moves, run seq renumber on delete/date change
import io
import os
import uuid
from datetime import date, timedelta

import pytest
import requests
from openpyxl import Workbook

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
PARTY = f"TEST_I18_{TAG}"
Q = f"TEST_Q18_{TAG}"
KEY = f"{PARTY} | {Q} | 44in | Padded"
D = date(2033, 3, 7)  # Monday, far future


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
    s = {"runs": [], "lots": [], "jobs": [], "machines": [], "customers": []}
    yield s
    for r in s["runs"]:
        admin.delete(f"{API}/pp/runs/{r}")
    for j in s["jobs"]:
        admin.delete(f"{API}/ppt/jobs/{j}")
    for m in s["machines"]:
        admin.delete(f"{API}/ppt/machines/{m}")
    for l in s["lots"]:
        for d in admin.get(f"{API}/pp/designs", params={"lot_id": l}).json():
            admin.delete(f"{API}/pp/designs/{d['id']}")
        admin.delete(f"{API}/pp/lots/{l}")
    for c in s["customers"]:
        admin.delete(f"{API}/customers/{c}")


def xlsx(rows):
    wb = Workbook()
    ws = wb.active
    for r in rows:
        ws.append(r)
    b = io.BytesIO()
    wb.save(b)
    return b.getvalue()


def job(admin, rid):
    r = admin.get(f"{API}/ppt/jobs/run-{rid}")
    return r.json() if r.status_code == 200 else None


# ---------- line stage lead time ----------
class TestLeadTime:
    def test_machine_lead_validation_default(self, admin, st):
        base = {"name": f"TEST_M_{TAG}_def", "daily_capacity": 100000, "off_days": [], "is_active": True}
        r = admin.post(f"{API}/ppt/machines", json=base)
        assert r.status_code == 200, r.text
        st["machines"].append(r.json()["id"])
        assert r.json()["lead_time_days"] == 1
        bad = admin.post(f"{API}/ppt/machines", json={**base, "name": f"TEST_M_{TAG}_bad", "lead_time_days": 61})
        assert bad.status_code == 422
        neg = admin.post(f"{API}/ppt/machines", json={**base, "name": f"TEST_M_{TAG}_neg", "lead_time_days": -1})
        assert neg.status_code == 422

    def test_schedule_uses_lead(self, admin, st):
        ids = []
        for n, lead in [("a", 0), ("b", 3), ("c", 1)]:
            r = admin.post(f"{API}/ppt/machines", json={"name": f"TEST_M_{TAG}_{n}", "daily_capacity": 100000,
                                                         "off_days": [], "lead_time_days": lead, "order": 900})
            assert r.status_code == 200, r.text
            assert r.json()["lead_time_days"] == lead
            ids.append(r.json()["id"])
            st["machines"].append(r.json()["id"])
        st["mids"] = ids
        r = admin.post(f"{API}/ppt/jobs", json={"design_no": f"TEST_J_{TAG}", "metres": 1000, "start_date": iso(D), "route": ids})
        assert r.status_code == 200, r.text
        j = r.json()
        st["jobs"].append(j["id"])
        st["job"] = j
        days = [o["planned"][0]["date"] for o in j["ops"]]
        assert days == [iso(D), iso(D), iso(D, 3)], days  # lead 0 same day, lead 3 => +3

    def test_move_validation_uses_lead(self, admin, st):
        j = st["job"]
        op = j["ops"][2]
        r = admin.put(f"{API}/ppt/jobs/{j['id']}/ops/{op['id']}/move", json={"date": iso(D, 2), "cascade": True})
        assert r.status_code == 400 and "hands over on " + iso(D, 3) in r.json()["detail"], r.text
        r = admin.put(f"{API}/ppt/jobs/{j['id']}/ops/{op['id']}/move", json={"date": iso(D, 3), "cascade": True})
        assert r.status_code == 200, r.text
        # stage b after lead-0 stage a may move to same day
        r = admin.put(f"{API}/ppt/jobs/{j['id']}/ops/{j['ops'][1]['id']}/move", json={"date": iso(D), "cascade": True})
        assert r.status_code == 200, r.text

    def test_lead_update_and_reschedule(self, admin, st):
        mid = st["mids"][1]
        m = next(x for x in admin.get(f"{API}/ppt/machines").json() if x["id"] == mid)
        r = admin.put(f"{API}/ppt/machines/{mid}", json={**{k: m[k] for k in ["name", "daily_capacity", "off_days", "order", "is_active"]},
                                                         "lead_time_days": 5})
        assert r.status_code == 200 and r.json()["lead_time_days"] == 5
        r = admin.post(f"{API}/ppt/jobs/{st['job']['id']}/reschedule")
        assert r.status_code == 200, r.text
        days = [o["planned"][0]["date"] for o in r.json()["ops"]]
        assert days == [iso(D), iso(D), iso(D, 5)], days


# ---------- bulk designs ----------
class TestBulkDesigns:
    def test_bulk_create(self, admin, st):
        r = admin.post(f"{API}/pp/lots", json={"inward_date": "2026-11-20", "party": PARTY, "quality": Q, "width": 44, "meters_received": 3000})
        assert r.status_code == 200, r.text
        lot = r.json()
        st["lots"].append(lot["id"])
        r = admin.post(f"{API}/pp/designs/bulk", json={"lot_id": lot["id"], "rows": [
            {"design_no": f"TEST_D1_{TAG}", "colourway": "Red", "order_meters": 1000},
            {"design_no": "  ", "order_meters": 50},
            {"design_no": f"TEST_D2_{TAG}", "order_meters": "500"}]})
        assert r.status_code == 200 and r.json() == {"added": 2}, r.text
        ds = admin.get(f"{API}/pp/designs", params={"lot_id": lot["id"]}).json()
        got = sorted((d["design_no"], d["colourway"], d["order_meters"]) for d in ds)
        assert got == [(f"TEST_D1_{TAG}", "Red", 1000), (f"TEST_D2_{TAG}", "", 500)]

    def test_bulk_errors(self, admin, st):
        lid = st["lots"][0]
        assert admin.post(f"{API}/pp/designs/bulk", json={"lot_id": lid, "rows": [{"design_no": ""}]}).status_code == 400
        assert admin.post(f"{API}/pp/designs/bulk", json={"lot_id": lid, "rows": [{"design_no": "x", "order_meters": "abc"}]}).status_code == 400
        assert admin.post(f"{API}/pp/designs/bulk", json={"lot_id": "nope", "rows": [{"design_no": "x"}]}).status_code in (400, 404)
        assert admin.post(f"{API}/pp/designs/bulk", json={"lot_id": lid, "rows": []}).status_code == 422

    def test_lot_patch_ready(self, admin, st):
        lid = st["lots"][0]
        lot = next(l for l in admin.get(f"{API}/pp/lots").json() if l["id"] == lid)
        assert lot["ready"] is False
        for body in [{"pt_done": "Y"}, {"files_ok": True}, {"sample_approved": True}]:
            assert admin.patch(f"{API}/pp/lots/{lid}", json=body).status_code == 200
        lot = next(l for l in admin.get(f"{API}/pp/lots").json() if l["id"] == lid)
        assert lot["ready"] is True and lot["pt_done"] == "Y"


# ---------- customer excel import ----------
class TestImportCustomers:
    def test_preview_and_confirm(self, admin, st):
        existing = admin.get(f"{API}/customers").json()
        ex_name = existing[0]["name"] if existing else None
        teams = admin.get(f"{API}/pp/settings").json().get("teams") or []
        team = teams[0]["name"] if teams else ""
        rows = [["Customer Name", "Team"], [f"TEST_C1_{TAG}", team], [f"TEST_C2_{TAG}", "NoSuchTeam"],
                [f"test_c1_{TAG}", ""], [None, "x"]]
        if ex_name:
            rows.append([ex_name.upper(), ""])
        data = xlsx(rows)
        f = {"file": ("c.xlsx", data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
        r = admin.post(f"{API}/pp/import-customers", files=f, data={"confirm": "false"})
        assert r.status_code == 200, r.text
        p = r.json()
        assert p["imported"] is False
        assert [c["name"] for c in p["new"]] == [f"TEST_C1_{TAG}", f"TEST_C2_{TAG}"]
        assert p["new"][0]["team"] == team
        assert p["new"][1]["team"] == "" and "NoSuchTeam" in p["new"][1]["team_note"]
        reasons = {s["name"]: s["reason"] for s in p["skipped"]}
        assert reasons[f"test_c1_{TAG}"] == "Duplicate in file"
        if ex_name:
            assert reasons[ex_name.upper()] == "Already exists"
        names = {c["name"] for c in admin.get(f"{API}/customers").json()}
        assert f"TEST_C1_{TAG}" not in names
        f = {"file": ("c.xlsx", data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
        r = admin.post(f"{API}/pp/import-customers", files=f, data={"confirm": "true"})
        assert r.status_code == 200 and r.json()["imported"] is True
        cs = {c["name"]: c for c in admin.get(f"{API}/customers").json()}
        for n in [f"TEST_C1_{TAG}", f"TEST_C2_{TAG}"]:
            assert n in cs, n
            st["customers"].append(cs[n]["id"])
        assert cs[f"TEST_C1_{TAG}"]["team"] == team

    def test_party_header(self, admin):
        f = {"file": ("c.xlsx", xlsx([["Party"], [f"TEST_P_{TAG}"]]), "application/octet-stream")}
        r = admin.post(f"{API}/pp/import-customers", files=f)
        assert r.status_code == 200 and [c["name"] for c in r.json()["new"]] == [f"TEST_P_{TAG}"]

    def test_errors(self, admin):
        r = admin.post(f"{API}/pp/import-customers", files={"file": ("c.xlsx", b"not excel", "application/octet-stream")})
        assert r.status_code == 400
        r = admin.post(f"{API}/pp/import-customers", files={"file": ("c.xlsx", xlsx([["Foo", "Bar"], ["a", "b"]]), "application/octet-stream")})
        assert r.status_code == 400 and "Customer" in r.json()["detail"]
        assert requests.post(f"{API}/pp/import-customers", files={"file": ("c.xlsx", b"x")}).status_code == 401


# ---------- run job guards / sync / renumber ----------
class TestRunJobs:
    def test_guards(self, admin, st):
        r = admin.post(f"{API}/pp/runs", json={"date": iso(D, 30), "group_key": KEY, "planned_meters": 2000})
        assert r.status_code == 200, r.text
        run = r.json()
        st["runs"].append(run["id"])
        st["run"] = run
        j = job(admin, run["id"])
        assert j and j["source"] == "print_run"
        assert admin.delete(f"{API}/ppt/jobs/run-{run['id']}").status_code == 400
        r = admin.put(f"{API}/ppt/jobs/run-{run['id']}/ops/{j['ops'][0]['id']}", json={"status": "done"})
        assert r.status_code == 400 and "Daily print plan" in r.json()["detail"]
        # downstream op update allowed
        r = admin.put(f"{API}/ppt/jobs/run-{run['id']}/ops/{j['ops'][1]['id']}", json={"remarks": "TEST_ok"})
        assert r.status_code == 200, r.text
        # reschedule keeps printer on run date
        r = admin.post(f"{API}/ppt/jobs/run-{run['id']}/reschedule")
        assert r.status_code == 200, r.text
        assert r.json()["ops"][0]["planned"] == [{"date": iso(D, 30), "metres": 2000}]

    def test_sync_keeps_manual_move(self, admin, st):
        rid = st["run"]["id"]
        j = job(admin, rid)
        washer = j["ops"][2]
        target = iso(D, 40)
        r = admin.put(f"{API}/ppt/jobs/run-{rid}/ops/{washer['id']}/move", json={"date": target, "cascade": True})
        assert r.status_code == 200, r.text
        assert admin.post(f"{API}/pp/runs/sync").status_code == 200
        j2 = job(admin, rid)
        assert j2["ops"][2]["planned"][0]["date"] == target, j2["ops"][2]["planned"]
        # change planned metres -> re-plans downstream
        assert admin.put(f"{API}/pp/runs/{rid}", json={"planned_meters": 2100}).status_code == 200
        j3 = job(admin, rid)
        assert j3["ops"][2]["planned"][0]["date"] != target
        assert sum(p["metres"] for p in j3["ops"][2]["planned"]) == 2100

    def test_renumber_delete_and_move(self, admin, st):
        day = iso(D, 50)
        runs = []
        for m in (1000, 1100, 1200):
            r = admin.post(f"{API}/pp/runs", json={"date": day, "group_key": KEY, "planned_meters": m})
            assert r.status_code == 200
            runs.append(r.json())
            st["runs"].append(r.json()["id"])
        assert [r["seq"] for r in runs] == [1, 2, 3]
        assert admin.delete(f"{API}/pp/runs/{runs[0]['id']}").status_code == 200
        st["runs"].remove(runs[0]["id"])
        left = sorted(admin.get(f"{API}/pp/runs", params={"day": day}).json()["runs"], key=lambda x: x["seq"])
        assert [(r["id"], r["seq"]) for r in left] == [(runs[1]["id"], 1), (runs[2]["id"], 2)]
        lbl = (D + timedelta(days=50)).strftime('%d/%m')
        assert job(admin, runs[2]["id"])["job_no"] == f"RUN {lbl} #2"
        # move run 2 (seq1) to another date
        assert admin.put(f"{API}/pp/runs/{runs[1]['id']}", json={"date": iso(D, 51)}).status_code == 200
        left = admin.get(f"{API}/pp/runs", params={"day": day}).json()["runs"]
        assert [(r["id"], r["seq"]) for r in left] == [(runs[2]["id"], 1)]
        assert job(admin, runs[2]["id"])["job_no"] == f"RUN {lbl} #1"
        moved = job(admin, runs[1]["id"])
        assert moved["job_no"] == f"RUN {(D + timedelta(days=51)).strftime('%d/%m')} #1"
