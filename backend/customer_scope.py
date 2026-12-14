"""Sales persons see only the customers assigned to them (customer.sales_users)."""
from typing import List, Optional

from fastapi import HTTPException

SCOPED_ROLES = {"sales"}


async def customer_scope(db, user, team: Optional[str] = None) -> Optional[List[str]]:
    names = None
    if user.get("role") in SCOPED_ROLES:
        names = {c["name"] async for c in db.customers.find({"sales_users": str(user["_id"])}, {"_id": 0, "name": 1})}
    if team == "__none__":  # customers without a team, incl. ones not in the customer master
        teamed = set(await db.customers.distinct("name", {"team": {"$nin": ["", None]}}))
        pool = set(await db.enquiries.distinct("customer_name")) | set(await db.ppt_jobs.distinct("customer_name")) | set(await db.customers.distinct("name"))
        t = pool - teamed
        names = t if names is None else names & t
    elif team:
        t = set(await db.customers.distinct("name", {"team": team}))
        names = t if names is None else names & t
    return None if names is None else list(names)


def scoped(query: dict, names: Optional[List[str]], field: str = "customer_name") -> dict:
    if names is not None:
        query.setdefault("$and", []).append({field: {"$in": names}})
    return query


def check_customer(names: Optional[List[str]], customer: str):
    if names is not None and (customer or "") not in names:
        raise HTTPException(status_code=403, detail="This customer is not assigned to you")
