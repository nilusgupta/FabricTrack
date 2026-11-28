"""One-time: clear sample planner data and load the line stages from the Digital Print Planning workbook.
Run: cd backend && python scripts/seed_print_line.py [--keep-jobs]"""
import os
import sys
import secrets
from datetime import datetime, timezone

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]

HOURS, EFF = 20, 0.85
m_per_kg = 1000 / (100 * 44 * 0.0254)
airflow = round(3 * 400 * (HOURS / 6) * m_per_kg)
STAGES = [
    ("Singeing", "Preparation", "", 1.0, 80, 1, 0),
    ("CBR (continuous bleaching)", "Preparation", "", 0.7, 50, 2, 0),
    ("Airflow RFD (3 machines)", "Preparation", "", 0.3, 0, 1, airflow),
    ("Mercerizer", "Preparation", "", 0.4, 28, 2, 0),
    ("Pretreatment padding", "Pretreatment", "pretreat", 0.8, 0, 1, 50000),
    ("Single-pass printer", "Printing", "printer", 1.0, 0, 1, 20000),
    ("Steamer", "Steaming", "steamer", 1.0, 0, 1, 65000),
    ("Washing range", "Washing", "washer", 1.0, 0, 1, 100000),
    ("Stenter", "Finishing", "stenter", 1.0, 0, 1, 100000),
]

if "--keep-jobs" not in sys.argv:
    for c in ("ppt_jobs", "ppt_templates", "ppt_holidays"):
        db[c].delete_many({})
    db.counters.delete_one({"_id": "ppt_job"})
db.ppt_machines.delete_many({})
now = datetime.now(timezone.utc).isoformat()
for i, (name, process, role, share, speed, ends, cap) in enumerate(STAGES):
    daily = round(speed * 60 * HOURS * EFF * ends) if speed else cap
    db.ppt_machines.insert_one({"id": secrets.token_hex(8), "name": name, "process": process, "role": role, "share": share,
                                "speed_m_min": speed, "ends": ends, "daily_capacity": daily, "off_days": [],
                                "order": i, "is_active": True, "created_at": now})
print(f"Loaded {len(STAGES)} line stages")
