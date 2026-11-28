"""Read-only buyer progress links for enquiries: expected delivery date and overall status only."""
import secrets
from datetime import datetime, timezone, timedelta, date

from fastapi import APIRouter, Request, HTTPException

from ppt import _job_summary, _op_end
from print_plan import lot_ready

LINK_DAYS = 30


def _now():
    return datetime.now(timezone.utc)


def _public_link(doc):
    return {"token": doc["token"], "expires_at": doc["expires_at"], "created_at": doc["created_at"],
            "created_by": doc.get("created_by", "")} if doc else None


def build_router(db, get_current_user) -> APIRouter:
    router = APIRouter(prefix="/api")

    async def _active(enquiry_id):
        return await db.share_links.find_one(
            {"enquiry_id": enquiry_id, "disabled": False, "expires_at": {"$gt": _now().isoformat()}}, {"_id": 0})

    @router.get("/share-links/enquiry/{enquiry_id}")
    async def get_link(enquiry_id: str, request: Request):
        await get_current_user(request)
        return {"link": _public_link(await _active(enquiry_id))}

    @router.post("/share-links/enquiry/{enquiry_id}")
    async def create_link(enquiry_id: str, request: Request):
        user = await get_current_user(request)
        if not await db.enquiries.find_one({"id": enquiry_id}, {"_id": 1}):
            raise HTTPException(status_code=404, detail="Enquiry not found")
        await db.share_links.update_many({"enquiry_id": enquiry_id, "disabled": False}, {"$set": {"disabled": True}})
        now = _now()
        doc = {"token": secrets.token_urlsafe(18), "enquiry_id": enquiry_id, "disabled": False,
               "created_at": now.isoformat(), "expires_at": (now + timedelta(days=LINK_DAYS)).isoformat(),
               "created_by": user.get("name", "")}
        await db.share_links.insert_one(doc)
        return {"link": _public_link(doc)}

    @router.delete("/share-links/enquiry/{enquiry_id}")
    async def disable_link(enquiry_id: str, request: Request):
        await get_current_user(request)
        await db.share_links.update_many({"enquiry_id": enquiry_id, "disabled": False}, {"$set": {"disabled": True}})
        return {"ok": True}

    @router.get("/public/progress/{token}")
    async def public_progress(token: str):
        link = await db.share_links.find_one({"token": token}, {"_id": 0})
        if not link or link["disabled"]:
            raise HTTPException(status_code=404, detail="This link is not valid")
        if link["expires_at"] <= _now().isoformat():
            raise HTTPException(status_code=410, detail="This link has expired")
        enq = await db.enquiries.find_one({"id": link["enquiry_id"]}, {"_id": 0, "enquiry_number": 1, "status": 1})
        if not enq:
            raise HTTPException(status_code=404, detail="This link is not valid")
        today = date.today()
        jobs = [_job_summary(j, today) async for j in db.ppt_jobs.find({"enquiry_id": link["enquiry_id"]}, {"_id": 0})]
        lots = await db.pp_lots.find({"enquiry_id": link["enquiry_id"]}, {"_id": 0}).to_list(50)
        if lots and not jobs:
            designs = await db.pp_designs.find({"lot_id": {"$in": [l["id"] for l in lots]}}, {"_id": 0}).to_list(2000)
            order = sum(d["order_meters"] for d in designs)
            printed = sum(d.get("printed_meters", 0) for d in designs)
            if all(l["meters_received"] and l.get("meters_dispatched", 0) >= l["meters_received"] for l in lots) or (order and printed >= order):
                status = "completed"
            elif printed > 0:
                status = "in_production"
            elif all(lot_ready(l) for l in lots):
                status = "scheduled"
            else:
                status = "received"
            dates = [l["delivery_date"] for l in lots if l.get("delivery_date")]
            return {"reference": enq.get("enquiry_number"), "status": status, "expected_date": max(dates) if dates else None,
                    "updated_at": None, "link_expires_at": link["expires_at"]}
        if not jobs:
            status, expected = ("closed", None) if enq.get("status") == "closed" else ("received", None)
        elif all(j["status"] == "completed" for j in jobs):
            ends = [e for j in jobs for e in (_op_end(o) for o in j["ops"]) if e]
            status, expected = "completed", (max(ends).isoformat() if ends else None)
        elif all(j["status"] == "planned" for j in jobs):
            status, expected = "scheduled", max(j["projected_end"] for j in jobs) or None
        else:
            status, expected = "in_production", max(j["projected_end"] for j in jobs) or None
        updated = max([j.get("updated_at") or j.get("created_at", "") for j in jobs], default="") or None
        return {"reference": enq.get("enquiry_number"), "status": status, "expected_date": expected,
                "updated_at": updated, "link_expires_at": link["expires_at"]}

    return router
