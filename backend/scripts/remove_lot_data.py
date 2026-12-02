"""One-time cleanup: remove all lot-based planning data (lots, lot designs, print runs, reprints, line balance).

PO-okay orders (designs without a lot) and their line jobs are kept.
Run on the server:  cd /opt/fabrictrack/backend && venv/bin/python scripts/remove_lot_data.py --yes
"""
import asyncio
import os
import sys

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))


async def main(apply: bool):
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    lot_design_ids = [d["id"] async for d in db.pp_designs.find({"lot_id": {"$nin": ["", None]}}, {"_id": 0, "id": 1})]
    job_q = {"$or": [{"source": "print_run"}, {"design_id": {"$in": lot_design_ids}}]}
    counts = {
        "lots": await db.pp_lots.count_documents({}),
        "lot designs": len(lot_design_ids),
        "print runs": await db.pp_runs.count_documents({}),
        "reprints": await db.pp_reprints.count_documents({}),
        "line balance entries": await db.pp_line.count_documents({}),
        "line jobs from print runs / lot designs": await db.ppt_jobs.count_documents(job_q),
    }
    for k, v in counts.items():
        print(f"{k:42s} {v}")
    if not apply:
        print("\nNothing deleted. Run again with --yes to delete the above.")
        return
    await db.ppt_jobs.delete_many(job_q)
    await db.pp_designs.delete_many({"id": {"$in": lot_design_ids}})
    await db.pp_lots.delete_many({})
    await db.pp_runs.delete_many({})
    await db.pp_reprints.delete_many({})
    await db.pp_line.delete_many({})
    print("\nDeleted. PO-okay orders and their line jobs were kept.")


if __name__ == "__main__":
    asyncio.run(main("--yes" in sys.argv))
