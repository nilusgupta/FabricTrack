# Print planning (/api/pp/*) iteration 16: settings, lots, designs, groups, ticket, runs, line balance,
# reprints, teams/parties/capacity/dashboard, machines speed capacity, customer team, public progress from lots
import os
import uuid
from datetime import date, timedelta

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/pp"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
TAG = uuid.uuid4().hex[:6]
TODAY = date.today()
PARTY = f"TEST_Party_{TAG}"
PARTY2 = f"TEST_P2_{TAG}"
Q = f"TEST_Q_{TAG}"
Q2 = f"TEST_Q2_{TAG}"
DAY = "2031-03-10"
PREV = "2031-03-09"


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
    s = {"lots": [], "runs": [], "reprints": [], "customers": [], "machines": [], "enquiries": [], "user_id": None,
         "settings": admin.get(f"{API}/settings").json()}
    yield s
    for r in s["runs"]:
        admin.delete(f"{API}/runs/{r}")
    for r in s["reprints"]:
        admin.delete(f"{API}/reprints/{r}")
    for l in s["lots"]:
        admin.delete(f"{API}/lots/{l}")
    for c in s["customers"]:
        admin.delete(f"{BASE_URL}/api/customers/{c}")
    for m in s["machines"]:
        admin.delete(f"{BASE_URL}/api/ppt/machines/{m}")
    for e in s["enquiries"]:
        admin.delete(f"{BASE_URL}/api/enquiries/{e}")
    if s["user_id"]:
        admin.delete(f"{BASE_URL}/api/users/{s['user_id']}")
    admin.put(f"{API}/settings", json=s["settings"])
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    db.pp_line.delete_many({"date": {"$in": [PREV, DAY, "2031-03-11", "2031-03-12"]}})


def mk_lot(admin, st, **kw):
    body = {"inward_date": iso(-1), "party": PARTY, "quality": Q, "width": 44, "meters_received": 4000,
            "delivery_date": iso(10), "priority": "Normal", "pt_done": "N", "files_ok": False, "sample_approved": False, **kw}
    r = admin.post(f"{API}/lots", json=body)
    assert r.status_code == 200, r.text
    st["lots"].append(r.json()["id"])
    return r.json()


def get_lot(admin, lid):
    return next(l for l in admin.get(f"{API}/lots", params={"search": TAG}).json() if l["id"] == lid)


def groups(admin):
    return admin.get(f"{API}/groups").json()


class TestSettings:
    def test_unauth(self):
        assert requests.get(f"{API}/settings").status_code == 401

    def test_get_defaults(self, admin, st):
        s = st["settings"]
        assert len(s["teams"]) == 2 and s["running_hours"] > 0 and "_id" not in s

    def test_teams_exactly_two(self, admin, st):
        body = {**st["settings"], "teams": st["settings"]["teams"] + [{"name": "X", "share": 0}]}
        assert admin.put(f"{API}/settings", json=body).status_code == 422
        assert admin.put(f"{API}/settings", json={**st["settings"], "teams": [{"name": "X"}]}).status_code == 422

    def test_non_admin_forbidden(self, admin, st):
        email = f"test_pp_{TAG}@example.com"
        r = admin.post(f"{BASE_URL}/api/users", json={"email": email, "password": "Test12345!", "name": "TEST_pp", "role": "user", "department": ""})
        if r.status_code != 200:
            pytest.skip(r.text)
        st["user_id"] = r.json()["_id"]
        u = _login({"email": email, "password": "Test12345!"})
        st["user"] = u
        assert u.get(f"{API}/settings").status_code == 200
        assert u.put(f"{API}/settings", json=st["settings"]).status_code == 403

    def test_rename_team_renames_customers(self, admin, st):
        t2 = st["settings"]["teams"][1]["name"]
        c = admin.post(f"{BASE_URL}/api/customers", json={"name": PARTY, "team": t2})
        assert c.status_code == 200 and c.json()["team"] == t2
        st["customers"].append(c.json()["id"])
        st["cust"] = c.json()
        new = f"TEST_T_{TAG}"
        body = {**st["settings"], "teams": [st["settings"]["teams"][0], {"name": new, "share": 0.5}]}
        r = admin.put(f"{API}/settings", json=body)
        assert r.status_code == 200 and r.json()["teams"][1]["name"] == new
        cust = next(x for x in admin.get(f"{BASE_URL}/api/customers").json() if x["id"] == c.json()["id"])
        assert cust["team"] == new
        r = admin.put(f"{API}/settings", json=st["settings"])
        cust = next(x for x in admin.get(f"{BASE_URL}/api/customers").json() if x["id"] == c.json()["id"])
        assert cust["team"] == t2

    def test_speed_capacity_recomputed(self, admin, st):
        r = admin.post(f"{BASE_URL}/api/ppt/machines", json={"name": f"TEST_spd_{TAG}", "speed_m_min": 10, "ends": 2, "order": 999})
        assert r.status_code == 200, r.text
        m = r.json()
        st["machines"].append(m["id"])
        s = st["settings"]
        assert m["daily_capacity"] == round(10 * 60 * s["running_hours"] * s["efficiency"] * 2)
        admin.put(f"{API}/settings", json={**s, "running_hours": 10})
        mm = next(x for x in admin.get(f"{BASE_URL}/api/ppt/machines").json() if x["id"] == m["id"])
        assert mm["daily_capacity"] == round(10 * 60 * 10 * s["efficiency"] * 2)
        admin.put(f"{API}/settings", json=s)
        mm = next(x for x in admin.get(f"{BASE_URL}/api/ppt/machines").json() if x["id"] == m["id"])
        assert mm["daily_capacity"] == m["daily_capacity"]


class TestMachinesCustomers:
    def test_machine_capacity_required(self, admin):
        assert admin.post(f"{BASE_URL}/api/ppt/machines", json={"name": f"TEST_zero_{TAG}"}).status_code == 400
        assert admin.post(f"{BASE_URL}/api/ppt/machines", json={"name": f"TEST_r_{TAG}", "daily_capacity": 5, "role": "bogus"}).status_code == 422

    def test_machine_role_share(self, admin, st):
        r = admin.post(f"{BASE_URL}/api/ppt/machines", json={"name": f"TEST_rs_{TAG}", "daily_capacity": 500, "role": "washer", "share": 0.5, "order": 999})
        assert r.status_code == 200 and r.json()["share"] == 0.5 and r.json()["role"] == "washer"
        st["machines"].append(r.json()["id"])
        # set back to no role so line-balance capacities aren't affected
        r = admin.put(f"{BASE_URL}/api/ppt/machines/{r.json()['id']}", json={"name": f"TEST_rs_{TAG}", "daily_capacity": 500, "role": "", "order": 999, "is_active": False})
        assert r.status_code == 200 and r.json()["role"] == ""

    def test_customer_team_put(self, admin, st):
        c = admin.post(f"{BASE_URL}/api/customers", json={"name": PARTY2})
        assert c.status_code == 200 and c.json()["team"] == ""
        st["customers"].append(c.json()["id"])
        t1 = st["settings"]["teams"][0]["name"]
        r = admin.put(f"{BASE_URL}/api/customers/{c.json()['id']}", json={"team": t1})
        assert r.status_code == 200 and r.json()["team"] == t1


class TestLots:
    def test_create_waiting(self, admin, st):
        a = mk_lot(admin, st)
        assert a["lot_no"].startswith("L-") and "_id" not in a
        st["A"] = a
        v = get_lot(admin, a["id"])
        assert v["status"] == "Waiting" and v["ready"] is False and v["waiting_for"] == "PT Files Approval"
        assert v["team"] == st["settings"]["teams"][1]["name"] and v["alert"] == ""
        assert v["group_key"] == f"{PARTY} | {Q} | 44in | PT pending"
        assert v["balance"] == 4000 and v["printed_meters"] == 0

    def test_validation(self, admin):
        base = {"inward_date": iso(0), "party": PARTY, "quality": Q, "width": 44, "meters_received": 10}
        assert admin.post(f"{API}/lots", json={**base, "inward_date": "bad"}).status_code == 400
        assert admin.post(f"{API}/lots", json={**base, "width": 0}).status_code == 422
        assert admin.post(f"{API}/lots", json={**base, "pt_done": "Z"}).status_code == 422
        assert admin.post(f"{API}/lots", json={**base, "enquiry_id": "nope"}).status_code == 400

    def test_alerts(self, admin, st):
        b = mk_lot(admin, st, inward_date=iso(-5))
        c = mk_lot(admin, st, delivery_date=iso(-1))
        d = mk_lot(admin, st, delivery_date=iso(2), sample_approved=True)
        st.update(B=b, C=c, D=d)
        assert get_lot(admin, b["id"])["alert"] == "CHASE APPROVAL"
        assert get_lot(admin, c["id"])["alert"] == "OVERDUE"
        assert get_lot(admin, d["id"])["alert"] == "DUE SOON"
        al = {l["id"] for l in admin.get(f"{API}/lots", params={"status": "alerts", "search": TAG}).json()}
        assert {b["id"], c["id"], d["id"]} <= al and st["A"]["id"] not in al

    def test_patch_ready(self, admin, st):
        lid = st["A"]["id"]
        assert admin.patch(f"{API}/lots/{lid}", json={"pt_done": "Y"}).status_code == 200
        assert get_lot(admin, lid)["waiting_for"] == "Files Approval"
        assert admin.patch(f"{API}/lots/{lid}", json={"files_ok": True, "sample_approved": True}).status_code == 200
        v = get_lot(admin, lid)
        assert v["ready"] is True and v["status"] == "Ready" and v["group_key"].endswith("| Padded")
        assert admin.patch(f"{API}/lots/{lid}", json={"pt_done": "X"}).status_code == 422
        assert admin.patch(f"{API}/lots/{lid}", json={"meters_dispatched": "abc"}).status_code == 422
        assert admin.get(f"{API}/lots").status_code == 200
        assert admin.patch(f"{API}/lots/{lid}", json={"foo": 1}).status_code == 400
        assert admin.patch(f"{API}/lots/nonexist", json={"priority": "High"}).status_code == 404

    def test_patch_bad_type(self, admin, st):
        r = admin.patch(f"{API}/lots/{st['B']['id']}", json={"meters_dispatched": "abc"})
        st["bad_type_status"] = r.status_code
        lots = admin.get(f"{API}/lots")
        if r.status_code == 200:
            admin.patch(f"{API}/lots/{st['B']['id']}", json={"meters_dispatched": 0})
        assert lots.status_code == 200, "PATCH accepted non-numeric meters_dispatched and broke GET /lots"
        assert r.status_code in (400, 422), "PATCH should validate meters_dispatched type"

    def test_filters(self, admin, st):
        t2 = st["settings"]["teams"][1]["name"]
        ids = {l["id"] for l in admin.get(f"{API}/lots", params={"team": t2, "search": TAG}).json()}
        assert st["A"]["id"] in ids
        assert admin.get(f"{API}/lots", params={"team": "NoSuch", "search": TAG}).json() == []
        rd = admin.get(f"{API}/lots", params={"status": "Ready", "search": TAG}).json()
        assert [l["id"] for l in rd] == [st["A"]["id"]] or st["A"]["id"] in [l["id"] for l in rd]

    def test_put_lot(self, admin, st):
        d = st["D"]
        body = {k: d[k] for k in ("inward_date", "party", "quality", "width", "meters_received", "delivery_date", "priority",
                                   "pt_done", "files_ok", "sample_approved")}
        r = admin.put(f"{API}/lots/{d['id']}", json={**body, "remarks": "TEST_upd", "meters_received": 3000})
        assert r.status_code == 200 and r.json()["remarks"] == "TEST_upd"
        assert get_lot(admin, d["id"])["meters_received"] == 3000
        assert admin.put(f"{API}/lots/nonexist", json=body).status_code == 404


class TestDesigns:
    def test_bulk_and_single(self, admin, st):
        lid = st["A"]["id"]
        r = admin.post(f"{API}/designs/bulk", json={"lot_id": lid, "rows": [
            {"design_no": "D1", "colourway": "Red", "order_meters": 1000}, {"design_no": "D2", "order_meters": "2500"}, {"design_no": " "}]})
        assert r.status_code == 200 and r.json()["added"] == 2
        assert admin.post(f"{API}/designs/bulk", json={"lot_id": lid, "rows": [{"design_no": "X", "order_meters": "abc"}]}).status_code == 400
        assert admin.post(f"{API}/designs/bulk", json={"lot_id": "nope", "rows": [{"design_no": "X"}]}).status_code == 400
        r = admin.post(f"{API}/designs", json={"lot_id": st["C"]["id"], "design_no": "C1", "order_meters": 500})
        assert r.status_code == 200
        ds = admin.get(f"{API}/designs", params={"lot_id": lid}).json()
        assert sorted(d["design_no"] for d in ds) == ["D1", "D2"]
        assert all(d["status"] == "Ready" and d["lot_ready"] and d["balance"] == d["order_meters"] for d in ds)
        st["designs"] = {d["design_no"]: d for d in ds}
        cd = admin.get(f"{API}/designs", params={"lot_id": st["C"]["id"]}).json()
        assert cd[0]["status"] == "Waiting"

    def test_printed_sets_date(self, admin, st):
        d1 = st["designs"]["D1"]
        r = admin.put(f"{API}/designs/{d1['id']}", json={"printed_meters": 400})
        assert r.status_code == 200 and r.json()["print_date"] == TODAY.isoformat()
        v = get_lot(admin, st["A"]["id"])
        assert v["status"] == "Part printed" and v["printed_meters"] == 400 and v["balance"] == 3600
        ds = admin.get(f"{API}/designs", params={"search": TAG, "status": "Part printed"}).json()
        assert [d["design_no"] for d in ds] == ["D1"] and ds[0]["balance"] == 600
        assert admin.put(f"{API}/designs/nonexist", json={"printed_meters": 1}).status_code == 404

    def test_lot_printed_when_designs_done(self, admin, st):
        lot = mk_lot(admin, st, pt_done="Online", files_ok=True, sample_approved=True, meters_received=900)
        admin.post(f"{API}/designs", json={"lot_id": lot["id"], "design_no": "P1", "order_meters": 300})
        d = admin.get(f"{API}/designs", params={"lot_id": lot["id"]}).json()[0]
        admin.put(f"{API}/designs/{d['id']}", json={"printed_meters": 300})
        assert get_lot(admin, lot["id"])["status"] == "Printed"
        admin.patch(f"{API}/lots/{lot['id']}", json={"meters_dispatched": 900})
        v = get_lot(admin, lot["id"])
        assert v["status"] == "Dispatched" and v["alert"] == ""
        assert lot["id"] not in [l["id"] for l in admin.get(f"{API}/lots", params={"status": "open", "search": TAG}).json()]
        assert admin.delete(f"{API}/designs/{d['id']}").status_code == 200
        assert admin.get(f"{API}/designs", params={"lot_id": lot["id"]}).json() == []


class TestGroupsTicket:
    def test_groups(self, admin, st):
        # same group, not ready (approval missing) -> waiting
        e = mk_lot(admin, st, pt_done="Y", files_ok=True)
        admin.post(f"{API}/designs", json={"lot_id": e["id"], "design_no": "E1", "order_meters": 700})
        # small run group (Online, other quality)
        f = mk_lot(admin, st, quality=Q2, pt_done="Online", files_ok=True, sample_approved=True)
        admin.post(f"{API}/designs", json={"lot_id": f["id"], "design_no": "F1", "order_meters": 1000})
        # due tomorrow group
        g = mk_lot(admin, st, party=PARTY2, pt_done="Y", files_ok=True, sample_approved=True, delivery_date=iso(1))
        admin.post(f"{API}/designs", json={"lot_id": g["id"], "design_no": "G1", "order_meters": 2000})
        st.update(F=f, G=g)
        res = groups(admin)
        gs = {x["group_key"]: x for x in res["groups"]}
        ka, kf, kg = f"{PARTY} | {Q} | 44in | Padded", f"{PARTY} | {Q2} | 44in | Online", f"{PARTY2} | {Q} | 44in | Padded"
        st["keys"] = (ka, kf, kg)
        a = gs[ka]
        assert a["ready_meters"] == 3100 and a["waiting_meters"] == 700 and a["designs_ready"] == 2
        assert a["advice"] == "OK to plan" and a["planned_meters"] == 0 and a["unplanned_meters"] == 3100
        assert a["printer_hours"] == 3.1
        assert gs[kf]["advice"] == "Small run – hold for more meters"
        assert gs[kg]["advice"] == "Print first – delivery due"
        assert gs[kg]["suggested_order"] < a["suggested_order"]
        assert f"{PARTY} | {Q} | 44in | PT pending" not in gs  # not ready lots excluded
        assert res["total_ready"] == round(sum(x["ready_meters"] for x in res["groups"]), 2)
        assert res["days_ready"] == round(res["total_ready"] / 19400, 2)

    def test_high_priority_half_day(self, admin, st):
        ka, kf, _ = st["keys"]
        # F and A both delivery +10 normal: tie broken by key (kf < ka); make A High -> A before F
        gs = {x["group_key"]: x for x in groups(admin)["groups"]}
        assert gs[kf]["suggested_order"] < gs[ka]["suggested_order"]
        admin.patch(f"{API}/lots/{st['A']['id']}", json={"priority": "High"})
        gs = {x["group_key"]: x for x in groups(admin)["groups"]}
        assert gs[ka]["suggested_order"] < gs[kf]["suggested_order"]

    def test_ticket(self, admin, st):
        ka = st["keys"][0]
        r = admin.get(f"{API}/ticket", params={"key": ka})
        assert r.status_code == 200
        t = r.json()
        assert sorted(d["design_no"] for d in t["designs"]) == ["D1", "D2"]
        assert t["total_meters"] == 3100 and t["est_hours"] == 3.1
        assert admin.get(f"{API}/ticket").status_code == 422


class TestRuns:
    def test_create_and_derive(self, admin, st):
        ka, kf, kg = st["keys"]
        for k, m in ((ka, 3000), (kf, 1000), (kg, 2000)):
            r = admin.post(f"{API}/runs", json={"date": DAY, "group_key": k, "planned_meters": m})
            assert r.status_code == 200, r.text
            st["runs"].append(r.json()["id"])
        assert admin.post(f"{API}/runs", json={"date": DAY, "group_key": "bad key", "planned_meters": 5}).status_code == 400
        assert admin.post(f"{API}/runs", json={"date": DAY, "group_key": ka, "planned_meters": 0}).status_code == 422
        runs = admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"]
        assert [r["seq"] for r in runs] == [1, 2, 3]
        assert [r["changeover_min"] for r in runs] == [0, 20, 20]
        assert runs[0]["planned_start"] == f"{DAY}T08:00" and runs[0]["planned_end"] == f"{DAY}T11:36"
        assert runs[0]["run_hours"] == 3 and runs[0]["gap"] is None
        gs = {x["group_key"]: x for x in groups(admin)["groups"]}
        assert gs[ka]["planned_meters"] == 3000 and gs[ka]["unplanned_meters"] == 100

    def test_auto_sequence(self, admin, st):
        assert admin.post(f"{API}/runs/auto-sequence", params={"day": DAY}).status_code == 200
        runs = admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"]
        ka, kf, kg = st["keys"]
        # same fabric clustered together, parties sorted alphabetically inside the cluster (TEST_P2 < TEST_Party)
        assert [r["group_key"] for r in runs] == [kg, ka, kf]
        assert [r["changeover_min"] for r in runs] == [0, 5, 20]
        assert runs[0]["planned_end"] == f"{DAY}T10:24"
        assert runs[1]["planned_start"] == f"{DAY}T10:29" and runs[1]["planned_end"] == f"{DAY}T14:05"
        assert runs[2]["planned_start"] == f"{DAY}T14:25" and runs[2]["planned_end"] == f"{DAY}T15:37"

    def test_reorder(self, admin, st):
        runs = admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"]
        ids = [r["id"] for r in runs][::-1]
        assert admin.post(f"{API}/runs/reorder", json={"date": DAY, "ids": ids}).status_code == 200
        assert [r["id"] for r in admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"]] == ids

    def test_actual_gap_clear(self, admin, st):
        rid = st["runs"][0]
        r = admin.put(f"{API}/runs/{rid}", json={"actual_meters": 2800, "gap_reason": "TEST_reason"})
        assert r.status_code == 200
        run = next(x for x in admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"] if x["id"] == rid)
        assert run["gap"] == -200 and run["gap_reason"] == "TEST_reason"
        gs = {x["group_key"]: x for x in groups(admin)["groups"]}
        assert gs[st["keys"][0]]["planned_meters"] == 0
        admin.put(f"{API}/runs/{rid}", json={"clear_actual": True})
        run = next(x for x in admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"] if x["id"] == rid)
        assert run["actual_meters"] is None and run["gap"] is None
        admin.put(f"{API}/runs/{rid}", json={"actual_meters": 2800})
        assert admin.put(f"{API}/runs/nonexist", json={"remarks": "x"}).status_code == 404

    def test_beyond_24h_and_delete(self, admin, st):
        r = admin.post(f"{API}/runs", json={"date": DAY, "group_key": st["keys"][0], "planned_meters": 30000})
        rid = r.json()["id"]
        run = next(x for x in admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"] if x["id"] == rid)
        assert run["day_check"] == "Beyond 24 hrs – move to next day"
        assert admin.delete(f"{API}/runs/{rid}").status_code == 200
        assert rid not in [x["id"] for x in admin.get(f"{API}/runs", params={"day": DAY}).json()["runs"]]


class TestLineBalance:
    def test_line(self, admin, st):
        base = admin.get(f"{API}/line-balance", params={"start": PREV, "days": 1}).json()["rows"][0]
        b_ws = base["wait_steam"] - base["printed"] + (base["steamed"] or 0)  # cumulative before PREV
        r = admin.post(f"{API}/runs", json={"date": PREV, "group_key": st["keys"][0], "planned_meters": 15000, "actual_meters": 15000})
        st["runs"].append(r.json()["id"])
        assert admin.put(f"{API}/line-balance/{DAY}", json={"steamed": 1000, "washed": 500}).status_code == 200
        assert admin.put(f"{API}/line-balance/2031-03-11", json={"steamed": 500}).status_code == 200
        assert admin.put(f"{API}/line-balance/{DAY}", json={"steamed": -1}).status_code == 422
        res = admin.get(f"{API}/line-balance", params={"start": DAY, "days": 3}).json()
        rows = res["rows"]
        assert len(rows) == 3 and res["capacity"]["printer"] == 20000 and res["capacity"]["steamer"] == 65000
        r0 = rows[0]
        assert r0["printed"] == 2800 and r0["steamed"] == 1000
        assert r0["wait_steam"] == round(b_ws + 15000 + 2800 - 1000, 2)
        assert r0["printer_util"] == 0.14 and r0["steamer_load"] == round(1000 / 65000, 3)
        assert "Steam backlog" in r0["flag"]
        assert rows[1]["wait_steam"] == round(r0["wait_steam"] - 500, 2) and rows[1]["wait_wash"] == round(r0["wait_wash"] + 500, 2)


class TestReprintsReports:
    def test_reprints(self, admin, st):
        lid = st["A"]["id"]
        r1 = admin.post(f"{API}/reprints", json={"date": DAY, "lot_id": lid, "meters": 100, "responsibility": "Party", "reason": "TEST"})
        r2 = admin.post(f"{API}/reprints", json={"date": DAY, "lot_id": lid, "meters": 50, "responsibility": "Printing"})
        assert r1.status_code == 200 and r2.status_code == 200 and r1.json()["party"] == PARTY
        st["reprints"] += [r1.json()["id"], r2.json()["id"]]
        assert admin.post(f"{API}/reprints", json={"date": DAY, "lot_id": "nope", "meters": 5}).status_code == 400
        rows = admin.get(f"{API}/reprints", params={"month": "2031-03"}).json()
        mine = {r["id"]: r for r in rows if r["id"] in st["reprints"]}
        assert mine[r1.json()["id"]]["chargeable"] is True and mine[r2.json()["id"]]["chargeable"] is False
        assert mine[r1.json()["id"]]["team"] == st["settings"]["teams"][1]["name"]
        assert all(r["date"].startswith("2031-03") for r in rows)

    def test_teams(self, admin, st):
        t = admin.get(f"{API}/teams", params={"month": "2031-03"}).json()
        row = next(r for r in t["teams"] if r["team"] == st["settings"]["teams"][1]["name"])
        assert row["printed_month"] >= 17800 and row["reprint_month"] >= 150
        assert len(t["teams"]) == 2

    def test_parties(self, admin, st):
        p = next(x for x in admin.get(f"{API}/parties").json() if x["party"] == PARTY)
        assert p["reprint"] == 150 and p["printed"] >= 400 and p["open_lots"] >= 4
        assert p["pending_dispatch"] == round(p["received"] - p["dispatched"], 2)

    def test_capacity(self, admin):
        c = admin.get(f"{API}/capacity").json()
        assert c["print_target"] == 20000
        for r in c["rows"]:
            assert r["needed"] == round(20000 * r["share"])
        loaded = [r for r in c["rows"] if r["load"] is not None]
        assert c["bottleneck"] == max(loaded, key=lambda r: r["load"])["name"]
        assert c["max_print"] == min(r["supports"] for r in c["rows"] if r["supports"])

    def test_dashboard(self, admin):
        d = admin.get(f"{API}/dashboard")
        assert d.status_code == 200
        for k in ("bottleneck", "ready_meters", "days_ready", "waiting_meters", "overdue_lots", "due_soon", "teams", "approval_overdue"):
            assert k in d.json()
        assert d.json()["overdue_lots"] >= 1 and d.json()["approval_overdue"] >= 1


class TestPublicAndDelete:
    def test_public_progress_from_lots(self, admin, st):
        e = admin.post(f"{BASE_URL}/api/enquiries", json={"customer_name": f"TEST_Cust_{TAG}", "fabric_type": "TEST_fab"})
        assert e.status_code == 200, e.text
        eid = e.json()["id"]
        st["enquiries"].append(eid)
        l1 = mk_lot(admin, st, enquiry_id=eid, delivery_date=iso(5))
        l2 = mk_lot(admin, st, enquiry_id=eid, delivery_date=iso(8), pt_done="Y", files_ok=True, sample_approved=True)
        assert l1["enquiry_number"] == e.json().get("enquiry_number")
        tok = admin.post(f"{BASE_URL}/api/share-links/enquiry/{eid}").json()["link"]["token"]
        pub = lambda: requests.get(f"{BASE_URL}/api/public/progress/{tok}").json()
        p = pub()
        assert p["status"] == "received" and p["expected_date"] == iso(8)
        admin.patch(f"{API}/lots/{l1['id']}", json={"pt_done": "Online", "files_ok": True, "sample_approved": True})
        assert pub()["status"] == "scheduled"
        admin.post(f"{API}/designs", json={"lot_id": l1["id"], "design_no": "PUB1", "order_meters": 100, "printed_meters": 50})
        assert pub()["status"] == "in_production"
        d = admin.get(f"{API}/designs", params={"lot_id": l1["id"]}).json()[0]
        admin.put(f"{API}/designs/{d['id']}", json={"printed_meters": 100})
        assert pub()["status"] == "completed"

    def test_delete_lot(self, admin, st):
        lid = st["A"]["id"]
        u = st.get("user")
        if u:
            assert u.delete(f"{API}/lots/{lid}").status_code == 403
        assert admin.delete(f"{API}/lots/{lid}").status_code == 200
        assert admin.get(f"{API}/designs", params={"lot_id": lid}).json() == []
        assert lid not in [l["id"] for l in admin.get(f"{API}/lots").json()]
