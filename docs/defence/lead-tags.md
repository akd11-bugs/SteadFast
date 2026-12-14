# Lead tags (dropdowns) and the deal-details edit button

## What it does
- **Tags row.** Every lead shows a row of **tags** on its profile and on its pipeline card. Each tag is a dropdown chip:
  - **Stage** (profile only, because on the board the column already is the stage).
  - **Quality.**
  - Every tag an admin adds, for example *Organisation: Razorpay / Cashfree / PayU* or *Partner type: Reseller / ISO*.
- **Changing a tag.** Click a chip to pick another value, or "Remove tag" for admin-added ones. "+ Add tag" sets a tag the lead doesn't have yet. Each change saves at once.
- **Stage keeps its dialog.** Stage still opens the stage-change dialog, because a stage change needs a remark.
- **Managing tags.** Admins add, rename and delete tags and their options in **Settings → Pipeline → Tags**. Admin tags are filterable in the Leads table like any custom field.
- **Edit button.** The rest of the deal details are read-only text until **Edit**. Edits collect in a draft, **Save** sends one PATCH with only the changed fields, and **Cancel** throws them away. Stage, Quality and tag dropdowns are not in that form, because they live in the tags row.

## Why X instead of Y
- **Tags are select-type custom fields (`LeadFieldDefinition`) instead of a new table.** Storage, validation (`lib/leadCustomFields.ts` rejects a value that isn't an option), Leads-table columns and filters all existed already. No migration is needed.
- **Free-text tags were built first, then removed.** The user wanted labels that work like stage and quality: one value from a fixed list per label. Free tags allow any word and several at once, which is the wrong model. They were never on `main`.
- **Dropdowns are left out of the Edit draft.** If a tag changed in the row while the form was open, saving the draft would otherwise write the old value back.
- **Immediate save for tags.** A chip is a picker, not a text box, and it must work from a Kanban card.

## Malicious actors
- **Setting a value that isn't an option, or a tag of another org.** `mergeCustomFields` loads definitions with the lead's `orgId`, drops unknown keys and rejects values outside the options list.
- **Editing a lead they can't see.** The lead PATCH resolves it with `leadScope(user)`, so the result is a 404.
- **Non-admin creating, renaming or deleting a tag.** The `lead-field-definitions` routes return 403 for non-admins.
- **Another org's tag id.** The lookup uses `orgId: user.orgId` and returns 404 (tested in `test/tenantIsolation.test.ts`).
- **Saving a dropdown with no options, or a non-list.** Rejected with 400 (same test).

## Data structures
- **`LeadFieldDefinition`:** each admin tag is a row with `type = 'select'` and `options` holding a JSON string array, trimmed and de-duplicated on save.
- **The value** lives in `Lead.customFieldsJson` under the definition's `key`. Clearing a tag deletes the key.
- **Quality** is `Lead.quality` (low / medium / high). **Stage** is `Lead.stage` plus its sub-status.

## Where it fails
- **Removed options.** Taking an option out of a tag leaves leads that already hold it. The old value still shows on the chip until someone changes it.
- **Deleted tags.** Deleting a tag hides it everywhere. The stored values stay in `customFieldsJson`, unused.
- **Lost write.** Two people changing the same tag at once: the last write wins.
- **Quality labels are fixed** as Low / Medium / High. Renaming them to Hot / Warm / Cold would be a small follow-up.
- **Loading.** Admin tags load in the browser, so a card shows them a moment after the board renders.
