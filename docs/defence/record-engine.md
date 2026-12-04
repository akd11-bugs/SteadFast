# Defence brief: record engine, step 1 (objects, fields, records, table view)

Branch `development`, 2026-11-23. Spec: `docs/specs/record-engine.md`. Paths are
relative to the repo root; check line numbers with `grep` before you quote them.

## 1. What it does

An org admin defines their own kinds of records ("Orders", "Shipments") under
Settings → Objects, and gives each one fields of 14 types: text, long text,
number, currency, date, status, select, multi-select, person, link to another
record, email, phone, URL and checkbox. Status options can be marked Won or
Lost. Members then work with those records on `/records/<object>`: a table they
can search, sort, filter and page through, a "New record" form generated from the
fields, and a detail page where every field is edited in place. An object can be
set to "members see only records they own". The whole feature is off per org
(`Organization.recordEngineEnabled`) until an org admin adds it in Settings →
Organization (or we run `scripts/record-engine-flag.mjs`). While it is off, every engine page and API
returns 404 and the nav link is hidden. Today's Leads screens are unchanged.

## 2. Why X instead of Y

| Decision | Rejected | Why |
|---|---|---|
| One `ObjectRecord.values` JSONB column keyed by field key, with a GIN index (`prisma/schema.prisma`, model `ObjectRecord`) | A table per object; EAV (one row per value) | A table per object needs a migration every time a customer adds a field, which is impossible across many tenants. EAV turns every list into one join per column. JSONB is one row per record and needs no migrations. Cost: range filters and sorts can't use the GIN index (see section 5). |
| Field and object keys are generated (`makeKey`, `lib/records/fieldTypes.ts`) and never editable; labels are | User-chosen keys | Values are stored under the key, so a rename would orphan data. Templates (step 4) reference keys. |
| Models named `ObjectType`/`ObjectField`/`ObjectRecord` | The spec's `Record`/`Field` | A Prisma model called `Record` would shadow TypeScript's built-in `Record<K,V>` everywhere the client is imported. |
| Link values stored as id arrays inside `values` (`shortcut:` comment in `validateValue`) | A `RecordLink` table now | Fewer moving parts for step 1. Upgrade when backlinks need their own queries at scale. |
| Raw SQL for list queries (`lib/records/query.ts`) | Prisma `findMany` | Prisma can't sort by a JSON path or cast it to numeric. Raw SQL is safe here because keys are allowlisted and every value is bound (section 3). |
| Record edits merge in SQL: `"values" = ("values" \|\| patch) - cleared` (`app/api/records/[id]/route.ts`) | Read, merge in JS, write | Two people editing different fields of one record at once both keep their change. Checked against the local database. |
| "Members see only records they own" is a per-object switch (`ObjectType.restrictToOwner`) | A full permission matrix | It mirrors today's sales rule (`leadScope`) with one boolean. The matrix stays an open question in the spec. |
| A per-org flag, flipped by a script | Shipping to every org at once | Spec section 7: orgs move one at a time and flipping back is the rollback. |
| Schema edits admin-only (`canEditSchema`, `lib/records/scope.ts`) | Team leads too | Teams arrive in step 3. |

## 3. Malicious actors

| Actor | What they try | What stops them |
|---|---|---|
| Anyone signed in to an org with the engine off | Call the APIs or open the pages | `engineUser()` (`lib/records/api.ts`) on every route and `engineEnabled()` on every page return 404. The nav flag is only cosmetic. |
| Member of org B | Read or edit org A's object, field or record by id or key | Lookups are `findFirst` with `orgId` from the session (`findObjectType`, `lib/records/scope.ts`; field and record routes). Not found returns 404, not 403. Tested in `test/recordEngine.test.ts`. |
| Member | Inject SQL through a filter, sort or search | Field keys must exist in the org's own field list before any SQL is built. Values, keys, search text and patches are bound parameters (`Prisma.sql`). Operators and sort direction are fixed fragments. Tested: `filterSql` binds `x"; DROP TABLE` as data (`lib/records/fieldTypes.test.ts`). |
| Sales rep on a "see only own" object | Read, count, search, link to, edit or delete someone else's record | `recordScope` adds `ownerId` for anyone who is not admin or operations. It applies to the list, the `total`, search, the link picker, the detail page, and the PATCH/DELETE SQL. Tested. |
| Member | Make someone else the owner of a record, or take it over | Only admin and operations may set `ownerId`, and it must be an active user in the same org. 403 otherwise. Tested. |
| Member | Write junk or oversized data | `validateValues` runs on every write. Unknown keys are rejected, values are checked per type, text is capped at 500 characters and long text at 20k. There are at most 100 options, 100 links, 200 fields per object, 20 filters and 100 rows per page. |
| Member | Learn whether a record id exists by linking to it | A link to an invisible record and a link to a missing record give the same error (`checkReferences`). |
| Member | Point a person or link field outside the org | `checkReferences` requires the same org and an active user. Link targets must be visible to the caller. |
| Member | Stored XSS | No `dangerouslySetInnerHTML`. URL values must be http or https on the server. Option colours must be `#rrggbb`. Everything else renders as React text. |
| Sales rep | Change the schema (add, delete or edit fields or objects) | `canEditSchema`: admin only, 403. Tested. |
| Admin | Lose data by accident | Deleting an object that still has records returns 409, including a record created mid-delete (`deleteMany ... records: none`). Deleting an object that other link fields target returns 409. Removing an option still in use returns 409 with a count. Deleting a field asks for a confirmation that says it is permanent. |
| Operator running the flag script | Flip production by mistake | The script refuses non-localhost hosts unless `I_MEAN_IT=yes`. It loads `.env.local` **before** importing `@prisma/client`, because the client loads `.env` (production) on import and dotenv never overwrites. This was caught by the guard during development. |

Residual (honest):
- Without "see only own", sales can **edit** other people's records (not delete them). That matches the spec today; whether to tighten it is a product decision.
- A field DELETE racing a record PATCH can write the deleted field's value back into that one record. The value is invisible (unknown key) and is dropped on the next validated write. Not a security issue.

## 4. Data structures

| Item | Shape and why |
|---|---|
| `Organization.recordEngineEnabled` | Boolean, default false. Switches the engine per org. |
| `ObjectType` | `orgId`, `key` (`@@unique([orgId, key])`), `name`, `icon`, `position`, `restrictToOwner`. |
| `ObjectField` | `objectTypeId` (cascade delete), `key` (`@@unique([objectTypeId, key])`), `label`, `type`, `config` JSONB (options with `key/label/color/isWon/isLost`, `currency`, `targetObjectTypeId`), `required`, `position`. Type and key are immutable after creation. |
| `ObjectRecord` | `orgId`, `objectTypeId` (cascade), `values` JSONB, `ownerId`, `createdById`, timestamps. Index `[orgId, objectTypeId, updatedAt]` for the default list order, and GIN `jsonb_path_ops` on `values` for equality and containment filters. |
| Value encoding | Dates are `YYYY-MM-DD` strings, so string order is date order. Status and select hold an option key. Multi-select and link hold arrays. Currency is a number, and the code lives in the field config. |
| Migration | `prisma/migrations/20261123000000_add_record_engine`: additive only (new tables plus one defaulted column). |

## 5. Where it fails

| Failure | What the user sees | How we notice |
|---|---|---|
| Object grows past roughly 100k records | Sorting and range filters slow down (JSON casts can't use the index); search is an ILIKE scan | `shortcut:` comments in `query.ts`. Upgrade: per-field expression indexes or a tsvector column. |
| Linked record deleted | The table shows the raw id instead of a title. Editing the link still works (only newly added ids are checked). | Visible in the UI. There is no cleanup job yet. |
| Table with many link cells | One `GET /api/records/:id` per unseen linked id (cached) | `shortcut:` comment in `components/records`. Upgrade: a batch endpoint. |
| A save fails | The field rolls back and the error text shows. Saves are queued per record, so an older save can't land after a newer one. | User sees it. |
| Engine flag off for an org | 404 on every engine page | Expected. |
| `file` field type | Not offered yet | `shortcut:` comment in `FIELD_TYPES`. It comes with object storage. |

**Tests:** `lib/records/fieldTypes.test.ts` (validation and SQL binding), `lib/records/client.test.ts` (UI helpers), and `test/recordEngine.test.ts` (route tenancy, owner rules, schema guards, transaction on field delete, merge SQL). Not covered by an automated test: the raw SQL against a real Postgres (smoke-tested by hand on Docker only).

## Step 2a: Board and Calendar views (`components/records/RecordViews.tsx`)

**What it does.** Every record list has Table, Board and Calendar tabs over the same search and filters. Board groups records into columns by a status or select field. A card moves by dragging it, or through the status menu on the card, which works with a keyboard and on phones. Records with no value, or a value whose option was deleted, sit in a "No …" column so they never vanish. Calendar shows a month grid by a date field. Each tab is disabled until the object has a field of the right type.

| Decision | Rejected | Why |
|---|---|---|
| Both tabs call the existing list API (`queryRecords`) with extra parameters | A new board or calendar endpoint | `recordScope`, the field allowlist and bound parameters already apply, so owner-only objects need no new code. Calendar adds two hidden `gt`/`lt` filters on the date field for the visible weeks. |
| A move is the existing `PATCH /api/records/[id]` with one value | A dedicated move route | Same validation (an unknown option returns 400), same SQL merge, same owner check. The UI updates first and reloads when the server rejects the change. |
| Native HTML drag plus a menu on each card | @dnd-kit, as on the Leads board | Less code. Touch and keyboard users get the menu instead of drag. |

**Malicious actors.** Nothing new. A crafted drop or menu value is just a PATCH, which `validateValues` and `recordScope` already guard (section 3).

**Where it fails.** `shortcut:` Board and Calendar load at most 100 records, the API's page cap (`VIEW_LIMIT`, `RecordsTable.tsx`). Above that the page says "Showing 100 of N" and asks for a filter. Column counts are counts of the loaded records only. The two calendar range filters count toward the 20-filter limit. Today is worked out in India time.

## Step 2b: saved views, stage editing, sidebar, link filters, linked records

**What it does.**
- **Saved views** (`app/api/views/route.ts`, `SavedViewsMenu`): every record list can save its tab, search, sort, filters and grouping field. Views are private by default. An admin can tick "Share with everyone" to show a view to the whole org.
- **Stage editing on the board** (`StageDialog`, `components/records/RecordViews.tsx`): admins can add, rename, recolour and reorder stages from the column menu. Deleting a stage asks where its records go.
- **Sidebar:** each record type now appears as its own item.
- **Link filters:** a link field can be filtered with "is" plus a record picker, for example accounts whose Bank is HDFC.
- **Linked records:** a record's page lists the records of other types that link to it, for example a bank's merchant accounts.

| Decision | Rejected | Why |
|---|---|---|
| Record views reuse `SavedView`, with `viewType = "record:<ObjectType.id>"` and a new `shared` column | A separate view table | Same create, list and delete rules. One additive column (`prisma/migrations/20261204000000_saved_view_shared`). |
| Deleting a stage is the existing field `PATCH` plus `reassign`. The records move and the option list changes in one `$transaction` | Making the admin move records by hand first | That was the old 409, which still applies when `reassign` is absent. |
| Linked records are found by querying `values -> key @> [id]` per link field that targets this object (`linkedFrom`, the record detail page) | A `RecordLink` table | The GIN index already covers containment. The table stays the upgrade path from step 1. |
| The sidebar fetches `/api/objects` once per mount | Putting objects in the session | No extra query on every request. A renamed object shows after the next reload. |

**Malicious actors.**

| Actor | Tries | What stops them |
|---|---|---|
| Member | Shares a view with the whole org | `shared: true` returns 403 unless the user is admin (`POST /api/views`). Tested. |
| Member of org B | Files a view under org A's object, or lists its views | `resolveViewType` requires the object id to be in the caller's org. Listing is scoped to `orgId`, and to the caller's own views plus shared ones. Tested. |
| Member | Deletes someone else's view | `DELETE` requires `orgId` and either `userId = me` or, for admins only, `shared = true`. Tested. |
| Member | Stores a huge view | Capped at 10,000 characters of JSON and a 60-character name. |
| Sales rep | Edits stages | The fields API checks `canEditSchema` (admin), and the UI shows stage menus only to admins. |
| Admin | Moves records to a stage being deleted, or to a made-up one | `reassign` must be one of the remaining options, or null on a non-required field. Tested. |
| Rep on a "see only own" object | Sees others' records through the linked-records list | Each linking object's own `recordScope` applies (`linkedFrom`). |

**Where it fails.**
- `shortcut:` The linked-records list shows the newest 50 per link field (`BACKLINK_LIMIT`).
- A saved view whose fields were deleted later opens with those filters dropped (`applyView`).
- `reassign` and record edits are not serialised. If a record is saved with the deleted stage in the instant the delete commits, it keeps that value, exactly as with the old 409 path. The board shows such a record under "No …", where it can be moved again.

## Step 2c: dashboard widgets (`components/records/Dashboard.tsx`)

**What it does.** The Records page opens with the org's dashboard. Admins add, edit, reorder and remove widgets. Everyone sees the dashboard, but each person's numbers cover only the records they can see.

The four widget types:
- **Number:** a count, sum or average.
- **Bar:** grouped by a status, select, person or checkbox field.
- **Funnel:** stages in their own order, with each stage's percentage of the first.
- **Progress:** one bar split by each stage's share.

| Decision | Rejected | Why |
|---|---|---|
| One `Dashboard` row per org, with `widgets` as a validated JSON list (`lib/records/dashboard.ts`). Add, edit, reorder and remove are each a `PUT` of the whole list | A `Widget` table | Reordering becomes one write, and the list is small (at most 24). `shortcut:` there are no private dashboards yet. Adding `userId` is the upgrade. |
| Numbers come from `aggregateRecords` (`lib/records/query.ts`), which uses the same `buildWhere` as lists | A separate stats query | The tenant scope, owner scope, field allowlist and bound values are one code path, so a chart can't count more than its list shows. |
| Bars are built from the field's own options first (`buckets`); values with no option go to a "No …" bucket | Bars from whatever the query returns | A stage with no records still shows at 0, and a new stage can't be dropped silently. |
| Charts are plain CSS bars in theme colours or option colours | Recharts | It's a few divs, they follow the theme, and they render on the server's first paint. |

**Malicious actors.**

| Actor | Tries | What stops them |
|---|---|---|
| Member | Edits the dashboard | `PUT /api/dashboard` checks `canEditSchema`. Tested. |
| Admin of org A | Points a widget at org B's object or fields | Widgets are validated against `objectType.findMany({ orgId: session org })`. Object ids and field keys outside it are rejected (400). Tested. |
| Member | Reads totals beyond their scope by calling the aggregate API directly | `aggregateRecords` uses `recordScope`. A restricted sales rep's query binds `ownerId`, and another org's object returns 404. Tested. |
| Member | Injects SQL through group, measure or filter keys | Keys must be fields of the object, of allowed types. Values are bound. Tested with a `DROP` key. |
| Admin | Stores junk in widget JSON | `validateWidgets` rebuilds each widget from known keys only and caps titles, filters and count. |

**Where it fails.**
- A widget whose record type or field was deleted later shows "was deleted" instead of failing.
- Widget filters are stored and applied, but the editor doesn't offer them yet.
- Each card makes one request. That's fine at 24 widgets.

## Step 2½a: admin adds the Records section (`app/api/settings/records/route.ts`)

**What it does.** Settings → Organization has a Records card. An admin clicks "Add Records section" and the
Records nav, pages and APIs appear for everyone in their org; "Remove Records section" hides them again. It is
an add-on next to leads (spec decision 2026-12-04): leads, pipeline and onboarding are never touched.

**Why X instead of Y.**
- Self-serve switch instead of only our script: most customers are existing CRM orgs who opt in themselves.
  The script stays for us.
- Removing hides, never deletes: records, objects, views and the dashboard stay in the database, so an admin
  who switches it off by mistake loses nothing. Deleting data is a separate, deliberate action (delete an object).
- A confirm dialog on remove only: adding is harmless; removing hides work from every member.

**Malicious actors.**
- Sales rep or operations user: `isAdmin` check → 403 before any write (`route.ts:15`). Tested.
- Admin of org A trying to switch org B: the org comes from the session (`where: { id: user.orgId }`); an
  `orgId` in the body is ignored. Tested (`test/tenantIsolation.test.ts`, "switches only the caller's own org").
- Anonymous: `requireApiUser` → 401.
- Junk input: anything but a JSON boolean → 400.

**Data structures.** No schema change: the existing `Organization.recordEngineEnabled` boolean. Each change
writes an `AuditLog` row (`records_enabled` / `records_disabled`) with the acting admin.

**Where it fails.**
- An admin removes Records while a member has a record page open: that member's next request gets 404. Accepted.
- The audit write runs after the update without a transaction; if it fails the switch still applied and the
  admin sees an error. Accepted: the flag is harmless to flip back.

## Step 2½b: "Lead" field type — link a record to an existing lead

**What it does.** An admin adds a field of type **Lead** to any record type (e.g. Merchant accounts → "Merchant
lead"). Members pick a lead by searching company, person or email; the cell links to `/leads/<id>`. The table can
filter "Lead is …", and the lead's own page lists every record that points at it ("Accounts · via Merchant lead").
Leads themselves are never written.

**Why X instead of Y.**
- A new field type instead of a link field targeting leads: link fields point at record types and are stored as
  id arrays with backlinks, filters and titles built around `ObjectRecord`. Leads live in their own table with
  their own scope (`leadScope`), so a separate type keeps both paths simple and each check honest.
- One lead per field, not many: "this account belongs to this merchant" is the case asked for. Add a list later
  if needed.
- Picker reuses `GET /api/leads/search` (the TopBar's search), so it already applies `leadScope` and rate limits.

**Malicious actors.**
- Rep linking another rep's lead, or anyone linking another org's lead (to probe ids or show a foreign lead's
  name): `checkReferences` counts the lead with `leadScope(user)` (`lib/records/scope.ts`) → 400 "lead not found".
  Tested in `test/recordEngine.test.ts` ("links a lead only when the caller can see it").
- Reading a lead's name through a record: titles load via `GET /api/leads/:id`, which applies `leadScope`; a lead
  the viewer can't see shows "Lead not available".
- Lead page backlinks: each record type's `recordScope` applies, so a rep never sees records they couldn't open.

**Data structures.** No schema change. The value is the lead id as a JSON string in `ObjectRecord.values`
(validated by `validateValue` case `lead`). Backlinks on the lead page use the JSON path filter
`values -> key = leadId` over the org's `type = 'lead'` fields, capped at 50 per field.

**Where it fails.**
- A linked lead is later deleted or reassigned: the record keeps the id and shows "Lead not available"; editing
  other fields still works (only a *changed* lead value is re-checked, `app/api/records/[id]/route.ts`).
- Each cell fetches the whole lead for its name (`shortcut:` in `components/records/fields.tsx`); fine for a page
  of records, add a slim endpoint if tables get slow.
- Lead page backlinks are not indexed by lead id (JSONB scan within the org's records of that type); fine at
  current volumes, same `shortcut:` as links.

## Step 2½c: CSV / Excel import into a record type (`app/api/objects/[id]/import/route.ts`)

**What it does.** "Import" on any record type's page takes a .csv or .xlsx, auto-matches columns to fields by
label, lets the user fix the matching, and creates up to 2,000 records. Rows that can't be placed are skipped
and listed with the reason ("Row 4: Status: "Suspended" is not one of the options"). Imported records are owned
by the importer.

**Why X instead of Y.**
- Parse in the browser (SheetJS, as lead import does) and send only mapped cells: the raw file never reaches the
  server, and the server sees the same JSON shape as any other write.
- Translate on the server (`lib/records/import.ts`), not the browser: name → user id and company → lead id must
  come from scoped queries, never from the client.
- Skip bad rows instead of failing the whole file: matches lead import, and the user fixes a few rows by hand.
- Ambiguous lead name (two leads called "Acme") is an error, not a guess.
- Link-to-record fields are not importable yet (`shortcut:` in `lib/records/import.ts`).

**Malicious actors.**
- Another org's object id: `findObjectType` scopes by org → 404, nothing written. Tested.
- Forging ids: person and lead values are only ever ids from the lookups built with `{ orgId: user.orgId,
  isActive }` and `leadScope(user)`; a rep can't attach records to leads they can't see. Tested (lead lookup where).
- Forged orgId/ownerId in rows: unknown keys are dropped; `orgId` comes from the object, `ownerId` from the
  session. Tested.
- Huge payloads: 2,000 rows max (400 above that); each value goes through `validateValues` (length caps).

**Data structures.** No schema change. One `createMany` per import. Lookups are in-memory maps built once per
request.

**Where it fails.**
- Not all-or-nothing: if the database fails mid-`createMany`, nothing is created (single statement), but a
  user who re-runs a file after a partial success of *their own* edits can create duplicates; there is no
  de-duplication by MID. Accepted for now.
- Lead lookup loads every lead the importer can see (`shortcut:`); fine to tens of thousands.
- Dates must be ISO or day-first (DD/MM/YYYY); US month-first dates are read as day-first.

## Step 2½d: Jira-style task board (tickets, assignee, one-click Tasks)

**What it does.** Settings → Objects → "Create task board" adds a **Tasks** record type: Title, Status
(To do → In progress → In review → Done), Priority (Highest…Low), Due date, Lead, Description, with "members see
only their own" on. Every record gets a ticket number, shown as a key from the type's name (TASK-12, MA-3). Board
cards show key, title, priority, due date (red "Overdue" when past and not Done) and the assignee's initials.
Admins and operations assign a ticket from the card or the ticket page; reps see the tickets assigned to them.
The filter bar has **Assignee** (a person, or "Me"), so one shared "My tasks" view works for everyone.

**Why X instead of Y.**
- Assignee = the record's owner, not a Person field: owner already drives visibility (`recordScope`) and who may
  change it (`isPrivileged` in the records PATCH), so "admin assigns → rep sees it" needs no new rule.
- Number stored per record, prefix computed from the name: renaming the type renames the keys without a
  migration; the number never changes.
- Numbers reserved with one atomic `UPDATE … recordCounter + n` (`reserveNumbers`, `lib/records/scope.ts`): no
  race between concurrent creates; a failed create leaves a gap (as Jira does). A unique index
  `(objectTypeId, number)` backs it.
- Template in code (`lib/records/templates.ts`) created with one nested write: fields can't be half-created.
  Each template field's config is checked by `validateConfig` in a test.

**Malicious actors.**
- Rep reassigning tickets: records PATCH refuses `ownerId` from non-admin/operations (403, existing test). The UI
  only shows the picker to them, but the API is the guard.
- Assigning to another org's user: PATCH counts the user with `orgId: user.orgId, isActive` → 400.
- Assignee filter injection: value must be "me" or match `^[A-Za-z0-9_-]{1,64}$` and is a bound parameter;
  "me" binds the session user. Tested (`lib/records/fieldTypes.test.ts`).
- Template ids: only own keys of `TEMPLATES` (`Object.hasOwn`), so `__proto__`/`toString` → 400. Admin only;
  org from the session, a body `orgId` is ignored. Tested (`test/recordEngine.test.ts`).

**Data structures.** Migration `20261204020000_record_numbers` (additive): `ObjectType.recordCounter INT
DEFAULT 0`, `ObjectRecord.number INT NULL`, unique index `(objectTypeId, number)`. It numbers existing records
in creation order and sets each counter to its max.

**Where it fails.**
- Board still loads up to 100 records (`VIEW_LIMIT` shortcut); a team with more open tickets needs filters.
- Card priority is "the type's first select field" and due date "its first date field": a type with several
  picks the first. Fine for the template.
- No comments/history on a ticket, no swimlanes, no manual card order yet (spec step 6 and later).
- Unassigned tickets can be assigned but not un-assigned (owner can't be set back to empty). Accepted.
