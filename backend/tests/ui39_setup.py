# UI setup for iteration 39 (day sheet commits): TEST sales user + TEST customer (assigned) + TEST enquiry in Sales dept; `python ui39_setup.py clean` removes them and their day_commitments
import os, sys, json, requests
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv("/app/backend/.env"); load_dotenv("/app/frontend/.env")
U = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
a = requests.Session(); a.post(f"{U}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
F, CA, EMAIL = "/tmp/ui39.json", "TEST_UI39 Cust", "test_ui39_sales@example.com"
if len(sys.argv) > 1 and sys.argv[1] == "clean":
    d = json.load(open(F))
    print("dc", mdb.day_commitments.delete_many({"customer_name": CA, "user_id": {"$in": [d["sales"], "69d90b2dde4fac0d6b3d87e9"]}}).deleted_count)
    print("enq", a.delete(f"{U}/api/enquiries/{d['enq']}").status_code)
    print("cust", a.delete(f"{U}/api/customers/{d['cust']}").status_code)
    print("user", a.delete(f"{U}/api/users/{d['sales']}").status_code)
    sys.exit()
s = a.post(f"{U}/api/users", json={"email": EMAIL, "password": "Pass1234!", "name": "TEST_UI39 Sales", "role": "sales"}).json()
c = a.post(f"{U}/api/customers", json={"name": CA, "sales_users": [s["_id"]]}).json()
fab = a.get(f"{U}/api/fabric-types").json()[0]["name"]
e = a.post(f"{U}/api/enquiries", json={"customer_name": CA, "fabric_type": fab, "department": "Sales", "style_no": "TEST_UI39S"}).json()
out = {"sales": s["_id"], "email": EMAIL, "cust": c["id"], "enq": e["id"], "enq_no": e.get("enquiry_number")}
json.dump(out, open(F, "w")); print(json.dumps(out))
