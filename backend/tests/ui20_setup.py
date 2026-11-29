# UI iteration 20 helper: `setup` creates TEST enquiry + lot; `cleanup` removes everything recorded in /tmp/ui20.json
import json
import os
import sys
from datetime import date, timedelta

import requests

B = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
F = "/tmp/ui20.json"
s = requests.Session()
s.post(f"{B}/auth/login", json={"email": "admin@example.com", "password": "admin123"}).raise_for_status()

if sys.argv[1] == "setup":
    e = s.post(f"{B}/enquiries", json={"customer_name": "TEST_UI20_Cust", "fabric_type": "Cotton Drill"}).json()
    lot = s.post(f"{B}/pp/lots", json={"inward_date": date.today().isoformat(), "party": "TEST_UI20_Cust", "quality": "Cotton Drill",
                                       "width": 58, "meters_received": 2000, "delivery_date": (date.today() + timedelta(days=25)).isoformat(),
                                       "priority": "Normal", "pt_done": "Online", "files_ok": True, "sample_approved": True}).json()
    json.dump({"enq": e["id"], "enq_no": e["enquiry_number"], "lot": lot["id"], "lot_no": lot["lot_no"]}, open(F, "w"))
    print(open(F).read())
else:
    st = json.load(open(F))
    designs = s.get(f"{B}/pp/designs", params={"enquiry_id": st["enq"]}).json()
    for d in designs:
        if d.get("line_job_id"):
            print("job", s.delete(f"{B}/ppt/jobs/{d['line_job_id']}").status_code)
        print("design", s.delete(f"{B}/pp/designs/{d['id']}").status_code)
    for t in s.get(f"{B}/ppt/templates").json():
        if t["id"] in st.get("tpls", []):
            print("tpl", s.delete(f"{B}/ppt/templates/{t['id']}").status_code)
    for j in st.get("jobs", []):
        print("job", s.delete(f"{B}/ppt/jobs/{j}").status_code)
    print("lot", s.delete(f"{B}/pp/lots/{st['lot']}").status_code)
    print("enq", s.delete(f"{B}/enquiries/{st['enq']}").status_code)
