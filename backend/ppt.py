"""PPT (Production Planning & Tracking) for digital printing: machines with daily
capacity, multi-stage jobs auto-scheduled across machines, board, daily plan."""
from contextvars import ContextVar
import io
import re
import secrets
from datetime import datetime, timezone, timedelta, date
from typing import Optional, List, Dict, Literal

from pymongo.errors import DuplicateKeyError
from fastapi import APIRouter, Request, HTTPException, Query
from fastapi.responses import StreamingResponse

from print_plan import SETTINGS_DEFAULTS, speed_capacity
from customer_scope import customer_scope, scoped, team_enquiries, enquiry_teams
from pydantic import BaseModel, Field

OP_STATUSES = ["planned", "in_progress", "done", "on_hold", "rejected"]
MAX_SCAN_DAYS = 400


class MachineIn(BaseModel):
    name: str
    process: str = ""
    daily_capacity: float = Field(default=0, ge=0)
    off_days: List[int] = Field(default=[6])
    order: int = 0
    is_active: bool = True
    role: Literal["", "pretreat", "printer", "steamer", "washer", "stenter"] = ""
    share: float = Field(default=1, ge=0, le=1)
    speed_m_min: float = Field(default=0, ge=0)
    ends: int = Field(default=1, ge=1)
    lead_time_days: int = Field(default=1, ge=0, le=60)
    responsible_users: List[str] = []


class JobIn(BaseModel):
    design_no: str
    customer_name: str = ""
    fabric_type: str = ""
    colourways: str = ""
    lot_no: str = ""
    metres: float = Field(gt=0)
    start_date: str
    due_date: str = ""
    priority: Literal["normal", "high"] = "normal"
    remarks: str = ""
    enquiry_id: str = ""
    design_id: str = ""
    plan_backward: bool = False
    template_id: str = ""
    route_name: str = ""
    route: List[str] = Field(min_length=1)


class JobRouteIn(BaseModel):
    template_id: str = Field(min_length=1)


class JobUpdate(BaseModel):
    design_no: Optional[str] = None
    customer_name: Optional[str] = None
    fabric_type: Optional[str] = None
    colourways: Optional[str] = None
    lot_no: Optional[str] = None
    due_date: Optional[str] = None
    priority: Optional[Literal["normal", "high"]] = None
    remarks: Optional[str] = None


class OpUpdate(BaseModel):
    status: Optional[str] = None
    actual_metres: Optional[float] = None
    remarks: Optional[str] = None
    log_date: Optional[str] = None
    log_metres: Optional[float] = Field(default=None, gt=0)
    done_date: Optional[str] = None


def _op_log(op) -> List[Dict]:
    log = op.get("actual_log")
    if log is None and op.get("actual_metres"):
        when = (op.get("updated_at") or "")[:10] or (_op_end(op) or _ist_today()).isoformat()
        return [{"id": "legacy", "date": when, "metres": op["actual_metres"]}]
    for i, e in enumerate(log or []):
        e.setdefault("id", f"e{i}")
    return log or []


class HolidayIn(BaseModel):
    date: str
    end_date: str = ""
    name: str
    machine_ids: List[str] = []
    replan: bool = True


class TemplateIn(BaseModel):
    name: str
    fabric_type: str = ""
    fabric_types: List[str] = []
    quality: str = ""
    route: List[str] = Field(min_length=1)


class OpMove(BaseModel):
    date: str
    machine_id: Optional[str] = None
    cascade: bool = True


TRACKED = {"design_no": "Design no", "due_date": "Delivery date"}


def _log_changes(job, upd, user, via):
    for k, label in TRACKED.items():
        if k in upd and (upd[k] or "") != (job.get(k) or ""):
            job.setdefault("change_log", []).append({"field": label, "old": job.get(k) or "", "new": upd[k] or "",
                                                     "by": user.get("name", ""), "at": _now(), "via": via})


def _d(value: str) -> date:
    try:
        return date.fromisoformat(value[:10])
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"Invalid date: {value}")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _op_end(op) -> Optional[date]:
    return max((_d(p["date"]) for p in op.get("planned", [])), default=None)


def _lead(machines, op) -> timedelta:
    m = machines.get(op["machine_id"]) or {}
    return timedelta(days=m.get("lead_time_days", 1))


def _job_summary(job, today: date):
    ops = job.get("ops", [])
    done = sum(1 for o in ops if o["status"] == "done")
    ends = [e for e in (_op_end(o) for o in ops) if e]
    projected = max(ends) if ends else None
    if ops and done == len(ops):
        status = "completed"
    elif any(o["status"] == "on_hold" for o in ops):
        status = "on_hold"
    elif any(o["status"] == "rejected" for o in ops):
        status = "rejected"
    elif any(o["status"] in ("in_progress", "done") for o in ops):
        status = "in_progress"
    else:
        status = "planned"
    due = _d(job["due_date"]) if job.get("due_date") else None
    late = bool(due and status != "completed" and ((projected and projected > due) or today > due))
    job["status"] = status
    job["ops_done"] = done
    job["projected_end"] = projected.isoformat() if projected else ""
    job["is_late"] = late
    return job


IST = timezone(timedelta(hours=5, minutes=30))


def _ist_today() -> date:
    return datetime.now(IST).date()


DRAFT: ContextVar = ContextVar("ppt_preview_draft", default=None)


def build_router(db, get_current_user, require_admin) -> APIRouter:
    router = APIRouter(prefix="/api/ppt")

    async def _machines(active_only=False) -> List[Dict]:
        q = {"is_active": True} if active_only else {}
        return await db.ppt_machines.find(q, {"_id": 0}).sort([("order", 1), ("name", 1)]).to_list(500)

    async def _loads(exclude_op_ids=()) -> Dict:
        loads: Dict = {}
        draft = DRAFT.get() or {}  # preview: unsaved re-plans count instead of their stored versions
        async for job in db.ppt_jobs.find({"ops": {"$elemMatch": {"status": {"$ne": "done"}}}}, {"_id": 0, "id": 1, "ops": 1}):
            job = draft.get(job["id"], job)
            for op in job["ops"]:
                if op["status"] == "done" or op["id"] in exclude_op_ids:
                    continue
                for p in op.get("planned", []):
                    key = (op["machine_id"], p["date"])
                    loads[key] = loads.get(key, 0) + p["metres"]
        return loads

    async def _holiday_map() -> Dict[str, Dict]:
        out: Dict[str, Dict] = {}
        async for h in db.ppt_holidays.find({}, {"_id": 0}):
            d, end = _d(h["date"]), _d(h.get("end_date") or h["date"])
            while d <= end:
                cur = out.setdefault(d.isoformat(), {"names": [], "ids": [], "whole": False, "machines": set()})
                cur["names"].append(h["name"])
                cur["ids"].append(h["id"])
                if h.get("machine_ids"):
                    cur["machines"].update(h["machine_ids"])
                else:
                    cur["whole"] = True
                d += timedelta(days=1)
        for k, v in out.items():
            out[k] = {"name": " / ".join(v["names"]), "ids": v["ids"],
                      "machine_ids": [] if v["whole"] else sorted(v["machines"])}
        return out

    def _is_closed(machine, d: date, holidays) -> bool:
        if d.weekday() in machine.get("off_days", []):
            return True
        h = holidays.get(d.isoformat())
        return bool(h and (not h["machine_ids"] or machine["id"] in h["machine_ids"]))

    def _allocate(metres, machine, earliest: date, loads, holidays):
        out, remaining, d = [], metres, earliest
        cap = machine["daily_capacity"]
        for _ in range(MAX_SCAN_DAYS):
            if remaining <= 0:
                break
            if not _is_closed(machine, d, holidays):
                key = (machine["id"], d.isoformat())
                free = cap - loads.get(key, 0)
                if free > 0:
                    take = round(min(free, remaining), 2)
                    out.append({"date": d.isoformat(), "metres": take})
                    loads[key] = loads.get(key, 0) + take
                    remaining = round(remaining - take, 2)
                    if remaining <= 0:
                        break
            d += timedelta(days=1)
        if remaining > 0:
            out.append({"date": d.isoformat(), "metres": remaining})
        return out

    async def _schedule(job, from_seq=0, first_date: Optional[date] = None, machine_override=None, exclude_ids=frozenset()):
        machines = {m["id"]: m for m in await _machines()}
        holidays = await _holiday_map()
        ops = job["ops"]
        loads = await _loads({o["id"] for o in ops[from_seq:] if o["status"] != "done"} | set(exclude_ids))
        start = _d(job["start_date"])
        prev_end = _op_end(ops[from_seq - 1]) if from_seq > 0 else None
        prev_lead = _lead(machines, ops[from_seq - 1]) if from_seq > 0 else timedelta(days=1)
        for i in range(from_seq, len(ops)):
            op = ops[i]
            if i == from_seq and machine_override:
                op["machine_id"] = machine_override
            if op["status"] == "done":
                prev_end = _op_end(op) or prev_end
                prev_lead = _lead(machines, op)
                continue
            machine = machines.get(op["machine_id"])
            if not machine:
                raise HTTPException(status_code=400, detail="Machine not found in route")
            earliest = first_date if (i == from_seq and first_date) else max(start, prev_end + prev_lead if prev_end else start)
            prev_lead = _lead(machines, op)
            op["planned"] = _allocate(job["metres"], machine, earliest, loads, holidays)
            prev_end = _op_end(op)
        return job

    def _allocate_back(metres, machine, latest: date, floor: date, loads, holidays):
        # Fill free capacity backwards from `latest`; None if it can't fit on/after `floor`.
        out, remaining, d = [], metres, latest
        cap = machine["daily_capacity"]
        while remaining > 0 and d >= floor:
            if not _is_closed(machine, d, holidays):
                free = cap - loads.get((machine["id"], d.isoformat()), 0)
                if free > 0:
                    take = round(min(free, remaining), 2)
                    out.append({"date": d.isoformat(), "metres": take})
                    remaining = round(remaining - take, 2)
            d -= timedelta(days=1)
        return None if remaining > 0 else sorted(out, key=lambda p: p["date"])

    async def _schedule_backward(job, from_seq=0) -> bool:
        machines = {m["id"]: m for m in await _machines()}
        holidays = await _holiday_map()
        ops = job["ops"][from_seq:]
        loads = await _loads({o["id"] for o in ops})
        floor = max(_ist_today(), _d(job["start_date"]))
        if from_seq > 0 and _op_end(job["ops"][from_seq - 1]):
            floor = max(floor, _op_end(job["ops"][from_seq - 1]) + _lead(machines, job["ops"][from_seq - 1]))
        latest = _d(job["due_date"])
        plans = []
        for op in reversed(ops):
            machine = machines.get(op["machine_id"])
            if not machine:
                raise HTTPException(status_code=400, detail="Machine not found in route")
            if plans:
                latest -= _lead(machines, op)
            planned = _allocate_back(job["metres"], machine, latest, floor, loads, holidays)
            if planned is None:
                return False
            for p in planned:
                key = (machine["id"], p["date"])
                loads[key] = loads.get(key, 0) + p["metres"]
            plans.append(planned)
            latest = _d(planned[0]["date"])
        for op, planned in zip(reversed(ops), plans):
            op["planned"] = planned
        return True

    async def _fresh_images(jobs):
        # Current enquiry image, so line jobs show what the enquiry shows today.
        eids = list({j["enquiry_id"] for j in jobs if j.get("enquiry_id")})
        if eids:
            imgs = {e["id"]: e.get("image_path", "") for e in await db.enquiries.find({"id": {"$in": eids}}, {"_id": 0, "id": 1, "image_path": 1}).to_list(len(eids))}
            for j in jobs:
                if j.get("enquiry_id") in imgs:
                    j["image_path"] = imgs[j["enquiry_id"]] or j.get("image_path", "")
        return jobs

    async def _get_job(job_id):
        job = await db.ppt_jobs.find_one({"id": job_id}, {"_id": 0})
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        return job

    async def _save(job):
        job["updated_at"] = _now()
        _job_summary(job, _ist_today())
        await db.ppt_jobs.replace_one({"id": job["id"]}, job)
        return job

    async def _check_machine(body: MachineIn):
        if any(d not in range(7) for d in body.off_days):
            raise HTTPException(status_code=400, detail="Off days must be 0 (Mon) to 6 (Sun)")
        body.off_days = sorted(set(body.off_days))
        if body.speed_m_min > 0:
            s = {**SETTINGS_DEFAULTS, **(await db.pp_settings.find_one({"_id": "main"}, {"_id": 0}) or {})}
            body.daily_capacity = speed_capacity(s, body.speed_m_min, body.ends)
        if body.daily_capacity <= 0:
            raise HTTPException(status_code=400, detail="Enter a daily capacity or a speed")

    # ---------- machines ----------
    @router.get("/machines")
    async def list_machines(request: Request):
        await get_current_user(request)
        return await _machines()

    @router.post("/machines")
    async def create_machine(body: MachineIn, request: Request):
        await require_admin(request)
        await _check_machine(body)
        if await db.ppt_machines.find_one({"name": body.name}):
            raise HTTPException(status_code=400, detail="Machine already exists")
        doc = {"id": secrets.token_hex(8), **body.model_dump(), "created_at": _now()}
        await db.ppt_machines.insert_one(doc)
        doc.pop("_id", None)
        return doc

    @router.put("/machines/{machine_id}")
    async def update_machine(machine_id: str, body: MachineIn, request: Request):
        await require_admin(request)
        await _check_machine(body)
        if await db.ppt_machines.find_one({"name": body.name, "id": {"$ne": machine_id}}):
            raise HTTPException(status_code=400, detail="Machine already exists")
        res = await db.ppt_machines.update_one({"id": machine_id}, {"$set": body.model_dump()})
        if not res.matched_count:
            raise HTTPException(status_code=404, detail="Machine not found")
        return await db.ppt_machines.find_one({"id": machine_id}, {"_id": 0})

    @router.delete("/machines/{machine_id}")
    async def delete_machine(machine_id: str, request: Request):
        await require_admin(request)
        if await db.ppt_jobs.find_one({"ops": {"$elemMatch": {"machine_id": machine_id, "status": {"$ne": "done"}}}}):
            raise HTTPException(status_code=400, detail="Machine has open jobs; deactivate it instead")
        await db.ppt_machines.delete_one({"id": machine_id})
        return {"ok": True}

    # ---------- jobs ----------
    @router.get("/jobs")
    async def list_jobs(request: Request, status: Optional[str] = None, search: Optional[str] = None, enquiry_id: Optional[str] = None, team: Optional[str] = None):
        user = await get_current_user(request)
        q = {"enquiry_id": enquiry_id} if enquiry_id else {}
        scoped(q, await customer_scope(db, user))
        tids = await team_enquiries(db, team)
        if tids is not None:
            q.setdefault("$and", []).append({"enquiry_id": tids.mongo()})
        if search:
            rx = {"$regex": re.escape(search), "$options": "i"}
            q["$or"] = [{"job_no": rx}, {"design_no": rx}, {"customer_name": rx}, {"fabric_type": rx}, {"lot_no": rx}]
            if search.strip().lstrip("#").isdigit():
                q["$or"].append({"enquiry_number": int(search.strip().lstrip("#"))})
        jobs = await _fresh_images(await db.ppt_jobs.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000))
        today = _ist_today()
        jobs = [_job_summary(j, today) for j in jobs]
        if enquiry_id:
            names = {m["id"]: m["name"] for m in await _machines()}
            for j in jobs:
                for o in j["ops"]:
                    o["machine_name"] = names.get(o["machine_id"], "Removed machine")
                    o["actual_log"] = _op_log(o)
        if status:
            jobs = [j for j in jobs if (status == "late" and j["is_late"]) or j["status"] == status]
        return jobs

    @router.get("/jobs/{job_id}")
    async def get_job(job_id: str, request: Request):
        names = await customer_scope(db, await get_current_user(request))
        job = _job_summary(await _get_job(job_id), _ist_today())
        if names is not None and job.get("customer_name") not in names:
            raise HTTPException(status_code=403, detail="This customer is not assigned to you")
        for o in job["ops"]:
            o["actual_log"] = _op_log(o)
        return job

    @router.post("/jobs")
    async def create_job(body: JobIn, request: Request):
        return await make_job(body, await get_current_user(request))

    async def default_route():
        # First active machine of each process, in machine order.
        seen, route = set(), []
        for m in await _machines(active_only=True):
            key = (m.get("process") or "").strip().lower() or m["id"]
            if key not in seen:
                seen.add(key)
                route.append(m["id"])
        return route

    async def make_job(body: JobIn, user):
        _d(body.start_date)
        image_path, enquiry_number = "", ""
        if body.design_id:
            if not await db.pp_designs.find_one({"id": body.design_id}, {"_id": 1}):
                raise HTTPException(status_code=404, detail="Design not found")
            if await db.ppt_jobs.find_one({"design_id": body.design_id}, {"_id": 1}):
                raise HTTPException(status_code=409, detail="This design already has a line job")
        if body.enquiry_id:
            enq = await db.enquiries.find_one({"id": body.enquiry_id}, {"_id": 0, "image_path": 1, "enquiry_number": 1})
            if enq:
                image_path, enquiry_number = enq.get("image_path", ""), enq.get("enquiry_number", "")
        job = {
            "id": secrets.token_hex(10), "job_no": "",
            **body.model_dump(exclude={"route"}), "image_path": image_path, "enquiry_number": enquiry_number,
            "ops": [{"id": secrets.token_hex(6), "seq": i, "machine_id": mid, "status": "planned",
                     "planned": [], "actual_metres": 0, "remarks": "", "updated_at": "", "updated_by": ""}
                    for i, mid in enumerate(body.route)],
            "created_by": user.get("name", ""), "created_at": _now(),
        }
        if body.plan_backward and body.due_date:
            job["plan_mode"] = "backward" if await _schedule_backward(job) else "backward_failed"
            if job["plan_mode"] == "backward_failed":
                job["start_date"] = max(_d(body.start_date), _ist_today()).isoformat()
                await _schedule(job)
        else:
            await _schedule(job)
        counter = await db.counters.find_one_and_update(
            {"_id": "ppt_job"}, {"$inc": {"seq": 1}}, upsert=True, return_document=True)
        job["job_no"] = f"PPT-{counter['seq']:04d}"
        _job_summary(job, _ist_today())  # store status/ETA from the start so filters (and the daily push) see the job
        try:
            await db.ppt_jobs.insert_one(job)
        except DuplicateKeyError:
            raise HTTPException(status_code=409, detail="This design already has a line job")
        job.pop("_id", None)
        return _job_summary(job, _ist_today())

    @router.put("/jobs/{job_id}")
    async def update_job(job_id: str, body: JobUpdate, request: Request):
        user = await get_current_user(request)
        job = await _get_job(job_id)
        upd = {k: v for k, v in body.model_dump().items() if v is not None}
        _log_changes(job, upd, user, "Line job")
        job.update(upd)
        return await _save(job)

    async def _replan(job):
        await _date_old_done(job)
        first_open = next((i for i, o in enumerate(job["ops"]) if o["status"] != "done" and not (job.get("source") == "print_run" and i == 0)), None)
        if first_open is None:
            return _job_summary(job, _ist_today())
        today = _ist_today()
        earliest = max(_d(job["start_date"]), today)
        prev_end = _op_end(job["ops"][first_open - 1]) if first_open > 0 else None
        if prev_end:
            earliest = max(earliest, prev_end + _lead({m["id"]: m for m in await _machines()}, job["ops"][first_open - 1]))
        await _schedule(job, first_open, earliest)
        return await _save(job)

    @router.post("/jobs/{job_id}/reschedule")
    async def reschedule_job(job_id: str, request: Request):
        await get_current_user(request)
        return await _replan(await _get_job(job_id))

    @router.post("/jobs/{job_id}/replan-backward")
    async def replan_backward(job_id: str, request: Request):
        await get_current_user(request)
        job = await _get_job(job_id)
        if job.get("source") == "print_run":
            raise HTTPException(status_code=400, detail="Print-run jobs follow the daily print plan")
        if not job.get("due_date"):
            raise HTTPException(status_code=400, detail="Set a due date on the job first")
        if not await _replan_back(job):
            raise HTTPException(status_code=400, detail="No planned stages left to re-plan")
        return await _save(job)

    async def _replan_back(job) -> bool:
        await _date_old_done(job)
        ops = job["ops"]
        last_started = max((i for i, o in enumerate(ops) if o["status"] != "planned"), default=-1)
        if last_started == len(ops) - 1:
            return False
        if await _schedule_backward(job, last_started + 1):
            job["plan_mode"] = "backward"
            return True
        job["plan_mode"] = "backward_failed"
        await _schedule(job, last_started + 1, max(_ist_today(), _d(job["start_date"]),
                        (_op_end(ops[last_started]) + _lead({m["id"]: m for m in await _machines()}, ops[last_started]))
                        if last_started >= 0 and _op_end(ops[last_started]) else _ist_today()))
        return True

    async def set_due_and_replan(job_id, due, user, via):
        job = await _get_job(job_id)
        _log_changes(job, {"due_date": due}, user, via)
        job["due_date"] = due
        if job.get("source") != "print_run" and any(o["status"] != "done" for o in job["ops"]):
            await _replan_back(job)
        return await _save(job)

    @router.delete("/jobs/{job_id}")
    async def delete_job(job_id: str, request: Request):
        await require_admin(request)
        if job_id.startswith("run-"):
            raise HTTPException(status_code=400, detail="Delete this run in the Daily print plan")
        await db.ppt_jobs.delete_one({"id": job_id})
        return {"ok": True}

    @router.put("/jobs/{job_id}/ops/{op_id}")
    async def update_op(job_id: str, op_id: str, body: OpUpdate, request: Request):
        user = await get_current_user(request)
        job = await _get_job(job_id)
        op = next((o for o in job["ops"] if o["id"] == op_id), None)
        if not op:
            raise HTTPException(status_code=404, detail="Stage not found")
        if job.get("source") == "print_run" and op["seq"] == 0:
            raise HTTPException(status_code=400, detail="Enter printer actuals in the Daily print plan")
        mark_done = body.status == "done" and (op["status"] != "done" or (body.done_date and body.done_date[:10] != op.get("done_date")))
        if body.status is not None:
            if body.status not in OP_STATUSES:
                raise HTTPException(status_code=400, detail="Invalid status")
            op["status"] = body.status
            if body.status != "done" and op.pop("done_date", None):
                op["planned"] = op.pop("planned_orig", op.get("planned", []))
        if body.actual_metres is not None:
            when = _d(body.log_date).isoformat() if body.log_date else _ist_today().isoformat()
            op["actual_log"] = [{"id": secrets.token_hex(4), "date": when, "metres": body.actual_metres, "by": user.get("name", "")}] if body.actual_metres else []
            op["actual_metres"] = body.actual_metres
        if body.log_metres is not None:
            log_day = _d(body.log_date) if body.log_date else _ist_today()
            if log_day > _ist_today():
                raise HTTPException(status_code=400, detail="Output can't be logged for a future date")
            log = _op_log(op)
            log.append({"id": secrets.token_hex(4), "date": log_day.isoformat(), "metres": body.log_metres, "by": user.get("name", "")})
            op["actual_log"] = log
            op["actual_metres"] = round(sum(e["metres"] for e in log), 2)
        if body.remarks is not None:
            op["remarks"] = body.remarks
        op["updated_at"], op["updated_by"] = _now(), user.get("name", "")
        if mark_done:
            await _finish_op(job, op, _d(body.done_date) if body.done_date else _ist_today())
        return await _save(job)

    async def roll_forward(by="System"):
        # Stages planned before today but not marked done move to today; later stages follow.
        today = _ist_today()
        machines = {m["id"]: m for m in await _machines()}
        todo, stuck = [], []
        t_iso = today.isoformat()
        async for job in db.ppt_jobs.find({"status": {"$ne": "completed"}, "ops": {"$elemMatch": {"status": {"$ne": "done"}, "planned.date": {"$lt": t_iso}}}}, {"_id": 0, "job_no": 1, "status": 1}):
            if job.get("status", "planned") not in ("planned", "in_progress"):
                stuck.append({"job_no": job["job_no"], "reason": f"job is {job['status'].replace('_', ' ')}"})
        async for job in db.ppt_jobs.find({"status": {"$nin": ["completed", "on_hold", "rejected"]}}, {"_id": 0}):
            # First unfinished stage that still has work planned on an earlier day (unplanned stages are skipped).
            for i, o in enumerate(job["ops"]):
                if o["status"] == "done":
                    continue
                if o["status"] not in ("planned", "in_progress"):
                    if any(p["date"] < t_iso for x in job["ops"] if x["status"] != "done" for p in x.get("planned", [])):
                        stuck.append({"job_no": job["job_no"], "reason": f"a stage is {o['status'].replace('_', ' ')}"})
                    break
                days = [p["date"] for p in o.get("planned", [])]
                if days and min(days) < t_iso:
                    todo.append((min(days), i, job))
                    break
                if days:
                    break
        moved = []
        for first, i, job in sorted(todo, key=lambda t: t[0]):  # oldest first gets capacity first
            prev = job["ops"][i - 1] if i else None
            start = max(today, (_op_end(prev) + _lead(machines, prev)) if prev and _op_end(prev) else today)
            old_end = job.get("projected_end", "")
            await _schedule(job, i, start)
            op = job["ops"][i]
            op["pushed_from"], op["pushed_on"] = first, today.isoformat()
            op["pushed_count"] = op.get("pushed_count", 0) + 1
            job.setdefault("change_log", []).append({"field": "Plan", "old": f"{machines.get(job['ops'][i]['machine_id'], {}).get('name', 'Stage')} from {first}",
                                                     "new": f"moved to {start.isoformat()} (not marked done)", "by": by, "at": _now(), "via": "Auto push"})
            await _save(job)
            moved.append({"job_id": job["id"], "job_no": job["job_no"], "design_no": job.get("design_no", ""), "customer_name": job.get("customer_name", ""),
                          "enquiry_number": job.get("enquiry_number", ""), "enquiry_id": job.get("enquiry_id", ""), "image_path": job.get("image_path", ""),
                          "op_id": job["ops"][i]["id"], "stage": machines.get(job["ops"][i]["machine_id"], {}).get("name", ""), "from": first, "to": start.isoformat(),
                          "old_end": old_end, "new_end": job["projected_end"], "due_date": job.get("due_date", ""), "is_late": job.get("is_late", False)})
        await db.pp_settings.update_one({"_id": "main"}, {"$set": {"last_roll_forward": today.isoformat()}}, upsert=True)
        if moved:
            await db.ppt_roll_log.update_one({"date": today.isoformat()}, {"$push": {"moved": {"$each": moved}}}, upsert=True)
        return {"date": today.isoformat(), "moved": moved, "stuck": stuck}

    @router.get("/moved-today")
    async def moved_today(request: Request, team: Optional[str] = None):
        names = await customer_scope(db, await get_current_user(request))
        tids = await team_enquiries(db, team)
        today = _ist_today()
        log = await db.ppt_roll_log.find_one({"date": today.isoformat()}, {"_id": 0}) or {"moved": []}
        rows = [m for m in log["moved"] if (names is None or m.get("customer_name") in names) and (tids is None or m.get("enquiry_id") in tids)]
        jobs = {j["id"]: j async for j in db.ppt_jobs.find({"id": {"$in": [m["job_id"] for m in rows]}}, {"_id": 0, "id": 1, "status": 1, "ops": 1})}
        machine_names = {m["id"]: m["name"] for m in await _machines()}

        def still_open(m):  # hide jobs/stages marked done since the push
            j = jobs.get(m["job_id"])
            if not j or j["status"] == "completed":
                return False
            op = next((o for o in j["ops"] if o["id"] == m.get("op_id")), None) or next((o for o in j["ops"] if machine_names.get(o["machine_id"]) == m["stage"]), None)
            return not op or op["status"] != "done"
        rows = list({m["job_id"]: m for m in rows if still_open(m)}.values())  # latest push per job
        # Streak: consecutive days (ending today) each job was pushed.
        past = {l["date"]: {m["job_id"] for m in l["moved"]} async for l in db.ppt_roll_log.find(
            {"date": {"$gte": (today - timedelta(days=60)).isoformat(), "$lt": today.isoformat()}}, {"_id": 0, "date": 1, "moved.job_id": 1})}
        for m in rows:
            n, d = 1, today - timedelta(days=1)
            while m["job_id"] in past.get(d.isoformat(), ()):
                n, d = n + 1, d - timedelta(days=1)
            m["streak"] = n
        rows.sort(key=lambda m: -m["streak"])
        return {"date": today.isoformat(), "moved": await _fresh_images(rows)}

    @router.post("/jobs/roll-forward")
    async def roll_forward_now(request: Request):
        user = await require_admin(request)
        return await roll_forward(user.get("name", "admin"))

    async def roll_forward_daily():
        await roll_forward()  # idempotent: only stages still planned on past days move

    async def backfill_status():
        # Jobs saved before status was stored at creation: fill status/ETA so every filter sees them.
        async for job in db.ppt_jobs.find({"status": {"$exists": False}}, {"_id": 0}):
            _job_summary(job, _ist_today())
            await db.ppt_jobs.update_one({"id": job["id"]}, {"$set": {k: job[k] for k in ("status", "ops_done", "projected_end", "is_late") if k in job}})

    async def backfill_pushed():
        # Jobs auto-pushed before the "Pushed from" marker existed: rebuild it from change history.
        async for job in db.ppt_jobs.find({"change_log.via": "Auto push", "status": {"$ne": "completed"}}, {"_id": 0}):
            pushes = [c for c in job.get("change_log", []) if c.get("via") == "Auto push"]
            op = next((o for o in job["ops"] if o["status"] != "done"), None)
            if not op or op.get("pushed_from") or not pushes:
                continue
            first = str(pushes[-1].get("old", "")).rsplit(" from ", 1)[-1][:10]
            if len(first) == 10:
                await db.ppt_jobs.update_one({"id": job["id"], "ops.id": op["id"]}, {"$set": {
                    "ops.$.pushed_from": first, "ops.$.pushed_on": str(pushes[-1].get("at", ""))[:10], "ops.$.pushed_count": len(pushes)}})

    router.roll_forward_daily = roll_forward_daily
    router.backfill_pushed = backfill_pushed
    router.backfill_status = backfill_status

    @router.post("/jobs/apply-done-dates")
    async def apply_done_dates(request: Request):
        # One-off: stages marked done before done dates existed get their real finish date and the rest re-planned.
        await require_admin(request)
        jobs_done, stages_done = [], 0
        for job in await db.ppt_jobs.find({"ops": {"$elemMatch": {"status": "done", "done_date": {"$exists": False}}}}, {"_id": 0}).to_list(5000):
            stages_done += await _date_old_done(job)
            await _save(job)
            jobs_done.append(job["job_no"])
        return {"jobs": len(jobs_done), "stages": stages_done, "job_nos": jobs_done[:50]}

    async def _date_old_done(job) -> int:
        n = 0
        for op in job["ops"]:
            if op["status"] != "done" or op.get("done_date") or (job.get("source") == "print_run" and op["seq"] == 0):
                continue
            logs = [e["date"] for e in _op_log(op) if e.get("date")]
            when = max(logs) if logs else (op.get("updated_at") or "")[:10] or (_op_end(op) or _ist_today()).isoformat()
            await _finish_op(job, op, min(_d(when), _ist_today()))
            n += 1
        return n

    async def _finish_op(job, op, done_day: date):
        # Done stage shows its real finish date; the next planned stages move to follow it.
        if done_day > _ist_today():
            raise HTTPException(status_code=400, detail="Done date can't be in the future")
        op.setdefault("planned_orig", op.get("planned", []))
        op["planned"] = [{"date": done_day.isoformat(), "metres": op.get("actual_metres") or job["metres"]}]
        op["done_date"] = done_day.isoformat()
        if done_day < _d(job["start_date"]):
            job["start_date"] = done_day.isoformat()
        nxt = op["seq"] + 1
        if nxt < len(job["ops"]) and job["ops"][nxt]["status"] == "planned":
            ready = done_day + _lead({m["id"]: m for m in await _machines()}, op)
            await _schedule(job, nxt, max(ready, _ist_today()))

    @router.delete("/jobs/{job_id}/ops/{op_id}/log/{entry_id}")
    async def delete_log(job_id: str, op_id: str, entry_id: str, request: Request):
        await get_current_user(request)
        job = await _get_job(job_id)
        op = next((o for o in job["ops"] if o["id"] == op_id), None)
        log = _op_log(op) if op else []
        idx = next((i for i, e in enumerate(log) if e["id"] == entry_id), None)
        if idx is None:
            raise HTTPException(status_code=404, detail="Log entry not found")
        log.pop(idx)
        op["actual_log"] = log
        op["actual_metres"] = round(sum(e["metres"] for e in log), 2)
        return await _save(job)

    @router.put("/jobs/{job_id}/ops/{op_id}/move")
    async def move_op(job_id: str, op_id: str, body: OpMove, request: Request):
        await get_current_user(request)
        job = await _get_job(job_id)
        idx = next((i for i, o in enumerate(job["ops"]) if o["id"] == op_id), None)
        if idx is None:
            raise HTTPException(status_code=404, detail="Stage not found")
        if job["ops"][idx]["status"] == "done":
            raise HTTPException(status_code=400, detail="Completed stages cannot be moved")
        if job.get("source") == "print_run" and idx == 0:
            raise HTTPException(status_code=400, detail="Move this print run in the Daily print plan")
        if body.machine_id and not await db.ppt_machines.find_one({"id": body.machine_id, "is_active": True}):
            raise HTTPException(status_code=400, detail="Machine not found or inactive")
        prev_end = _op_end(job["ops"][idx - 1]) if idx > 0 else None
        if prev_end:
            ready = prev_end + _lead({m["id"]: m for m in await _machines()}, job["ops"][idx - 1])
            if _d(body.date) < ready:
                raise HTTPException(status_code=400, detail=f"Previous stage hands over on {ready.isoformat()}; pick that date or later")
        nxt = job["ops"][idx + 1] if idx + 1 < len(job["ops"]) else None
        if not body.cascade and nxt and nxt.get("planned") and _d(body.date) > _d(min(p["date"] for p in nxt["planned"])):
            raise HTTPException(status_code=400, detail="Next stage starts earlier; move with re-plan of later stages")
        if body.cascade:
            await _schedule(job, idx, _d(body.date), body.machine_id)
        else:
            snapshot = job["ops"]
            job["ops"] = snapshot[: idx + 1]
            await _schedule(job, idx, _d(body.date), body.machine_id)
            job["ops"] = job["ops"] + snapshot[idx + 1:]
        return await _save(job)

    async def _check_machine_ids(ids):
        if ids and await db.ppt_machines.count_documents({"id": {"$in": list(set(ids))}}) != len(set(ids)):
            raise HTTPException(status_code=400, detail="A selected line stage no longer exists – remove it and save again")

    async def _clean_template(body: TemplateIn, keep_id=""):
        # Named preset routes; several may exist for one fabric. Names must be unique.
        body.name = body.name.strip()
        if not body.name:
            raise HTTPException(status_code=400, detail="Name is required")
        body.fabric_types = sorted({f.strip() for f in body.fabric_types + ([body.fabric_type] if body.fabric_type else []) if f.strip()})
        body.fabric_type = body.fabric_types[0] if len(body.fabric_types) == 1 else ""
        if await db.ppt_templates.find_one({"id": {"$ne": keep_id}, "name": {"$regex": f"^{re.escape(body.name)}$", "$options": "i"}}, {"_id": 1}):
            raise HTTPException(status_code=400, detail=f'A route named "{body.name}" already exists')

    # ---------- responsibility report ----------
    @router.get("/reports/line-stages")
    async def line_stage_report(request: Request, day: Optional[str] = None):
        names = await customer_scope(db, await get_current_user(request))
        today = _d(day) if day else _ist_today()
        soon = today + timedelta(days=3)
        machines = await _machines(active_only=True)
        out = {m["id"]: {"machine_id": m["id"], "machine_name": m["name"], "responsible_users": m.get("responsible_users", []),
                         "late": [], "today": [], "upcoming": [], "done": []} for m in machines}
        jobs = await db.ppt_jobs.find({"status": {"$ne": "completed"}}, {"_id": 0}).to_list(3000)
        jobs += await db.ppt_jobs.find({"status": "completed", "ops.done_date": today.isoformat()}, {"_id": 0}).to_list(500)
        if names is not None:
            jobs = [j for j in jobs if j.get("customer_name") in names]
        for j in await _fresh_images(jobs):
            for op in j["ops"]:
                row = out.get(op["machine_id"])
                if not row:
                    continue
                dates = sorted(p["date"] for p in op.get("planned", []))
                item = {"job_id": j["id"], "job_no": j["job_no"], "design_no": j.get("design_no", ""), "customer_name": j.get("customer_name", ""),
                        "enquiry_number": j.get("enquiry_number", ""), "metres": j["metres"], "status": op["status"],
                        "start": dates[0] if dates else "", "end": dates[-1] if dates else "", "done_date": op.get("done_date", ""),
                        "due_date": j.get("due_date", ""), "image_path": j.get("image_path", "")}
                if op["status"] == "done":
                    if op.get("done_date") == today.isoformat():
                        row["done"].append(item)
                elif not dates:
                    continue
                elif _d(dates[-1]) < today and op["status"] in ("planned", "in_progress"):
                    row["late"].append(item)
                elif _d(dates[0]) <= today:
                    row["today"].append(item)
                elif _d(dates[0]) <= soon:
                    row["upcoming"].append(item)
        for row in out.values():
            for k in ("late", "today", "upcoming", "done"):
                row[k].sort(key=lambda x: (x["start"], x["job_no"]))
        return {"date": today.isoformat(), "machines": list(out.values())}

    # ---------- holidays ----------
    @router.get("/holidays")
    async def list_holidays(request: Request):
        await get_current_user(request)
        return await db.ppt_holidays.find({}, {"_id": 0}).sort("date", 1).to_list(1000)

    @router.post("/holidays")
    async def create_holiday(body: HolidayIn, request: Request):
        await require_admin(request)
        start, end = _d(body.date), _d(body.end_date or body.date)
        body.name = body.name.strip()
        if not body.name:
            raise HTTPException(status_code=400, detail="Name is required")
        await _check_machine_ids(body.machine_ids)
        if end < start:
            raise HTTPException(status_code=400, detail="End date is before start date")
        doc = {"id": secrets.token_hex(8), "date": start.isoformat(), "end_date": end.isoformat(),
               "name": body.name, "machine_ids": body.machine_ids, "created_at": _now()}
        await db.ppt_holidays.insert_one(doc)
        doc.pop("_id", None)
        replanned = []
        if body.replan:
            op_match = {"status": {"$ne": "done"}, "planned.date": {"$gte": doc["date"], "$lte": doc["end_date"]}}
            if body.machine_ids:
                op_match["machine_id"] = {"$in": body.machine_ids}
            async for job in db.ppt_jobs.find({"ops": {"$elemMatch": op_match}}, {"_id": 0}).sort("created_at", 1):
                await _replan(job)
                replanned.append(job["job_no"])
        return {**doc, "replanned_jobs": replanned}

    @router.delete("/holidays/{holiday_id}")
    async def delete_holiday(holiday_id: str, request: Request, replan: bool = False):
        await require_admin(request)
        h = await db.ppt_holidays.find_one_and_delete({"id": holiday_id}, {"_id": 0})
        if not h:
            raise HTTPException(status_code=404, detail="Holiday not found")
        replanned = []
        if replan:
            op_match = {"status": {"$ne": "done"}, "planned.date": {"$gte": h["date"]}}
            if h.get("machine_ids"):
                op_match["machine_id"] = {"$in": h["machine_ids"]}
            async for job in db.ppt_jobs.find({"ops": {"$elemMatch": op_match}}, {"_id": 0}).sort("created_at", 1):
                await _replan(job)
                replanned.append(job["job_no"])
        return {"ok": True, "replanned_jobs": replanned}

    # ---------- route templates ----------
    @router.get("/templates")
    async def list_templates(request: Request):
        await get_current_user(request)
        out = await db.ppt_templates.find({}, {"_id": 0}).sort("name", 1).to_list(500)
        for t in out:
            t["fabric_types"] = t.get("fabric_types") or ([t["fabric_type"]] if t.get("fabric_type") else [])
        return out

    async def _replace_route(job, route, machines) -> str:
        # Started stages stay; the rest are replaced by the new route and re-planned forward from today.
        ops = job["ops"]
        if ops and all(o["status"] == "done" for o in ops):
            raise HTTPException(status_code=400, detail="Line job is completed – route can't change")
        keep = max((i for i, o in enumerate(ops) if o["status"] != "planned" or o.get("actual_metres", 0) > 0), default=-1) + 1
        rest = list(route)
        for o in ops[:keep]:
            proc = (machines.get(o["machine_id"], {}).get("process") or "").strip().lower()
            idx = next((i for i, mid in enumerate(rest) if mid == o["machine_id"]), None)
            if idx is None and proc:
                idx = next((i for i, mid in enumerate(rest) if (machines.get(mid, {}).get("process") or "").strip().lower() == proc), None)
            if idx is not None:
                rest = rest[idx + 1:]
        if not rest:
            raise HTTPException(status_code=400, detail="All stages of this route are already done or running")
        old_ids = {o["id"] for o in ops[keep:]}
        job["ops"] = ops[:keep] + [{"id": secrets.token_hex(6), "seq": 0, "machine_id": mid, "status": "planned", "planned": [],
                                    "actual_metres": 0, "remarks": "", "updated_at": "", "updated_by": ""} for mid in rest]
        for i, o in enumerate(job["ops"]):
            o["seq"] = i
        prev = job["ops"][keep - 1] if keep else None
        first = max(_ist_today(), _d(job["start_date"]))
        if prev and _op_end(prev):
            end = min(_op_end(prev), _ist_today()) if prev["status"] == "done" else _op_end(prev)
            first = max(first, end + _lead(machines, prev))
        await _schedule(job, keep, first, exclude_ids=old_ids)
        job["plan_mode"] = ""

    @router.put("/jobs/{job_id}/route")
    async def change_job_route(job_id: str, body: JobRouteIn, request: Request):
        user = await get_current_user(request)
        tpl = await db.ppt_templates.find_one({"id": body.template_id}, {"_id": 0})
        if not tpl:
            raise HTTPException(status_code=404, detail="Route not found")
        machines = {m["id"]: m for m in await _machines()}
        route = [mid for mid in tpl["route"] if machines.get(mid, {}).get("is_active", True) and mid in machines]
        job = await _get_job(job_id)
        await _replace_route(job, route, machines)
        job.setdefault("change_log", []).append({"field": "Route", "old": job.get("route_name", ""), "new": tpl["name"],
                                                 "by": user.get("name", ""), "at": _now(), "via": "Line job"})
        job["template_id"], job["route_name"] = tpl["id"], tpl["name"]
        return await _save(job)

    @router.post("/templates")
    async def create_template(body: TemplateIn, request: Request):
        user = await require_admin(request)
        await _clean_template(body)
        await _check_machine_ids(body.route)
        doc = {"id": secrets.token_hex(8), **body.model_dump(), "created_by": user.get("name", ""), "created_at": _now()}
        await db.ppt_templates.insert_one(doc)
        doc.pop("_id", None)
        return doc

    @router.put("/templates/{tpl_id}")
    async def update_template(tpl_id: str, body: TemplateIn, request: Request):
        await require_admin(request)
        if not await db.ppt_templates.find_one({"id": tpl_id}, {"_id": 1}):
            raise HTTPException(status_code=404, detail="Template not found")
        user = await get_current_user(request)
        old = await db.ppt_templates.find_one({"id": tpl_id}, {"_id": 0})
        await _clean_template(body, tpl_id)
        await _check_machine_ids(body.route)
        await db.ppt_templates.update_one({"id": tpl_id}, {"$set": {**body.model_dump(), "updated_at": _now()}})
        tpl = await db.ppt_templates.find_one({"id": tpl_id}, {"_id": 0})
        return {**tpl, "jobs_report": await _apply_route_to_jobs(old, tpl, user)}

    @router.post("/templates/{tpl_id}/preview")
    async def preview_template(tpl_id: str, body: TemplateIn, request: Request):
        user = await require_admin(request)
        old = await db.ppt_templates.find_one({"id": tpl_id}, {"_id": 0})
        if not old:
            raise HTTPException(status_code=404, detail="Template not found")
        await _clean_template(body, tpl_id)
        await _check_machine_ids(body.route)
        token = DRAFT.set({})
        try:
            return await _apply_route_to_jobs(old, {**old, **body.model_dump()}, user, preview=True)
        finally:
            DRAFT.reset(token)

    async def _apply_route_to_jobs(old, tpl, user, preview=False):
        # Every open line job on this route gets the edited stages; finished/running stages are kept.
        machines = {m["id"]: m for m in await _machines()}
        route = [mid for mid in tpl["route"] if mid in machines and machines[mid].get("is_active", True)]
        tags = lambda t: {x.strip().lower() for x in (t.get("fabric_types") or [t.get("fabric_type") or ""]) if x and x.strip()}
        all_tpls = [tpl if t["id"] == tpl["id"] else t for t in await db.ppt_templates.find({}, {"_id": 0}).to_list(500)]
        old_tags = tags(old) | tags(tpl)
        updated, skipped, moves = [], [], []
        async for job in db.ppt_jobs.find({"status": {"$ne": "completed"}}, {"_id": 0}):
            seq = [o["machine_id"] for o in job["ops"]]
            if job.get("template_id"):
                mine = job["template_id"] == tpl["id"]
            else:
                f = (job.get("fabric_type") or "").strip().lower()
                same_fabric = [t for t in all_tpls if f and f in tags(t)]
                mine = bool(f) and f in old_tags and (job.get("route_name") == old["name"] or seq == old["route"] or len(same_fabric) <= 1)
            if not mine:
                continue
            if seq == route:
                skipped.append({"job_no": job["job_no"], "reason": "already on these stages"})
                if preview:
                    continue
                await db.ppt_jobs.update_one({"id": job["id"]}, {"$set": {"template_id": tpl["id"], "route_name": tpl["name"]}})
                continue
            ends = [e for e in (_op_end(o) for o in job["ops"]) if e]
            old_end = max(ends) if ends else None
            try:
                await _replace_route(job, route, machines)
            except HTTPException as e:
                skipped.append({"job_no": job["job_no"], "reason": e.detail})
                continue
            ends = [e for e in (_op_end(o) for o in job["ops"]) if e]
            new_end, due = (max(ends) if ends else None), _d(job["due_date"]) if job.get("due_date") else None
            moves.append({"job_id": job["id"], "job_no": job["job_no"], "design_no": job.get("design_no", ""), "customer_name": job.get("customer_name", ""),
                          "old_end": old_end.isoformat() if old_end else "", "new_end": new_end.isoformat() if new_end else "",
                          "due_date": job.get("due_date", ""), "was_late": bool(due and old_end and old_end > due),
                          "late": bool(due and new_end and new_end > due), "days_late": (new_end - due).days if due and new_end and new_end > due else 0})
            if preview:
                DRAFT.get()[job["id"]] = job
                continue
            job.setdefault("change_log", []).append({"field": "Route", "old": old["name"], "new": f'{tpl["name"]} (edited)',
                                                     "by": user.get("name", ""), "at": _now(), "via": "Fabric line stages"})
            job["template_id"], job["route_name"] = tpl["id"], tpl["name"]
            await _save(job)
            updated.append(job["job_no"])
        return {"updated": updated, "skipped": skipped, "moves": moves, "newly_late": [m for m in moves if m["late"] and not m["was_late"]]}

    @router.delete("/templates/{tpl_id}")
    async def delete_template(tpl_id: str, request: Request):
        await require_admin(request)
        if not (await db.ppt_templates.delete_one({"id": tpl_id})).deleted_count:
            raise HTTPException(status_code=404, detail="Template not found")
        return {"ok": True}

    # ---------- utilisation ----------
    @router.get("/utilisation")
    async def utilisation(request: Request, start: str = Query(...), weeks: int = Query(8, ge=1, le=26)):
        await get_current_user(request)
        d0 = _d(start)
        d0 -= timedelta(days=d0.weekday())
        d1 = d0 + timedelta(days=weeks * 7 - 1)
        machines = await _machines(active_only=True)
        holidays = await _holiday_map()
        loads: Dict = {}
        for it in await _allocations(d0, d1):
            key = (it["machine_id"], it["date"])
            loads[key] = loads.get(key, 0) + it["metres"]
        week_starts = [d0 + timedelta(days=7 * w) for w in range(weeks)]
        rows = []
        for m in machines:
            cells = []
            for ws in week_starts:
                cap = load = 0
                over_days = 0
                for i in range(7):
                    d = ws + timedelta(days=i)
                    l = loads.get((m["id"], d.isoformat()), 0)
                    load += l
                    if not _is_closed(m, d, holidays):
                        cap += m["daily_capacity"]
                    if l > m["daily_capacity"]:
                        over_days += 1
                cells.append({"week_start": ws.isoformat(), "capacity": round(cap, 2), "load": round(load, 2),
                              "idle": round(max(cap - load, 0), 2), "pct": round(load / cap * 100) if cap else (100 if load else 0),
                              "overbooked_days": over_days})
            tot_cap = sum(c["capacity"] for c in cells)
            tot_load = sum(c["load"] for c in cells)
            rows.append({"id": m["id"], "name": m["name"], "process": m.get("process", ""), "daily_capacity": m["daily_capacity"],
                         "weeks": cells, "avg_pct": round(tot_load / tot_cap * 100) if tot_cap else 0})
        bottleneck = max(rows, key=lambda r: r["avg_pct"], default=None)
        return {"weeks": [w.isoformat() for w in week_starts], "machines": rows,
                "bottleneck_id": bottleneck["id"] if bottleneck and bottleneck["avg_pct"] >= 85 else ""}

    @router.get("/plan-vs-actual")
    async def plan_vs_actual(request: Request, start: str = Query(...), weeks: int = Query(8, ge=1, le=26)):
        await get_current_user(request)
        d0 = _d(start)
        d0 -= timedelta(days=d0.weekday())
        week_starts = [d0 + timedelta(days=7 * w) for w in range(weeks)]
        f, t = d0.isoformat(), (d0 + timedelta(days=weeks * 7 - 1)).isoformat()
        wk = lambda iso: (_d(iso) - d0).days // 7
        machines = await _machines(active_only=True)
        plan: Dict = {}
        actual: Dict = {}
        async for job in db.ppt_jobs.find({"$or": [{"ops.planned.date": {"$gte": f, "$lte": t}}, {"ops.planned_orig.date": {"$gte": f, "$lte": t}}, {"ops.actual_log.date": {"$gte": f, "$lte": t}}, {"ops.actual_metres": {"$gt": 0}}]}, {"_id": 0, "ops": 1}):
            for op in job["ops"]:
                for p in op.get("planned_orig", op.get("planned", [])):
                    if f <= p["date"] <= t:
                        k = (op["machine_id"], wk(p["date"]))
                        plan[k] = plan.get(k, 0) + p["metres"]
                for e in _op_log(op):
                    if f <= e["date"] <= t:
                        k = (op["machine_id"], wk(e["date"]))
                        actual[k] = actual.get(k, 0) + e["metres"]
        rows, totals = [], [{"planned": 0, "actual": 0} for _ in week_starts]
        for m in machines:
            cells = []
            for i in range(weeks):
                p, a = round(plan.get((m["id"], i), 0), 2), round(actual.get((m["id"], i), 0), 2)
                totals[i]["planned"] += p
                totals[i]["actual"] += a
                cells.append({"planned": p, "actual": a, "variance": round(a - p, 2), "pct": round(a / p * 100) if p else None})
            tp, ta = sum(c["planned"] for c in cells), sum(c["actual"] for c in cells)
            rows.append({"id": m["id"], "name": m["name"], "process": m.get("process", ""), "weeks": cells,
                         "planned": round(tp, 2), "actual": round(ta, 2), "pct": round(ta / tp * 100) if tp else None})
        for tot in totals:
            tot["planned"], tot["actual"] = round(tot["planned"], 2), round(tot["actual"], 2)
            tot["pct"] = round(tot["actual"] / tot["planned"] * 100) if tot["planned"] else None
        return {"weeks": [w.isoformat() for w in week_starts], "machines": rows, "totals": totals}

    # ---------- board & daily ----------
    async def _allocations(d_from: date, d_to: date, names=None, tids=None):
        f, t = d_from.isoformat(), d_to.isoformat()
        items = []
        q = scoped({"ops.planned.date": {"$gte": f, "$lte": t}}, names)
        if tids is not None:
            q["enquiry_id"] = tids.mongo()
        teams = await enquiry_teams(db)
        for job in await _fresh_images(await db.ppt_jobs.find(q, {"_id": 0}).to_list(5000)):
            for op in job["ops"]:
                for p in op.get("planned", []):
                    if f <= p["date"] <= t:
                        items.append({
                            "job_id": job["id"], "job_no": job["job_no"], "design_no": job["design_no"],
                            "customer_name": job.get("customer_name", ""), "fabric_type": job.get("fabric_type", ""),
                            "colourways": job.get("colourways", ""), "priority": job.get("priority", "normal"),
                            "lot_no": job.get("lot_no", ""), "enquiry_number": job.get("enquiry_number", ""),
                            "team": teams.get(job.get("enquiry_id", ""), ""),
                            "image_path": job.get("image_path", ""), "job_metres": job["metres"],
                            "op_id": op["id"], "seq": op["seq"], "total_ops": len(job["ops"]),
                            "machine_id": op["machine_id"], "date": p["date"], "metres": p["metres"],
                            "status": op["status"], "actual_metres": op.get("actual_metres", 0),
                            "pushed_from": op.get("pushed_from", "") if op["status"] != "done" else "", "pushed_count": op.get("pushed_count", 0),
                            "remarks": op.get("remarks", ""), "done_date": op.get("done_date", ""), "due_date": job.get("due_date", ""),
                        })
        return items

    @router.get("/board")
    async def board(request: Request, start: str = Query(...), days: int = Query(14, ge=1, le=62), team: Optional[str] = None):
        names = await customer_scope(db, await get_current_user(request))
        tids = await team_enquiries(db, team)
        d0 = _d(start)
        d1 = d0 + timedelta(days=days - 1)
        machines = await _machines(active_only=True)
        items = await _allocations(d0, d1, names, tids)
        cells: Dict[str, Dict] = {}
        for it in items:
            c = cells.setdefault(f"{it['machine_id']}|{it['date']}", {"load": 0, "items": []})
            c["load"] = round(c["load"] + it["metres"], 2)
            c["items"].append(it)
        day_list = [(d0 + timedelta(days=i)).isoformat() for i in range(days)]
        hol = await _holiday_map()
        return {"machines": machines, "days": day_list, "cells": cells, "holidays": {d: hol[d] for d in day_list if d in hol}}

    async def _daily(day: str, names=None, show_done=False, tids=None):
        d = _d(day)
        machines = await _machines()
        items = [it for it in await _allocations(d, d, names, tids) if show_done or it["status"] != "done"]  # done work leaves the sheet unless asked
        by_m = {m["id"]: {**m, "items": [], "load": 0} for m in machines}
        for it in items:
            m = by_m.get(it["machine_id"])
            if m:
                m["items"].append(it)
                m["load"] = round(m["load"] + it["metres"], 2)
        for m in by_m.values():
            m["items"].sort(key=lambda x: (x["priority"] != "high", x["job_no"]))
        return [m for m in by_m.values() if m["is_active"] or m["items"]]

    @router.get("/daily")
    async def daily(request: Request, day: str = Query(...), team: Optional[str] = None, show_done: bool = False):
        await roll_forward_daily()  # make sure yesterday's unfinished stages are already on today
        return await _daily(day, await customer_scope(db, await get_current_user(request)), show_done, await team_enquiries(db, team))

    @router.get("/daily/export")
    async def daily_export(request: Request, day: str = Query(...), team: Optional[str] = None, show_done: bool = False):
        names = await customer_scope(db, await get_current_user(request))
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        data = await _daily(day, names, show_done, await team_enquiries(db, team))
        wb = Workbook()
        ws = wb.active
        ws.title = f"Plan {day}"
        ws.append([f"Daily Print Plan — {day}"])
        ws["A1"].font = Font(bold=True, size=14)
        ws.append([])
        headers = ["Machine", "Process", "Job No", "Design No", "Customer", "Team", "Fabric", "Colourways",
                   "Stage", "Planned m", "Actual m", "Status", "Due", "Remarks"]
        for m in data:
            ws.append([f"{m['name']}  ({m['load']} / {m['daily_capacity']} m)"])
            ws.cell(ws.max_row, 1).font = Font(bold=True)
            ws.append(headers)
            for c in ws[ws.max_row]:
                c.font = Font(bold=True)
                c.fill = PatternFill("solid", fgColor="E4E4E7")
            for it in m["items"]:
                ws.append([m["name"], m.get("process", ""), it["job_no"], it["design_no"], it["customer_name"], it.get("team", ""),
                           it["fabric_type"], it["colourways"], f"{it['seq'] + 1}/{it['total_ops']}", it["metres"],
                           it["actual_metres"] or "", it["status"].replace("_", " "), it["due_date"], it["remarks"]])
            if not m["items"]:
                ws.append(["", "", "No jobs planned"])
            ws.append([])
        for col, w in zip("ABCDEFGHIJKLM", [18, 14, 11, 14, 20, 16, 14, 8, 10, 10, 12, 11, 24]):
            ws.column_dimensions[col].width = w
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return StreamingResponse(
            buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="print-plan-{day}.xlsx"'})

    LINE_ROLES = ["printer", "steamer", "washer", "stenter"]

    async def sync_run(run, delete=False):
        # Mirror a daily print run as a line job: printer on the run date, then steamer -> washer -> stenter by capacity.
        jid = f"run-{run['id']}"
        if delete:
            await db.ppt_jobs.delete_one({"id": jid})
            return
        ms = await _machines(active_only=True)
        route = [next((m for m in ms if m.get("role") == r), None) for r in LINE_ROLES]
        route = [m for m in route if m]
        if not route or route[0].get("role") != "printer":
            return
        metres = run["actual_meters"] if run.get("actual_meters") is not None else run["planned_meters"]
        job = await db.ppt_jobs.find_one({"id": jid}, {"_id": 0})
        old_ops = {o["machine_id"]: o for o in (job or {}).get("ops", [])}
        ops = []
        for i, m in enumerate(route):
            o = old_ops.get(m["id"]) or {"id": secrets.token_hex(6), "status": "planned", "planned": [], "actual_metres": 0,
                                         "remarks": "", "updated_at": "", "updated_by": ""}
            ops.append({**o, "seq": i, "machine_id": m["id"]})
        printer = ops[0]
        printer["planned"] = [{"date": run["date"], "metres": run["planned_meters"]}]
        if run.get("actual_meters") is not None:
            printer.update(status="done", actual_metres=run["actual_meters"],
                           actual_log=[{"id": "run", "date": run["date"], "metres": run["actual_meters"], "by": "print plan"}])
        elif printer["status"] == "done":
            printer.update(status="planned", actual_metres=0, actual_log=[])
        job = {**(job or {}), "id": jid, "job_no": f"RUN {run['date'][8:10]}/{run['date'][5:7]} #{run.get('seq', 1)}",
               "design_no": f"{run['party']} · {run['quality']}", "customer_name": run["party"], "fabric_type": run["quality"],
               "colourways": "", "metres": metres, "start_date": run["date"], "due_date": "", "priority": "normal",
               "remarks": run.get("remarks", ""), "enquiry_id": "", "image_path": "", "enquiry_number": "", "source": "print_run",
               "run_id": run["id"], "ops": ops, "created_at": (job or {}).get("created_at") or _now()}
        sig = f"{run['date']}|{run['planned_meters']}|{run.get('actual_meters')}|{'/'.join(o['machine_id'] for o in ops)}"
        if len(ops) > 1 and job.get("sync_sig") != sig:
            await _schedule(job, 1, _d(run["date"]) + _lead({m["id"]: m for m in ms}, ops[0]))
        job["sync_sig"] = sig
        job["updated_at"] = _now()
        _job_summary(job, _ist_today())
        await db.ppt_jobs.replace_one({"id": jid}, job, upsert=True)

    router.sync_run = sync_run
    router.make_job = make_job
    router.set_due_and_replan = set_due_and_replan
    router.default_route = default_route

    async def route_for_fabric(fabric):
        f = (fabric or "").strip().lower()
        tpls = await db.ppt_templates.find({}, {"_id": 0}).to_list(500)
        active = {m["id"] for m in await _machines(active_only=True)}
        tags = lambda t: [x.strip().lower() for x in (t.get("fabric_types") or [t.get("fabric_type") or ""]) if x and x.strip()]
        t = next((t for t in tpls if f and f in tags(t)), None) or next((t for t in tpls if any(x in f for x in tags(t))), None)
        route = [mid for mid in (t["route"] if t else []) if mid in active]
        return (route, t["name"]) if route else (await default_route(), "")
    router.route_for_fabric = route_for_fabric

    async def route_by_id(tpl_id):
        t = await db.ppt_templates.find_one({"id": tpl_id}, {"_id": 0})
        if not t:
            raise HTTPException(status_code=404, detail="Line stage route not found")
        active = {m["id"] for m in await _machines(active_only=True)}
        route = [mid for mid in t["route"] if mid in active]
        if not route:
            raise HTTPException(status_code=400, detail=f'Route "{t["name"]}" has no active stages')
        return route, t["name"], t["id"]
    router.route_by_id = route_by_id
    return router
