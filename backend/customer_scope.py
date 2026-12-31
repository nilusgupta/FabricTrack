"""Sales persons see only the customers assigned to them (customer.sales_users)."""
from typing import List, Optional

from fastapi import HTTPException

SCOPED_ROLES = {"sales"}


async def customer_scope(db, user, team: Optional[str] = None) -> Optional[List[str]]:
    # `team` is accepted for older callers; team now lives on enquiries (see team_enquiries).
    if user.get("role") not in SCOPED_ROLES:
        return None
    return [c["name"] async for c in db.customers.find({"sales_users": str(user["_id"])}, {"_id": 0, "name": 1})]


async def team_enquiries(db, team: Optional[str]) -> Optional[set]:
    # Enquiry ids belonging to a team ("__none__" = enquiries without a team); None = no team filter.
    if not team:
        return None
    q = {"team": {"$in": ["", None]}} if team == "__none__" else {"team": team}
    return set(await db.enquiries.distinct("id", q))


async def enquiry_teams(db) -> dict:
    return {e["id"]: e.get("team", "") async for e in db.enquiries.find({"team": {"$nin": ["", None]}}, {"_id": 0, "id": 1, "team": 1})}


def scoped(query: dict, names: Optional[List[str]], field: str = "customer_name") -> dict:
    if names is not None:
        query.setdefault("$and", []).append({field: {"$in": names}})
    return query


def check_customer(names: Optional[List[str]], customer: str):
    if names is not None and (customer or "") not in names:
        raise HTTPException(status_code=403, detail="This customer is not assigned to you")
