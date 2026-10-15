# Stage ETA Report

A report that projects, for every enquiry, the expected date each workflow stage should be reached, counted forward from the enquiry's add date using each stage's lead time.
It shows planned vs. actual at a glance, with filtering deep enough to isolate exactly which enquiries and stages are running delayed.

## Who it's for

- Managers tracking whether enquiries are moving on schedule across departments.
- Stage owners who need to know what is due on them this week.
- Anyone answering "when will this fabric enquiry be done?" for a customer.

## Core features and experience

**ETA calculation**
- Each enquiry's add date is day 0. Every stage's ETA = add date + cumulative lead time of all stages up to and including it, following the stage master order.
- Conditional branches: only the path an enquiry has actually taken is used for completed stages. For stages not yet reached, the default/primary branch is assumed so a full forecast always exists.
- Lead times are counted in calendar days (see Assumptions).

**Report table**
- One row per enquiry, one column per stage, so the whole pipeline reads left to right.
- Each cell shows the stage ETA date and a status colour:
  - Done on time — completed on or before ETA
  - Done late — completed after ETA (shows days late)
  - Due soon — not completed, ETA within the next few days
  - Overdue — not completed, ETA already passed
  - Upcoming — not completed, ETA in the future
- Row summary: current stage, overall projected completion date, and total days ahead/behind.

**Filters**

All filters are multi-select where the field has a fixed list of values, and combine with AND across fields (OR within a field). An active-filter bar shows every applied condition as a removable chip, with a "clear all" action.

- *Attribute filters*: department, customer, fabric type, fabric quality / construction, assigned user, current stage, enquiry status.
- *Enquiry number / order number*: typed, matches partial numbers, accepts a pasted list of multiple numbers at once.
- *Add-date range*: from/to on the enquiry add date.
- *ETA date filters*: a from/to date range applied to stage ETAs, with quick presets — due today, due this week, due next week, due this month. Scoped either to any stage or to a specific chosen stage, so "which enquiries hit Dyeing next week" is a single selection.
- *Running delayed*: isolates enquiries where any incomplete stage has an ETA already in the past. Can be scoped to a specific stage, and combined with a *days overdue range* (min/max days late) to separate "a day or two behind" from "badly stuck".
- *Delay state*: on track / due soon / running delayed / completed late — selectable together.

Filter selections are saved per user and restored on their next login, so each person returns to the slice of the pipeline they care about. The current filter set is also reflected in the URL so a view can be copied and shared with a colleague.

**Views**
- Grid view (default): the stage-column matrix above.
- Expanded enquiry view: clicking a row shows that enquiry's stages as a list with planned date, actual date, lead time used, and variance.

**Export**
- Download the filtered report as CSV with all stage ETA and actual columns.

## User flow

1. User opens Reports → Stage ETA.
2. The report loads with their saved filters from last time, newest add date first.
3. User adjusts the filter bar — e.g. department = Dyeing + Finishing, running delayed, more than 5 days overdue.
4. Overdue and due-soon cells stand out immediately; the user scans down the stage column that is slipping.
5. Clicking any row expands the per-stage planned vs. actual breakdown for that enquiry.
6. User exports the filtered view to CSV, or copies the URL to share the exact view.

## UI/UX feel

- Dense, spreadsheet-like table consistent with the existing enquiry table — the information is the design.
- Filters sit in a collapsible panel above the grid with the applied conditions always visible as chips, so a heavily filtered view never hides what it is showing.
- Status conveyed by a subdued colour chip behind each date rather than loud full-cell fills, so a wide grid stays readable.
- Sticky enquiry column and sticky stage headers while scrolling horizontally.
- Loads in chunks like the existing large tables; large result sets stay responsive.
- Works on mobile by collapsing to one card per enquiry listing stages vertically, with filters in a slide-over sheet.

## Implementation phases

**Phase 1 — MVP (built now)**
- ETA calculation from add date + cumulative stage lead times, with the taken path for completed stages and default path for forecasts.
- Stage-column grid with the five status states and row summary.
- Full filter set: all attribute filters including fabric quality/construction, enquiry/order number search with multi-number paste, add-date range, ETA date range with presets and stage scoping, running-delayed filter with days-overdue range, and delay state.
- Multi-select AND behaviour, removable filter chips, filters persisted per user and reflected in the URL.
- Row expansion with planned vs. actual per stage.
- CSV export of the filtered view.
- Mobile card layout with slide-over filters.

**Phase 2**
- Working-day calculation with a configurable holiday calendar and per-department working days.
- Gantt visualisation of planned vs. actual bars, reusing the existing Gantt view.
- Named saved filter presets a user can switch between and share.
- Summary strip: counts of running delayed / due soon / on track, average delay per stage.

**Phase 3**
- Email digest of delayed and due-soon enquiries to stage owners.
- Lead-time accuracy analytics: actual vs. configured lead time per stage, with suggestions to recalibrate the stage master.
- Customer-facing ETA snapshot that can be shared as a link or PDF.

## Assumptions

- Lead times already configured on the stage master are the source of truth; no new lead-time entry screen is added.
- Lead times are in days and counted as calendar days in Phase 1; weekends and holidays are not excluded until Phase 2.
- A stage's actual completion date comes from when its stage value was recorded; if no timestamp exists, the stage is treated as not yet completed.
- "Due soon" means an ETA within the next 3 days.
- "Running delayed" counts only stages that are still incomplete with a past ETA; an enquiry that finished a stage late but has since caught up shows as "completed late" on that cell, not as running delayed.
- Days-overdue range is measured against today's date for incomplete stages.
- Fabric quality / construction is filtered from the values already held on the enquiry; no new master screen is added for it.
- For stages not yet reached on a conditional branch, the first/default branch is assumed so every enquiry gets a full forecast.
- Stages with no lead time configured are treated as 0 days and do not shift later stages.
- Report is read-only — no editing of stages or dates from this screen.
- Visibility follows existing stage-level permissions; users see the enquiries they already have access to.
- Closed or cancelled enquiries are excluded by default and can be included with a filter toggle.
