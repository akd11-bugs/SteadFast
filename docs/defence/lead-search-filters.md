# Lead search and per-field filters

## 1. What it does
The Leads table search box now also finds leads by **phone number** (the lead's or the POC's, by digits, so
"98765 43210", "9876543210" and "+91 98765" all match "+91 98765-43210") and by the POC's email. The top-bar
search does the same. Under the toolbar, **Add filter** works on every lead field, custom fields included:
text fields "contains / is empty / is not empty", choice fields (stage, source, owner, quality, ops owner,
custom selects) "any of" several values, and numbers and dates as a **from–to range** (Created, Last activity,
Expected close, Won on, Onboarded on, Est. volume, custom number/date fields). Filters combine with AND, show
as removable chips, and are saved in saved views.

## 2. Why X instead of Y
- Filters run in the browser over the leads the page already loaded (the table already did this for
  stage/source/search). No new API, no new way to query leads, so no new tenancy surface. Server-side filtering
  waits until the leads page paginates.
- One engine for every field (`lib/leadColumnFilters.ts`) driven by the existing column list
  (`lib/tableColumns.ts`): a new column or custom field is filterable with no extra code.
- Choice values come from the loaded leads, so custom stages and renamed sub-statuses appear as the org
  named them.
- Dates compare as India calendar days (`YYYY-MM-DD`, Asia/Kolkata), inclusive at both ends, so "1 Nov – 30 Nov"
  includes leads created late on 30 Nov IST.
- Phone search normalises to digits; the server matches with `regexp_replace(phone, '\D', '')` because phones
  are stored as typed.

## 3. Malicious actors
- Rep searching other reps' leads by phone: the raw SQL only finds candidate ids within `user.visibleOrgIds`;
  the `findMany` then re-applies `leadScope` (orgId and, for sales, ownerId). Tested in
  `test/tenantIsolation.test.ts` ("matches digits only inside the user's orgs").
- SQL injection via the search box: the digits pattern is a bound parameter (`Prisma.sql`), never interpolated.
- Filters: browser-only over already-scoped data; a crafted saved view can only narrow the list. Unknown
  field keys are ignored (`applyFilters`).
- Rate limit on the search API is unchanged (120 / 5 min per user).

## 4. Data structures
No schema change. `ColumnFilter` = `{ key, op: contains | empty | not_empty | in | between, value | values |
min/max }`, stored in `SavedView.filters` as `fieldFilters`. `TableColumn.getFilterValue` gives the comparable
value (ISO day for dates).

## 5. Where it fails
- Client-side: works over the leads loaded on the page (all of them today). If the leads page starts paginating,
  filters must move to the server.
- Phone search does a regex scan of the org's leads (`LIMIT 50`); fine at thousands of leads, add a stored
  digits column with an index past ~100k.
- Searches of fewer than 4 digits don't use the phone path in the top bar (3 in the table) to avoid matching
  everything.
- A custom date field stored in another format than `YYYY-MM-DD` won't range-filter correctly.
