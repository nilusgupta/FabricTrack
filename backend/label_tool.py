"""Design Label tool: party list = customers with WhatsApp; shared send history."""
import re
import secrets
import io
from datetime import datetime, timezone, timedelta
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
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

    IST = timezone(timedelta(hours=5, minutes=30))

    async def _report(request, start, end, party, by, q):
        names = await customer_scope(db, await get_current_user(request))
        f = {}
        if names is not None:
            f["party"] = {"$in": names}
        if party:
            f["party"] = party if names is None or party in names else "__none__"
        if by:
            f["by"] = by
        if q:
            f["design"] = {"$regex": re.escape(q.strip()), "$options": "i"}
        rows = []
        async for r in db.label_sends.find(f, {"_id": 0}).sort("at", -1).limit(20000):
            day = datetime.fromisoformat(r["at"]).astimezone(IST)
            if (start and day.date().isoformat() < start) or (end and day.date().isoformat() > end):
                continue
            rows.append({**r, "date": day.date().isoformat(), "time": day.strftime("%H:%M")})
        parties = {}
        for r in rows:
            p = parties.setdefault(r["party"] or r["phone"], {"party": r["party"] or r["phone"], "phone": r["phone"], "sends": 0, "designs": set(), "last": r["at"]})
            p["sends"] += 1
            p["designs"].add(r["design"])
        summary = sorted(({**p, "designs": len(p["designs"])} for p in parties.values()), key=lambda p: -p["sends"])
        return rows, summary

    @router.get("/report")
    async def report(request: Request, start: Optional[str] = None, end: Optional[str] = None,
                     party: Optional[str] = None, by: Optional[str] = None, q: Optional[str] = None):
        rows, summary = await _report(request, start, end, party, by, q)
        senders = sorted({r["by"] for r in rows if r.get("by")})
        return {"rows": rows[:2000], "total": len(rows), "by_party": summary, "senders": senders}

    @router.get("/report/export")
    async def report_export(request: Request, start: Optional[str] = None, end: Optional[str] = None,
                            party: Optional[str] = None, by: Optional[str] = None, q: Optional[str] = None):
        from openpyxl import Workbook
        from openpyxl.styles import Font
        rows, summary = await _report(request, start, end, party, by, q)
        wb = Workbook()
        ws = wb.active
        ws.title = "Designs sent"
        ws.append(["Date", "Time", "Party", "WhatsApp", "Design", "Sent by"])
        for r in rows:
            ws.append([r["date"], r["time"], r["party"], r["phone"], r["design"], r.get("by", "")])
        ws2 = wb.create_sheet("By party")
        ws2.append(["Party", "WhatsApp", "Sends", "Different designs", "Last sent"])
        for p in summary:
            ws2.append([p["party"], p["phone"], p["sends"], p["designs"], datetime.fromisoformat(p["last"]).astimezone(IST).strftime("%Y-%m-%d %H:%M")])
        for sh, widths in ((ws, [12, 8, 28, 16, 32, 18]), (ws2, [28, 16, 10, 16, 18])):
            for c in sh[1]:
                c.font = Font(bold=True)
            for i, w in enumerate(widths):
                sh.column_dimensions[chr(65 + i)].width = w
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": 'attachment; filename="design-send-history.xlsx"'})

    return router
