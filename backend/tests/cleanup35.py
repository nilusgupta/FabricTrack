import os, requests
B = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
s = requests.Session(); r = s.post(f"{B}/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
t = r.json().get("token")
if t: s.headers["Authorization"] = f"Bearer {t}"
for e in ["222faec246013829c44d9106", "62848b293983bb6093cb4bd3"]:
    print("del enq", e, s.delete(f"{B}/api/enquiries/{e}").status_code)
for c in s.get(f"{B}/api/customers").json():
    if c["name"] in ("TEST Scoped Cust", "TEST Other Cust", "TEST Sales Made", "TEST_SalesAuto Cust", "TEST_AssignBulk Cust"):
        print("del cust", c["name"], s.delete(f"{B}/api/customers/{c['id']}").status_code)
print("remaining", [c["name"] for c in s.get(f"{B}/api/customers").json()])
