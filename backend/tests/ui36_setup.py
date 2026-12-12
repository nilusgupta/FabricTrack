# UI setup for iteration 36: creates TEST customer (assigned to sales) + 2 TEST enquiries; `python ui36_setup.py clean` removes them
import os, sys, json, requests
U = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
a = requests.Session(); a.post(f"{U}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
CUST = "TEST_UI36 Cust"
F = "/tmp/ui36.json"
if len(sys.argv) > 1 and sys.argv[1] == "clean":
    d = json.load(open(F))
    for e in d["enq"]:
        print(a.delete(f"{U}/api/enquiries/{e}").status_code)
    print(a.delete(f"{U}/api/customers/{d['cust']}").status_code)
    sys.exit()
s = requests.Session(); s.post(f"{U}/api/auth/login", json={"email": "sales.test@example.com", "password": "sales123"})
sid = s.get(f"{U}/api/auth/me").json(); sid = sid.get("id") or sid.get("_id")
fab = a.get(f"{U}/api/fabric-types").json()[0]["name"]
c = a.post(f"{U}/api/customers", json={"name": CUST, "sales_users": [sid]}).json()
enq = [a.post(f"{U}/api/enquiries", json={"customer_name": CUST, "fabric_type": fab, "department": "Admin", "style_no": f"TEST_UI{i}"}).json() for i in range(2)]
out = {"cust": c["id"], "enq": [e["id"] for e in enq], "nums": [e.get("enquiry_number") for e in enq]}
json.dump(out, open(F, "w")); print(out)
