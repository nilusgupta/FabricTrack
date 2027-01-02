"""Design Label tool: party list = customers with WhatsApp; shared send history."""
import re
import secrets
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from customer_scope import customer_scope


def wa_phone(raw: str) -> str:
    p = re.sub(r"\D", "", raw or "")
    if len(p) == 11 and p.startswith("0"):
        p = p[1:]
    return "91" + p if len(p) == 10 else p


class PartyIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=10, max_length=20)


class SendIn(BaseModel):
    phone: str = ""
    party: str = ""
    designs: List[str] = Field(min_length=1, max_length=200)


def build_label_tool_router(db, get_current_user, require_admin) -> APIRouter:
    router = APIRouter(prefix="/api/label-tool")

    @router.get("/parties")
    async def parties(request: Request):
        names = await customer_scope(db, await get_current_user(request))
        q = {"whatsapp": {"$nin": ["", None]}}
        if names is not None:
            q["name"] = {"$in": names}
        out = [{"n": c["name"], "p": wa_phone(c["whatsapp"])} async for c in db.customers.find(q, {"_id": 0, "name": 1, "whatsapp": 1}).sort("name", 1)]
        return [p for p in out if len(p["p"]) >= 10]

    @router.post("/parties")
    async def add_party(body: PartyIn, request: Request):
        user = await get_current_user(request)
        name, phone = " ".join(body.name.split()), wa_phone(body.phone)
        if len(phone) < 12:
            raise HTTPException(status_code=400, detail="Enter a 10 digit WhatsApp number")
        dup = await db.customers.find_one({"whatsapp": {"$in": [phone, phone[2:]]}}, {"_id": 0, "name": 1})
        if dup and dup["name"].lower() != name.lower():
            raise HTTPException(status_code=400, detail=f"This number is already saved for {dup['name']}")
        existing = await db.customers.find_one({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}}, {"_id": 0})
        if existing:
            names = await customer_scope(db, user)
            if names is not None and existing["name"] not in names:
                raise HTTPException(status_code=403, detail="This customer is not assigned to you")
            await db.customers.update_one({"id": existing["id"]}, {"$set": {"whatsapp": phone}})
            return {"n": existing["name"], "p": phone, "updated": True}
        doc = {"id": secrets.token_hex(12), "name": name, "whatsapp": phone,
               "sales_users": [str(user["_id"])] if user.get("role") == "sales" else [],
               "created_at": datetime.now(timezone.utc).isoformat()}
        await db.customers.insert_one(doc)
        return {"n": name, "p": phone, "created": True}

    @router.get("/history")
    async def history(request: Request):
        names = await customer_scope(db, await get_current_user(request))
        q = {"cleared": {"$ne": True}}
        if names is not None:
            q["party"] = {"$in": names}
        return await db.label_sends.find(q, {"_id": 0}).sort("at", -1).limit(300).to_list(300)

    @router.post("/history")
    async def add_history(body: SendIn, request: Request):
        user = await get_current_user(request)
        now = datetime.now(timezone.utc).isoformat()
        docs = [{"id": secrets.token_hex(8), "phone": wa_phone(body.phone), "party": body.party.strip(), "design": d.strip(),
                 "by": user.get("name", ""), "at": now} for d in body.designs if d.strip()]
        if docs:
            await db.label_sends.insert_many(docs)
        return {"saved": len(docs)}

    @router.delete("/history")
    async def clear_history(request: Request):
        await require_admin(request)
        # Soft clear: entries are hidden, not deleted.
        r = await db.label_sends.update_many({"cleared": {"$ne": True}}, {"$set": {"cleared": True, "cleared_at": datetime.now(timezone.utc).isoformat()}})
        return {"cleared": r.modified_count}

    return router
