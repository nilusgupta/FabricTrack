"""Import open lots + designs from the Digital Print Planning workbook (Lot Register, Design Register, Party Pending)."""
import io
import re
import secrets
from datetime import datetime, timezone, date

from fastapi import APIRouter, Request, HTTPException, UploadFile, File, Form

from print_plan import SETTINGS_DEFAULTS

MAX_BYTES = 15 * 1024 * 1024


def _norm(h):
    return re.sub(r"[^a-z]", "", str(h or "").lower())


def _rows(ws, first_header):
    """Yield dicts keyed by normalised header, header row = first row whose col A equals first_header."""
    it = ws.iter_rows(values_only=True)
    hdr = None
    for i, row in enumerate(it):
        if row and _norm(row[0]) == _norm(first_header):
            hdr = [_norm(h) for h in row]
            break
        if i > 10:
            return
    if not hdr:
        return
    for row in it:
        if row and any(v not in (None, "") for v in row):
            yield {h: v for h, v in zip(hdr, row) if h}


def _iso(v):
    if v in (None, ""):
        return ""
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    s = str(v).strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%d-%b-%y", "%d.%m.%Y"):
        try:
            return datetime.strptime(s[:11].strip(), fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    raise ValueError(f"bad date '{s}'")


def _num(v, default=0.0):
    if v in (None, ""):
        return default
    try:
        return float(str(v).replace(",", ""))
    except ValueError:
        raise ValueError(f"bad number '{v}'")


def _yn(v):
    return str(v or "").strip().upper() in ("Y", "YES", "TRUE", "1", "OK")


def _pt(v):
    s = str(v or "").strip().lower()
    return "Online" if s.startswith("on") else "Y" if s in ("y", "yes", "done", "padded") else "N"


def parse_workbook(data: bytes, skip_examples: bool, open_only: bool):
    from openpyxl import load_workbook
    try:
        wb = load_workbook(io.BytesIO(data), data_only=True, read_only=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Could not read the file — upload an .xlsx workbook")
    names = {_norm(n): n for n in wb.sheetnames}
    if "lotregister" not in names:
        raise HTTPException(status_code=400, detail="Sheet 'Lot Register' not found in the workbook")
    lots, skipped, errors = [], [], []
    for r in _rows(wb[names["lotregister"]], "Lot No"):
        lot_no = str(r.get("lotno") or "").strip()
        party = str(r.get("party") or "").strip()
        if not lot_no:
            continue
        if skip_examples and party.lower().startswith("example"):
            skipped.append({"lot_no": lot_no, "reason": "Example row"})
            continue
        try:
            received, dispatched = _num(r.get("metersreceived")), _num(r.get("metersdispatched"))
            lot = {"lot_no": lot_no, "party": party, "quality": str(r.get("fabricquality") or "").strip(),
                   "width": _num(r.get("widthin")), "meters_received": received, "meters_dispatched": dispatched,
                   "inward_date": _iso(r.get("inwarddate")) or date.today().isoformat(), "delivery_date": _iso(r.get("deliverydate")),
                   "priority": "High" if str(r.get("priority") or "").strip().lower() == "high" else "Normal",
                   "pt_done": _pt(r.get("ptdoneynonline")), "files_ok": _yn(r.get("filesokyn")),
                   "sample_approved": _yn(r.get("sampleapprovedyn")), "remarks": str(r.get("remarks") or "").strip(),
                   "sheet_team": str(r.get("team") or "").strip()}
        except ValueError as e:
            errors.append({"lot_no": lot_no, "reason": str(e)})
            continue
        if not party or not lot["quality"] or lot["width"] <= 0:
            errors.append({"lot_no": lot_no, "reason": "Party, quality and width are required"})
            continue
        if open_only and received > 0 and dispatched >= received:
            skipped.append({"lot_no": lot_no, "reason": "Already dispatched"})
            continue
        lots.append(lot)
    designs = {}
    if "designregister" in names:
        for r in _rows(wb[names["designregister"]], "Lot No"):
            lot_no, dn = str(r.get("lotno") or "").strip(), str(r.get("designno") or "").strip()
            if not lot_no or not dn:
                continue
            try:
                designs.setdefault(lot_no, []).append({
                    "design_no": dn, "colourway": str(r.get("colourwayvariant") or r.get("colourway") or "").strip(),
                    "order_meters": _num(r.get("ordermeters")), "printed_meters": _num(r.get("printedmeters")),
                    "print_date": _iso(r.get("printdate")), "remarks": str(r.get("remarks") or "").strip()})
            except ValueError as e:
                errors.append({"lot_no": lot_no, "reason": f"Design {dn}: {e}"})
    party_team = {}
    if "partypending" in names:
        for r in _rows(wb[names["partypending"]], "Party"):
            if r.get("party") and r.get("team"):
                party_team[str(r["party"]).strip()] = str(r["team"]).strip()
    for lot in lots:
        lot["designs"] = designs.get(lot["lot_no"], [])
        party_team.setdefault(lot["party"], lot.pop("sheet_team"))
        lot.pop("sheet_team", None)
    wb.close()
    return lots, skipped, errors, party_team


TEMPLATE = {
    "Lot Register": (["Lot No", "Party", "Fabric Quality", "Width (in)", "Meters Received", "Meters Dispatched", "Inward Date",
                      "Delivery Date", "Priority", "PT Done (Y/N/Online)", "Files OK (Y/N)", "Sample Approved (Y/N)", "Remarks", "Team"],
                     [["L-1001", "Example Textiles", "60s Cambric", 58, 1200, 0, "2026-12-01", "2026-12-15", "High", "Y", "Y", "N", "Rush order", "Kiran"]]),
    "Design Register": (["Lot No", "Design No", "Colourway / Variant", "Order Meters", "Printed Meters", "Print Date", "Remarks"],
                        [["L-1001", "D-501", "Red", 600, 0, "", ""], ["L-1001", "D-502", "Blue", 600, 0, "", ""]]),
    "Party Pending": (["Party", "Team"], [["Example Textiles", "Kiran"]]),
}


def build_router(db, get_current_user) -> APIRouter:
    router = APIRouter(prefix="/api/pp")

    @router.get("/import-template")
    async def import_template(request: Request):
        await get_current_user(request)
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        from fastapi.responses import StreamingResponse
        wb = Workbook()
        wb.remove(wb.active)
        for name, (headers, rows) in TEMPLATE.items():
            ws = wb.create_sheet(name)
            ws.append(headers)
            for c in ws[1]:
                c.font, c.fill = Font(bold=True), PatternFill("solid", fgColor="E4E4E7")
            for r in rows:
                ws.append(r)
            for i, h in enumerate(headers, 1):
                ws.column_dimensions[ws.cell(1, i).column_letter].width = max(12, len(h) + 2)
            ws.freeze_panes = "A2"
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": "attachment; filename=FabricTrack_Lot_Import_Template.xlsx"})

    @router.post("/import")
    async def import_workbook(request: Request, file: UploadFile = File(...), confirm: bool = Form(False),
                              skip_examples: bool = Form(True), open_only: bool = Form(True)):
        user = await get_current_user(request)
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=400, detail="File is larger than 15 MB")
        lots, skipped, errors, party_team = parse_workbook(data, skip_examples, open_only)
        existing = {l["lot_no"] async for l in db.pp_lots.find({}, {"_id": 0, "lot_no": 1})}
        new_lots = []
        for l in lots:
            (skipped.append({"lot_no": l["lot_no"], "reason": "Lot number already in FabricTrack"}) if l["lot_no"] in existing else new_lots.append(l))
        s = await db.pp_settings.find_one({"_id": "main"}, {"_id": 0, "teams": 1}) or {}
        team_names = [t["name"] for t in s.get("teams") or SETTINGS_DEFAULTS["teams"]]
        customers = {c["name"]: c async for c in db.customers.find({}, {"_id": 0})}
        new_customers = sorted({l["party"] for l in new_lots} - set(customers))
        team_updates = {p: party_team[p] for p in {l["party"] for l in new_lots}
                        if party_team.get(p) in team_names and not (customers.get(p) or {}).get("team")}
        summary = {"lots": len(new_lots), "designs": sum(len(l["designs"]) for l in new_lots),
                   "meters": round(sum(l["meters_received"] for l in new_lots), 2), "new_customers": new_customers,
                   "team_updates": team_updates, "skipped": skipped, "errors": errors,
                   "preview": [{k: l[k] for k in ("lot_no", "party", "quality", "width", "meters_received", "delivery_date",
                                                  "priority", "pt_done", "files_ok", "sample_approved")} | {"designs": len(l["designs"])}
                               for l in new_lots[:50]]}
        if not confirm:
            return {**summary, "imported": False}
        now = datetime.now(timezone.utc).isoformat()
        for name in new_customers:
            await db.customers.insert_one({"id": secrets.token_hex(12), "name": name, "team": team_updates.get(name, ""), "created_at": now})
        for name, team in team_updates.items():
            await db.customers.update_one({"name": name, "team": {"$in": ["", None]}}, {"$set": {"team": team}})
        max_seq = 0
        for l in new_lots:
            designs = l.pop("designs")
            lot_id = secrets.token_hex(8)
            await db.pp_lots.insert_one({"id": lot_id, **l, "enquiry_id": "", "enquiry_number": "", "image_path": "",
                                         "created_by": user.get("name", ""), "created_at": now, "source": "excel"})
            if designs:
                await db.pp_designs.insert_many([{"id": secrets.token_hex(8), "lot_id": lot_id, **d, "created_at": now} for d in designs])
            m = re.search(r"(\d+)$", l["lot_no"])
            max_seq = max(max_seq, int(m.group(1)) if m else 0)
        if max_seq:
            await db.counters.update_one({"_id": "pp_lot"}, {"$max": {"seq": max_seq}}, upsert=True)
        return {**summary, "imported": True}

    @router.post("/import-customers")
    async def import_customers(request: Request, file: UploadFile = File(...), confirm: bool = Form(False)):
        await get_current_user(request)
        from openpyxl import load_workbook
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=400, detail="File is larger than 15 MB")
        try:
            wb = load_workbook(io.BytesIO(data), data_only=True, read_only=True)
        except Exception:
            raise HTTPException(status_code=400, detail="Could not read the file — upload an .xlsx workbook")
        s = await db.pp_settings.find_one({"_id": "main"}, {"_id": 0, "teams": 1}) or {}
        team_names = {t["name"].lower(): t["name"] for t in s.get("teams") or SETTINGS_DEFAULTS["teams"]}
        rows, name_col, team_col = [], None, None
        for ws in wb.worksheets:
            for row in ws.iter_rows(values_only=True):
                cells = [_norm(c) for c in row]
                if name_col is None:
                    for i, c in enumerate(cells):
                        if c in ("customer", "customername", "party", "partyname", "name", "buyer"):
                            name_col = i
                        if c in ("team", "orderteam"):
                            team_col = i
                    continue
                name = str(row[name_col] or "").strip() if name_col < len(row) else ""
                if name:
                    team = str(row[team_col] or "").strip() if team_col is not None and team_col < len(row) else ""
                    rows.append((name, team))
            if name_col is not None:
                break
        wb.close()
        if name_col is None:
            raise HTTPException(status_code=400, detail="No column named Customer / Party / Name found")
        existing = {c["name"].lower() async for c in db.customers.find({}, {"_id": 0, "name": 1})}
        new, skipped, seen = [], [], set()
        for name, team in rows:
            key = name.lower()
            if key in existing or key in seen:
                skipped.append({"name": name, "reason": "Already exists" if key in existing else "Duplicate in file"})
                continue
            seen.add(key)
            t = team_names.get(team.lower(), "")
            new.append({"name": name, "team": t, "team_note": "" if t or not team else f"'{team}' is not a team — left blank"})
        if confirm and new:
            now = datetime.now(timezone.utc).isoformat()
            await db.customers.insert_many([{"id": secrets.token_hex(12), "name": c["name"], "team": c["team"], "created_at": now} for c in new])
        return {"new": new, "skipped": skipped, "imported": bool(confirm and new)}

    return router
