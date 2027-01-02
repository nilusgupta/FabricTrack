# Fabric Enquiry Tracking System - PRD

## Architecture
- Frontend: React + TailwindCSS + Shadcn UI (PWA - installable)
- Backend: FastAPI + Motor (Async MongoDB) + PyJWT + WebAuthn
- Storage: Emergent Object Storage for images and voice notes

## What's Been Implemented
- **PWA** with biometric login (WebAuthn fingerprint/Face ID)
- **Mobile-responsive**: Sidebar drawer, card view for enquiries with pagination, sticky save
- **Performance**: MongoDB indexes, asyncio.gather, in-memory cache, code splitting
- Auth system with JWT cookies
- Stage Master: Text, Date, Dropdown, Image (Camera/Gallery), QR Code Scanner input types
- Department-Stage Hierarchy with per-stage user assignment
- Enquiries CRUD with single image upload (Camera/Gallery) + Bulk create (multi-image = multi-enquiry)
- Voice Notes: record & attach multiple per enquiry
- Enquiry status (open/closed), auto-close, admin close/reopen
- In-app notifications
- Reports: Enquiry Report, User Stages (pending+done with overdue), Excel export
- Blank/Filled grid filters, stage filters
- Customer, Fabric Type, Department master screens

## Backlog
- P1: Stage ETA Phase 2 — working-day calendar (holidays, per-dept working days),
  Gantt of planned vs actual, named saved filter presets, avg delay per stage
- P1: Stage ETA Phase 3 — email digest of delayed/due-soon to stage owners,
  lead-time accuracy analytics, shareable customer ETA snapshot
- P1: Email notifications (awaiting Resend API key)
- P2: SSL/HTTPS on EC2 once deployment is stable
- P2: Refactor monolithic server.py into routes/models/services

## Recent Fixes
- 2026-06-15: **Stage ETA Report (Phase 1) — new Reports tab.** Projects the
  expected date every workflow stage is reached: add date (day 0) + cumulative
  `lead_time_days` along the enquiry's department `stage_hierarchy` (falls back
  to global stage order). Calendar days; stages with no lead time = 0 days.
  Cell states: done on time / done late (+days) / due soon (≤3d) / overdue
  (+days) / upcoming. Row summary = current stage, projected completion,
  days ahead/behind. Filters: department, customer, fabric type, quality/
  construction, assigned user, current stage, enquiry status, delay state
  (multi-select, OR within field / AND across fields), enquiry-or-order-number
  search (exact enquiry no, pasted multi-number lists), add-date range, ETA
  range with today/this-week/next-week/this-month presets scoped to any or one
  stage, running-delayed with stage scope + days-overdue min/max, include-closed
  toggle. Removable filter chips, filters mirrored in the URL (shareable) and
  persisted per user (`/api/user-prefs/stage_eta_filters`). Row expansion shows
  planned vs actual vs variance per stage; CSV export of the filtered view;
  chunked rendering (50/batch); mobile card layout with slide-over filters.
  Closed enquiries excluded by default. Read-only report.
  Files: `backend/stage_eta.py` (new: `/api/reports/stage-eta`,
  `/export-csv`, `/api/user-prefs/{key}`), `backend/server.py` (router wiring),
  `frontend/src/pages/ReportsPage.js` (new tab + `?tab=` sync),
  `frontend/src/pages/reports/StageETAReport.js`,
  `frontend/src/pages/reports/stageEta/{EtaFilterPanel,EtaGrid,EtaCell,MultiSelect,etaUtils}.js`.
  Tested: iteration_11 + iteration_12 (31/31 backend pytest, frontend 100%).
- 2026-05-04: **Image-loading perf — Solution B.** New uploads now go to
  local EC2 disk (`/opt/fabrictrack/uploads/`) and are served by Nginx
  directly, bypassing both FastAPI and Emergent Object Storage. Expected
  per-image speedup: 200ms → 2ms (~50–100×). Backward compatible: old
  Object Storage paths still served via `/api/files/<path>` with auth.
  Flag-gated by `LOCAL_UPLOADS_DIR` env var → trivial rollback.
  Frontend uses new `lib/fileUrl.js` helper to route `local/`-prefixed
  paths to `/uploads/<name>` (Nginx) vs `/api/files/<path>` (FastAPI).
  Deploy guide: `/app/SOLUTION_B_DEPLOY.md`.
  Files: `backend/server.py` (upload_file + download_file),
  `frontend/src/lib/fileUrl.js` (new), `EnquiryThumbnail.js`,
  `EnquiryDetailPage.js`, `reports/EnquiryReport.js`, `reports/UserStagesReport.js`.
- 2026-05-04: **UX consistency + small refactor.** Same chunked-render + search +
  save-button-guard pattern applied to UsersPage (was the last unprotected master
  page). Also extracted `EnquiryThumbnail` (~50 lines) out of EnquiriesPage.js
  into `frontend/src/pages/enquiries/EnquiryThumbnail.js`.
  Larger refactors (full EnquiriesPage split, server.py split, EnquiryDetailPage
  split) deferred — they require dedicated sessions because of tight state
  coupling. Now tracked explicitly in /app/memory/ROADMAP.md.
  Files: `frontend/src/pages/UsersPage.js`, `frontend/src/pages/EnquiriesPage.js`,
  `frontend/src/pages/enquiries/EnquiryThumbnail.js` (new).
- 2026-05-04: **Critical perf fix** — Customer Master & Fabric Type Master
  pages were rendering every row in a single non-paginated table. With ~388
  records in production this caused the browser to freeze ("Page Unresponsive")
  after any edit (re-fetch → re-render all rows). Fix: client-side search
  box + chunked render (50 rows initial, "Show more" button to load next 50).
  Saving guard added to Save buttons to prevent double-submit on slow links.
  Files: `frontend/src/pages/CustomerMasterPage.js`, `frontend/src/pages/FabricTypeMasterPage.js`.
- 2026-05-04: **Refactor — `ReportsPage.js` split into 6 focused files.**
  Was a 1326-line monolith with 5 Report components, 4 helper components,
  and orchestration code mixed together. Now:
  - `ReportsPage.js` (57 lines) — thin orchestrator: tab list + dispatch.
  - `reports/EnquiryReport.js` (633 lines) — main editable grid; includes
    co-located helpers `ReportThumbnail`, `GridFilterCell`, `StageEditCell`.
  - `reports/UserStagesReport.js` (531 lines) — pending/done stage tracker;
    includes `PendingStageInlineEdit` and its own `ReportThumbnail`.
  - `reports/StageSummary.js` (65), `reports/UserPerformance.js` (56),
    `reports/DepartmentReport.js` (48) — self-contained chart reports.
  Functional behaviour unchanged. Lint clean. All 6 tabs (Enquiries / Stages /
  Users / Dept / User Stages / Gantt) verified — zero runtime errors;
  Fill modal & inline stage edit popover both work.
  Files: `frontend/src/pages/ReportsPage.js` (rewritten),
  `frontend/src/pages/reports/*.js` (new directory, 5 files).
- 2026-05-04: **Critical UX fix** — duplicate enquiry creation. The New Enquiry
  "Create Enquiry" button was clickable while the POST was in flight. On the
  user's EC2 box with slow Atlas latency, users would click, see no immediate
  response, click again — creating duplicate records. Fix: `creating` state
  added; button now shows "Creating..." + disabled while the request is
  pending. Re-entrant guard at handler start also rejects double-submits.
  Verified with 3000ms artificial latency: second click did nothing.
  File: `frontend/src/pages/EnquiriesPage.js`.
- 2026-05-04: New **Gantt** report — visualize enquiry timelines as
  horizontal bars per stage. Each row is an enquiry, each bar is a stage with
  start = previous-stage completion (or enquiry creation), end = max(planned
  end, actual/today). Planned end = previous-stage completion + stage's
  `lead_time_days`. Bar fill = stage color (from Stage Master), border =
  status: green (done on time), orange (done late), amber (in progress),
  red (overdue). Today is shown as a vertical red line. Enquiries are
  grouped by department (collapsible). Filters: department, status (default
  Open), customer, fabric. Zoom in/out + Fit-to-data; auto switches between
  monthly / weekly / daily ticks based on zoom level. New tab in Reports.
  Files: `frontend/src/pages/GanttView.js` (new), `frontend/src/pages/ReportsPage.js`.
- 2026-05-04: Code-review triage — replaced `key={idx}` with stable
  `key={entry.name}` on Recharts `<Cell>` mappings (ReportsPage.js bar +
  pie). Most other items in the review were false positives (see CHANGELOG).
- 2026-05-04: Date prefill — Reports → Enquiries inline edit popover and
  User Stages "Fill" modal now default empty date stages to today (YYYY-MM-DD).
  User can change before saving; saves typical 2-click date entry into 1 click.
  Files: `frontend/src/pages/ReportsPage.js` (StageEditCell, PendingStageInlineEdit).
- 2026-05-04: Reports → Enquiries — two improvements.
  (1) Pass/Fail approval missing in the grid: `StageEditCell` popover only
      handled select/date/text. Added `yes_no` branch with Pass/Fail radio
      buttons + rewind warning. `hierarchyByDept` memo now also returns
      `fallbackMap`, threaded into the cell. Verified end-to-end: clicking
      Pass on a yes_no cell saves "yes" and the toast confirms update.
  (2) Sticky table header: wrapper now uses `overflow-auto` with
      `max-h: calc(100vh - 220px)`. Both header rows (column titles +
      filter inputs) are pinned via inline `<style>` rules — first row
      `top:0`, filter row `top:40px`. Cells with horizontal `left:` sticky
      get a higher z-index so the corner stays correct.
  Files: `frontend/src/pages/ReportsPage.js`.
- 2026-05-04: Image loading speed — root cause analysis and full fix.
  Diagnosis: every `<img>` was rendered from a `URL.createObjectURL(blob)`
  fetched via axios (`responseType:'blob'`). That bypasses the browser HTTP
  cache → every page navigation re-downloaded every image. There were also
  no cache headers on `/api/files/`. Fix:
  (1) Backend `/api/files/{path}` now returns
      `Cache-Control: private, max-age=31536000, immutable` + ETag,
      and supports `If-None-Match` → returns 304. Storage paths are immutable
      (uuid-based) so safe to cache forever. HEAD method also supported.
  (2) Frontend dropped the blob workaround and uses native `<img src="/api/files/...">`
      with `loading="lazy"` and `decoding="async"`. The auth cookie is sent
      automatically on same-origin requests. Browser parallelism + HTTP cache
      now do the heavy lifting.
  Verified locally: first hit 200 with proper headers; second hit returns 304.
  Note: in the Emergent preview (Cloudflare proxy) cache headers are stripped,
  but on the user's EC2 + Nginx box the headers pass through unchanged.
  Files: `backend/server.py` (download_file), `frontend/src/pages/EnquiriesPage.js`,
  `frontend/src/pages/ReportsPage.js`, `frontend/src/pages/EnquiryDetailPage.js`.
- 2026-05-04: UX defaults — Enquiries list & User Stages report ship with smart defaults.
  Enquiries page: new "Status" dropdown (Open / Closed / All) defaulting to **Open**.
  Backend `/api/enquiries` accepts `?status=open|closed`; `open` includes legacy
  records with missing/empty status (via `$and` + `$or` to compose with search).
  Smaller default payload → faster initial load. User Stages report defaults
  Status to **Pending** so users see what needs action first; switching/clearing
  resets to "pending" not "all".
  Files: `backend/server.py` (get_enquiries), `frontend/src/pages/EnquiriesPage.js`,
  `frontend/src/pages/ReportsPage.js`.
- 2026-05-04: New conditional/branching workflow stage type — `yes_no` (Pass/Fail).
  Stage Master adds "Yes / No (Pass / Fail)" input type. Department hierarchy
  rows for yes_no stages now show an "On No, reset to:" selector listing only
  earlier stages in the same department's hierarchy. Backend PUT
  `/api/enquiries/{id}` detects yes_no rejections (`value=="no"`) and:
  (a) clears stage_values for every stage with `fallback_order ≤ order ≤
  yes_no_order`, (b) writes a `stage_rejected` history entry with
  `fallback_stage_name` and rejection comment, (c) returns 400 if no
  `fallback_stage_id` is configured. EnquiryDetailPage and ReportsPage Fill
  modal both render Pass/Fail radio buttons with a red rewind warning when
  Fail is selected. History timeline shows rejected entries with a distinct
  red badge — "Rejected — reset to <fallback>".
  Files: `backend/server.py` (DepartmentHierarchyItem, update_enquiry),
  `frontend/src/pages/StageMasterPage.js`, `frontend/src/pages/DepartmentMasterPage.js`,
  `frontend/src/pages/EnquiryDetailPage.js`, `frontend/src/pages/ReportsPage.js`.
- 2026-05-04: User Stages report — fixed two bugs:
  (1) User filter combo did not isolate the selected user. Root cause: race
      condition — first unfiltered request fired before `currentUser` arrived
      and resolved AFTER the second filtered request, overwriting the data.
      Fix: gate first fetch until default filter applied, and abort in-flight
      requests via `AbortController` when filters change.
  (2) "Fill" popup was clipped/off-screen. Fix already in place — replaced
      Popover with a full-screen portal Dialog rendered to `document.body`,
      verified centered and unclipped.
  Files: `frontend/src/pages/ReportsPage.js` (UserStagesReport, PendingStageInlineEdit).
- 2026-05-03: UX — Sign Out moved to top-right header dropdown; click avatar/name → menu shows user info + Sign Out (red hover). Sidebar user section is now compact (no Sign Out button there). Image uploads auto-compressed: resized to max 1600px on longest side, JPEG quality 82 (PNG kept for transparent images). Reduces typical phone-camera 3-5 MB images to ~150-300 KB.
- 2026-05-03: Reports — department-scoped access + inline stage editing + memoized hierarchy maps for perf (50-100x faster render with 8000+ stage cells).
  `GET /api/reports/enquiries` now filters by `user.department` for non-admin.
  `PUT /api/enquiries/{id}` rejects stage updates where previous stages
  (lower `order` in department hierarchy) are incomplete. ReportsPage.js adds
  `StageEditCell` popover with value/comment/image upload per row. Admins bypass
  both restrictions.
- 2026-05-03: Migration to AWS EC2 + MongoDB Atlas complete.
  Root causes of login bounce: (1) cookie flags mismatched HTTPS scheme,
  (2) imported `_id` values were strings not ObjectId, (3) PWA service worker
  cached broken api.js, (4) COOKIE_SCHEME typo in .env. Deployed with
  Let's Encrypt SSL at crm.ramanujgroup.com. 1945 documents imported via
  mongoexport (--jsonArray) / mongoimport.
- 2026-05-01: Fixed login bounce-back on plain-HTTP EC2 deployment.
  Root cause: backend set auth cookies with `Secure=True; SameSite=none`. Browsers
  reject `Secure` cookies on `http://` origins, so login succeeded but cookie
  never persisted → `/auth/me` returned 401 → user redirected back to /login.
  Fix: cookie flags now driven by `COOKIE_SECURE` env var
  (default `true` for HTTPS preview/prod). On HTTP-only EC2, set
  `COOKIE_SECURE=false` in `backend/.env` → cookies become `Secure=False; SameSite=Lax`.
- 2026-05-01: Fixed infinite `/api/auth/refresh` 401 loop on EC2 deployment.
  Root cause: `frontend/src/lib/api.js` axios interceptor kept retrying refresh
  when refresh itself returned 401 (each call = new config object, `_retry` flag
  never propagated). Fix: bypass interceptor entirely for auth endpoints
  (`/auth/refresh`, `/auth/login`, `/auth/logout`, `/auth/me`) and only redirect
  to `/login` if not already there. Requires `npm run build` + Nginx reload on EC2.

- 2026-11: Stage ETA report — fabric thumbnail moved into the frozen Enquiry column (desktop) + mobile cards.
- 2026-11: PPT Planner (Production Planning & Tracking for digital printing) at /planner.
  Backend `backend/ppt.py` (/api/ppt/*): machines master (process, daily capacity m, off days, order, active),
  jobs (PPT-000N, design/customer/fabric/colourways/metres/start/due/priority, optional enquiry link -> image),
  route = ordered machine stages; forward auto-scheduling on free machine capacity (splits across days, skips off days,
  next stage starts day after previous ends, capacity shared across jobs), move stage (date/machine, cascades later stages,
  blocked before previous stage end), re-plan from today, stage status (planned/running/done/on hold/rejected, actual m, remarks),
  board (machines x days with load %), daily plan, Excel export (openpyxl). Frontend `src/pages/planner/*`: Board with drag-drop,
  Daily plan (print + Excel), Jobs (filters, new job w/ route builder, detail sheet), Machines. Tested iteration_13 (16/16 backend).
- 2026-11: PPT Planner additions — Utilisation tab (/api/ppt/utilisation: weekly capacity/load/idle/% heatmap per machine,
  stacked load/idle/overbooked chart, bottleneck banner >=85% avg); Holidays tab (/api/ppt/holidays: whole-factory or
  per-machine shutdowns, date ranges, overlapping merged; scheduler skips them; optional re-plan of affected jobs on add/delete;
  board marks closed cells); Routes tab (/api/ppt/templates: saved machine routes tagged by fabric/quality, picker in New job,
  auto-applied when fabric matches). Tested iteration_14 (28/28 backend after fix).
- 2026-11: "Send to print plan" button on enquiry detail (planner/SendToPlanButton.js) — opens New job dialog pre-filled
  from the enquiry (design=style no or ENQ-#, customer, fabric, metres from quantity, notes), linked to the enquiry (image carried);
  linked PPT jobs shown as status chips that deep-link to /planner?tab=jobs&job=<id>. Backend: GET /api/ppt/jobs?enquiry_id=.
- 2026-11: Print progress card on enquiry detail (planner/PrintProgressCard.js) — stage stepper per linked PPT job (machine,
  dates, actual/total m, remarks, late flag, expected end). Stage production log (day-wise actual output entries with ids,
  no future dates; DELETE /api/ppt/jobs/{id}/ops/{op}/log/{entry_id}) replaces single "actual m" field in OpDialog.
  Plan vs actual tab (/api/ppt/plan-vs-actual): per machine per week planned vs logged actual, achievement %, totals,
  focusable planned/actual/achieved% chart. Tested iteration_15 (41/41 backend incl. regression).
- 2026-11: Buyer progress links (backend/share_links.py). User choices: show only expected date + overall status, 30-day expiry,
  no branding. Auth: GET/POST/DELETE /api/share-links/enquiry/{id} (POST regenerates & disables old). Public: GET /api/public/progress/{token}
  -> {reference, status: received|scheduled|in_production|completed|closed, expected_date, updated_at, link_expires_at}; 404 invalid/off, 410 expired.
  Frontend: "Share progress" button on enquiry header (planner/ShareProgressButton.js); public page /track/:token (TrackProgressPage.js, no login).
- 2026-11: PPT Planner rebuilt around user's "Digital Print Planning" Excel (backend/print_plan.py, /api/pp/*; frontend planner/print/*).
  PlannerPage has mode toggle: Print planning (Dashboard, Lot register, Design register, Print groups, Daily print plan,
  Job ticket, Line balance, Capacity, Teams, Party pending, Reprints, Settings) and Machine planning (previous job/stage planner).
  Lots: ready = PT(Y/Online)+files+approval; designs bulk paste; groups key Party|Quality|Width|PT, suggested order earliest
  delivery -0.5d for High; daily printer runs with changeovers (fabric 20 / party 5 min), start/end from 08:00, 24h check,
  actual/gap/reason; job ticket adds printed m to designs; line balance cumulative WIP; capacity uses machine role/share/speed/ends
  (speed capacity = speed*60*hours*eff*ends); teams = 2 renameable names in settings, set per customer (validated);
  customer rename cascades to lots/runs/reprints. Buyer link uses linked lots when no PPT jobs.
  Seed script backend/scripts/seed_print_line.py (DELETES ppt jobs/machines/templates/holidays, loads 9 workbook stages).
  Tested iteration_16 (76/76 backend incl. regression, frontend all flows).
- 2026-11: Excel import (backend/pp_import.py, POST /api/pp/import multipart: file, confirm, skip_examples, open_only).
  Reads Lot Register / Design Register / Party Pending by header names (in memory, no disk writes); preview then confirm;
  skips existing lot numbers, example rows, fully dispatched lots; creates missing customers; sets team from workbook when
  customer has none and name matches settings teams; bumps lot counter with $max. UI: "Import from Excel" on Lot register.
- 2026-11: Planner merge: single grouped tab bar (Plan / Line / Reports / Setup). Daily print runs sync to line jobs
  (ppt_jobs id run-<runId>, source print_run): printer fixed on run date, steamer/washer/stenter scheduled by capacity,
  holidays and lead time; manual downstream moves kept (sync_sig); run guards (no delete/printer edits from line side);
  seq renumber on run move/delete. Enquiry "Send to print plan" now creates a LOT (LotDialog prefill); lot chips +
  lot progress on enquiry; old PPT jobs read-only chips. Templates/routes tab removed.
- 2026-11: Design register "Add designs" dialog (pick lot from Lot register, row entry). Job ticket removed.
  Lot register: Designs/PT/Files/Approved columns removed; not asked on create (edit dialog + lot sheet "Ready checks").
  Customers Excel import (POST /api/pp/import-customers). Line stages master (Machines tab renamed) with lead_time_days
  (next stage earliest = prev end + lead; default 1, 0 = same day). "New line job" re-enabled. Tested iteration_18 (99/99).
- 2026-11: PPT reports (Capacity, Utilisation, Plan vs actual, Teams, Party pending, Reprints) moved to Reports page (tabs ppt-*). PPT Setup is its own menu (/planner-setup: Line stages, Holidays, Settings). Old /planner?tab=... links redirect.
- 2026-11: Line jobs from Design register: '+ Line job' per design (prefilled, design_id link, 1 job per design, unique index, 409), 'Pending · no line job' filter (GET /pp/designs?for_line=true), Line job column; New line job dialog has design-register picker. Deleting design/lot unlinks jobs. PPT Setup menu + page admin-only. Tested iteration_19 (106/106).
- 2026-11: Design register asks Enquiry # per design (Add designs dialog prefilled from lot's enquiry; inline edit + open link in register; validated, 400 if not found). Line job from design carries enquiry_id.
- 2026-11: Enquiry page Designs card (GET /pp/designs?enquiry_id=): lot, design, order/printed/balance m, status, line job + totals; 'Add designs' asks lot number with enquiry # locked.
- 2026-11: Enquiry Designs card: '+ Line job' per design (prefilled JobFormDialog), refreshes print progress.
- 2026-11: Lot ETA = latest planned stage end of its designs' line jobs (lead times included); eta_date/eta_unplanned/eta_late on GET /pp/lots; shown in Lot register (ETA col), lot sheet, enquiry print progress. Red if after delivery.
- 2026-11: 'PO okay' on enquiry (POST /api/pp/po-okay/{id}): asks PO No, PO metres, design no (prefilled from 'Design No' stage or style no), colourway, lot number → creates design in Design register (order m = PO metres, enquiry linked), saves PO on enquiry, closes enquiry + history entry.
- 2026-11: PO okay auto-creates the line job (default route: first active stage per process, start today, due = lot delivery, priority from lot) → lot ETA immediate; toast shows job no + ETA.
- 2026-11: PO okay v2: asks PO No, Grey rec Yes/No (Yes → lot required; No → design 'Awaiting grey' with lot_id '', set lot later from Design register), design no, colourway, quality (fabric types master), width (in), GSM, order qty, delivery date. Line job auto-created on fabric line stages (route_for_fabric) and planned BACKWARD from delivery (lead times between stages); if it can't fit → planned from today, plan_mode backward_failed, late. Backward planning only for PO okay jobs.
- 2026-11: PPT Setup "Fabric line stages" master (ppt_templates by fabric_type); New line job auto-uses it by fabric. Tested iteration_20 (113/113 backend).
- 2026-11: PO okay is one-time: enquiry.po_okay {at,by,design_id,job_id} (atomic claim), badge 'Closed · PO okay', PO okay hidden, plain Reopen blocked (400). Admin 'Reverse PO okay' (POST /api/pp/po-okay/{id}/reverse): blocked if design printed or line job started; deletes design + line job, clears PO fields, reopens, history entry.
- 2026-11: Grey arrival alert on planner Dashboard (GET /api/pp/grey-alerts?days=3: lot-less designs whose line job's first planned date ≤ today+3). 'Re-plan back from delivery' in job detail (POST /api/ppt/jobs/{id}/replan-backward): replans planned stages after the last started one backward from due date; fallback forward + backward_failed/late. Not for print-run jobs or jobs without due date.
- 2026-11: Design register + enquiry Designs card show enquiry image thumbnail (hover preview) next to design no; image resolved live from linked enquiry in GET /pp/designs.
- 2026-11: PO okay multi-design: designs[] rows (design no, colourway, order qty) → one design + one backward line job each; enquiry po_meters = total; dup rows 400; reverse removes all (po_okay.design_ids/job_ids). Thumbnails on Line jobs, Machine board chips, Machine day sheet (image live from enquiry). Tested iteration_21 (100%).
- 2026-11: Fabric line stages: multi-select fabrics (search, select shown, clear) saving one template per fabric; list groups fabrics with identical stages; edit/delete per group; existing fabric's stages replaced (warning shown).
- 2026-11-30: BUG FIX 'Template name already exists' on editing Fabric line stages (legacy rows for same fabric). Templates POST/PUT now replace other rows for the same fabric (case-insensitive name/fabric_type) via _drop_same_fabric; edit drops removed stages; clearer errors. Tested iteration_23 (100%).
- 2026-12-01: Reports → Enquiries: clicking enquiry no / style / customer / fabric opens the enquiry edit page (returnTo back to report).
- 2026-12-01: Enquiries list remembers search/dept/status/page/show-all-stages (sessionStorage) and scroll; enquiry Save/Back returns to previous page (returnTo → browser back → /enquiries). Tested iteration_24/25.
- 2026-12-01: Reports → Enquiries keeps filters (incl. stage/grid filters, more-filters open) and table scroll when returning from enquiry edit (sessionStorage). New Status filter All/Open/Closed (backend status param on report + Excel export), 'Closed' tag on rows. Tested iteration_26.
- 2026-12-01: Lot import template download (GET /api/pp/import-template; sheets Lot Register / Design Register / Party Pending with example rows) + link in Import lots dialog.
- 2026-12-01: LOT SYSTEM REMOVED (user decision). Removed screens: Lot register, Print groups, Daily print plan, Line balance, Capacity/Teams/Party pending/Reprints reports, Planner Settings, Send-to-plan (lot) on enquiry, grey alerts, Add designs (lot). Planner = Orders (Dashboard, Order list) + Line (Machine board, Day sheet, Line jobs). PO okay no longer asks Grey rec / lot; designs = orders (lot_id ''), statuses from line job (No line job/Planned/In progress/On hold/Completed) with stages progress, current stage, ETA, late; filters Open/Late/... GET /pp/designs?status=Open|Late|... Enquiry page: Orders card + Stage progress (jobs only). Cleanup script backend/scripts/remove_lot_data.py (--yes) deletes lots, lot designs, print runs, reprints, line balance, print-run/lot-design jobs — must be run once on EC2. Backend lot endpoints still exist but unused.
- 2026-12-03: Line jobs list: Enquiry # column (link to enquiry), search by enquiry number.
- 2026-12-03: BUG FIX: editing Fabric line stages now updates existing line jobs of that fabric (exact, or substring when no exact template): started/done stages kept, remaining stages replaced, re-planned forward from max(today, start, prev end+lead), own old stages excluded from capacity; returns jobs_updated (toast). Template POST/PUT admin-only. Tested iteration_28/29 (35/35).
- 2026-12-03: Fabric line stages save shows result dialog (jobs_report: updated/already_same/completed/own_stages/nothing_left), no-match shows fabric names on open jobs, old-server warning. deploy_update.sh restarts any supervisor program matching backend|fabrictrack|uvicorn|api.
- 2026-12-03: Enquiry edits (design no via 'Design No' stage or style no, customer, PO no, delivery date) sync to linked pp_designs + ppt_jobs; PUT /api/enquiries returns planner_sync.
- 2026-12-03: Line job change history (job.change_log: design no / delivery date, who, when, via enquiry or line job) shown in JobDetailSheet.
- 2026-12-03: Design-no sync: prefers exact 'Design No' stage, space-insensitive match, falls back when all linked designs share one number, warns when no job matched.
- 2026-12-04: Removed Fabric Received/Qty Received from enquiry forms, report filters and Excel export; Sample No always shown. Fabric type + department mandatory (frontend + backend 400 on create/bulk/update).
- 2026-12-06: Line stage responsible people (machine.responsible_users), user WhatsApp number, Reports → PPT "Line stages" (by stage / by person, late/today/upcoming/done) with Send-on-WhatsApp (wa.me link). Marking a stage Done asks the done date: stage moves to that date (planned_orig kept for plan-vs-actual), next planned stages re-plan from done date + lead (not before today); undo restores the original plan.
- 2026-12-06: Line job lot no. text field (create form, editable in job detail, shown in list, searchable).
- 2026-12-06: Customer name mandatory (frontend edit + backend create/bulk/update). Admin 'Re-plan old done stages' button (POST /api/ppt/jobs/apply-done-dates): dates old done stages from last output entry or marked-done day, re-plans next stages; idempotent.
- 2026-12-06: Re-plan from today / back from delivery now first dates undated done stages (_date_old_done) before re-planning.
- 2026-12-07: One PO for multiple enquiries (same customer + fabric type): GET /api/pp/po-okay/{id}/siblings, design rows carry enquiry_id, all enquiries closed with their own designs/jobs; reverse stays per enquiry.
- 2026-12-07: PO page /po/:poNo (GET /api/pp/po/{po_no:path}) with enquiries, designs, line jobs, overall ETA; admin Reverse whole PO (POST /api/pp/po/{po_no}/reverse, all-or-nothing); lot no on board chips + day sheet.
- 2026-12-07: Reports → PPT 'PO list' (GET /api/pp/pos?status=open|late|all): per PO delivery, overall ETA, late status, jobs done; links to PO page.
- 2026-12-07: Line job detail: Due date field with 'Save & re-plan' (PUT due_date + replan-backward), logged in change history.
- 2026-12-08: PO delivery change re-plans all PO line jobs (POST /api/pp/po/{po}/delivery); PO list Excel (GET /api/pp/pos/export); Dashboard late-PO red card.
- 2026-12-08: Sales persons see only assigned customers (customer.sales_users; customer_scope.py) across enquiries, reports, dashboard, Stage ETA, PO list/page, order list, line jobs, line-stage report. Admin assigns per customer or bulk (POST /api/customers/assign-sales). Line-stage report rows lead with enquiry #.
- 2026-12-09: Customer WhatsApp number; PO page 'Send status to customer' (wa.me with PO, delivery, expected ready, per-design stage; opens contact picker if no number).
- 2026-12-10: Reports → Day sheet (enquiries): GET /api/reports/stage-eta/day-sheet?day&departments — per stage: carried forward (current stage ETA before day), due that day, done that day; dept filter, prev/next, print; sales-scoped.
- 2026-12-10: Day sheet stage filter chips (multi-select, remembered, pending count badge).
- 2026-12-12: Stage promised dates (enquiry.stage_promises; PUT /api/enquiries/{id}/stage-promise, locked after save except admin) on Day sheet + enquiry page; promise overrides ETA everywhere; Reports → On-time (GET /api/reports/stage-eta/on-time): by person, by stage, weekly trend, delays list.
- 2026-12-12: Dashboard 'stages need a promised date' card (GET /api/reports/stage-eta/promise-needed?user_id=me|all|id): current stage assigned to person with no promise, inline promise entry; admin can view everyone/any user.
- 2026-12-12: Line stage routes = named presets (unique name, optional fabric_types, several per fabric, no default). Picked on PO okay (route_id, required in UI) and new line job; edits apply only to jobs created afterwards (propagation removed). Change an existing job's route: PUT /api/ppt/jobs/{id}/route (keeps done/running, re-plans rest from today, logged).
- 2026-12-12: Line stage routes grouped by fabric with 'Add route for <fabric>' (pre-tags fabric, name prefix); copy within a group keeps that fabric.
- 2026-12-12: Promised stage dates REMOVED everywhere (endpoint, Day sheet/enquiry boxes, dashboard reminder, On-time promise column); saved promises deleted on startup (idempotent). Targets = lead-time planned dates.
- 2026-12-13: My Day Plan page (/my-day): pending enquiries on user's current stages grouped by customer; commit a number per customer per day (locked after save, admin can edit); shortfall carries into next commitment. Reports → Commitments (committed/carried/target/done, fulfilled %, by person, by customer, weekly, day-by-day). APIs /api/reports/stage-eta/my-day (GET/POST), /commitments. Collection day_commitments.
- 2026-12-13 fixes: commitments use IST day; carry shows even with nothing pending and nets work done on skipped days; atomic save; today's rows 'in progress' (not scored); error toast safe; Short column.

## 2026-12-13
- Enquiry Day sheet: each stage card is now grouped by customer (count per customer); "My commitments for today" panel (customer-wise commit, locked, carry-forward) shown at top of Day sheet when viewing today. Shared CommitPanel used by My Day Plan page too.
- 2026-12-13 (later): My Day Plan page/menu REMOVED. Commitments now taken inside Reports > Day sheet: each stage card groups pending enquiries by customer; next to each customer header (today only) the user enters how many they will complete today; sticky commit bar with Target/Done. Commitments are per user + stage + customer (unique index), locked for non-admin after save, only on stages assigned to the user (admin any), shortfall carries forward. API: GET/POST /api/reports/stage-eta/day-commits. Commitments report has By stage table; KPI cards exclude today's running rows. Tests: backend/tests/test_iteration39_day_sheet_commits.py (17 pass).
- 2026-12-14: PPT Planner team filter (header dropdown: All teams / each team from PP settings / No team), remembered per browser; applies to Dashboard, Order list, Machine board, Machine day sheet (+Excel), Line jobs via `team` query param handled in customer_scope (team from Customer master; "No team" = customers without a team incl. ones not in master; intersects with sales scope).
- 2026-12-19: Team Master page (/teams, admin sidebar): add/rename/delete any number of teams (stored in pp_settings.teams, equal shares); rename moves customers, delete clears customer team. API: GET/POST /api/pp/team-master, PUT/DELETE /api/pp/team-master/{name}. Machine day sheet search box (job, enquiry #, design, lot, customer, fabric) filters screen + Print; daily items now include enquiry_number.
- 2026-12-19: Team shown on Machine board chips, Machine day sheet rows (searchable) and day sheet Excel (Team column); planner Dashboard "Late orders by team" cards (late count, late metres, top 3 most-late designs; No team bucket; follows Team filter) + Team column in Needs attention.
- 2026-12-19: Line stages report: "Done this day" removed (screen + text). By person: "Share PDF on WhatsApp" builds an A4 PDF (jspdf + autotable; per line stage table Late/Running/Upcoming) and opens the phone share sheet, or downloads on desktop; "Send as text" kept.
- 2026-12-28: PO list report Team filter (+ Excel follows it); design thumbnails on planner Dashboard "Needs attention" and Line stages report rows; Share PDF: on desktop (no WhatsApp in OS share sheet) downloads PDF + opens WhatsApp Web chat (person number if saved), phone keeps native share sheet. deploy_update.sh no longer uses --frozen-lockfile.
- 2026-12-29: Editing a Fabric line stage route now re-plans ALL open line jobs on that route (reverses earlier "future jobs only"): jobs matched by template_id, or (untagged legacy jobs) by fabric type + same route name/old stage sequence/only route for fabric; done & running stages kept, rest re-planned forward from today; change history entry; PUT /api/ppt/templates/{id} returns jobs_report {updated, skipped}; toast lists them.
- 2026-12-29: Route edit preview: POST /api/ppt/templates/{id}/preview dry-runs the re-plan (ContextVar DRAFT overlay so loads account for earlier previewed jobs; nothing saved) returning moves [{job_no, design, customer, old_end, new_end, due_date, late, was_late, days_late}], newly_late, skipped. FabricStagesTab shows RoutePreviewDialog (red banner for jobs that become late, per-row shift +/-d, status) before confirming; unchanged routes save straight away.
- 2026-12-30: Auto push: background loop (server.py _roll_forward_loop, every 10 min, runs once per day via pp_settings.last_roll_forward) moves the first not-done stage of planned/in-progress line jobs whose planned dates are before today to today (respecting lead after previous done stage) and re-plans later stages; oldest first; change history "Auto push". Admin manual: POST /api/ppt/jobs/roll-forward. On-hold/rejected jobs skipped. Uses server date (EC2 UTC -> flips 05:30 IST).
- 2026-12-30: Auto push now uses India date (_ist_today) so it runs just after midnight IST. Each push saved to ppt_roll_log {date, moved[]}; GET /api/ppt/moved-today (customer scope + team) feeds the planner Dashboard "Moved today" table (job, design+thumb, customer, stage, was planned -> moved to, end old -> new, delivery/late).
- 2026-12-31: Moved today: hides jobs completed / stages marked done since the push, one row per job, streak = consecutive days pushed (ppt_roll_log), sorted by streak; 2 days amber badge, 3+ days red row + "N stuck 3+ days" header badge.
- 2026-12-31: Machine day sheet (screen, print, Excel) hides stages marked done; GET /api/ppt/daily first runs roll_forward_daily() so any unfinished earlier-day stage is pushed to today before the sheet loads (backup to the midnight loop).
- 2026-12-31: Machine day sheet "Show done" switch (off by default) – shows done stages greyed/green for the day; also applies to Print and Excel (show_done param on /api/ppt/daily and /daily/export).
- 2026-12-31: TEAM MOVED TO ENQUIRY. Team (required, from Team Master) on enquiry create/bulk/edit (TeamSelect); team column/badge on enquiries list. Customers no longer have team (startup migration copied customer team to its enquiries without team, then unset). Team filters (planner jobs/board/day sheet/export/moved-today/designs, PO list+export) use enquiry team via customer_scope.team_enquiries -> TeamFilter (No team = enquiries without team incl. missing enquiries). Board/day items team from enquiry; PO rows teams[]. Team Master shows enquiry counts, rename moves enquiries, delete blocked while used. Legacy lot-register team reports (pp/teams, reprints, runs) no longer resolve team (lot screens removed).
- 2026-12-31: Pushed marker: roll_forward stores op.pushed_from (previous planned date), pushed_on, pushed_count; day sheet row shows amber "Pushed from DD Mon (xN)" badge (red at 3+), board chip line, print note; searchable by "pushed".
- 2026-12-31: Startup backfill (ppt.backfill_pushed) rebuilds pushed_from/pushed_count on the current stage from "Auto push" change history for jobs pushed before the marker existed.
- 2026-12-31: Push fix: roll_forward now picks the first unfinished stage that has planned work on a past day (skips unplanned not-done stages before it) and runs every 10 min + on every day-sheet load (idempotent, no once-per-day lock). All "today" in ppt.py/print_plan.py now India date (_ist_today) so re-plans between 00:00-05:30 IST no longer start on yesterday.
- 2027-01-02: Design Label screen (/design-label, sidebar for all users): user-supplied standalone tool design_label_whatsapp.html hosted as frontend/public/tools/design-label.html, embedded full-height in an iframe (same origin; allow clipboard + web-share). Parties/history saved in browser localStorage by the tool (per browser, not server).
- 2027-01-02: Design Label tool wired to FabricTrack: parties = Customers with WhatsApp (sales users see their own), "Party save" creates/updates customer WhatsApp (dup number blocked), Restore imports into Customers, Hatao removed (manage in Customers). Send history shared on server (label_sends: party, phone, design, by, at), sales see own customers; Clear = admin-only soft clear. API /api/label-tool/parties|history (backend/label_tool.py).
- 2027-01-02: Reports > "Designs sent" tab (SendHistoryReport.js): date range (default last 30 days, IST), party/sender/design search filters, By party summary (sends, distinct designs, last sent; click to filter) + every-send list; Excel with "Designs sent" + "By party" sheets. API GET /api/label-tool/report and /report/export (sales scope; includes entries hidden by tool Clear).
- 2027-01-02: ROOT CAUSE of pushes missing on live: new line jobs were inserted without status (only set on later save) so the push query (status in planned/in_progress) skipped them. Fixed: status/ETA computed before insert (create + print-run sync); push query now status $nin completed/on_hold/rejected; startup backfill_status fills missing status. Push loop wakes at 00:00:05 IST (plus 10-min safety). Admin "Re-plan overdue now" button on planner Dashboard Moved today card (POST /api/ppt/jobs/roll-forward returns moved + stuck reasons).
