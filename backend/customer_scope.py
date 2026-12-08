"""Sales persons see only the customers assigned to them (customer.sales_users)."""
from typing import List, Optional

from fastapi import HTTPException

SCOPED_ROLES = {"sales"}


async def customer_scope(db, user) -> Optional[List[str]]:
    if user.get("role") not in SCOPED_ROLES:
        return None
    return [c["name"] async for c in db.customers.find({"sales_users": str(user["_id"])}, {"_id": 0, "name": 1})]


def scoped(query: dict, names: Optional[List[str]], field: str = "customer_name") -> dict:
    if names is not None:
        query.setdefault("$and", []).append({field: {"$in": names}})
    return query


def check_customer(names: Optional[List[str]], customer: str):
    if names is not None and (customer or "") not in names:
        raise HTTPException(status_code=403, detail="This customer is not assigned to you")
