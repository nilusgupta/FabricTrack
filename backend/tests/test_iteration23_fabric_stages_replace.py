# Iteration 23: fabric line stages – POST/PUT /api/ppt/templates replace same-fabric rows instead of "name already exists"
import os
import uuid

import pytest
pytestmark = pytest.mark.skip(reason="Retired: routes are named presets; edits apply to new jobs only (iteration 37)")
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api/ppt"
TAG = uuid.uuid4().hex[:6]


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return s


@pytest.fixture(scope="module")
def created(admin):
    ids = []
    yield ids
    for i in ids:
        admin.delete(f"{API}/templates/{i}")


@pytest.fixture(scope="module")
def mids(admin):
    m = admin.get(f"{API}/machines").json()
    if len(m) < 3:
        pytest.skip("need 3 machines")
    return [x["id"] for x in m[:3]]


def _ids(admin):
    return {t["id"]: t for t in admin.get(f"{API}/templates").json()}


def _post(admin, created, body):
    r = admin.post(f"{API}/templates", json=body)
    assert r.status_code == 200, r.text
    created.append(r.json()["id"])
    return r.json()


class TestReplace:
    def test_legacy_collision_put_replaces(self, admin, created, mids):
        fab = f"TEST Cotton {TAG}"
        # POST now replaces too, so seed the legacy collision state straight into mongo
        from pymongo import MongoClient
        from dotenv import dotenv_values
        env = dotenv_values("/app/backend/.env")
        col = MongoClient(env["MONGO_URL"])[env["DB_NAME"]].ppt_templates
        a = {"id": f"TESTa_{TAG}", "name": f"{fab} route", "fabric_type": fab, "quality": "", "route": mids[:2]}
        b = {"id": f"TESTb_{TAG}", "name": fab, "fabric_type": "", "quality": "", "route": mids[:2]}
        col.insert_many([dict(a), dict(b)])
        created += [a["id"], b["id"]]
        assert a["id"] in _ids(admin) and b["id"] in _ids(admin)
        # edit screen sends name=fabric_type=fab for the owner row
        r = admin.put(f"{API}/templates/{a['id']}", json={"name": fab, "fabric_type": fab, "quality": "", "route": [mids[2], mids[0]]})
        assert r.status_code == 200, r.text
        assert r.json()["route"] == [mids[2], mids[0]] and r.json()["name"] == fab
        all_t = _ids(admin)
        assert b["id"] not in all_t and a["id"] in all_t
        same = [t for t in all_t.values() if (t.get("fabric_type") or t["name"]).lower() == fab.lower()]
        assert len(same) == 1

    def test_post_case_insensitive_replaces(self, admin, created, mids):
        fab = f"TEST Linen {TAG}"
        a = _post(admin, created, {"name": fab, "fabric_type": fab, "route": mids[:1]})
        b = _post(admin, created, {"name": fab.upper(), "fabric_type": fab.upper(), "route": mids[1:2]})
        all_t = _ids(admin)
        assert a["id"] not in all_t and b["id"] in all_t

    def test_put_unknown_404_and_no_side_effect(self, admin, created, mids):
        fab = f"TEST Silk {TAG}"
        a = _post(admin, created, {"name": fab, "fabric_type": fab, "route": mids[:1]})
        r = admin.put(f"{API}/templates/nonexistent_{TAG}", json={"name": fab, "fabric_type": fab, "route": mids[:1]})
        assert r.status_code == 404
        assert a["id"] in _ids(admin)  # 404 must not drop the other row

    def test_empty_route_422_and_no_side_effect(self, admin, created, mids):
        fab = f"TEST Wool {TAG}"
        a = _post(admin, created, {"name": fab, "fabric_type": fab, "route": mids[:1]})
        r = admin.put(f"{API}/templates/{a['id']}", json={"name": fab, "fabric_type": fab, "route": []})
        assert r.status_code == 422
        assert isinstance(r.json()["detail"], list)
        assert admin.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": []}).status_code == 422
        assert a["id"] in _ids(admin)

    def test_bad_machine_400_and_no_side_effect(self, admin, created, mids):
        fab = f"TEST Rayon {TAG}"
        a = _post(admin, created, {"name": fab, "fabric_type": fab, "route": mids[:1]})
        r = admin.post(f"{API}/templates", json={"name": fab, "fabric_type": fab, "route": ["nope_machine"]})
        assert r.status_code == 400
        assert a["id"] in _ids(admin)

    def test_blank_name_400(self, admin, mids):
        assert admin.post(f"{API}/templates", json={"name": "  ", "fabric_type": "", "route": mids[:1]}).status_code == 400

    def test_other_fabric_untouched(self, admin, created, mids):
        f1, f2 = f"TEST Denim {TAG}", f"TEST Twill {TAG}"
        a = _post(admin, created, {"name": f1, "fabric_type": f1, "route": mids[:1]})
        b = _post(admin, created, {"name": f2, "fabric_type": f2, "route": mids[:1]})
        r = admin.put(f"{API}/templates/{a['id']}", json={"name": f1, "fabric_type": f1, "route": mids[:2]})
        assert r.status_code == 200
        assert b["id"] in _ids(admin)

    def test_delete(self, admin, created, mids):
        fab = f"TEST Del {TAG}"
        a = _post(admin, created, {"name": fab, "fabric_type": fab, "route": mids[:1]})
        assert admin.delete(f"{API}/templates/{a['id']}").status_code == 200
        assert a["id"] not in _ids(admin)
