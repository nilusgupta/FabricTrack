# Setup/teardown helper for iteration 32 UI test (multi-enquiry PO): python ui32_setup.py setup|teardown
import json
import os
import sys
import uuid

import requests

BASE = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
STATE = "/tmp/ui32.json"
s = requests.Session()
assert s.post(f"{BASE}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"}).status_code == 200

if sys.argv[1] == "setup":
    tag = uuid.uuid4().hex[:5]
    out = {"tag": tag, "enq": []}
    for cust, sty in [(f"TEST_UI32_{tag}", "MAIN"), (f"TEST_UI32_{tag}", "SIB1"), (f"TEST_UI32_{tag}", "SIB2"), (f"TEST_UI32b_{tag}", "LONE")]:
        e = s.post(f"{BASE}/api/enquiries", json={"customer_name": cust, "fabric_type": "Cotton Drill", "department": "Sales",
                                                 "style_no": f"TEST_{sty}"}).json()
        out["enq"].append({"id": e["id"], "no": e["enquiry_number"]})
    json.dump(out, open(STATE, "w"))
    print(json.dumps(out))
else:
    st = json.load(open(STATE))
    for e in st["enq"]:
        print(s.post(f"{BASE}/api/pp/po-okay/{e['id']}/reverse").status_code, s.delete(f"{BASE}/api/enquiries/{e['id']}").status_code)
