# Setup/teardown helper for iteration 31 UI test: python ui31_setup.py setup|teardown
import json
import os
import sys
from datetime import date

import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
SING, PRE = "599afad2199127c1", "099d26588185438d"
STATE = "/tmp/ui31.json"
FIELDS = ["name", "process", "daily_capacity", "off_days", "order", "is_active", "role", "share",
          "speed_m_min", "ends", "lead_time_days", "responsible_users"]
s = requests.Session()
assert s.post(f"{BASE}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"}).status_code == 200

if sys.argv[1] == "setup":
    orig = next(m for m in s.get(f"{BASE}/api/ppt/machines").json() if m["id"] == SING)
    u = s.post(f"{BASE}/api/users", json={"email": "test_ui31@example.com", "password": "Passw0rd!", "name": "TEST_UI31 Person",
                                          "role": "sales", "department": "Sales"}).json()
    j = s.post(f"{BASE}/api/ppt/jobs", json={"design_no": "TEST_UI31", "metres": 100, "start_date": date.today().isoformat(),
                                             "route": [SING, PRE]}).json()
    st = {"uid": u["_id"], "job": j["id"], "job_no": j["job_no"], "op0": j["ops"][0]["id"], "op1": j["ops"][1]["id"],
          "machine": {k: orig[k] for k in FIELDS if k in orig}}
    json.dump(st, open(STATE, "w"))
    print(json.dumps({k: v for k, v in st.items() if k != "machine"}))
elif sys.argv[1] == "show":
    st = json.load(open(STATE))
    print(json.dumps(s.get(f"{BASE}/api/ppt/jobs/{st['job']}").json()["ops"], indent=0)[:1500])
    print(next(m for m in s.get(f"{BASE}/api/ppt/machines").json() if m["id"] == SING)["responsible_users"])
else:
    st = json.load(open(STATE))
    print(s.put(f"{BASE}/api/ppt/machines/{SING}", json=st["machine"]).status_code)
    print(s.delete(f"{BASE}/api/ppt/jobs/{st['job']}").status_code)
    print(s.delete(f"{BASE}/api/users/{st['uid']}").status_code)
