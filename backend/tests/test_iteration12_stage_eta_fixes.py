# Stage ETA report retest (iteration 12): numbers matching, facets, prefs validation, delay-state logic
import os

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
EP = f"{BASE_URL}/api/reports/stage-eta"
PREFS = f"{BASE_URL}/api/user-prefs"


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return sess


@pytest.fixture(scope="module")
def all_rows(s):
    return s.get(EP, params={"include_closed": "true", "page_size": 500}).json()


def _expected_numbers(rows, tokens):
    out = set()
    for r in rows:
        n = str(r["enquiry_number"]).lower()
        po, st = (r["po_no"] or "").lower(), (r["style_no"] or "").lower()
        if any(t == n or (po and po.startswith(t)) or (st and st.startswith(t)) for t in tokens):
            out.add(str(r["enquiry_number"]))
    return out


# --- Fix 1: numbers exact on enquiry_number, prefix on po/style
def test_numbers_one_exact(s, all_rows):
    d = s.get(EP, params={"numbers": "1", "include_closed": "true"}).json()
    nums = {str(r["enquiry_number"]) for r in d["rows"]}
    for bad in ["10", "11", "12", "13", "15", "18"]:
        if bad != "14":
            assert bad not in nums or bad in _expected_numbers(all_rows["rows"], ["1"])
    assert "1" in nums
    assert nums == _expected_numbers(all_rows["rows"], ["1"])


def test_numbers_paste_list(s, all_rows):
    d = s.get(EP, params={"numbers": "2, 3"}).json()
    nums = {str(r["enquiry_number"]) for r in d["rows"]}
    print("'2, 3' ->", sorted(nums))
    assert {"2", "3"} <= nums
    assert "12" not in nums and "22" not in nums
    open_rows = [r for r in all_rows["rows"] if r["status"] != "closed"]
    assert nums == _expected_numbers(open_rows, ["2", "3"])


def test_numbers_po_prefix_case_insensitive(s, all_rows):
    d = s.get(EP, params={"numbers": "po-ui", "include_closed": "true"}).json()
    exp = {str(r["enquiry_number"]) for r in all_rows["rows"] if (r["po_no"] or "").lower().startswith("po-ui")}
    assert exp and {str(r["enquiry_number"]) for r in d["rows"]} == exp


# --- Fix 2: facets
def test_facets_present(all_rows):
    f = all_rows["facets"]
    assert set(f) == {"customers", "fabric_types", "constructions"}
    assert "Test Customer" in f["customers"] and "Cotton LINEN" in f["fabric_types"]
    assert f["customers"] == sorted(f["customers"])


# --- Fix 3: prefs validation + whitelist
def test_prefs_non_object_422(s):
    assert s.put(f"{PREFS}/stage_eta_filters", json=[1, 2]).status_code == 422
    assert s.put(f"{PREFS}/stage_eta_filters", json={"value": [1, 2]}).status_code == 422


def test_prefs_unknown_key_400(s):
    r = s.put(f"{PREFS}/bogus", json={"value": {"a": 1}})
    assert r.status_code == 400


def test_prefs_roundtrip(s):
    old = s.get(f"{PREFS}/stage_eta_filters").json()["value"]
    val = {"departments": ["TEST_dept"], "numbers": "22"}
    r = s.put(f"{PREFS}/stage_eta_filters", json={"value": val})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert s.get(f"{PREFS}/stage_eta_filters").json()["value"] == val
    s.put(f"{PREFS}/stage_eta_filters", json={"value": old if isinstance(old, dict) else {}})


def test_prefs_unauth():
    assert requests.put(f"{PREFS}/stage_eta_filters", json={"value": {}}).status_code == 401


# --- Fix 4: completed_late does not imply on_track
def test_completed_late_not_on_track(s, all_rows):
    for r in all_rows["rows"]:
        assert not ({"completed_late", "on_track"} <= set(r["delay_states"])), r["enquiry_number"]
    only_late = [r["enquiry_id"] for r in all_rows["rows"] if r["delay_states"] == ["completed_late"]]
    d = s.get(EP, params={"delay_states": "on_track", "include_closed": "true"}).json()
    ids = {r["enquiry_id"] for r in d["rows"]}
    assert not (set(only_late) & ids)
    assert all_rows["summary"]["on_track"] == len([r for r in all_rows["rows"] if "on_track" in r["delay_states"]])
    assert all_rows["summary"]["completed_late"] == len([r for r in all_rows["rows"] if "completed_late" in r["delay_states"]])
