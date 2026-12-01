# Report status (open/closed) filter + excel export tests
import os
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    tok = r.json().get("token") or r.json().get("access_token")
    if tok:
        sess.headers["Authorization"] = f"Bearer {tok}"
    return sess


def _rows(d):
    return d if isinstance(d, list) else (d.get("enquiries") or d.get("data") or [])


def test_all_open_closed_partition(s):
    a = s.get(f"{BASE_URL}/api/reports/enquiries"); assert a.status_code == 200
    o = s.get(f"{BASE_URL}/api/reports/enquiries", params={"status": "open"}); assert o.status_code == 200
    c = s.get(f"{BASE_URL}/api/reports/enquiries", params={"status": "closed"}); assert c.status_code == 200
    A, O, C = _rows(a.json()), _rows(o.json()), _rows(c.json())
    print(len(A), len(O), len(C))
    assert len(C) > 0
    assert all(e.get("status") == "closed" for e in C)
    assert all(e.get("status") != "closed" for e in O)
    assert len(A) == len(O) + len(C)
    assert {e["id"] for e in A} == {e["id"] for e in O} | {e["id"] for e in C}


def test_invalid_status_ignored(s):
    a = s.get(f"{BASE_URL}/api/reports/enquiries")
    x = s.get(f"{BASE_URL}/api/reports/enquiries", params={"status": "bogus"})
    assert x.status_code == 200
    assert len(_rows(x.json())) == len(_rows(a.json()))


def test_status_combined_with_created_by(s):
    me = s.get(f"{BASE_URL}/api/auth/me").json()
    uid = me.get("_id") or me.get("id") or (me.get("user") or {}).get("_id")
    r = s.get(f"{BASE_URL}/api/reports/enquiries", params={"status": "closed", "created_by": uid})
    assert r.status_code == 200
    rows = _rows(r.json())
    assert all(e.get("status") == "closed" and e.get("created_by") == uid for e in rows)


@pytest.mark.parametrize("st", ["", "open", "closed"])
def test_export_excel_status(s, st):
    params = {"status": st} if st else {}
    r = s.get(f"{BASE_URL}/api/reports/export-excel", params=params)
    assert r.status_code == 200
    assert r.content[:2] == b"PK"


def test_export_excel_closed_row_count(s):
    import io
    try:
        import openpyxl
    except ImportError:
        pytest.skip("openpyxl missing")
    c = _rows(s.get(f"{BASE_URL}/api/reports/enquiries", params={"status": "closed"}).json())
    r = s.get(f"{BASE_URL}/api/reports/export-excel", params={"status": "closed"})
    ws = openpyxl.load_workbook(io.BytesIO(r.content)).active
    nonempty = [row for row in ws.iter_rows(values_only=True) if any(v not in (None, "") for v in row)]
    print("excel rows", ws.max_row, len(nonempty), "closed", len(c))
    assert len(c) <= len(nonempty) <= len(c) + 3
