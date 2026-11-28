import os, sys, json, uuid, requests
from datetime import date, timedelta
B = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')
s = requests.Session(); s.post(f"{B}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
if sys.argv[1] == "setup":
    T = uuid.uuid4().hex[:5]
    iso = lambda n: (date.today() + timedelta(days=n)).isoformat()
    lot = s.post(f"{B}/api/pp/lots", json={"inward_date": iso(-1), "party": f"TEST_UIParty_{T}", "quality": f"TEST_UIQ_{T}", "width": 44,
        "meters_received": 3000, "delivery_date": iso(12), "priority": "Normal", "pt_done": "Online", "files_ok": True, "sample_approved": True}).json()
    s.post(f"{B}/api/pp/designs/bulk", json={"lot_id": lot["id"], "rows": [{"design_no": f"TEST_UID1_{T}", "order_meters": 800}, {"design_no": f"TEST_UID2_{T}", "order_meters": 600}]})
    ds = s.get(f"{B}/api/pp/designs", params={"lot_id": lot["id"]}).json()
    u = s.post(f"{B}/api/users", json={"email": f"test_uistaff_{T}@example.com", "password": "staff123", "name": f"TEST_UIStaff_{T}", "role": "sales"}).json()
    print(json.dumps({"tag": T, "lot": lot["id"], "designs": {d["design_no"]: d["id"] for d in ds}, "user": u["_id"], "email": u["email"]}))
else:
    st = json.load(open("/tmp/ui19.json"))
    jobs = s.get(f"{B}/api/ppt/jobs").json()
    for j in jobs:
        if j.get("design_id") in st["designs"].values() or st["tag"] in j.get("design_no", ""):
            print("del job", j["job_no"], s.delete(f"{B}/api/ppt/jobs/{j['id']}").status_code)
    print("del lot", s.delete(f"{B}/api/pp/lots/{st['lot']}").status_code)
    print("del user", s.delete(f"{B}/api/users/{st['user']}").status_code)
