# Setup/cleanup helper for iteration 28 UI test: TEST fabric template + started line job
import os, sys, json, requests
from datetime import date
B = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
s = requests.Session()
s.post(f"{B}/auth/login", json={"email": "admin@example.com", "password": "admin123"})
SING, PRE, PRN = "599afad2199127c1", "099d26588185438d", "8d64690a162aeff9"
if sys.argv[1] == "setup":
    fab = "TEST_UI28"
    t = s.post(f"{B}/ppt/templates", json={"name": fab, "fabric_type": fab, "route": [SING, PRE, PRN]}).json()
    j = s.post(f"{B}/ppt/jobs", json={"design_no": "TEST_UI28_D", "fabric_type": fab, "metres": 300,
                                      "start_date": date.today().isoformat(), "route": [SING, PRE, PRN]}).json()
    s.put(f"{B}/ppt/jobs/{j['id']}/ops/{j['ops'][0]['id']}", json={"status": "done"})
    print(json.dumps({"tpl": t["id"], "job": j["id"], "job_no": j["job_no"], "op0": j["ops"][0]["id"]}))
elif sys.argv[1] == "show":
    j = s.get(f"{B}/ppt/jobs/{sys.argv[2]}").json()
    print(json.dumps([(o["id"], o["machine_id"], o["status"]) for o in j["ops"]]))
else:
    for t in s.get(f"{B}/ppt/templates").json():
        if t["fabric_type"] == "TEST_UI28":
            print("del tpl", s.delete(f"{B}/ppt/templates/{t['id']}").status_code)
    for jid in sys.argv[2:]:
        print("del job", s.delete(f"{B}/ppt/jobs/{jid}").status_code)
