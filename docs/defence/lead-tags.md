# Lead tags and the deal-details edit button

## What it does
- **Edit button.** A lead's deal details (email, phone, POC, website, industry, business type, source, type, quality, effort, volume, close date, pain points, what they want, notes, custom fields) are read-only text until someone clicks **Edit**. Edits collect in a draft, and **Save** sends one PATCH holding only the changed fields. **Cancel** throws the draft away.
- **Tags.** Anyone in the org can add or remove tags on a lead, from the lead profile or a pipeline card. Typing a new name creates the tag (for example Partner, Reseller, or the organisation a deal came through). Admins rename, recolour or delete tags in Settings → Pipeline. The Leads table has a Tags column, and its filter matches leads carrying *any* of the picked tags.

## Why X instead of Y
- **One Save instead of save-on-blur.** Save-on-blur meant a stray click changed a deal, and there was no undo. A draft gives Cancel and a single request. Stage stays outside the draft, because a stage change needs a remark and has side effects (`StageChangeDialog`).
- **A Tag table and a join table instead of a text array on Lead.** Renaming or deleting a tag must reach every lead at once, and a join row cascades away on delete.
- **Prisma implicit many-to-many (`_LeadToTag`).** Nothing extra is stored per link, so an explicit join model would only add code.
- **Anyone creates; admins edit.** Tagging has to be quick from a card. Admin-only rename and delete keep one person from renaming a tag under everyone else. Same-name-any-case returns the existing tag, which limits sprawl.
- **Tags save immediately, not through the Edit draft.** A tag chip is a picker, not a text box. Saving at once matches how the Kanban card works.

## Malicious actors
- **Sales rep attaching another org's tag to their lead.** `app/api/leads/[id]/route.ts` counts the ids with `orgId: existing.orgId` and rejects the request if any id is missing (test: "only attaches tags from the lead's own org").
- **Rep tagging a lead they can't see.** The lead is found with `leadScope(user)` first, so the result is a 404.
- **Admin of org B renaming or deleting org A's tag.** `app/api/tags/[id]/route.ts` looks the tag up with `orgId: user.orgId` and returns 404 otherwise. A non-admin gets 403.
- **Creating tags in another org.** `POST /api/tags` ignores any `orgId` in the body and uses the session org (tested).
- **Flooding.** There are at most 200 tags per org, at most 30 tags per lead, and names are at most 40 characters (`lib/tags.ts`).
- **Script in a tag name.** React escapes it. The colour must match `#rrggbb`, so the inline style can't carry CSS.

## Data structures
- **`Tag`:**
  - `id`, `orgId`, `name`, `color`, `createdAt`.
  - Unique on `(orgId, name)`, so a double-click on Create can't make two.
- **`_LeadToTag`:**
  - `A` is the Lead id and `B` is the Tag id.
  - Primary key `(A, B)`, with an index on `B`.
  - Both foreign keys `ON DELETE CASCADE`. Deleting a lead or a tag removes only the links.
  - Migration: `prisma/migrations/20261214010000_lead_tags`.
- **Lead responses** carry `tags: [{ id, name, color }]`, sorted by name: the lead GET and PATCH routes, `/pipeline`, `/leads` and `/leads/[id]`.

## Where it fails
- **`shortcut:` tags belong to one org.** A multi-org admin can only use their own org's tags, so a child org's lead returns "Unknown tag". Upgrade if multi-org admins ask.
- **Lost write between two people.** Tag saves replace the whole list. If two people change one lead's tags at the same moment, the last write wins. The UI rolls back and shows the error only when the request itself fails.
- **Tags aren't everywhere.** They aren't in CSV import or export, the sheet sync, the rep form, or the MCP tools.
- **Kanban search** doesn't search tag names yet.
