import os
import requests

U = open('/app/frontend/.env').read().split('REACT_APP_BACKEND_URL=')[1].split()[0].rstrip('/') + '/api'
s = requests.Session()
s.post(f"{U}/auth/login", json={"email": "admin@example.com", "password": "admin123"})
print("run", s.delete(f"{U}/pp/runs/9cdbb6ca85cdaea1").status_code)
for j in s.get(f"{U}/ppt/jobs", params={"search": "TEST_UI_LineJob"}).json():
    print("job", j["job_no"], s.delete(f"{U}/ppt/jobs/{j['id']}").status_code)
for m in s.get(f"{U}/ppt/machines").json():
    if m["name"] == "TEST_UI_Stage":
        print("machine", s.delete(f"{U}/ppt/machines/{m['id']}").status_code)
for c in s.get(f"{U}/customers").json():
    if c["name"] in ("TEST_UIC_1", "TEST_UIC_2"):
        print("cust", c["name"], s.delete(f"{U}/customers/{c['id']}").status_code)
LOT = "3a4b41bb05660421"
for d in s.get(f"{U}/pp/designs", params={"lot_id": LOT}).json():
    print("design", s.delete(f"{U}/pp/designs/{d['id']}").status_code)
print("lot", s.delete(f"{U}/pp/lots/{LOT}").status_code)
# leftovers check
print("TEST customers left:", [c["name"] for c in s.get(f"{U}/customers").json() if c["name"].upper().startswith("TEST_")])
print("TEST machines left:", [m["name"] for m in s.get(f"{U}/ppt/machines").json() if m["name"].startswith("TEST_")])
print("TEST jobs left:", [j["job_no"] for j in s.get(f"{U}/ppt/jobs", params={"search": "TEST_"}).json()])
print("TEST lots left:", [l["lot_no"] for l in s.get(f"{U}/pp/lots", params={"status": "all"}).json() if l["party"].startswith("TEST_")])
