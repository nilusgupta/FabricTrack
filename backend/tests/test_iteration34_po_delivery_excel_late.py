# Iteration 34: PO delivery change + re-plan all line jobs, PO list Excel export, late PO list (dashboard card source)
import io
import os
from datetime import date, timedelta
from urllib.parse import quote

import pytest
import requests
from openpyxl import load_workbook
from pymongo import MongoClient

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
PP = f"{API}/pp"
ADMIN = {"email": "admin@example.com", "password": "admin123"}
PO = "TPD/1"  # existing test PO prepared by main agent (jobs PPT-0435/0436)
ENC = quote(PO, safe="")
ENQ = "e92c0efe695591a070929d81"


def iso(n):
    return (date.today() + timedelta(days=n)).isoformat()


def _db():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json=ADMIN)
    if r.status_code != 200:
        pytest.skip("login failed")
    if s.get(f"{PP}/po/{ENC}").status_code != 200:
        pytest.skip("test PO TPD/1 missing")
    return s


def _xlsx(resp):
    ws = load_workbook(io.BytesIO(resp.content)).active
    return [list(r) for r in ws.iter_rows(values_only=True)]


# --- PO delivery change: validation
class TestPoDeliveryValidation:
    def test_unknown_po_404(self, admin):
        r = admin.post(f"{PP}/po/{quote('NOPE/XYZ/999', safe='')}/delivery", json={"delivery_date": iso(10)})
        assert r.status_code == 404
        assert "not found" in r.json()["detail"].lower()

    def test_invalid_date_400(self, admin):
        r = admin.post(f"{PP}/po/{ENC}/delivery", json={"delivery_date": "bad-date"})
        assert r.status_code == 400

    def test_unauth_401(self):
        r = requests.post(f"{PP}/po/{ENC}/delivery", json={"delivery_date": iso(10)})
        assert r.status_code == 401


# --- PO delivery change: re-plan all line jobs
class TestPoDeliveryReplan:
    def test_far_date_on_time(self, admin):
        due = iso(30)
        r = admin.post(f"{PP}/po/{ENC}/delivery", json={"delivery_date": due})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["delivery_date"] == due
        assert sorted(d["jobs"]) == ["PPT-0435", "PPT-0436"]
        assert d["late"] == []
        po = admin.get(f"{PP}/po/{ENC}").json()
        assert po["delivery_date"] == due
        assert po["is_late"] is False
        assert po["eta_date"] and po["eta_date"] <= due
        db = _db()
        for j in db.ppt_jobs.find({"job_no": {"$in": d["jobs"]}}, {"_id": 0}):
            assert j["due_date"] == due
            assert j.get("plan_mode") == "backward"
            last = j["change_log"][-1]
            assert last["new"] == due and last["via"] == f"PO {PO}"
            ends = [p["date"] for o in j["ops"] for p in o.get("planned", [])]
            assert max(ends) <= due
        assert db.enquiries.find_one({"id": ENQ})["po_del_date"] == due
        for ds in db.pp_designs.find({"po_no": PO}):
            assert ds["delivery_date"] == due
        # not in late list now
        late = admin.get(f"{PP}/pos", params={"status": "late"}).json()
        assert PO not in [x["po_no"] for x in late]

    def test_tight_date_late(self, admin):
        due = iso(1)
        r = admin.post(f"{PP}/po/{ENC}/delivery", json={"delivery_date": due})
        assert r.status_code == 200, r.text
        d = r.json()
        assert len(d["late"]) >= 1
        po = admin.get(f"{PP}/po/{ENC}").json()
        assert po["delivery_date"] == due and po["is_late"] is True
        late = admin.get(f"{PP}/pos", params={"status": "late"}).json()
        row = next(x for x in late if x["po_no"] == PO)
        assert row["delivery_date"] == due and row["is_late"]


# --- PO list Excel export
class TestPoListExport:
    @pytest.mark.parametrize("status", ["open", "late", "all"])
    def test_export(self, admin, status):
        r = admin.get(f"{PP}/pos/export", params={"status": status})
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers["content-type"]
        assert f"po-list-{status}" in r.headers.get("content-disposition", "")
        rows = _xlsx(r)
        assert rows[2][:3] == ["PO", "Customer", "Quality"]
        api_rows = admin.get(f"{PP}/pos", params={"status": status}).json()
        assert len(rows) - 3 == len(api_rows)
        pos = [x[0] for x in rows[3:]]
        if status in ("late", "open", "all"):
            assert PO in pos  # TPD/1 is late at this point
        tpd = next(x for x in rows[3:] if x[0] == PO)
        assert tpd[10] == "Late"

    def test_export_unauth(self):
        r = requests.get(f"{PP}/pos/export", params={"status": "open"})
        assert r.status_code == 401
