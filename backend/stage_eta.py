"""Stage ETA report: projects the expected date each workflow stage is reached,
counted forward from the enquiry add date using per-stage lead times."""
import csv
import io
from datetime import datetime, timezone, timedelta, date
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Request, Query, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from bson import ObjectId

from customer_scope import customer_scope, scoped

DUE_SOON_DAYS = 3


class PrefBody(BaseModel):
    value: Dict[str, Any]


def _parse_dt(value) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (ValueError, TypeError):
        return None


def _parse_date(value) -> Optional[date]:
    dt = _parse_dt(value)
    return dt.date() if dt else None


def _csv_list(value: Optional[str]) -> List[str]:
    if not value:
        return []
    return [v.strip() for v in value.split(",") if v.strip()]


def _tokens(value: Optional[str]) -> List[str]:
    if not value:
        return []
    out = []
    for chunk in value.replace("\n", ",").replace("\t", ",").replace(";", ",").replace(" ", ",").split(","):
        c = chunk.strip().lower()
        if c:
            out.append(c)
    return out


def _stage_value(raw) -> Dict[str, str]:
    if isinstance(raw, dict):
        return {"value": str(raw.get("value", "") or ""), "updated_at": raw.get("updated_at", "")}
    if raw:
        return {"value": str(raw), "updated_at": ""}
    return {"value": "", "updated_at": ""}


def build_router(db, get_current_user, get_cached) -> APIRouter:
    router = APIRouter(prefix="/api/reports/stage-eta")

    async def _load_reference():
        stages = await get_cached("stages", lambda: db.stages.find({}, {"_id": 0}).to_list(500))
        depts = await get_cached("departments", lambda: db.departments.find({}, {"_id": 0}).to_list(500))
        fabrics = await db.fabric_types.find({}, {"_id": 0}).to_list(5000)
        users = await db.users.find({}, {"_id": 1, "name": 1}).to_list(1000)
        return (
            sorted(stages, key=lambda s: s.get("order", 0)),
            {d["name"]: d for d in depts},
            {f.get("name", ""): f for f in fabrics},
            {str(u["_id"]): u.get("name", "") for u in users},
        )

    def _build_rows(enquiries, stages_sorted, dept_map, fabric_map, user_map, today):
        stage_by_id = {s["id"]: s for s in stages_sorted}
        rows = []
        for enq in enquiries:
            dept = dept_map.get(enq.get("department", ""))
            hierarchy = sorted(dept.get("stage_hierarchy", []), key=lambda h: h.get("order", 0)) if dept else []
            if hierarchy:
                seq = [(h["stage_id"], h.get("assigned_users", [])) for h in hierarchy if h["stage_id"] in stage_by_id]
            else:
                seq = [(s["id"], s.get("assigned_users", [])) for s in stages_sorted]
            base = _parse_date(enq.get("created_at"))
            if base is None:
                continue
            sv = enq.get("stage_values", {}) or {}
            cells = {}
            cum = 0
            current_stage_id = ""
            projected = None
            last_done_variance = None
            assigned_all = set()
            states = set()
            max_days_overdue = 0
            overdue_stage_ids = []
            for sid, assigned in seq:
                sdef = stage_by_id.get(sid, {})
                lead = int(sdef.get("lead_time_days") or 0)
                cum += lead
                planned = base + timedelta(days=cum)
                eta = planned
                projected = eta
                assigned_all.update(assigned)
                raw = sv.get(sid)
                val = _stage_value(raw)
                actual = _parse_date(val["updated_at"]) if val["value"] else None
                cell = {
                    "eta": eta.isoformat(),
                    "planned_eta": planned.isoformat(),
                    "done_by": user_map.get(raw.get("updated_by", ""), "") if isinstance(raw, dict) and val["value"] else "",
                    "assigned_ids": list(assigned),
                    "lead_time_days": lead,
                    "cum_days": cum,
                    "actual": actual.isoformat() if actual else "",
                    "value": val["value"],
                    "assigned_users": [user_map.get(u, u) for u in assigned],
                }
                if val["value"] and actual:
                    late = (actual - eta).days
                    cell["status"] = "done_late" if late > 0 else "done_on_time"
                    cell["days_late"] = max(late, 0)
                    last_done_variance = late
                    if late > 0:
                        states.add("completed_late")
                elif val["value"]:
                    cell["status"] = "done_on_time"
                    cell["days_late"] = 0
                else:
                    if not current_stage_id:
                        current_stage_id = sid
                    overdue = (today - eta).days
                    if overdue > 0:
                        cell["status"] = "overdue"
                        cell["days_overdue"] = overdue
                        states.add("running_delayed")
                        max_days_overdue = max(max_days_overdue, overdue)
                        overdue_stage_ids.append(sid)
                    elif (eta - today).days <= DUE_SOON_DAYS:
                        cell["status"] = "due_soon"
                        cell["days_overdue"] = 0
                        states.add("due_soon")
                    else:
                        cell["status"] = "upcoming"
                        cell["days_overdue"] = 0
                cells[sid] = cell
            if not states:
                states.add("on_track")
            if not current_stage_id:
                states.discard("running_delayed")
            fabric = fabric_map.get(enq.get("fabric_type", ""), {})
            variance = None
            if current_stage_id:
                variance = (today - _parse_date(cells[current_stage_id]["eta"])).days
            elif last_done_variance is not None:
                variance = last_done_variance
            rows.append({
                "enquiry_id": enq.get("id", ""),
                "enquiry_number": enq.get("enquiry_number", ""),
                "customer_name": enq.get("customer_name", ""),
                "fabric_type": enq.get("fabric_type", ""),
                "construction": fabric.get("construction", "") or "",
                "quality": fabric.get("composition", "") or "",
                "style_no": enq.get("style_no", ""),
                "po_no": enq.get("po_no", ""),
                "department": enq.get("department", ""),
                "status": enq.get("status", "open") or "open",
                "image_path": enq.get("image_path", ""),
                "created_at": enq.get("created_at", ""),
                "add_date": base.isoformat(),
                "current_stage_id": current_stage_id,
                "current_stage_name": stage_by_id.get(current_stage_id, {}).get("name", "") if current_stage_id else "Completed",
                "projected_completion": projected.isoformat() if projected else "",
                "variance_days": variance if variance is not None else 0,
                "delay_states": sorted(states),
                "max_days_overdue": max_days_overdue,
                "overdue_stage_ids": overdue_stage_ids,
                "stage_sequence": [sid for sid, _ in seq],
                "assigned_users": sorted(assigned_all),
                "cells": cells,
            })
        return rows

    def _apply_filters(rows, f):
        eta_from = _parse_date(f["eta_from"])
        eta_to = _parse_date(f["eta_to"])
        add_from = _parse_date(f["add_date_from"])
        add_to = _parse_date(f["add_date_to"])
        num_tokens = _tokens(f["numbers"])
        out = []
        for r in rows:
            if f["customers"] and r["customer_name"] not in f["customers"]:
                continue
            if f["fabric_types"] and r["fabric_type"] not in f["fabric_types"]:
                continue
            if f["constructions"] and r["construction"] not in f["constructions"]:
                continue
            if f["current_stages"] and r["current_stage_id"] not in f["current_stages"]:
                continue
            if f["assigned_users"] and not (set(f["assigned_users"]) & set(r["assigned_users"])):
                continue
            if num_tokens:
                enq_no = str(r["enquiry_number"] or "").lower()
                po = (r["po_no"] or "").lower()
                style = (r["style_no"] or "").lower()

                def _match(t):
                    if t == enq_no:
                        return True
                    if t.isdigit():
                        return t == po or t == style
                    return bool((po and po.startswith(t)) or (style and style.startswith(t)))
                if not any(_match(t) for t in num_tokens):
                    continue
            add_d = _parse_date(r["add_date"])
            if add_from and (not add_d or add_d < add_from):
                continue
            if add_to and (not add_d or add_d > add_to):
                continue
            if eta_from or eta_to:
                scope = [f["eta_stage_id"]] if f["eta_stage_id"] else r["stage_sequence"]
                hit = False
                for sid in scope:
                    cell = r["cells"].get(sid)
                    if not cell:
                        continue
                    d = _parse_date(cell["eta"])
                    if not d:
                        continue
                    if eta_from and d < eta_from:
                        continue
                    if eta_to and d > eta_to:
                        continue
                    hit = True
                    break
                if not hit:
                    continue
            if f["delayed_only"]:
                sids = r["overdue_stage_ids"]
                if f["delayed_stage_id"]:
                    sids = [s for s in sids if s == f["delayed_stage_id"]]
                if not sids:
                    continue
                worst = max((r["cells"][s].get("days_overdue", 0) for s in sids), default=0)
                if f["overdue_min"] is not None and worst < f["overdue_min"]:
                    continue
                if f["overdue_max"] is not None and worst > f["overdue_max"]:
                    continue
            if f["delay_states"] and not (set(f["delay_states"]) & set(r["delay_states"])):
                continue
            out.append(r)
        return out

    async def _compute(request: Request, f, page: int, page_size: int):
        user = await get_current_user(request)
        stages_sorted, dept_map, fabric_map, user_map = await _load_reference()
        query: Dict[str, Any] = scoped({}, await customer_scope(db, user))
        if f["departments"]:
            query["department"] = {"$in": f["departments"]}
        if f["statuses"]:
            clauses = []
            if "open" in f["statuses"]:
                clauses += [{"status": "open"}, {"status": {"$exists": False}}, {"status": ""}]
            if "closed" in f["statuses"]:
                clauses.append({"status": "closed"})
            if clauses:
                query["$or"] = clauses
        elif not f["include_closed"]:
            query["$or"] = [{"status": "open"}, {"status": {"$exists": False}}, {"status": ""}]
        enquiries = await db.enquiries.find(
            query,
            {"_id": 0, "id": 1, "enquiry_number": 1, "customer_name": 1, "fabric_type": 1,
             "style_no": 1, "po_no": 1, "department": 1, "status": 1, "image_path": 1,
             "created_at": 1, "stage_values": 1 },
        ).sort("created_at", -1).to_list(20000)
        today = datetime.now(timezone.utc).date()
        rows = _build_rows(enquiries, stages_sorted, dept_map, fabric_map, user_map, today)
        facets = {
            "customers": sorted({r["customer_name"] for r in rows if r["customer_name"]}),
            "fabric_types": sorted({r["fabric_type"] for r in rows if r["fabric_type"]}),
            "constructions": sorted({r["construction"] for r in rows if r["construction"]}),
        }
        rows = _apply_filters(rows, f)
        total = len(rows)
        start = (page - 1) * page_size
        return stages_sorted, rows, total, rows[start:start + page_size], facets

    def _filters(**kw):
        return {
            "departments": _csv_list(kw.get("departments")),
            "customers": _csv_list(kw.get("customers")),
            "fabric_types": _csv_list(kw.get("fabric_types")),
            "constructions": _csv_list(kw.get("constructions")),
            "assigned_users": _csv_list(kw.get("assigned_users")),
            "current_stages": _csv_list(kw.get("current_stages")),
            "statuses": _csv_list(kw.get("statuses")),
            "delay_states": _csv_list(kw.get("delay_states")),
            "numbers": kw.get("numbers"),
            "add_date_from": kw.get("add_date_from"),
            "add_date_to": kw.get("add_date_to"),
            "eta_from": kw.get("eta_from"),
            "eta_to": kw.get("eta_to"),
            "eta_stage_id": kw.get("eta_stage_id") or "",
            "delayed_only": str(kw.get("delayed_only") or "").lower() in ("1", "true", "yes"),
            "delayed_stage_id": kw.get("delayed_stage_id") or "",
            "overdue_min": kw.get("overdue_min"),
            "overdue_max": kw.get("overdue_max"),
            "include_closed": str(kw.get("include_closed") or "").lower() in ("1", "true", "yes"),
        }

    # ---------- My Day Plan: commitments per customer ----------
    class CommitItem(BaseModel):
        customer_name: str
        committed: int = Field(ge=0, le=500)

    class CommitIn(BaseModel):
        user_id: Optional[str] = None
        items: List[CommitItem]

    IST = timezone(timedelta(hours=5, minutes=30))

    def _today():
        return datetime.now(IST).date()

    def _ist_day(ts):
        try:
            return datetime.fromisoformat(str(ts).replace("Z", "+00:00")).astimezone(IST).date()
        except (ValueError, TypeError):
            return None

    async def _done_counts(uid: str, d0, d1) -> Dict:
        # (date, customer) -> stages completed by this user on that date
        out: Dict = {}
        async for e in db.enquiries.find({"stage_values": {"$exists": True}}, {"_id": 0, "customer_name": 1, "stage_values": 1}):
            for raw in (e.get("stage_values") or {}).values():
                if isinstance(raw, dict) and raw.get("value") and raw.get("updated_by") == uid:
                    dt = _ist_day(raw.get("updated_at"))
                    if dt and d0 <= dt <= d1:
                        k = (dt.isoformat(), e.get("customer_name") or "")
                        out[k] = out.get(k, 0) + 1
        return out

    async def _carry(uid: str, customer: str, day) -> int:
        prev = await db.day_commitments.find_one({"user_id": uid, "customer_name": customer, "date": {"$lt": day.isoformat()}},
                                                 {"_id": 0}, sort=[("date", -1)])
        if not prev:
            return 0
        # Shortfall of the last commitment, less anything done for that customer on days since (skipped days count too).
        pd = _parse_date(prev["date"])
        counts = await _done_counts(uid, pd, day - timedelta(days=1))
        done = sum(n for (dd, cust), n in counts.items() if cust == customer)
        return max(prev["committed"] + prev.get("carried_in", 0) - done, 0)

    def _who(user, user_id):
        if user_id and user_id != str(user["_id"]) and user.get("role") != "admin":
            raise HTTPException(status_code=403, detail="You can only see your own day plan")
        return user_id or str(user["_id"])

    @router.get("/my-day")
    async def my_day(request: Request, user_id: Optional[str] = None):
        user = await get_current_user(request)
        uid, today = _who(user, user_id), _today()
        stages_sorted, dept_map, fabric_map, user_map = await _load_reference()
        query = scoped({"$or": [{"status": "open"}, {"status": {"$exists": False}}, {"status": ""}]}, await customer_scope(db, user))
        enqs = await db.enquiries.find(query, {"_id": 0, "id": 1, "enquiry_number": 1, "customer_name": 1, "fabric_type": 1, "style_no": 1, "po_no": 1,
                                               "department": 1, "status": 1, "image_path": 1, "created_at": 1, "stage_values": 1}).to_list(20000)
        names = {s["id"]: s.get("name", "") for s in stages_sorted}
        groups: Dict[str, Dict] = {}
        for r in _build_rows(enqs, stages_sorted, dept_map, fabric_map, user_map, today):
            sid = r["current_stage_id"]
            c = r["cells"].get(sid) if sid else None
            if not c or uid not in c["assigned_ids"]:
                continue
            g = groups.setdefault(r["customer_name"] or "", {"customer_name": r["customer_name"] or "", "pending": 0, "late": 0, "enquiries": []})
            g["pending"] += 1
            late = _parse_date(c["eta"]) < today
            g["late"] += 1 if late else 0
            g["enquiries"].append({"enquiry_id": r["enquiry_id"], "enquiry_number": r["enquiry_number"], "stage_name": names.get(sid, ""),
                                   "fabric_type": r["fabric_type"], "style_no": r["style_no"], "eta": c["eta"], "late": late})
        saved = {c["customer_name"]: c async for c in db.day_commitments.find({"user_id": uid, "date": today.isoformat()}, {"_id": 0})}
        done = await _done_counts(uid, today, today)
        for cust in saved:
            groups.setdefault(cust, {"customer_name": cust, "pending": 0, "late": 0, "enquiries": []})
        for cust in await db.day_commitments.distinct("customer_name", {"user_id": uid, "date": {"$lt": today.isoformat()}}):
            if cust not in groups and await _carry(uid, cust, today) > 0:
                groups[cust] = {"customer_name": cust, "pending": 0, "late": 0, "enquiries": []}
        out = []
        for cust, g in groups.items():
            c = saved.get(cust)
            carried = c.get("carried_in", 0) if c else await _carry(uid, cust, today)
            g["enquiries"].sort(key=lambda x: (x["eta"], x["enquiry_number"] or 0))
            out.append({**g, "carried_in": carried, "committed": c["committed"] if c else None, "locked": bool(c),
                        "target": (c["committed"] if c else 0) + carried, "done_today": done.get((today.isoformat(), cust), 0)})
        out.sort(key=lambda x: (-x["late"], -x["pending"], x["customer_name"]))
        return {"date": today.isoformat(), "user_id": uid, "user_name": user_map.get(uid, ""), "customers": out}

    @router.post("/my-day")
    async def commit_day(body: CommitIn, request: Request):
        user = await get_current_user(request)
        uid, today = _who(user, body.user_id), _today()
        is_admin = user.get("role") == "admin"
        names = await customer_scope(db, user)
        u = await db.users.find_one({"_id": ObjectId(uid)}, {"name": 1}) if ObjectId.is_valid(uid) else None
        if not u:
            raise HTTPException(status_code=404, detail="User not found")
        saved, todo = [], []
        for it in body.items:  # validate everything before writing anything
            cust = it.customer_name.strip()
            if names is not None and cust not in names:
                raise HTTPException(status_code=403, detail=f"{cust} is not assigned to you")
            key = {"user_id": uid, "date": today.isoformat(), "customer_name": cust}
            old = await db.day_commitments.find_one(key, {"_id": 0})
            if old and not is_admin:
                raise HTTPException(status_code=403, detail=f"Commitment for {cust} is already saved – only admin can change it")
            todo.append((it, cust, key, old))
        for it, cust, key, old in todo:
            carried = old.get("carried_in", 0) if old else await _carry(uid, cust, today)
            doc = {**key, "user_name": u.get("name", ""), "committed": it.committed, "carried_in": carried,
                   "created_at": old.get("created_at") if old else datetime.now(timezone.utc).isoformat(), "updated_by": user.get("name", "")}
            await db.day_commitments.replace_one(key, doc, upsert=True)
            saved.append(cust)
        return {"saved": saved}

    @router.get("/commitments")
    async def commitments_report(request: Request, date_from: Optional[str] = None, date_to: Optional[str] = None, user_id: Optional[str] = None):
        user = await get_current_user(request)
        today = _today()
        d1 = _parse_date(date_to) or today
        d0 = _parse_date(date_from) or (d1 - timedelta(days=27))
        q: Dict[str, Any] = {"date": {"$gte": d0.isoformat(), "$lte": d1.isoformat()}}
        if user.get("role") != "admin":
            q["user_id"] = str(user["_id"])
        elif user_id:
            q["user_id"] = user_id
        recs = await db.day_commitments.find(q, {"_id": 0}).sort("date", -1).to_list(20000)
        done_by_user = {u: await _done_counts(u, d0, d1) for u in {r["user_id"] for r in recs}}
        rows = []
        for r in recs:
            target = r["committed"] + r.get("carried_in", 0)
            done = done_by_user[r["user_id"]].get((r["date"], r["customer_name"]), 0)
            running = r["date"] == today.isoformat()
            rows.append({**r, "target": target, "done": done, "fulfilled": min(done, target), "short": 0 if running else max(target - done, 0),
                         "today": running, "pct": round(100 * min(done, target) / target) if target else None})

        def agg(key_fn, label):
            g: Dict[str, Dict] = {}
            for r in rows:
                k = key_fn(r)
                a = g.setdefault(k, {label: k, "days": set(), "committed": 0, "carried_in": 0, "target": 0, "done": 0, "fulfilled": 0, "short": 0})
                a["days"].add(r["date"])
                if r["today"]:
                    continue  # today's numbers are still running; scored from tomorrow
                for f in ("committed", "carried_in", "target", "done", "fulfilled", "short"):
                    a[f] += r.get(f, 0)
            out = []
            for a in g.values():
                a["days"] = len(a["days"])
                a["pct"] = round(100 * a["fulfilled"] / a["target"]) if a["target"] else None
                out.append(a)
            return out
        return {"date_from": d0.isoformat(), "date_to": d1.isoformat(), "rows": rows,
                "by_person": sorted(agg(lambda r: r["user_name"], "person"), key=lambda x: (x["pct"] is None, x["pct"] or 0)),
                "by_customer": sorted(agg(lambda r: r["customer_name"], "customer_name"), key=lambda x: -x["target"]),
                "weekly": sorted(agg(lambda r: (_parse_date(r["date"]) - timedelta(days=_parse_date(r["date"]).weekday())).isoformat(), "week"),
                                 key=lambda x: x["week"])}

    @router.get("/on-time")
    async def on_time_report(request: Request, date_from: Optional[str] = None, date_to: Optional[str] = None):
        # Stage target (planned from lead time) vs actual done date – by person, by stage, weekly.
        user = await get_current_user(request)
        today = datetime.now(timezone.utc).date()
        d1 = _parse_date(date_to) or today
        d0 = _parse_date(date_from) or (d1 - timedelta(days=55))
        stages_sorted, dept_map, fabric_map, user_map = await _load_reference()
        enquiries = await db.enquiries.find(scoped({}, await customer_scope(db, user)), {
            "_id": 0, "id": 1, "enquiry_number": 1, "customer_name": 1, "fabric_type": 1, "department": 1, "status": 1,
            "created_at": 1, "stage_values": 1 }).to_list(20000)
        rows = _build_rows(enquiries, stages_sorted, dept_map, fabric_map, user_map, today)
        names = {s["id"]: s.get("name", "") for s in stages_sorted}
        blank = lambda: {"on_time": 0, "late": 0, "late_days": 0, "open_overdue": 0}
        by_person, by_stage, weeks, late_list = {}, {}, {}, []
        for r in rows:
            for sid, c in r["cells"].items():
                eta, actual = _parse_date(c["eta"]), _parse_date(c["actual"])
                if c["value"] and actual and d0 <= actual <= d1:
                    late = max((actual - eta).days, 0)
                    people = [c["done_by"]] if c["done_by"] else (c["assigned_users"] or ["Unassigned"])
                    key, wk = ("late" if late else "on_time"), (actual - timedelta(days=actual.weekday())).isoformat()
                    w = weeks.setdefault(wk, blank())
                    w[key] += 1
                    w["late_days"] += late
                    for tgt in [by_stage.setdefault(sid, blank())] + [by_person.setdefault(p, blank()) for p in people]:
                        tgt[key] += 1
                        tgt["late_days"] += late
                    if late:
                        late_list.append({"enquiry_id": r["enquiry_id"], "enquiry_number": r["enquiry_number"], "customer_name": r["customer_name"],
                                          "stage_name": names.get(sid, ""), "person": ", ".join(people), "target": c["eta"], "actual": c["actual"],
                                          "days_late": late, "open": False})
                elif not c["value"] and r["status"] != "closed" and eta < today and d0 <= eta <= d1:
                    for tgt in [by_stage.setdefault(sid, blank())] + [by_person.setdefault(p, blank()) for p in (c["assigned_users"] or ["Unassigned"])]:
                        tgt["open_overdue"] += 1
                    late_list.append({"enquiry_id": r["enquiry_id"], "enquiry_number": r["enquiry_number"], "customer_name": r["customer_name"],
                                      "stage_name": names.get(sid, ""), "person": ", ".join(c["assigned_users"] or ["Unassigned"]), "target": c["eta"],
                                      "actual": "", "days_late": (today - eta).days, "open": True})

        def fin(d, label_key, label):
            done = d["on_time"] + d["late"]
            return {label_key: label, **d, "done": done, "on_time_pct": round(100 * d["on_time"] / done) if done else None,
                    "avg_days_late": round(d["late_days"] / d["late"], 1) if d["late"] else 0}
        return {"date_from": d0.isoformat(), "date_to": d1.isoformat(),
                "by_person": sorted((fin(v, "person", k) for k, v in by_person.items()), key=lambda x: (x["on_time_pct"] is None, x["on_time_pct"] or 0)),
                "by_stage": [fin(by_stage[s["id"]], "stage_name", s.get("name", "")) | {"stage_id": s["id"]} for s in stages_sorted if s["id"] in by_stage],
                "weekly": [fin(weeks[k], "week", k) for k in sorted(weeks)],
                "late": sorted(late_list, key=lambda x: -x["days_late"])[:300]}

    @router.get("/day-sheet")
    async def enquiry_day_sheet(request: Request, day: Optional[str] = None, departments: Optional[str] = None):
        # Per stage: enquiries whose current stage is due on the day, plus undone ones carried forward, plus done that day.
        user = await get_current_user(request)
        d = _parse_date(day) or datetime.now(timezone.utc).date()
        stages_sorted, dept_map, fabric_map, user_map = await _load_reference()
        query: Dict[str, Any] = scoped({"$or": [{"status": "open"}, {"status": {"$exists": False}}, {"status": ""}]}, await customer_scope(db, user))
        if _csv_list(departments):
            query["department"] = {"$in": _csv_list(departments)}
        enquiries = await db.enquiries.find(query, {"_id": 0, "id": 1, "enquiry_number": 1, "customer_name": 1, "fabric_type": 1, "style_no": 1,
                                                    "po_no": 1, "department": 1, "status": 1, "image_path": 1, "created_at": 1, "stage_values": 1}).to_list(20000)
        rows = _build_rows(enquiries, stages_sorted, dept_map, fabric_map, user_map, d)
        out = {s["id"]: {"stage_id": s["id"], "stage_name": s.get("name", ""), "assigned_users": [user_map.get(u, u) for u in s.get("assigned_users", [])],
                         "due": [], "carried": [], "done": []} for s in stages_sorted}
        for r in rows:
            item = {k: r[k] for k in ("enquiry_id", "enquiry_number", "customer_name", "fabric_type", "style_no", "po_no", "department", "image_path")}
            for sid, cell in r["cells"].items():
                if cell["value"] and cell["actual"] == d.isoformat():
                    out[sid]["done"].append({**item, "eta": cell["eta"], "days_late": cell.get("days_late", 0)})
            sid = r["current_stage_id"]
            if not sid:
                continue
            cell = r["cells"][sid]
            eta = _parse_date(cell["eta"])
            extra = {"stage_id": sid, "eta": cell["eta"], "planned_eta": cell["planned_eta"]}
            if eta == d:
                out[sid]["due"].append({**item, **extra, "days_overdue": 0})
            elif eta < d:
                out[sid]["carried"].append({**item, **extra, "days_overdue": (d - eta).days})
        for g in out.values():
            g["carried"].sort(key=lambda x: (-x["days_overdue"], x["enquiry_number"] or 0))
            g["due"].sort(key=lambda x: x["enquiry_number"] or 0)
        return {"date": d.isoformat(), "stages": [g for g in out.values() if g["due"] or g["carried"] or g["done"]]}

    @router.get("")
    async def stage_eta_report(
        request: Request,
        departments: Optional[str] = None,
        customers: Optional[str] = None,
        fabric_types: Optional[str] = None,
        constructions: Optional[str] = None,
        assigned_users: Optional[str] = None,
        current_stages: Optional[str] = None,
        statuses: Optional[str] = None,
        delay_states: Optional[str] = None,
        numbers: Optional[str] = None,
        add_date_from: Optional[str] = None,
        add_date_to: Optional[str] = None,
        eta_from: Optional[str] = None,
        eta_to: Optional[str] = None,
        eta_stage_id: Optional[str] = None,
        delayed_only: Optional[str] = None,
        delayed_stage_id: Optional[str] = None,
        overdue_min: Optional[int] = None,
        overdue_max: Optional[int] = None,
        include_closed: Optional[str] = None,
        page: int = Query(1, ge=1),
        page_size: int = Query(100, ge=1, le=500),
    ):
        f = _filters(
            departments=departments, customers=customers, fabric_types=fabric_types,
            constructions=constructions, assigned_users=assigned_users, current_stages=current_stages,
            statuses=statuses, delay_states=delay_states, numbers=numbers,
            add_date_from=add_date_from, add_date_to=add_date_to, eta_from=eta_from, eta_to=eta_to,
            eta_stage_id=eta_stage_id, delayed_only=delayed_only, delayed_stage_id=delayed_stage_id,
            overdue_min=overdue_min, overdue_max=overdue_max, include_closed=include_closed,
        )
        stages_sorted, all_rows, total, page_rows, facets = await _compute(request, f, page, page_size)
        used_stage_ids = set()
        for r in all_rows:
            used_stage_ids.update(r["stage_sequence"])
        summary = {"running_delayed": 0, "due_soon": 0, "on_track": 0, "completed_late": 0}
        for r in all_rows:
            for s in r["delay_states"]:
                if s in summary:
                    summary[s] += 1
        return {
            "stages": [
                {"id": s["id"], "name": s["name"], "order": s.get("order", 0),
                 "color": s.get("color", "#9CA3AF"), "lead_time_days": s.get("lead_time_days", 0)}
                for s in stages_sorted if s["id"] in used_stage_ids
            ],
            "rows": page_rows,
            "total": total,
            "page": page,
            "page_size": page_size,
            "summary": summary,
            "facets": facets,
            "today": datetime.now(timezone.utc).date().isoformat(),
        }

    @router.get("/export-csv")
    async def stage_eta_csv(
        request: Request,
        departments: Optional[str] = None,
        customers: Optional[str] = None,
        fabric_types: Optional[str] = None,
        constructions: Optional[str] = None,
        assigned_users: Optional[str] = None,
        current_stages: Optional[str] = None,
        statuses: Optional[str] = None,
        delay_states: Optional[str] = None,
        numbers: Optional[str] = None,
        add_date_from: Optional[str] = None,
        add_date_to: Optional[str] = None,
        eta_from: Optional[str] = None,
        eta_to: Optional[str] = None,
        eta_stage_id: Optional[str] = None,
        delayed_only: Optional[str] = None,
        delayed_stage_id: Optional[str] = None,
        overdue_min: Optional[int] = None,
        overdue_max: Optional[int] = None,
        include_closed: Optional[str] = None,
    ):
        f = _filters(
            departments=departments, customers=customers, fabric_types=fabric_types,
            constructions=constructions, assigned_users=assigned_users, current_stages=current_stages,
            statuses=statuses, delay_states=delay_states, numbers=numbers,
            add_date_from=add_date_from, add_date_to=add_date_to, eta_from=eta_from, eta_to=eta_to,
            eta_stage_id=eta_stage_id, delayed_only=delayed_only, delayed_stage_id=delayed_stage_id,
            overdue_min=overdue_min, overdue_max=overdue_max, include_closed=include_closed,
        )
        stages_sorted, all_rows, _total, _pr, _facets = await _compute(request, f, 1, 500)
        used = set()
        for r in all_rows:
            used.update(r["stage_sequence"])
        cols = [s for s in stages_sorted if s["id"] in used]
        buf = io.StringIO()
        w = csv.writer(buf)
        header = ["Enquiry No", "Customer", "Fabric Type", "Construction", "Style No", "PO No",
                  "Department", "Status", "Add Date", "Current Stage", "Projected Completion", "Days Behind"]
        for s in cols:
            header += [f"{s['name']} ETA", f"{s['name']} Actual", f"{s['name']} Status"]
        w.writerow(header)
        for r in all_rows:
            row = [r["enquiry_number"], r["customer_name"], r["fabric_type"], r["construction"],
                   r["style_no"], r["po_no"], r["department"], r["status"], r["add_date"],
                   r["current_stage_name"], r["projected_completion"], r["variance_days"]]
            for s in cols:
                c = r["cells"].get(s["id"])
                row += [c["eta"], c["actual"], c["status"]] if c else ["", "", ""]
            w.writerow(row)
        buf.seek(0)
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8")),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=stage_eta_report.csv"},
        )

    return router


def build_prefs_router(db, get_current_user) -> APIRouter:
    router = APIRouter(prefix="/api/user-prefs")
    allowed_keys = {"stage_eta_filters"}

    @router.get("/{key}")
    async def get_pref(key: str, request: Request):
        user = await get_current_user(request)
        doc = await db.user_prefs.find_one({"user_id": str(user["_id"]), "key": key}, {"_id": 0})
        return {"key": key, "value": doc.get("value") if doc else None}

    @router.put("/{key}")
    async def set_pref(key: str, request: Request, body: PrefBody):
        user = await get_current_user(request)
        if key not in allowed_keys:
            raise HTTPException(status_code=400, detail="Unknown preference key")
        await db.user_prefs.update_one(
            {"user_id": str(user["_id"]), "key": key},
            {"$set": {"value": body.value, "updated_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True,
        )
        return {"ok": True}

    return router
