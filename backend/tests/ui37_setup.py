# UI setup for iteration 37: 2 TEST routes, 1 TEST enquiry (Cotton Drill), 1 TEST line job; `python ui37_setup.py clean` removes them (+ ids in extra)
import os, sys, json, requests
U = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
a = requests.Session(); a.post(f"{U}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
F = "/tmp/ui37.json"
if len(sys.argv) > 1 and sys.argv[1] == "clean":
    d = json.load(open(F))
    print("rev", a.post(f"{U}/api/pp/po-okay/{d['enq']}/reverse").status_code)
    for j in d["jobs"]:
        print("job", a.delete(f"{U}/api/ppt/jobs/{j}").status_code)
    print("enq", a.delete(f"{U}/api/enquiries/{d['enq']}").status_code)
    for t in a.get(f"{U}/api/ppt/templates").json():
        if t["name"].startswith("TEST_UI37"):
            print("tpl", t["name"], a.delete(f"{U}/api/ppt/templates/{t['id']}").status_code)
    sys.exit()
M = [m["id"] for m in a.get(f"{U}/api/ppt/machines").json() if m.get("is_active", True)]
t1 = a.post(f"{U}/api/ppt/templates", json={"name": "TEST_UI37 Drill", "fabric_types": ["Cotton Drill"], "route": [M[1], M[4]]}).json()
t2 = a.post(f"{U}/api/ppt/templates", json={"name": "TEST_UI37 Other", "fabric_types": [], "route": M[:3]}).json()
e = a.post(f"{U}/api/enquiries", json={"customer_name": "TEST_UI37 Cust", "fabric_type": "Cotton Drill", "department": "Admin", "style_no": "TEST_UI37S"}).json()
j = a.post(f"{U}/api/ppt/jobs", json={"design_no": "TEST_UI37JOB", "customer_name": "TEST_UI37 Cust", "fabric_type": "Cotton Drill", "metres": 400,
                                     "start_date": __import__("datetime").date.today().isoformat(), "template_id": t2["id"], "route_name": t2["name"], "route": M[:3]}).json()
out = {"t1": t1["id"], "t2": t2["id"], "enq": e["id"], "enq_no": e.get("enquiry_number"), "jobs": [j["id"]], "job_no": j["job_no"], "M": M}
json.dump(out, open(F, "w")); print(json.dumps(out))
