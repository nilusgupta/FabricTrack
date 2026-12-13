# UI setup for iteration 38 (My Day): TEST customers A (sales-assigned) + TEST enquiry in Sales dept (stage on admin) + admin-made commit for sales; `python ui38_setup.py clean` removes them
import os, sys, json, requests
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv("/app/backend/.env"); load_dotenv("/app/frontend/.env")
U = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
a = requests.Session(); a.post(f"{U}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
F, CA, SALES = "/tmp/ui38.json", "TEST_UI38 Cust", "6b17c0c214376ffccebc2cce"
if len(sys.argv) > 1 and sys.argv[1] == "clean":
    d = json.load(open(F))
    print("enq", a.delete(f"{U}/api/enquiries/{d['enq']}").status_code)
    print("cust", a.delete(f"{U}/api/customers/{d['cust']}").status_code)
    print("dc", mdb.day_commitments.delete_many({"customer_name": CA, "user_id": {"$in": [SALES, "69d90b2dde4fac0d6b3d87e9"]}}).deleted_count)
    sys.exit()
c = a.post(f"{U}/api/customers", json={"name": CA, "sales_users": [SALES]}).json()
fab = a.get(f"{U}/api/fabric-types").json()[0]["name"]
e = a.post(f"{U}/api/enquiries", json={"customer_name": CA, "fabric_type": fab, "department": "Sales", "style_no": "TEST_UI38S"}).json()
print("sales commit by admin", a.post(f"{U}/api/reports/stage-eta/my-day", json={"user_id": SALES, "items": [{"customer_name": CA, "committed": 4}]}).status_code)
out = {"cust": c["id"], "enq": e["id"], "enq_no": e.get("enquiry_number")}
json.dump(out, open(F, "w")); print(json.dumps(out))
