# Iteration 40: team moved from customer master to enquiry (required on create/bulk/update), team filters by enquiry team, team master
import io
import os
import uuid
from datetime import date, timedelta

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
load_dotenv("/app/frontend/.env")
BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"
PP = f"{API}/pp"
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
TAG = uuid.uuid4().hex[:6]
CUST = f"TEST_I40 Cust {TAG}"
S = {"enq": [], "po_enq": [], "cust": [], "teams": []}


def iso(n):
    return (date.today() + timedelta(days=n)).isoformat()


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    assert r.status_code == 200, r.text
    return s


@pytest.fixture(scope="module")
def teams(admin):
    r = admin.get(f"{PP}/team-master")
    assert r.status_code == 200
    names = [t["name"] for t in r.json()]
    assert len(names) >= 2, names
    return names


@pytest.fixture(scope="module")
def fab(admin):
    return admin.get(f"{API}/fabric-types").json()[0]["name"]


@pytest.fixture(scope="module", autouse=True)
def cleanup(admin):
    yield
    for e in S["po_enq"]:
        admin.post(f"{PP}/po-okay/{e}/reverse")
    for e in S["enq"]:
        admin.delete(f"{API}/enquiries/{e}")
    for c in S["cust"]:
        admin.delete(f"{API}/customers/{c}")
    for t in S["teams"]:
        admin.delete(f"{PP}/team-master/{t}")


def mk(admin, fab, team, cust=CUST):
    r = admin.post(f"{API}/enquiries", json={"customer_name": cust, "fabric_type": fab, "department": "Sales", "team": team})
    if r.status_code == 200:
        S["enq"].append(r.json()["id"])
    return r


# ---- create ----
def test_create_without_team_400(admin, fab):
    r = admin.post(f"{API}/enquiries", json={"customer_name": CUST, "fabric_type": fab, "department": "Sales"})
    assert r.status_code == 400 and "Team is required" in r.json()["detail"]
    r = mk(admin, fab, "   ")
    assert r.status_code == 400


def test_create_unknown_team_400(admin, fab):
    r = mk(admin, fab, f"TEST_NoSuch_{TAG}")
    assert r.status_code == 400, r.text


def test_create_valid_team(admin, fab, teams):
    r = mk(admin, fab, teams[0])
    assert r.status_code == 200, r.text
    assert r.json()["team"] == teams[0]
    g = admin.get(f"{API}/enquiries/{r.json()['id']}").json()
    assert g["team"] == teams[0]
    S["a"] = r.json()
    r2 = mk(admin, fab, teams[1])
    assert r2.status_code == 200
    S["b"] = r2.json()


# ---- bulk ----
def test_bulk_team(admin, fab, teams):
    files = [("files", ("t.png", io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * 64), "image/png"))]
    base = {"customer_name": CUST, "fabric_type": fab, "department": "Sales"}
    r = admin.post(f"{API}/enquiries/bulk", data=base, files=files)
    assert r.status_code == 400 and "Team" in r.text
    files = [("files", ("t.png", io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * 64), "image/png"))]
    r = admin.post(f"{API}/enquiries/bulk", data={**base, "team": "TEST_bogus"}, files=files)
    assert r.status_code == 400
    files = [("files", ("t.png", io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * 64), "image/png"))]
    r = admin.post(f"{API}/enquiries/bulk", data={**base, "team": teams[1]}, files=files)
    assert r.status_code == 200, r.text
    body = r.json()
    created = body if isinstance(body, list) else body.get("enquiries") or body.get("created") or []
    ids = [e["id"] for e in created] if created and isinstance(created[0], dict) else []
    if not ids:
        ids = [e["id"] for e in mdb.enquiries.find({"customer_name": CUST, "team": teams[1], "id": {"$ne": S["b"]["id"]}}, {"id": 1})]
    assert ids, body
    S["enq"] += ids
    for i in ids:
        assert admin.get(f"{API}/enquiries/{i}").json()["team"] == teams[1]


# ---- update ----
def test_update_team(admin, teams):
    eid = S["a"]["id"]
    r = admin.put(f"{API}/enquiries/{eid}", json={"team": ""})
    assert r.status_code == 400
    r = admin.put(f"{API}/enquiries/{eid}", json={"team": "TEST_bogus"})
    assert r.status_code == 400
    r = admin.put(f"{API}/enquiries/{eid}", json={"team": teams[1]})
    assert r.status_code == 200, r.text
    assert admin.get(f"{API}/enquiries/{eid}").json()["team"] == teams[1]
    r = admin.put(f"{API}/enquiries/{eid}", json={"team": teams[0]})
    assert r.status_code == 200


def test_update_legacy_without_team(admin, fab):
    r = mk(admin, fab, "Kiran" if False else admin.get(f"{PP}/team-master").json()[0]["name"])
    eid = r.json()["id"]
    mdb.enquiries.update_one({"id": eid}, {"$unset": {"team": ""}})
    r = admin.put(f"{API}/enquiries/{eid}", json={"notes": "TEST legacy", "stage_values": {}})
    assert r.status_code == 200, r.text
    assert admin.get(f"{API}/enquiries/{eid}").json()["notes"] == "TEST legacy"
    S["legacy"] = eid


# ---- customers ----
def test_customer_no_team(admin):
    r = admin.post(f"{API}/customers", json={"name": CUST, "team": "Kiran"})
    assert r.status_code == 200, r.text
    c = r.json()
    S["cust"].append(c["id"])
    assert "team" not in c
    r = admin.put(f"{API}/customers/{c['id']}", json={"whatsapp": "9999999999", "team": "Mahesh"})
    assert r.status_code == 200, r.text
    assert "team" not in mdb.customers.find_one({"id": c["id"]})
    assert mdb.customers.count_documents({"team": {"$exists": True}}) == 0


# ---- team filters via PO okay jobs ----
def test_team_filters(admin, teams):
    a, b = S["a"], S["b"]
    pos = {}
    for e, nm in ((a, "A"), (b, "B")):
        po = f"TEST_PO_I40{nm}_{TAG}"
        r = admin.post(f"{PP}/po-okay/{e['id']}", json={"po_no": po, "width": 58, "quality": e["fabric_type"], "gsm": 200,
                                                        "delivery_date": iso(40), "designs": [{"design_no": f"TEST_I40{nm}_{TAG}", "order_qty": 50}]})
        assert r.status_code == 200, r.text
        S["po_enq"].append(e["id"])
        pos[nm] = po
    ta, tb = teams[0], teams[1]
    # jobs
    ja = admin.get(f"{API}/ppt/jobs", params={"team": ta}).json()
    jb = admin.get(f"{API}/ppt/jobs", params={"team": tb}).json()
    assert any(j["design_no"] == f"TEST_I40A_{TAG}" for j in ja)
    assert not any(j["design_no"] == f"TEST_I40B_{TAG}" for j in ja)
    assert any(j["design_no"] == f"TEST_I40B_{TAG}" for j in jb)
    jn = admin.get(f"{API}/ppt/jobs", params={"team": "__none__"}).json()
    assert not any(j["customer_name"] == CUST for j in jn)
    # designs
    da = admin.get(f"{PP}/designs", params={"team": ta}).json()
    dlist = da if isinstance(da, list) else da.get("designs", [])
    assert any(d["design_no"] == f"TEST_I40A_{TAG}" for d in dlist)
    assert not any(d["design_no"] == f"TEST_I40B_{TAG}" for d in dlist)
    # pos
    pa = admin.get(f"{PP}/pos", params={"team": ta, "status": "all"}).json()
    rows = {r["po_no"]: r for r in pa}
    assert pos["A"] in rows and pos["B"] not in rows
    assert rows[pos["A"]]["teams"] == [ta]
    pb = admin.get(f"{PP}/pos", params={"team": tb, "status": "all"}).json()
    assert pos["B"] in {r["po_no"] for r in pb}
    ex = admin.get(f"{PP}/pos/export", params={"team": ta, "status": "all"})
    assert ex.status_code == 200 and len(ex.content) > 100
    # board/daily
    job = mdb.ppt_jobs.find_one({"design_no": f"TEST_I40A_{TAG}"}, {"_id": 0})
    dates = sorted(p["date"] for o in job["ops"] for p in o.get("planned", []))
    S["dates"] = dates
    if not dates:
        pytest.skip("job not scheduled - board check skipped")
    bd = admin.get(f"{API}/ppt/board", params={"start": dates[0], "days": 30, "team": ta}).json()
    items = [i for c in bd["cells"].values() for i in c["items"]]
    assert any(i["job_id"] == job["id"] and i["team"] == ta for i in items)
    assert not any(i["design_no"] == f"TEST_I40B_{TAG}" for i in items)
    bd2 = admin.get(f"{API}/ppt/board", params={"start": dates[0], "days": 30, "team": tb}).json()
    items2 = [i for c in bd2["cells"].values() for i in c["items"]]
    assert not any(i["job_id"] == job["id"] for i in items2)
    dy = admin.get(f"{API}/ppt/daily", params={"day": dates[0], "team": ta}).json()
    di = [i for m in dy for i in m["items"]]
    assert any(i["job_id"] == job["id"] and i["team"] == ta for i in di)
    dy2 = admin.get(f"{API}/ppt/daily", params={"day": dates[0], "team": tb}).json()
    assert not any(i["job_id"] == job["id"] for m in dy2 for i in m["items"])
    ex = admin.get(f"{API}/ppt/daily/export", params={"day": dates[0], "team": ta})
    assert ex.status_code == 200
    mt = admin.get(f"{API}/ppt/moved-today", params={"team": ta})
    assert mt.status_code == 200
    assert all(m.get("enquiry_id") in mdb.enquiries.distinct("id", {"team": ta}) for m in mt.json()["moved"])


def test_jobs_enquiry_and_team_combined(admin, teams):
    # enquiry_id filter must not be lost when team also given
    r = admin.get(f"{API}/ppt/jobs", params={"enquiry_id": S["a"]["id"], "team": teams[0]}).json()
    assert r and all(j.get("enquiry_id") == S["a"]["id"] for j in r), [j.get("enquiry_id") for j in r][:5]


# ---- team master ----
def test_team_master(admin, teams, fab):
    lst = admin.get(f"{PP}/team-master").json()
    assert all("enquiries" in t for t in lst)
    old = f"TEST_T{TAG}"
    r = admin.post(f"{PP}/team-master", json={"name": old})
    assert r.status_code == 200, r.text
    S["teams"].append(old)
    e = mk(admin, fab, old)
    assert e.status_code == 200, e.text
    eid = e.json()["id"]
    cnt = {t["name"]: t["enquiries"] for t in admin.get(f"{PP}/team-master").json()}
    assert cnt[old] == 1
    new = f"TEST_U{TAG}"
    r = admin.put(f"{PP}/team-master/{old}", json={"name": new})
    assert r.status_code == 200, r.text
    S["teams"] = [new]
    assert admin.get(f"{API}/enquiries/{eid}").json()["team"] == new
    r = admin.delete(f"{PP}/team-master/{new}")
    assert r.status_code == 400
    assert admin.put(f"{API}/enquiries/{eid}", json={"team": teams[0]}).status_code == 200
    r = admin.delete(f"{PP}/team-master/{new}")
    assert r.status_code == 200
    S["teams"] = []
    assert new not in [t["name"] for t in admin.get(f"{PP}/team-master").json()]
