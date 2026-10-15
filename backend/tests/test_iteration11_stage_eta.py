# Stage ETA report (iteration 11): /api/reports/stage-eta, /export-csv, /api/user-prefs
import csv
import io
import os
from datetime import date, timedelta

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
EP = f"{BASE_URL}/api/reports/stage-eta"


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return sess


@pytest.fixture(scope="module")
def ref(s):
    stages = s.get(f"{BASE_URL}/api/stages").json()
    depts = s.get(f"{BASE_URL}/api/departments").json()
    return {"stages": {x["id"]: x for x in stages}, "stages_list": sorted(stages, key=lambda x: x.get("order", 0)),
            "depts": {d["name"]: d for d in depts}}


@pytest.fixture(scope="module")
def all_rows(s, fresh_enquiry):
    d = s.get(EP, params={"include_closed": "true", "page_size": 500}).json()
    return d


@pytest.fixture(scope="module")
def fresh_enquiry(s):
    """TEST_ enquiry created today in Quality dept (no hierarchy -> global order) for due_soon/upcoming."""
    r = s.post(f"{BASE_URL}/api/enquiries", json={"customer_name": "TEST_ETA_Cust", "fabric_type": "TEST_ETA_Fab",
                                                   "department": "Quality", "po_no": "TESTPO-ETA-991"})
    assert r.status_code == 200
    e = r.json()
    yield e
    s.delete(f"{BASE_URL}/api/enquiries/{e['id']}")


# --- Auth / structure
def test_requires_auth():
    assert requests.get(EP).status_code == 401
    assert requests.get(f"{EP}/export-csv").status_code == 401
    assert requests.get(f"{BASE_URL}/api/user-prefs/stage_eta_filters").status_code == 401


def test_structure(all_rows):
    d = all_rows
    for k in ["stages", "rows", "total", "summary", "today", "page", "page_size"]:
        assert k in d
    assert d["total"] == len(d["rows"]) and d["total"] > 0
    assert set(d["summary"]) == {"running_delayed", "due_soon", "on_track", "completed_late"}
    r = d["rows"][0]
    for sid in r["stage_sequence"]:
        c = r["cells"][sid]
        assert {"eta", "actual", "status", "lead_time_days", "cum_days"} <= set(c)


# --- ETA math: add_date + cumulative lead time in dept hierarchy order
def test_eta_math(all_rows, ref):
    for r in all_rows["rows"]:
        dept = ref["depts"].get(r["department"])
        h = sorted(dept.get("stage_hierarchy", []), key=lambda x: x.get("order", 0)) if dept else []
        seq = [x["stage_id"] for x in h if x["stage_id"] in ref["stages"]] if h else [x["id"] for x in ref["stages_list"]]
        assert r["stage_sequence"] == seq, r["enquiry_number"]
        base = date.fromisoformat(r["add_date"])
        assert r["add_date"] == r["created_at"][:10]
        cum = 0
        for sid in seq:
            cum += int(ref["stages"][sid].get("lead_time_days") or 0)
            assert r["cells"][sid]["eta"] == (base + timedelta(days=cum)).isoformat(), (r["enquiry_number"], sid)


# --- Cell status rules
def test_cell_statuses(all_rows):
    today = date.fromisoformat(all_rows["today"])
    for r in all_rows["rows"]:
        for sid in r["stage_sequence"]:
            c = r["cells"][sid]
            eta = date.fromisoformat(c["eta"])
            if c["value"]:
                if c["actual"] and date.fromisoformat(c["actual"]) > eta:
                    assert c["status"] == "done_late" and c["days_late"] == (date.fromisoformat(c["actual"]) - eta).days
                else:
                    assert c["status"] == "done_on_time"
            else:
                if eta < today:
                    assert c["status"] == "overdue" and c["days_overdue"] == (today - eta).days
                elif (eta - today).days <= 3:
                    assert c["status"] == "due_soon"
                else:
                    assert c["status"] == "upcoming"


def test_due_soon_and_upcoming_on_fresh_enquiry(s, fresh_enquiry, ref):
    d = s.get(EP, params={"numbers": "TESTPO-ETA-991"}).json()
    assert d["total"] == 1
    r = d["rows"][0]
    statuses = [r["cells"][sid]["status"] for sid in r["stage_sequence"]]
    assert "due_soon" in statuses and "overdue" not in statuses
    assert "due_soon" in r["delay_states"]
    if sum(int(x.get("lead_time_days") or 0) for x in ref["stages_list"]) > 3:
        assert "upcoming" in statuses


# --- Closed handling
def test_closed_default_excluded(s, all_rows):
    d = s.get(EP).json()
    assert all(r["status"] != "closed" for r in d["rows"])
    closed = [r for r in all_rows["rows"] if r["status"] == "closed"]
    assert d["total"] == all_rows["total"] - len(closed)
    dc = s.get(EP, params={"statuses": "closed"}).json()
    assert dc["total"] == len(closed) and all(r["status"] == "closed" for r in dc["rows"])


# --- Individual filters
@pytest.mark.parametrize("param,field", [("departments", "department"), ("customers", "customer_name"),
                                         ("fabric_types", "fabric_type"), ("constructions", "construction"),
                                         ("current_stages", "current_stage_id")])
def test_simple_filters(s, all_rows, param, field):
    vals = [r[field] for r in all_rows["rows"] if r[field]]
    if not vals:
        pytest.skip("no data")
    v = vals[0]
    d = s.get(EP, params={param: v, "include_closed": "true"}).json()
    exp = [r for r in all_rows["rows"] if r[field] == v]
    assert d["total"] == len(exp) and all(r[field] == v for r in d["rows"])


def test_multi_value_or_within_field(s, all_rows):
    depts = sorted({r["department"] for r in all_rows["rows"]})[:2]
    d = s.get(EP, params={"departments": ",".join(depts), "include_closed": "true"}).json()
    assert d["total"] == len([r for r in all_rows["rows"] if r["department"] in depts])


def test_combined_and(s, all_rows):
    r0 = all_rows["rows"][0]
    d = s.get(EP, params={"departments": r0["department"], "customers": r0["customer_name"] or "x",
                          "include_closed": "true"}).json()
    exp = [r for r in all_rows["rows"] if r["department"] == r0["department"] and r["customer_name"] == (r0["customer_name"] or "x")]
    assert d["total"] == len(exp)


def test_assigned_users(s, all_rows):
    uid = all_rows["rows"][0]["assigned_users"][0] if all_rows["rows"][0]["assigned_users"] else None
    if not uid:
        pytest.skip("no assignee")
    d = s.get(EP, params={"assigned_users": uid, "include_closed": "true"}).json()
    assert d["total"] == len([r for r in all_rows["rows"] if uid in r["assigned_users"]])


def test_delay_states(s, all_rows):
    d = s.get(EP, params={"delay_states": "completed_late", "include_closed": "true"}).json()
    assert d["total"] == len([r for r in all_rows["rows"] if "completed_late" in r["delay_states"]])


def test_numbers_paste(s):
    d = s.get(EP, params={"numbers": "22, 18"}).json()
    nums = sorted(str(r["enquiry_number"]) for r in d["rows"])
    print("numbers '22, 18' ->", nums)
    assert "22" in nums and "18" in nums


def test_numbers_exact_no_substring_false_positive(s, all_rows):
    # '1' should ideally match only enquiry #1, not 10..19 (substring matching)
    d = s.get(EP, params={"numbers": "1", "include_closed": "true"}).json()
    nums = sorted(str(r["enquiry_number"]) for r in d["rows"])
    print("numbers '1' ->", nums)
    exp = sorted(str(r["enquiry_number"]) for r in all_rows["rows"] if str(r["enquiry_number"]) == "1"
                 or (r["po_no"] or "").lower().startswith("1") or (r["style_no"] or "").lower().startswith("1"))
    assert nums == exp, f"numbers '1' returned {nums}, expected exact/prefix {exp}"
    assert not {"10", "11", "12", "13", "15", "18"} & set(nums)


def test_add_date_range(s, all_rows):
    dates = sorted({r["add_date"] for r in all_rows["rows"]})
    lo, hi = dates[0], dates[len(dates) // 2]
    d = s.get(EP, params={"add_date_from": lo, "add_date_to": hi, "include_closed": "true"}).json()
    assert d["total"] == len([r for r in all_rows["rows"] if lo <= r["add_date"] <= hi])


def test_eta_range_with_stage(s, all_rows):
    r0 = next(r for r in all_rows["rows"] if len(r["stage_sequence"]) > 1)
    sid = r0["stage_sequence"][1]
    eta = r0["cells"][sid]["eta"]
    d = s.get(EP, params={"eta_from": eta, "eta_to": eta, "eta_stage_id": sid, "include_closed": "true"}).json()
    exp = [r for r in all_rows["rows"] if sid in r["cells"] and r["cells"][sid]["eta"] == eta]
    assert d["total"] == len(exp) and r0["enquiry_id"] in [r["enquiry_id"] for r in d["rows"]]


def test_delayed_only_with_overdue_range(s, all_rows):
    d = s.get(EP, params={"delayed_only": "true", "include_closed": "true"}).json()
    assert d["total"] == len([r for r in all_rows["rows"] if r["overdue_stage_ids"]])
    vals = sorted(r["max_days_overdue"] for r in d["rows"])
    mid = vals[len(vals) // 2]
    d2 = s.get(EP, params={"delayed_only": "true", "overdue_min": mid, "overdue_max": mid + 5, "include_closed": "true"}).json()
    assert all(mid <= r["max_days_overdue"] <= mid + 5 for r in d2["rows"]) and d2["total"] >= 1
    sid = d["rows"][0]["overdue_stage_ids"][0]
    d3 = s.get(EP, params={"delayed_only": "true", "delayed_stage_id": sid, "include_closed": "true"}).json()
    assert all(sid in r["overdue_stage_ids"] for r in d3["rows"])


# --- CSV export
def test_csv_export_matches(s, all_rows):
    dept = all_rows["rows"][0]["department"]
    r = s.get(f"{EP}/export-csv", params={"departments": dept, "include_closed": "true"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers.get("content-disposition", "")
    rows = list(csv.reader(io.StringIO(r.text)))
    js = s.get(EP, params={"departments": dept, "include_closed": "true"}).json()
    assert len(rows) - 1 == js["total"]
    for st in js["stages"]:
        for suf in ("ETA", "Actual", "Status"):
            assert f"{st['name']} {suf}" in rows[0]


# --- User prefs
def test_user_prefs_roundtrip(s):
    # key whitelist since iteration 12: only stage_eta_filters accepted
    key = "stage_eta_filters"
    old = s.get(f"{BASE_URL}/api/user-prefs/{key}").json()["value"]
    val = {"departments": ["Sales"], "numbers": "22"}
    assert s.put(f"{BASE_URL}/api/user-prefs/{key}", json={"value": val}).json() == {"ok": True}
    assert s.get(f"{BASE_URL}/api/user-prefs/{key}").json()["value"] == val
    s.put(f"{BASE_URL}/api/user-prefs/{key}", json={"value": old if isinstance(old, dict) else {}})
    assert s.get(f"{BASE_URL}/api/user-prefs/TEST_missing_key").json()["value"] is None
