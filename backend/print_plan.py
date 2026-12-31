"""Printer-centred production planning (mirrors the Digital Print Planning workbook):
lot & design registers with ready checks, print groups, daily printer plan with changeovers,
job tickets, line balance, reprints, team / party / dashboard reports, line capacity."""
import re
from customer_scope import customer_scope, check_customer, team_enquiries, enquiry_teams
import secrets
from datetime import datetime, timezone, timedelta, date
from typing import Optional, List, Dict, Literal

from fastapi import APIRouter, Request, HTTPException, Query
from pydantic import BaseModel, Field

SETTINGS_DEFAULTS = {
    "running_hours": 20.0, "efficiency": 0.85, "reprint_allowance": 0.03, "target_ready_days": 1.0,
    "steam_wip_alert": 10000.0, "approval_alert_days": 3.0, "min_run_meters": 1500.0, "day_start": "08:00",
    "fabric_change_min": 20.0, "party_change_min": 5.0,
    "teams": [{"name": "Kiran", "share": 0.5}, {"name": "Mahesh", "share": 0.5}],
}
ROLES = ["", "pretreat", "printer", "steamer", "washer", "stenter"]



def _ist_today() -> date:
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()

def speed_capacity(settings, speed, ends):
    return round(speed * 60 * settings["running_hours"] * settings["efficiency"] * max(ends or 1, 1))


class TeamIn(BaseModel):
    name: str
    share: float = Field(ge=0, le=1)


class LotPatch(BaseModel):
    pt_done: Optional[Literal["N", "Y", "Online"]] = None
    files_ok: Optional[bool] = None
    sample_approved: Optional[bool] = None
    meters_dispatched: Optional[float] = Field(default=None, ge=0)
    priority: Optional[Literal["Normal", "High"]] = None


class SettingsIn(BaseModel):
    running_hours: float = Field(gt=0, le=24)
    efficiency: float = Field(gt=0, le=1)
    reprint_allowance: float = Field(ge=0, lt=1)
    target_ready_days: float = Field(ge=0)
    steam_wip_alert: float = Field(ge=0)
    approval_alert_days: float = Field(ge=0)
    min_run_meters: float = Field(ge=0)
    day_start: str = Field(pattern=r"^\d{2}:\d{2}$")
    fabric_change_min: float = Field(ge=0)
    party_change_min: float = Field(ge=0)
    teams: List[TeamIn] = Field(max_length=50)


class TeamName(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class LotIn(BaseModel):
    inward_date: str
    party: str
    quality: str
    width: float = Field(gt=0)
    meters_received: float = Field(ge=0)
    delivery_date: str = ""
    priority: Literal["Normal", "High"] = "Normal"
    pt_done: Literal["N", "Y", "Online"] = "N"
    files_ok: bool = False
    sample_approved: bool = False
    meters_dispatched: float = Field(default=0, ge=0)
    remarks: str = ""
    enquiry_id: str = ""


class DesignIn(BaseModel):
    lot_id: str
    design_no: str
    colourway: str = ""
    order_meters: float = Field(ge=0)
    printed_meters: float = Field(default=0, ge=0)
    print_date: str = ""
    remarks: str = ""
    enquiry_number: Optional[int] = None


class DesignUpdate(BaseModel):
    design_no: Optional[str] = None
    colourway: Optional[str] = None
    order_meters: Optional[float] = Field(default=None, ge=0)
    printed_meters: Optional[float] = Field(default=None, ge=0)
    print_date: Optional[str] = None
    remarks: Optional[str] = None
    enquiry_number: Optional[int] = Field(default=None, ge=0)
    lot_id: Optional[str] = None


class PoDesign(BaseModel):
    enquiry_id: str = ""
    design_no: str = Field(min_length=1)
    colourway: str = ""
    order_qty: float = Field(gt=0)


class PoOkayIn(BaseModel):
    po_no: str = Field(min_length=1)
    designs: List[PoDesign] = Field(default_factory=list, max_length=200)
    design_no: str = ""
    colourway: str = ""
    width: float = Field(gt=0)
    quality: str = Field(min_length=1)
    gsm: float = Field(default=0, ge=0)
    order_qty: float = Field(default=0, ge=0)
    delivery_date: str = Field(min_length=10)
    route_id: str = ""


class BulkDesigns(BaseModel):
    lot_id: str
    rows: List[Dict] = Field(min_length=1)


class RunIn(BaseModel):
    date: str
    group_key: str
    planned_meters: float = Field(gt=0)
    actual_meters: Optional[float] = Field(default=None, ge=0)
    gap_reason: str = ""
    remarks: str = ""


class RunUpdate(BaseModel):
    date: Optional[str] = None
    planned_meters: Optional[float] = Field(default=None, gt=0)
    actual_meters: Optional[float] = Field(default=None, ge=0)
    clear_actual: bool = False
    gap_reason: Optional[str] = None
    remarks: Optional[str] = None


class Reorder(BaseModel):
    date: str
    ids: List[str]


class LineIn(BaseModel):
    pretreated: Optional[float] = Field(default=None, ge=0)
    steamed: Optional[float] = Field(default=None, ge=0)
    washed: Optional[float] = Field(default=None, ge=0)
    stenter: Optional[float] = Field(default=None, ge=0)


class ReprintIn(BaseModel):
    date: str
    lot_id: str
    meters: float = Field(gt=0)
    found_at: str = ""
    reason: str = ""
    responsibility: str = ""
    remarks: str = ""


def _d(v: str) -> date:
    try:
        return date.fromisoformat(v[:10])
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"Invalid date: {v}")


def _now():
    return datetime.now(timezone.utc).isoformat()


def pt_method(lot):
    return {"Y": "Padded", "Online": "Online"}.get(lot.get("pt_done"), "PT pending")


def group_key(lot):
    w = lot["width"]
    return f"{lot['party']} | {lot['quality']} | {int(w) if float(w).is_integer() else w}in | {pt_method(lot)}"


def lot_ready(lot):
    return lot.get("pt_done") in ("Y", "Online") and lot.get("files_ok") and lot.get("sample_approved")


def build_router(db, get_current_user, require_admin, sync_run, ppt_router=None) -> APIRouter:
    router = APIRouter(prefix="/api/pp")

    async def settings():
        s = await db.pp_settings.find_one({"_id": "main"}, {"_id": 0}) or {}
        return {**SETTINGS_DEFAULTS, **s}

    async def machines():
        return await db.ppt_machines.find({"is_active": True}, {"_id": 0}).sort([("order", 1), ("name", 1)]).to_list(200)

    async def printer_info(s):
        ms = await machines()
        p = next((m for m in ms if m.get("role") == "printer"), None)
        cap = p["daily_capacity"] if p else 0
        return {"machine": p, "capacity": cap, "fresh_per_day": cap * (1 - s["reprint_allowance"]),
                "m_per_hour": cap / s["running_hours"] if cap else 0}

    async def team_map():  # enquiry_id -> team
        return await enquiry_teams(db)

    def lot_view(lot, designs, s, teams, today):
        printed = round(sum(d.get("printed_meters", 0) for d in designs), 2)
        ready = bool(lot_ready(lot))
        waiting = [n for n, ok in (("PT", lot.get("pt_done") in ("Y", "Online")), ("Files", lot.get("files_ok")),
                                   ("Approval", lot.get("sample_approved"))) if not ok]
        balance = round(max(0, lot["meters_received"] - printed), 2)
        if lot["meters_received"] > 0 and lot.get("meters_dispatched", 0) >= lot["meters_received"]:
            status = "Dispatched"
        elif designs and all(max(0, d["order_meters"] - d.get("printed_meters", 0)) == 0 for d in designs) or (lot["meters_received"] > 0 and balance == 0):
            status = "Printed"
        elif printed > 0:
            status = "Part printed"
        else:
            status = "Ready" if ready else "Waiting"
        days = (_d(lot["delivery_date"]) - today).days if lot.get("delivery_date") else None
        waiting_days = (today - _d(lot["inward_date"])).days
        alert = ""
        if status != "Dispatched":
            if days is not None and days < 0:
                alert = "OVERDUE"
            elif days is not None and days <= 2:
                alert = "DUE SOON"
            elif not lot.get("sample_approved") and waiting_days > s["approval_alert_days"]:
                alert = "CHASE APPROVAL"
        return {**lot, "designs_count": len(designs), "ready": ready, "waiting_for": " ".join(waiting),
                "printed_meters": printed, "balance": balance, "status": status, "days_to_delivery": days,
                "alert": alert, "team": "", "pt_method": pt_method(lot),
                "group_key": group_key(lot), "waiting_days": waiting_days}

    def design_view(d, lot, teams):
        bal = round(max(0, d["order_meters"] - d.get("printed_meters", 0)), 2)
        status = "Printed" if d["order_meters"] > 0 and bal == 0 else "Part printed" if d.get("printed_meters", 0) > 0 \
            else "Ready" if lot_ready(lot) else "Waiting"
        return {**d, "lot_no": lot["lot_no"], "party": lot["party"], "quality": lot["quality"], "width": lot["width"],
                "pt_method": pt_method(lot), "delivery_date": lot.get("delivery_date", ""), "priority": lot["priority"],
                "lot_ready": bool(lot_ready(lot)), "balance": bal, "status": status, "group_key": group_key(lot),
                "team": teams.get(d.get("enquiry_id", ""), "")}

    async def load_all():
        lots = await db.pp_lots.find({}, {"_id": 0}).sort("created_at", 1).to_list(5000)
        designs = await db.pp_designs.find({}, {"_id": 0}).sort("created_at", 1).to_list(30000)
        by_lot: Dict[str, List] = {}
        for d in designs:
            by_lot.setdefault(d["lot_id"], []).append(d)
        return lots, by_lot

    async def lot_views():
        s, teams, today = await settings(), await team_map(), _ist_today()
        lots, by_lot = await load_all()
        return [lot_view(l, by_lot.get(l["id"], []), s, teams, today) for l in lots], by_lot, teams

    async def design_views(lots=None, by_lot=None, teams=None, include_unassigned=False):
        if lots is None:
            lots, by_lot = await load_all()
            teams = await team_map()
        out = []
        for l in lots:
            out += [design_view(d, l, teams) for d in by_lot.get(l["id"], [])]
        if include_unassigned:
            for d in by_lot.get("", []):
                bal = round(max(0, d["order_meters"] - d.get("printed_meters", 0)), 2)
                out.append({**d, "lot_no": "", "party": d.get("party", ""), "quality": d.get("quality", ""), "width": d.get("width", 0),
                            "pt_method": "", "delivery_date": d.get("delivery_date", ""), "priority": "Normal", "lot_ready": False,
                            "balance": bal, "status": "Awaiting grey", "group_key": "", "team": teams.get(d.get("enquiry_id", ""), "")})
        return out

    # ---------- settings ----------
    @router.get("/settings")
    async def get_settings(request: Request):
        await get_current_user(request)
        return await settings()

    @router.put("/settings")
    async def put_settings(body: SettingsIn, request: Request):
        await require_admin(request)
        data = body.model_dump()
        data["teams"] = [{"name": t.name.strip() or f"Team {i + 1}", "share": t.share} for i, t in enumerate(body.teams)]
        if len({t["name"].lower() for t in data["teams"]}) != len(data["teams"]):
            raise HTTPException(status_code=400, detail="Team names must be different")
        old = await settings()
        await db.pp_settings.update_one({"_id": "main"}, {"$set": data}, upsert=True)
        renames = [(o["name"], n["name"]) for o, n in zip(old["teams"], data["teams"]) if o["name"] != n["name"]]
        for i, (o, _) in enumerate(renames):
            await db.enquiries.update_many({"team": o}, {"$set": {"team": f"__tmp_team_{i}"}})
        for i, (_, n) in enumerate(renames):
            await db.enquiries.update_many({"team": f"__tmp_team_{i}"}, {"$set": {"team": n}})
        async for m in db.ppt_machines.find({"speed_m_min": {"$gt": 0}}, {"_id": 0}):
            await db.ppt_machines.update_one({"id": m["id"]}, {"$set": {"daily_capacity": speed_capacity(data, m["speed_m_min"], m.get("ends", 1))}})
        return await settings()

    # ---------- team master (stored in settings.teams) ----------
    async def _save_teams(names):
        share = round(1 / len(names), 4) if names else 0
        await db.pp_settings.update_one({"_id": "main"}, {"$set": {"teams": [{"name": n, "share": share} for n in names]}}, upsert=True)

    async def _team_names():
        return [t["name"] for t in (await settings())["teams"]]

    def _clean(body):
        n = " ".join(body.name.split())
        if not n:
            raise HTTPException(status_code=400, detail="Team name is required")
        return n

    @router.get("/team-master")
    async def list_teams(request: Request):
        await get_current_user(request)
        return [{"name": n, "enquiries": await db.enquiries.count_documents({"team": n})} for n in await _team_names()]

    @router.post("/team-master")
    async def add_team(body: TeamName, request: Request):
        await require_admin(request)
        n, names = _clean(body), await _team_names()
        if n.lower() in (x.lower() for x in names):
            raise HTTPException(status_code=400, detail="Team already exists")
        await _save_teams(names + [n])
        return {"name": n}

    @router.put("/team-master/{name}")
    async def rename_team(name: str, body: TeamName, request: Request):
        await require_admin(request)
        n, names = _clean(body), await _team_names()
        if name not in names:
            raise HTTPException(status_code=404, detail="Team not found")
        if n != name and n.lower() in (x.lower() for x in names if x != name):
            raise HTTPException(status_code=400, detail="Team already exists")
        await _save_teams([n if x == name else x for x in names])
        await db.enquiries.update_many({"team": name}, {"$set": {"team": n}})
        return {"name": n}

    @router.delete("/team-master/{name}")
    async def delete_team(name: str, request: Request):
        await require_admin(request)
        names = await _team_names()
        if name not in names:
            raise HTTPException(status_code=404, detail="Team not found")
        n = await db.enquiries.count_documents({"team": name})
        if n:
            raise HTTPException(status_code=400, detail=f"{n} enquiry(ies) use team {name} – move them to another team first")
        await _save_teams([x for x in names if x != name])
        return {"deleted": name}

    # ---------- lots ----------
    @router.get("/lots")
    async def list_lots(request: Request, status: Optional[str] = None, search: Optional[str] = None, team: Optional[str] = None,
                        enquiry_id: Optional[str] = None):
        await get_current_user(request)
        views, _, _ = await lot_views()
        if enquiry_id:
            views = [v for v in views if v.get("enquiry_id") == enquiry_id]
            for v in views:
                nxt = await db.pp_runs.find_one({"group_key": v["group_key"], "actual_meters": None, "date": {"$gte": _ist_today().isoformat()}},
                                                {"_id": 0, "date": 1}, sort=[("date", 1)])
                v["next_run_date"] = nxt["date"] if nxt else ""
                v["designs"] = [design_view(d, v, {}) for d in await db.pp_designs.find({"lot_id": v["id"]}, {"_id": 0}).to_list(500)]
        if search:
            rx = re.compile(re.escape(search), re.I)
            views = [v for v in views if rx.search(f"{v['lot_no']} {v['party']} {v['quality']}")]
        if team:
            views = [v for v in views if v["team"] == team]
        if status == "open":
            views = [v for v in views if v["status"] != "Dispatched"]
        elif status == "alerts":
            views = [v for v in views if v["alert"]]
        elif status:
            views = [v for v in views if v["status"] == status]
        await add_eta(views)
        return list(reversed(views))

    async def add_eta(views):
        # Lot ETA = latest planned end across the line jobs of its designs (stages already include lead times).
        ids = [v["id"] for v in views]
        designs = await db.pp_designs.find({"lot_id": {"$in": ids}}, {"_id": 0, "id": 1, "lot_id": 1, "order_meters": 1, "printed_meters": 1}).to_list(30000)
        jobs = {j["design_id"]: j for j in await db.ppt_jobs.find({"design_id": {"$in": [d["id"] for d in designs]}}, {"_id": 0, "design_id": 1, "ops.planned": 1}).to_list(30000)}
        by_lot: Dict[str, List] = {}
        for d in designs:
            by_lot.setdefault(d["lot_id"], []).append(d)
        for v in views:
            ends, unplanned = [], 0
            for d in by_lot.get(v["id"], []):
                j = jobs.get(d["id"])
                if j:
                    ends += [p["date"] for o in j.get("ops", []) for p in o.get("planned", [])]
                elif d["order_meters"] - d.get("printed_meters", 0) > 0:
                    unplanned += 1
            v["eta_date"] = max(ends) if ends else ""
            v["eta_unplanned"] = unplanned
            v["eta_late"] = bool(v["eta_date"] and v.get("delivery_date") and v["eta_date"] > v["delivery_date"])

    async def _enquiry_bits(enquiry_id):
        if not enquiry_id:
            return {"enquiry_number": "", "image_path": ""}
        e = await db.enquiries.find_one({"id": enquiry_id}, {"_id": 0, "enquiry_number": 1, "image_path": 1})
        if not e:
            raise HTTPException(status_code=400, detail="Enquiry not found")
        return {"enquiry_number": e.get("enquiry_number", ""), "image_path": e.get("image_path", "")}

    @router.post("/lots")
    async def create_lot(body: LotIn, request: Request):
        user = await get_current_user(request)
        _d(body.inward_date)
        if body.delivery_date:
            _d(body.delivery_date)
        c = await db.counters.find_one_and_update({"_id": "pp_lot"}, {"$inc": {"seq": 1}}, upsert=True, return_document=True)
        doc = {"id": secrets.token_hex(8), "lot_no": f"L-{c['seq']:04d}", **body.model_dump(),
               **(await _enquiry_bits(body.enquiry_id)), "created_by": user.get("name", ""), "created_at": _now()}
        await db.pp_lots.insert_one(doc)
        doc.pop("_id", None)
        return doc

    @router.put("/lots/{lot_id}")
    async def update_lot(lot_id: str, body: LotIn, request: Request):
        await get_current_user(request)
        _d(body.inward_date)
        if body.delivery_date:
            _d(body.delivery_date)
        data = {**body.model_dump(), **(await _enquiry_bits(body.enquiry_id))}
        res = await db.pp_lots.update_one({"id": lot_id}, {"$set": data})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Lot not found")
        return await db.pp_lots.find_one({"id": lot_id}, {"_id": 0})

    @router.patch("/lots/{lot_id}")
    async def patch_lot(lot_id: str, body: LotPatch, request: Request):
        await get_current_user(request)
        allowed = body.model_dump(exclude_none=True)
        if not allowed:
            raise HTTPException(status_code=400, detail="Nothing to update")
        res = await db.pp_lots.update_one({"id": lot_id}, {"$set": allowed})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Lot not found")
        return {"ok": True}

    @router.delete("/lots/{lot_id}")
    async def delete_lot(lot_id: str, request: Request):
        await require_admin(request)
        await db.pp_lots.delete_one({"id": lot_id})
        ids = [d["id"] for d in await db.pp_designs.find({"lot_id": lot_id}, {"_id": 0, "id": 1}).to_list(5000)]
        await db.ppt_jobs.update_many({"design_id": {"$in": ids}}, {"$set": {"design_id": ""}})
        await db.pp_designs.delete_many({"lot_id": lot_id})
        return {"ok": True}

    # ---------- designs ----------
    @router.get("/designs")
    async def list_designs(request: Request, lot_id: Optional[str] = None, status: Optional[str] = None, search: Optional[str] = None,
                           for_line: bool = False, enquiry_id: Optional[str] = None, team: Optional[str] = None):
        names = await customer_scope(db, await get_current_user(request))
        tids = await team_enquiries(db, team)
        views = await design_views(include_unassigned=True)
        if names is not None:
            views = [v for v in views if v.get("party") in names]
        if tids is not None:
            views = [v for v in views if v.get("enquiry_id") in tids]
        if enquiry_id:
            views = [v for v in views if v.get("enquiry_id") == enquiry_id]
        from ppt import _job_summary
        jobs = {j["design_id"]: j for j in await db.ppt_jobs.find({"design_id": {"$nin": ["", None]}}, {"_id": 0}).to_list(30000)}
        mnames = {m["id"]: m["name"] async for m in db.ppt_machines.find({}, {"_id": 0, "id": 1, "name": 1})}
        eids = list({v["enquiry_id"] for v in views if v.get("enquiry_id")})
        imgs = {e["id"]: e.get("image_path", "") for e in await db.enquiries.find({"id": {"$in": eids}}, {"_id": 0, "id": 1, "image_path": 1}).to_list(len(eids) or 1)}
        today = _ist_today()
        for v in views:
            j = jobs.get(v["id"])
            v["line_job_id"], v["line_job_no"] = (j["id"], j["job_no"]) if j else ("", "")
            v["image_path"] = imgs.get(v.get("enquiry_id"), "") or v.get("image_path", "")
            if j:
                _job_summary(j, today)
                nxt = next((o for o in j["ops"] if o["status"] != "done"), None)
                v.update({"eta_date": j["projected_end"], "is_late": j["is_late"], "ops_done": j["ops_done"], "ops_total": len(j["ops"]),
                          "current_stage": mnames.get(nxt["machine_id"], "") if nxt else "", "plan_mode": j.get("plan_mode", "")})
            else:
                v.update({"eta_date": "", "is_late": bool(v.get("delivery_date") and v["delivery_date"] < today.isoformat()),
                          "ops_done": 0, "ops_total": 0, "current_stage": "", "plan_mode": ""})
            if not v.get("lot_id"):
                v["status"] = {"completed": "Completed", "in_progress": "In progress", "on_hold": "On hold", "rejected": "Rejected",
                               "planned": "Planned"}.get(j["status"], "Planned") if j else "No line job"
        if for_line:
            views = [v for v in views if v["status"] not in ("Printed", "Completed") and not v["line_job_id"]]
        if lot_id:
            views = [v for v in views if v["lot_id"] == lot_id]
        if status == "Open":
            views = [v for v in views if v["status"] != "Completed"]
        elif status == "Late":
            views = [v for v in views if v["is_late"] and v["status"] != "Completed"]
        elif status:
            views = [v for v in views if v["status"] == status]
        if search:
            rx = re.compile(re.escape(search), re.I)
            views = [v for v in views if rx.search(f"{v['lot_no']} {v.get('enquiry_number', '')} {v.get('po_no', '')} {v['design_no']} {v['colourway']} {v['party']} {v.get('quality', '')}")]
        return sorted(views, key=lambda v: (v.get("delivery_date") or "9999", v["design_no"]))

    async def _lot(lot_id):
        lot = await db.pp_lots.find_one({"id": lot_id}, {"_id": 0})
        if not lot:
            raise HTTPException(status_code=404, detail="Lot not found")
        return lot

    async def _enquiry_by_no(no):
        if not no:
            return {"enquiry_id": "", "enquiry_number": "", "image_path": ""}
        try:
            no = int(str(no).strip().lstrip("#"))
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid enquiry number: {no}")
        e = await db.enquiries.find_one({"enquiry_number": no}, {"_id": 0, "id": 1, "image_path": 1})
        if not e:
            raise HTTPException(status_code=400, detail=f"Enquiry #{no} not found")
        return {"enquiry_id": e["id"], "enquiry_number": no, "image_path": e.get("image_path", "")}

    @router.post("/designs")
    async def create_design(body: DesignIn, request: Request):
        await get_current_user(request)
        await _lot(body.lot_id)
        doc = {"id": secrets.token_hex(8), **body.model_dump(exclude={"enquiry_number"}),
               **(await _enquiry_by_no(body.enquiry_number)), "created_at": _now()}
        await db.pp_designs.insert_one(doc)
        doc.pop("_id", None)
        return doc

    def _same(a, b):
        return (a or "").strip().lower() == (b or "").strip().lower()

    @router.get("/po-okay/{enquiry_id}/siblings")
    async def po_siblings(enquiry_id: str, request: Request):
        # Other open enquiries of the same customer + fabric type that can share this PO.
        await get_current_user(request)
        enq = await db.enquiries.find_one({"id": enquiry_id}, {"_id": 0, "customer_name": 1, "fabric_type": 1})
        if not enq:
            raise HTTPException(status_code=404, detail="Enquiry not found")
        out = []
        if not (enq.get("customer_name") or "").strip() or not (enq.get("fabric_type") or "").strip():
            return out
        async for e in db.enquiries.find({"id": {"$ne": enquiry_id}, "status": {"$ne": "closed"}, "po_okay": {"$exists": False},
                                          "customer_name": {"$regex": f"^\\s*{re.escape((enq.get('customer_name') or '').strip())}\\s*$", "$options": "i"},
                                          "fabric_type": {"$regex": f"^\\s*{re.escape((enq.get('fabric_type') or '').strip())}\\s*$", "$options": "i"}},
                                         {"_id": 0, "id": 1, "enquiry_number": 1, "style_no": 1, "stage_values": 1, "image_path": 1, "created_at": 1}):
            out.append(e)
        return sorted(out, key=lambda e: e.get("enquiry_number") or 0)

    @router.post("/po-okay/{enquiry_id}")
    async def po_okay(enquiry_id: str, body: PoOkayIn, request: Request):
        # PO confirmed for one or more enquiries (same customer + fabric): order-list designs, backward-planned line jobs, enquiries closed.
        user = await get_current_user(request)
        delivery = _d(body.delivery_date).isoformat()
        rows = body.designs or ([PoDesign(design_no=body.design_no, colourway=body.colourway, order_qty=body.order_qty)]
                                if body.design_no.strip() and body.order_qty > 0 else [])
        if not rows:
            raise HTTPException(status_code=400, detail="Add at least one design with its quantity")
        for r in rows:
            r.enquiry_id = r.enquiry_id or enquiry_id
        keys = [(r.enquiry_id, r.design_no.strip().lower(), r.colourway.strip().lower()) for r in rows]
        if len(set(keys)) != len(keys):
            raise HTTPException(status_code=400, detail="Same design + colourway entered twice")
        eids = list(dict.fromkeys([enquiry_id] + [r.enquiry_id for r in rows]))
        proj = {"_id": 0, "id": 1, "status": 1, "enquiry_number": 1, "image_path": 1, "customer_name": 1, "fabric_type": 1, "po_okay": 1}
        enqs = {e["id"]: e for e in await db.enquiries.find({"id": {"$in": eids}}, proj).to_list(len(eids))}
        main = enqs.get(enquiry_id)
        if not main or len(enqs) != len(eids):
            raise HTTPException(status_code=404, detail="Enquiry not found")
        if not (main.get("customer_name") or "").strip() or not (main.get("fabric_type") or "").strip():
            if len(eids) > 1:
                raise HTTPException(status_code=400, detail="Set the customer and fabric type on the enquiry before sharing a PO")
        for e in enqs.values():
            no = e.get("enquiry_number", "")
            if not any(r.enquiry_id == e["id"] for r in rows):
                raise HTTPException(status_code=400, detail=f"Enquiry #{no} has no design row on this PO")
            if e.get("po_okay"):
                raise HTTPException(status_code=400, detail=f"PO okay is already done for enquiry #{no}" if len(eids) > 1 else "PO okay is already done for this enquiry")
            if e.get("status") == "closed":
                raise HTTPException(status_code=400, detail=f"Enquiry #{no} is already closed" if len(eids) > 1 else "Enquiry is already closed")
            if not _same(e.get("customer_name"), main.get("customer_name")) or not _same(e.get("fabric_type"), main.get("fabric_type")):
                raise HTTPException(status_code=400, detail=f"Enquiry #{no} has a different customer or fabric type – one PO needs the same customer and fabric type")
        if body.route_id:
            route, route_name, route_id = await ppt_router.route_by_id(body.route_id)
        else:
            (route, route_name), route_id = (await ppt_router.route_for_fabric(body.quality) if ppt_router else ([], "")), ""
        now, po_no = _now(), body.po_no.strip()
        claimed = []
        for eid in eids:
            claim = await db.enquiries.update_one(
                {"id": eid, "status": {"$ne": "closed"}, "po_okay": {"$exists": False}},
                {"$set": {"po_okay": {"at": now, "by": user["_id"], "by_name": user.get("name", ""), "group": eids}}})
            if not claim.modified_count:
                if claimed:
                    await db.enquiries.update_many({"id": {"$in": claimed}}, {"$unset": {"po_okay": ""}})
                raise HTTPException(status_code=400, detail=f"PO okay is already done for enquiry #{enqs[eid].get('enquiry_number', '')}")
            claimed.append(eid)
        party = main.get("customer_name", "")
        base = {"lot_id": "", "printed_meters": 0, "print_date": "", "remarks": f"PO {po_no}",
                "po_no": po_no, "party": party, "quality": body.quality.strip(), "width": body.width, "gsm": body.gsm,
                "delivery_date": delivery, "created_at": now}
        designs = [{"id": secrets.token_hex(8), **base, "enquiry_id": r.enquiry_id, "enquiry_number": enqs[r.enquiry_id].get("enquiry_number", ""),
                    "image_path": enqs[r.enquiry_id].get("image_path", ""), "design_no": r.design_no.strip(), "colourway": r.colourway.strip(),
                    "order_meters": r.order_qty} for r in rows]
        await db.pp_designs.insert_many([dict(d) for d in designs])
        jobs = {}
        if route:
            from ppt import JobIn
            for d in designs:
                jobs[d["id"]] = await ppt_router.make_job(JobIn(
                    design_no=d["design_no"], customer_name=party, fabric_type=d["quality"], colourways=d["colourway"],
                    metres=d["order_meters"], start_date=_ist_today().isoformat(), due_date=delivery, priority="normal",
                    remarks=f"PO {po_no}", enquiry_id=d["enquiry_id"], design_id=d["id"], plan_backward=True,
                    template_id=route_id, route_name=route_name, route=route), user)
        others = {eid: enqs[eid].get("enquiry_number", "") for eid in eids}
        for eid in eids:
            mine = [d for d in designs if d["enquiry_id"] == eid]
            total = round(sum(d["order_meters"] for d in mine), 2)
            shared = [f"#{n}" for k, n in others.items() if k != eid]
            await db.enquiries.update_one({"id": eid}, {"$set": {
                "po_no": po_no, "po_meters": total, "po_del_date": delivery, "po_width": body.width, "po_gsm": body.gsm,
                "po_quality": body.quality.strip(), "status": "closed", "closed_at": now, "closed_by": user["_id"], "updated_at": now,
                "po_okay.design_ids": [d["id"] for d in mine], "po_okay.job_ids": [jobs[d["id"]]["id"] for d in mine if d["id"] in jobs]}})
            await db.enquiry_history.insert_one({
                "id": secrets.token_hex(12), "enquiry_id": eid, "stage_id": "", "type": "status_change",
                "old_value": "open", "new_value": "closed", "changed_by": user["_id"], "changed_by_name": user.get("name", ""),
                "changed_at": now, "notes": f"PO {po_no} okay – {len(mine)} design(s) {', '.join(d['design_no'] for d in mine)} ({total:g} m) added to the order list"
                                            + (f"; same PO as enquiry {', '.join(shared)}" if shared else "")})
        total = round(sum(d["order_meters"] for d in designs), 2)
        out_jobs = [{"design_no": d["design_no"], "job_no": jobs[d["id"]]["job_no"], "eta_date": jobs[d["id"]]["projected_end"],
                     "plan_mode": jobs[d["id"]].get("plan_mode", ""), "is_late": jobs[d["id"]]["is_late"]} for d in designs if d["id"] in jobs]
        return {"designs": designs, "design": designs[0], "lot_no": "", "status": "closed", "enquiries": len(eids),
                "route_name": route_name, "jobs": out_jobs, "total_meters": total,
                "job_no": out_jobs[0]["job_no"] if out_jobs else "", "eta_date": max((j["eta_date"] for j in out_jobs), default=""),
                "plan_mode": ("backward_failed" if any(j["plan_mode"] == "backward_failed" for j in out_jobs) else "backward") if out_jobs else "",
                "is_late": any(j["is_late"] for j in out_jobs)}

    @router.get("/grey-alerts")
    async def grey_alerts(request: Request, days: int = 3):
        # Awaiting-grey designs whose line job starts within `days` (or already should have).
        await get_current_user(request)
        today = _ist_today()
        limit = (today + timedelta(days=days)).isoformat()
        designs = {d["id"]: d for d in await db.pp_designs.find({"lot_id": ""}, {"_id": 0}).to_list(5000)}
        out = []
        async for j in db.ppt_jobs.find({"design_id": {"$in": list(designs)}}, {"_id": 0, "id": 1, "job_no": 1, "design_id": 1, "ops": 1, "due_date": 1}):
            starts = [p["date"] for o in j["ops"] for p in o.get("planned", [])]
            start = min(starts) if starts else ""
            if start and start <= limit:
                d = designs[j["design_id"]]
                out.append({"design_id": d["id"], "design_no": d["design_no"], "colourway": d.get("colourway", ""), "party": d.get("party", ""),
                            "quality": d.get("quality", ""), "order_meters": d["order_meters"], "po_no": d.get("po_no", ""),
                            "enquiry_id": d.get("enquiry_id", ""), "enquiry_number": d.get("enquiry_number", ""),
                            "job_id": j["id"], "job_no": j["job_no"], "start_date": start, "delivery_date": d.get("delivery_date") or j.get("due_date", ""),
                            "days_to_start": (_d(start) - today).days})
        return sorted(out, key=lambda r: r["start_date"])

    @router.post("/po-okay/{enquiry_id}/reverse")
    async def reverse_po_okay(enquiry_id: str, request: Request):
        # Admin undo of PO okay: remove its design + line job, clear PO, reopen the enquiry.
        user = await require_admin(request)
        enq = await db.enquiries.find_one({"id": enquiry_id}, {"_id": 0, "po_okay": 1, "po_no": 1})
        if not enq:
            raise HTTPException(status_code=404, detail="Enquiry not found")
        po = enq.get("po_okay")
        if not po:
            raise HTTPException(status_code=400, detail="No PO okay to reverse")
        ids = po.get("design_ids") or ([po["design_id"]] if po.get("design_id") else [])
        designs = await db.pp_designs.find({"id": {"$in": ids}}, {"_id": 0}).to_list(len(ids) or 1)
        printed = [d["design_no"] for d in designs if d.get("printed_meters", 0) > 0]
        if printed:
            raise HTTPException(status_code=400, detail=f"Already printed: {', '.join(printed)} – update the print entries first")
        jobs = await db.ppt_jobs.find({"design_id": {"$in": ids}}, {"_id": 0, "id": 1, "job_no": 1, "ops": 1}).to_list(len(ids) or 1)
        started = [j["job_no"] for j in jobs if any(o["status"] != "planned" or o.get("actual_metres", 0) > 0 for o in j["ops"])]
        if started:
            raise HTTPException(status_code=400, detail=f"Line job started: {', '.join(started)} – reverse its progress first")
        await db.ppt_jobs.delete_many({"id": {"$in": [j["id"] for j in jobs]}})
        await db.pp_designs.delete_many({"id": {"$in": ids}})
        now = _now()
        await db.enquiries.update_one({"id": enquiry_id}, {
            "$set": {"status": "open", "closed_at": None, "closed_by": None, "po_no": "", "updated_at": now},
            "$unset": {k: "" for k in ["po_okay", "po_meters", "po_width", "po_gsm", "po_quality", "grey_received"]}})
        await db.enquiry_history.insert_one({
            "id": secrets.token_hex(12), "enquiry_id": enquiry_id, "stage_id": "", "type": "status_change",
            "old_value": "closed", "new_value": "open", "changed_by": user["_id"], "changed_by_name": user.get("name", ""),
            "changed_at": now, "notes": f"PO {enq.get('po_no', '')} okay reversed by admin – {len(designs)} design(s) and {len(jobs)} line job(s) removed"})
        return {"ok": True, "status": "open"}

    async def _po_enquiries(po_no):
        rx = {"$regex": f"^\\s*{re.escape(po_no.strip())}\\s*$", "$options": "i"}
        return rx, await db.enquiries.find({"po_no": rx, "po_okay": {"$exists": True}}, {"_id": 0}).to_list(500)

    @router.get("/po/{po_no:path}")
    async def po_view(po_no: str, request: Request):
        # Everything on one PO: its enquiries, order-list designs and their line jobs with overall ETA.
        from ppt import _job_summary
        names = await customer_scope(db, await get_current_user(request))
        rx, enqs = await _po_enquiries(po_no)
        designs = await db.pp_designs.find({"po_no": rx}, {"_id": 0}).to_list(2000)
        if not enqs and not designs:
            raise HTTPException(status_code=404, detail=f"PO {po_no} not found")
        check_customer(names, (enqs[0].get("customer_name") if enqs else designs[0].get("party")))
        jobs = await db.ppt_jobs.find({"design_id": {"$in": [d["id"] for d in designs]}}, {"_id": 0}).to_list(2000)
        mnames = {m["id"]: m["name"] async for m in db.ppt_machines.find({}, {"_id": 0, "id": 1, "name": 1})}
        today = _ist_today()
        by_design = {}
        for j in jobs:
            _job_summary(j, today)
            nxt = next((o for o in j["ops"] if o["status"] != "done"), None)
            by_design[j["design_id"]] = {"id": j["id"], "job_no": j["job_no"], "status": j["status"], "projected_end": j["projected_end"],
                                         "is_late": j["is_late"], "ops_done": j["ops_done"], "ops_total": len(j["ops"]), "lot_no": j.get("lot_no", ""),
                                         "current_stage": mnames.get(nxt["machine_id"], "") if nxt else ""}
        rows = [{"id": d["id"], "enquiry_id": d.get("enquiry_id", ""), "enquiry_number": d.get("enquiry_number", ""), "design_no": d["design_no"],
                 "colourway": d.get("colourway", ""), "order_meters": d["order_meters"], "printed_meters": d.get("printed_meters", 0),
                 "image_path": d.get("image_path", ""), "job": by_design.get(d["id"])} for d in designs]
        first = (enqs or designs)[0]
        etas = [r["job"]["projected_end"] for r in rows if r["job"] and r["job"]["projected_end"]]
        delivery = min((d.get("delivery_date") or "" for d in designs), default="") or first.get("po_del_date", "")
        cname = first.get("customer_name") or first.get("party", "")
        cust = await db.customers.find_one({"name": cname}, {"_id": 0, "whatsapp": 1}) or {}
        return {"po_no": first.get("po_no", po_no), "customer_name": cname, "customer_whatsapp": cust.get("whatsapp", ""),
                "quality": (designs[0].get("quality") if designs else "") or first.get("po_quality", ""),
                "width": designs[0].get("width") if designs else first.get("po_width"), "gsm": designs[0].get("gsm") if designs else first.get("po_gsm"),
                "delivery_date": delivery, "eta_date": max(etas) if etas else "",
                "is_late": any(r["job"]["is_late"] for r in rows if r["job"]) or bool(etas and delivery and max(etas) > delivery),
                "total_meters": round(sum(r["order_meters"] for r in rows), 2), "jobs_done": sum(1 for r in rows if r["job"] and r["job"]["status"] == "completed"),
                "jobs_total": sum(1 for r in rows if r["job"]),
                "enquiries": [{"id": e["id"], "enquiry_number": e.get("enquiry_number", ""), "style_no": e.get("style_no", ""),
                               "fabric_type": e.get("fabric_type", ""), "po_meters": e.get("po_meters", 0), "status": e.get("status", ""),
                               "image_path": e.get("image_path", "")} for e in sorted(enqs, key=lambda e: e.get("enquiry_number") or 0)],
                "designs": rows}

    class PoDeliveryIn(BaseModel):
        delivery_date: str

    @router.post("/po/{po_no:path}/delivery")
    async def po_delivery(po_no: str, body: PoDeliveryIn, request: Request):
        # New delivery date for the whole PO: orders, enquiries and every line job re-planned back from it.
        user = await get_current_user(request)
        if _d(body.delivery_date) < _ist_today():
            raise HTTPException(status_code=400, detail="Delivery date can't be in the past")
        due = _d(body.delivery_date).isoformat()
        rx, enqs = await _po_enquiries(po_no)
        designs = await db.pp_designs.find({"po_no": rx}, {"_id": 0, "id": 1}).to_list(2000)
        if not designs:
            raise HTTPException(status_code=404, detail=f"PO {po_no} not found")
        check_customer(await customer_scope(db, user), (enqs[0].get("customer_name") if enqs else ""))
        await db.pp_designs.update_many({"po_no": rx}, {"$set": {"delivery_date": due}})
        await db.enquiries.update_many({"id": {"$in": [e["id"] for e in enqs]}}, {"$set": {"po_del_date": due, "updated_at": _now()}})
        jobs, late = [], []
        async for j in db.ppt_jobs.find({"design_id": {"$in": [d["id"] for d in designs]}}, {"_id": 0, "id": 1}):
            r = await ppt_router.set_due_and_replan(j["id"], due, user, f"PO {po_no.strip()}")
            jobs.append(r["job_no"])
            if r.get("is_late"):
                late.append(r["job_no"])
        return {"delivery_date": due, "jobs": jobs, "late": late}

    async def _po_rows(status):
        from ppt import _job_summary
        if status not in ("open", "late", "all"):
            raise HTTPException(status_code=400, detail="status must be open, late or all")
        designs = await db.pp_designs.find({"po_no": {"$nin": ["", None]}}, {"_id": 0}).to_list(10000)
        jobs = {j["design_id"]: j for j in await db.ppt_jobs.find({"design_id": {"$in": [d["id"] for d in designs]}}, {"_id": 0}).to_list(10000)}
        today = _ist_today()
        for j in jobs.values():
            _job_summary(j, today)
        groups = {}
        for d in designs:
            groups.setdefault(d["po_no"].strip().lower(), []).append(d)
        out = []
        for ds in groups.values():
            js = [jobs[d["id"]] for d in ds if d["id"] in jobs]
            etas = [j["projected_end"] for j in js if j.get("projected_end")]
            delivery = min((d.get("delivery_date") or "" for d in ds), default="") or ""
            eta = max(etas) if etas else ""
            done = sum(1 for j in js if j["status"] == "completed")
            row = {"po_no": ds[0]["po_no"].strip(), "customer_name": ds[0].get("party", ""), "quality": ds[0].get("quality", ""),
                   "enquiry_numbers": sorted({d.get("enquiry_number") for d in ds if d.get("enquiry_number")}),
                   "enquiry_ids": sorted({d.get("enquiry_id") for d in ds if d.get("enquiry_id")}),
                   "designs": len(ds), "total_meters": round(sum(d.get("order_meters", 0) for d in ds), 2),
                   "delivery_date": delivery, "eta_date": eta, "jobs_done": done, "jobs_total": len(js),
                   "is_open": not js or done < len(js),
                   "is_late": any(j["is_late"] for j in js if j["status"] != "completed") or bool(eta and delivery and eta > delivery),
                   "days_left": (_d(delivery) - today).days if delivery else None}
            row["is_late"] = row["is_late"] and row["is_open"]
            out.append(row)
        if status == "open":
            out = [r for r in out if r["is_open"]]
        elif status == "late":
            out = [r for r in out if r["is_late"]]
        return sorted(out, key=lambda r: (r["delivery_date"] or "9999", r["po_no"]))

    @router.get("/pos")
    async def po_list(request: Request, status: str = "open", team: Optional[str] = None):
        # One row per PO: delivery vs overall ETA from its line jobs.
        return await _scoped_po_rows(request, status, team)

    async def _scoped_po_rows(request, status, team):
        names = await customer_scope(db, await get_current_user(request))
        tids = await team_enquiries(db, team)
        teams = await enquiry_teams(db)
        rows = []
        for r in await _po_rows(status):
            if names is not None and r["customer_name"] not in names:
                continue
            if tids is not None and not any(e in tids for e in (r["enquiry_ids"] or [""])):
                continue
            r["teams"] = sorted({teams[i] for i in r["enquiry_ids"] if teams.get(i)})
            rows.append(r)
        return rows

    @router.get("/pos/export")
    async def po_list_export(request: Request, status: str = "open", team: Optional[str] = None):
        import io
        from fastapi.responses import StreamingResponse
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        rows = await _scoped_po_rows(request, status, team)
        wb = Workbook()
        ws = wb.active
        ws.title = "PO list"
        ws.append([f"PO list ({status}) – {_ist_today().strftime('%d %b %Y')}"])
        ws["A1"].font = Font(bold=True, size=14)
        ws.append([])
        ws.append(["PO", "Customer", "Team", "Quality", "Enquiries", "Designs", "Metres", "Delivery", "Days left", "Overall ETA", "Line jobs done", "Status"])
        for c in ws[ws.max_row]:
            c.font, c.fill = Font(bold=True), PatternFill("solid", fgColor="E4E4E7")
        red = PatternFill("solid", fgColor="FDE2E2")
        for r in rows:
            ws.append([r["po_no"], r["customer_name"], ", ".join(r["teams"]), r["quality"], ", ".join(f"#{n}" for n in r["enquiry_numbers"]), r["designs"],
                       r["total_meters"], r["delivery_date"], r["days_left"] if r["is_open"] else "", r["eta_date"],
                       f"{r['jobs_done']}/{r['jobs_total']}", "Completed" if not r["is_open"] else "Late" if r["is_late"] else "On time"])
            if r["is_late"]:
                for c in ws[ws.max_row]:
                    c.fill = red
        for col, w in zip("ABCDEFGHIJKL", [16, 24, 14, 18, 18, 9, 10, 12, 10, 12, 14, 11]):
            ws.column_dimensions[col].width = w
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": f'attachment; filename="po-list-{status}-{_ist_today().isoformat()}.xlsx"'})

    @router.post("/po/{po_no:path}/reverse")
    async def reverse_whole_po(po_no: str, request: Request):
        # Admin: undo PO okay for every enquiry on this PO in one go (all-or-nothing pre-check).
        await require_admin(request)
        _, enqs = await _po_enquiries(po_no)
        if not enqs:
            raise HTTPException(status_code=404, detail=f"No PO okay found for PO {po_no}")
        ids = [i for e in enqs for i in (e["po_okay"].get("design_ids") or ([e["po_okay"]["design_id"]] if e["po_okay"].get("design_id") else []))]
        printed = [d["design_no"] async for d in db.pp_designs.find({"id": {"$in": ids}, "printed_meters": {"$gt": 0}}, {"_id": 0, "design_no": 1})]
        if printed:
            raise HTTPException(status_code=400, detail=f"Already printed: {', '.join(printed)} – update the print entries first")
        started = [j["job_no"] async for j in db.ppt_jobs.find({"design_id": {"$in": ids}}, {"_id": 0, "job_no": 1, "ops": 1})
                   if any(o["status"] != "planned" or o.get("actual_metres", 0) > 0 for o in j["ops"])]
        if started:
            raise HTTPException(status_code=400, detail=f"Line job started: {', '.join(started)} – reverse its progress first")
        for e in enqs:
            await reverse_po_okay(e["id"], request)
        return {"ok": True, "enquiries": [e.get("enquiry_number", "") for e in enqs]}

    @router.post("/designs/bulk")
    async def bulk_designs(body: BulkDesigns, request: Request):
        await get_current_user(request)
        await _lot(body.lot_id)
        docs = []
        for r in body.rows:
            dn = str(r.get("design_no", "")).strip()
            if not dn:
                continue
            try:
                m = float(r.get("order_meters") or 0)
            except ValueError:
                raise HTTPException(status_code=400, detail=f"Invalid metres for design {dn}")
            docs.append({"id": secrets.token_hex(8), "lot_id": body.lot_id, "design_no": dn,
                         **(await _enquiry_by_no(r.get("enquiry_number"))),
                         "colourway": str(r.get("colourway", "")).strip(), "order_meters": max(m, 0),
                         "printed_meters": 0, "print_date": "", "remarks": "", "created_at": _now()})
        if not docs:
            raise HTTPException(status_code=400, detail="No designs to add")
        await db.pp_designs.insert_many(docs)
        return {"added": len(docs)}

    @router.put("/designs/{design_id}")
    async def update_design(design_id: str, body: DesignUpdate, request: Request):
        await get_current_user(request)
        data = {k: v for k, v in body.model_dump().items() if v is not None}
        if "enquiry_number" in body.model_fields_set:
            data.pop("enquiry_number", None)
            data.update(await _enquiry_by_no(body.enquiry_number))
        if data.get("lot_id"):
            cur = await db.pp_designs.find_one({"id": design_id}, {"_id": 0, "lot_id": 1})
            if cur and cur.get("lot_id"):
                raise HTTPException(status_code=400, detail="Design already has a lot")
            await _lot(data["lot_id"])
        else:
            data.pop("lot_id", None)
        if "printed_meters" in data and "print_date" not in data and data["printed_meters"] > 0:
            data["print_date"] = _ist_today().isoformat()
        res = await db.pp_designs.update_one({"id": design_id}, {"$set": data})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Design not found")
        return await db.pp_designs.find_one({"id": design_id}, {"_id": 0})

    @router.delete("/designs/{design_id}")
    async def delete_design(design_id: str, request: Request):
        await get_current_user(request)
        await db.pp_designs.delete_one({"id": design_id})
        await db.ppt_jobs.update_many({"design_id": design_id}, {"$set": {"design_id": ""}})
        return {"ok": True}

    # ---------- print groups & job ticket ----------
    async def compute_groups():
        s = await settings()
        pr = await printer_info(s)
        dv = await design_views()
        today = _ist_today()
        open_runs = await db.pp_runs.find({"actual_meters": None}, {"_id": 0, "group_key": 1, "planned_meters": 1}).to_list(5000)
        planned: Dict[str, float] = {}
        for r in open_runs:
            planned[r["group_key"]] = planned.get(r["group_key"], 0) + r["planned_meters"]
        groups: Dict[str, Dict] = {}
        for d in dv:
            if d["balance"] <= 0:
                continue
            g = groups.setdefault(d["group_key"], {"group_key": d["group_key"], "party": d["party"], "quality": d["quality"],
                                                   "width": d["width"], "pt_method": d["pt_method"], "team": d["team"],
                                                   "designs_ready": 0, "lots": set(), "ready_meters": 0, "earliest_delivery": "",
                                                   "overdue_designs": 0, "high_designs": 0, "waiting_meters": 0})
            if d["lot_ready"]:
                g["designs_ready"] += 1
                g["lots"].add(d["lot_no"])
                g["ready_meters"] += d["balance"]
                if d["delivery_date"] and (not g["earliest_delivery"] or d["delivery_date"] < g["earliest_delivery"]):
                    g["earliest_delivery"] = d["delivery_date"]
                if d["delivery_date"] and _d(d["delivery_date"]) < today:
                    g["overdue_designs"] += 1
                if d["priority"] == "High":
                    g["high_designs"] += 1
            else:
                g["waiting_meters"] += d["balance"]
        out = []
        for g in groups.values():
            if not g["designs_ready"]:
                continue
            g["lots"] = sorted(g["lots"])
            g["ready_meters"] = round(g["ready_meters"], 2)
            g["waiting_meters"] = round(g["waiting_meters"], 2)
            g["planned_meters"] = round(planned.get(g["group_key"], 0), 2)
            g["unplanned_meters"] = round(max(0, g["ready_meters"] - g["planned_meters"]), 2)
            g["printer_hours"] = round(g["ready_meters"] / pr["m_per_hour"], 1) if pr["m_per_hour"] else None
            due = _d(g["earliest_delivery"]) if g["earliest_delivery"] else None
            if g["overdue_designs"] or (due and due <= today + timedelta(days=1)):
                g["advice"] = "Print first – delivery due"
            elif g["ready_meters"] < s["min_run_meters"]:
                g["advice"] = "Small run – hold for more meters"
            else:
                g["advice"] = "OK to plan"
            sort_day = due.toordinal() if due else 10 ** 6
            g["_sort"] = sort_day - (0.5 if g["high_designs"] else 0)
            out.append(g)
        out.sort(key=lambda g: (g["_sort"], g["group_key"]))
        for i, g in enumerate(out):
            g["suggested_order"] = i + 1
            g.pop("_sort")
        total = round(sum(g["ready_meters"] for g in out), 2)
        return {"groups": out, "total_ready": total,
                "days_ready": round(total / pr["fresh_per_day"], 2) if pr["fresh_per_day"] else 0, "printer": pr["machine"]}

    @router.get("/groups")
    async def get_groups(request: Request):
        await get_current_user(request)
        return await compute_groups()

    @router.get("/ticket")
    async def job_ticket(request: Request, key: str = Query(...)):
        await get_current_user(request)
        s = await settings()
        pr = await printer_info(s)
        today = _ist_today()
        rows = [d for d in await design_views() if d["group_key"] == key and d["lot_ready"] and d["balance"] > 0]
        rows.sort(key=lambda d: (not (d["delivery_date"] and _d(d["delivery_date"]) < today),
                                 d["delivery_date"] or "9999", d["priority"] != "High", d["lot_no"], d["design_no"]))
        total = round(sum(d["balance"] for d in rows), 2)
        return {"group_key": key, "designs": rows, "total_meters": total,
                "est_hours": round(total / pr["m_per_hour"], 1) if pr["m_per_hour"] else None}

    # ---------- daily print plan ----------
    def _split_key(key):
        parts = [p.strip() for p in key.split("|")]
        if len(parts) != 4:
            raise HTTPException(status_code=400, detail="Invalid print group")
        return {"party": parts[0], "quality": parts[1], "width": parts[2].replace("in", ""), "pt_method": parts[3]}

    async def day_runs(day: str, s, pr, teams):
        runs = await db.pp_runs.find({"date": day}, {"_id": 0}).sort("seq", 1).to_list(500)
        h, m = map(int, s["day_start"].split(":"))
        clock = datetime.combine(_d(day), datetime.min.time()) + timedelta(hours=h, minutes=m)
        limit = clock + timedelta(hours=24)
        prev = None
        for i, r in enumerate(runs):
            if prev is None:
                co = 0
            elif (r["quality"], r["width"], r["pt_method"]) != (prev["quality"], prev["width"], prev["pt_method"]):
                co = s["fabric_change_min"]
            elif r["party"] != prev["party"]:
                co = s["party_change_min"]
            else:
                co = 0
            hours = r["planned_meters"] / pr["m_per_hour"] if pr["m_per_hour"] else 0
            start = clock + timedelta(minutes=co)
            end = start + timedelta(hours=hours * 24 / s["running_hours"])
            r.update({"seq": i + 1, "changeover_min": co, "run_hours": round(hours, 2), "planned_start": start.isoformat(timespec="minutes"),
                      "planned_end": end.isoformat(timespec="minutes"), "team": teams.get(r["party"], ""),
                      "gap": None if r.get("actual_meters") is None else round(r["actual_meters"] - r["planned_meters"], 2),
                      "day_check": "Beyond 24 hrs – move to next day" if end > limit else ""})
            clock, prev = end, r
        return runs

    @router.get("/runs")
    async def get_runs(request: Request, day: str = Query(...)):
        await get_current_user(request)
        s = await settings()
        pr = await printer_info(s)
        runs = await day_runs(_d(day).isoformat(), s, pr, await team_map())
        planned = sum(r["planned_meters"] for r in runs)
        return {"runs": runs, "planned_total": round(planned, 2), "fresh_per_day": round(pr["fresh_per_day"]),
                "actual_total": round(sum(r.get("actual_meters") or 0 for r in runs), 2), "printer": pr["machine"]}

    @router.post("/runs")
    async def create_run(body: RunIn, request: Request):
        await get_current_user(request)
        day = _d(body.date).isoformat()
        last = await db.pp_runs.find_one({"date": day}, sort=[("seq", -1)])
        doc = {"id": secrets.token_hex(8), "date": day, "seq": (last["seq"] + 1) if last else 1, "group_key": body.group_key,
               **_split_key(body.group_key), "planned_meters": body.planned_meters, "actual_meters": body.actual_meters,
               "gap_reason": body.gap_reason, "remarks": body.remarks, "created_at": _now()}
        await db.pp_runs.insert_one(doc)
        doc.pop("_id", None)
        await sync_run(doc)
        return doc

    @router.put("/runs/{run_id}")
    async def update_run(run_id: str, body: RunUpdate, request: Request):
        await get_current_user(request)
        data = {k: v for k, v in body.model_dump(exclude={"clear_actual"}).items() if v is not None}
        if body.clear_actual:
            data["actual_meters"] = None
        before = await db.pp_runs.find_one({"id": run_id}, {"_id": 0, "date": 1})
        if "date" in data:
            data["date"] = _d(data["date"]).isoformat()
            last = await db.pp_runs.find_one({"date": data["date"]}, sort=[("seq", -1)])
            data["seq"] = (last["seq"] + 1) if last else 1
        res = await db.pp_runs.update_one({"id": run_id}, {"$set": data})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Run not found")
        run = await db.pp_runs.find_one({"id": run_id}, {"_id": 0})
        await sync_run(run)
        if before and before["date"] != run["date"]:
            await renumber(before["date"])
        return run

    @router.delete("/runs/{run_id}")
    async def delete_run(run_id: str, request: Request):
        await get_current_user(request)
        before = await db.pp_runs.find_one_and_delete({"id": run_id}, {"_id": 0, "date": 1})
        await sync_run({"id": run_id}, delete=True)
        if before:
            await renumber(before["date"])
        return {"ok": True}

    async def renumber(day):
        i = 0
        async for r in db.pp_runs.find({"date": day}, {"_id": 0}).sort("seq", 1):
            i += 1
            if r["seq"] != i:
                await db.pp_runs.update_one({"id": r["id"]}, {"$set": {"seq": i}})
            await sync_run({**r, "seq": i})

    async def sync_all():
        async for r in db.pp_runs.find({}, {"_id": 0}).sort("date", 1):
            await sync_run(r)

    router.sync_all = sync_all

    @router.post("/runs/sync")
    async def resync_runs(request: Request):
        await require_admin(request)
        await sync_all()
        return {"ok": True}

    @router.post("/runs/reorder")
    async def reorder_runs(body: Reorder, request: Request):
        await get_current_user(request)
        for i, rid in enumerate(body.ids):
            await db.pp_runs.update_one({"id": rid, "date": _d(body.date).isoformat()}, {"$set": {"seq": i + 1}})
        async for r in db.pp_runs.find({"date": _d(body.date).isoformat()}, {"_id": 0}):
            await sync_run(r)
        return {"ok": True}

    @router.post("/runs/auto-sequence")
    async def auto_sequence(request: Request, day: str = Query(...)):
        await get_current_user(request)
        runs = await db.pp_runs.find({"date": _d(day).isoformat()}, {"_id": 0}).sort("seq", 1).to_list(500)
        first_seen: Dict = {}
        for r in runs:
            first_seen.setdefault((r["quality"], r["width"], r["pt_method"]), len(first_seen))
        runs.sort(key=lambda r: (first_seen[(r["quality"], r["width"], r["pt_method"])], r["party"], r["seq"]))
        for i, r in enumerate(runs):
            await db.pp_runs.update_one({"id": r["id"]}, {"$set": {"seq": i + 1}})
            await sync_run({**r, "seq": i + 1})
        return {"ok": True}

    # ---------- line balance ----------
    @router.get("/line-balance")
    async def line_balance(request: Request, start: str = Query(...), days: int = Query(14, ge=1, le=62)):
        await get_current_user(request)
        s = await settings()
        ms = await machines()
        cap = {r: next((m["daily_capacity"] for m in ms if m.get("role") == r), 0) for r in ROLES[1:]}
        d0 = _d(start)
        d1 = d0 + timedelta(days=days - 1)
        printed: Dict[str, float] = {}
        async for r in db.pp_runs.find({"actual_meters": {"$ne": None}, "date": {"$lte": d1.isoformat()}}, {"_id": 0, "date": 1, "actual_meters": 1}):
            printed[r["date"]] = printed.get(r["date"], 0) + r["actual_meters"]
        entries = {e["date"]: e async for e in db.pp_line.find({"date": {"$lte": d1.isoformat()}}, {"_id": 0})}
        cum = {"printed": 0, "steamed": 0, "washed": 0, "stenter": 0}
        for k, v in printed.items():
            if k < d0.isoformat():
                cum["printed"] += v
        for k, e in entries.items():
            if k < d0.isoformat():
                for f in ("steamed", "washed", "stenter"):
                    cum[f] += e.get(f) or 0
        rows = []
        for i in range(days):
            day = (d0 + timedelta(days=i)).isoformat()
            e = entries.get(day, {})
            p = round(printed.get(day, 0), 2)
            cum["printed"] += p
            for f in ("steamed", "washed", "stenter"):
                cum[f] += e.get(f) or 0
            ws, ww, wt = cum["printed"] - cum["steamed"], cum["steamed"] - cum["washed"], cum["washed"] - cum["stenter"]
            flags = []
            if ws > s["steam_wip_alert"]:
                flags.append("Steam backlog")
            if min(ws, ww, wt) < 0:
                flags.append("Check entries – more out than in")
            if cap["printer"] and p and p / cap["printer"] < 0.8:
                flags.append("Printer under-used")
            rows.append({"date": day, "pretreated": e.get("pretreated"), "printed": p, "steamed": e.get("steamed"),
                         "washed": e.get("washed"), "stenter": e.get("stenter"),
                         "printer_util": round(p / cap["printer"], 3) if cap["printer"] and p else None,
                         "steamer_load": round(e["steamed"] / cap["steamer"], 3) if cap["steamer"] and e.get("steamed") else None,
                         "wait_steam": round(ws, 2), "wait_wash": round(ww, 2), "wait_stenter": round(wt, 2), "flag": " · ".join(flags)})
        return {"rows": rows, "capacity": cap}

    @router.put("/line-balance/{day}")
    async def put_line(day: str, body: LineIn, request: Request):
        await get_current_user(request)
        d = _d(day).isoformat()
        await db.pp_line.update_one({"date": d}, {"$set": {"date": d, **body.model_dump()}}, upsert=True)
        return {"ok": True}

    # ---------- reprints ----------
    @router.get("/reprints")
    async def list_reprints(request: Request, month: Optional[str] = None):
        await get_current_user(request)
        q = {"date": {"$regex": f"^{re.escape(month)}"}} if month else {}
        rows = await db.pp_reprints.find(q, {"_id": 0}).sort("date", -1).to_list(2000)
        teams = await team_map()
        for r in rows:
            r["team"] = teams.get(r["party"], "")
            r["chargeable"] = r.get("responsibility") == "Party"
        return rows

    @router.post("/reprints")
    async def create_reprint(body: ReprintIn, request: Request):
        await get_current_user(request)
        lot = await _lot(body.lot_id)
        doc = {"id": secrets.token_hex(8), **body.model_dump(), "date": _d(body.date).isoformat(),
               "lot_no": lot["lot_no"], "party": lot["party"], "created_at": _now()}
        await db.pp_reprints.insert_one(doc)
        doc.pop("_id", None)
        return doc

    @router.put("/reprints/{rid}")
    async def update_reprint(rid: str, body: ReprintIn, request: Request):
        await get_current_user(request)
        lot = await _lot(body.lot_id)
        res = await db.pp_reprints.update_one({"id": rid}, {"$set": {**body.model_dump(), "date": _d(body.date).isoformat(),
                                                                     "lot_no": lot["lot_no"], "party": lot["party"]}})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Reprint not found")
        return await db.pp_reprints.find_one({"id": rid}, {"_id": 0})

    @router.delete("/reprints/{rid}")
    async def delete_reprint(rid: str, request: Request):
        await get_current_user(request)
        await db.pp_reprints.delete_one({"id": rid})
        return {"ok": True}

    # ---------- reports ----------
    async def month_sums(month):
        month = re.escape(month)
        printed: Dict[str, float] = {}
        async for r in db.pp_runs.find({"date": {"$regex": f"^{month}"}, "actual_meters": {"$ne": None}}, {"_id": 0}):
            printed[r["party"]] = printed.get(r["party"], 0) + r["actual_meters"]
        reprint: Dict[str, float] = {}
        async for r in db.pp_reprints.find({"date": {"$regex": f"^{month}"}}, {"_id": 0}):
            reprint[r["party"]] = reprint.get(r["party"], 0) + r["meters"]
        gap = 0.0
        async for r in db.pp_runs.find({"date": {"$regex": f"^{month}"}, "actual_meters": {"$ne": None}}, {"_id": 0}):
            gap += min(0, r["actual_meters"] - r["planned_meters"])
        return printed, reprint, -gap

    @router.get("/teams")
    async def team_report(request: Request, month: Optional[str] = None):
        await get_current_user(request)
        month = month or _ist_today().strftime("%Y-%m")
        s = await settings()
        views, by_lot, teams = await lot_views()
        dv = await design_views([v for v in views], by_lot, teams)
        printed, reprint, _ = await month_sums(month)
        rows = []
        for t in s["teams"]:
            n = t["name"]
            tl = [v for v in views if v["team"] == n and v["status"] != "Dispatched"]
            td = [d for d in dv if d["team"] == n]
            pm = sum(v for p, v in printed.items() if teams.get(p, "") == n)
            rm = sum(v for p, v in reprint.items() if teams.get(p, "") == n)
            rows.append({"team": n, "fair_share": t["share"],
                         "ready_meters": round(sum(d["balance"] for d in td if d["lot_ready"]), 2),
                         "waiting_meters": round(sum(d["balance"] for d in td if not d["lot_ready"]), 2),
                         "lots_waiting_approval": sum(1 for v in tl if not v.get("sample_approved")),
                         "overdue_lots": sum(1 for v in tl if v["alert"] == "OVERDUE"),
                         "due_soon": sum(1 for v in tl if v["alert"] == "DUE SOON"),
                         "printed_month": round(pm, 2), "reprint_month": round(rm, 2),
                         "reprint_pct": round(rm / pm, 4) if pm else 0})
        tot = sum(r["printed_month"] for r in rows)
        for r in rows:
            r["share"] = round(r["printed_month"] / tot, 4) if tot else 0
        return {"month": month, "teams": rows}

    @router.get("/parties")
    async def party_report(request: Request):
        await get_current_user(request)
        views, _, teams = await lot_views()
        rep: Dict[str, float] = {}
        async for r in db.pp_reprints.find({}, {"_id": 0}):
            rep[r["party"]] = rep.get(r["party"], 0) + r["meters"]
        parties: Dict[str, Dict] = {}
        for v in views:
            p = parties.setdefault(v["party"], {"party": v["party"], "team": v["team"], "open_lots": 0, "received": 0, "printed": 0,
                                                "balance": 0, "dispatched": 0, "waiting_approval": 0, "overdue": 0})
            p["open_lots"] += v["status"] != "Dispatched"
            p["received"] += v["meters_received"]
            p["printed"] += v["printed_meters"]
            p["balance"] += v["balance"]
            p["dispatched"] += v.get("meters_dispatched", 0)
            p["waiting_approval"] += (not v.get("sample_approved")) and v["status"] != "Dispatched"
            p["overdue"] += v["alert"] == "OVERDUE"
        out = []
        for p in parties.values():
            p["pending_dispatch"] = round(max(0, p["received"] - p["dispatched"]), 2)
            p["reprint"] = round(rep.get(p["party"], 0), 2)
            out.append(p)
        return sorted(out, key=lambda p: -p["balance"])

    @router.get("/capacity")
    async def capacity(request: Request):
        await get_current_user(request)
        s = await settings()
        ms = await machines()
        pr = await printer_info(s)
        target = pr["capacity"]
        rows = []
        for m in ms:
            share = m.get("share", 1) if m.get("share") is not None else 1
            need = target * share
            rows.append({"id": m["id"], "name": m["name"], "process": m.get("process", ""), "role": m.get("role", ""),
                         "speed_m_min": m.get("speed_m_min", 0), "ends": m.get("ends", 1), "daily_capacity": m["daily_capacity"],
                         "share": share, "needed": round(need), "load": round(need / m["daily_capacity"], 3) if m["daily_capacity"] else None,
                         "supports": round(m["daily_capacity"] / share) if share else None})
        loaded = [r for r in rows if r["load"] is not None]
        bott = max(loaded, key=lambda r: r["load"], default=None)
        sup = [r["supports"] for r in rows if r["supports"]]
        return {"rows": rows, "print_target": target, "fresh_per_day": round(pr["fresh_per_day"]),
                "bottleneck": bott["name"] if bott else "", "max_print": min(sup) if sup else 0, "settings": s}

    @router.get("/dashboard")
    async def dashboard(request: Request):
        await get_current_user(request)
        s = await settings()
        cap = await capacity(request)
        grp = await compute_groups()
        views, by_lot, teams = await lot_views()
        dv = await design_views(views, by_lot, teams)
        month = _ist_today().strftime("%Y-%m")
        printed, reprint, gap = await month_sums(month)
        pm, rm = sum(printed.values()), sum(reprint.values())
        openl = [v for v in views if v["status"] != "Dispatched"]
        tr = await team_report(request, month)
        return {"bottleneck": cap["bottleneck"], "max_print": cap["max_print"], "fresh_per_day": cap["fresh_per_day"],
                "ready_meters": grp["total_ready"], "days_ready": grp["days_ready"], "target_days": s["target_ready_days"],
                "waiting_meters": round(sum(d["balance"] for d in dv if not d["lot_ready"]), 2),
                "lots_waiting_approval": sum(1 for v in openl if not v.get("sample_approved")),
                "approval_overdue": sum(1 for v in openl if not v.get("sample_approved") and v["waiting_days"] > s["approval_alert_days"]),
                "overdue_lots": sum(1 for v in openl if v["alert"] == "OVERDUE"),
                "due_soon": sum(1 for v in openl if v["alert"] == "DUE SOON"),
                "printed_month": round(pm, 2), "reprint_month": round(rm, 2), "reprint_pct": round(rm / pm, 4) if pm else 0,
                "gap_month": round(gap, 2) or 0, "teams": tr["teams"], "month": month}

    return router
