# Multiple pipelines

## What it does
- **Several boards.** An org can keep several lead boards, for example "Sales pipeline", "Partners / ISOs" and "Enterprise". The Pipeline page shows one tab per pipeline.
- **Admin controls.** Admins add a pipeline, rename the open one, or delete it once it holds no leads.
- **One pipeline per lead.** A lead is moved by:
  - the ⇄ menu on its card ("Move to pipeline");
  - the Pipeline field in the lead's Edit mode;
  - picking a pipeline when it is created. The new-lead form defaults to the board you are on.
- **Leads table.** It gets a Pipeline column and filter.
- **Shared stages.** All pipelines use the org's stages, so stage settings, stage changes, onboarding and reports work unchanged.

## Why X instead of Y
- **Shared stages instead of stages per pipeline.** Stage keys are wired into stage changes, pending and onboarding, reports, the daily email, sheet sync, the rep form and the MCP tools. Separate stage sets would mean changing all of them. Shared stages already split the deals and keep each board smaller. Per-pipeline stages can come later if orgs need different processes.
- **A nullable `Lead.pipelineId` that means "the default pipeline".** Every existing create path (intake form, import, sheet sync, rep form, agent API, MCP) keeps working untouched. Existing leads need no backfill.
- **A fixed default id (`pl_default_<orgId>`) created on first use.** An upsert on a known id can't make two defaults when two requests race. New orgs need no setup step.
- **Delete only when empty, never the default.** No lead is ever moved without someone choosing where it goes. The foreign key is still `ON DELETE SET NULL` as a backstop, so a lead can never point at a missing pipeline.
- **Admin-only create, rename and delete.** Pipelines shape everyone's board. Moving a lead is allowed for anyone who can edit that lead.

## Malicious actors
- **Admin of org B renaming or deleting org A's pipeline.** Both routes in `app/api/pipelines/[id]/route.ts` filter on `orgId: user.orgId` and return 404 otherwise (tested).
- **Non-admin creating, renaming or deleting.** They get 403 (tested for create).
- **Moving a lead into another org's pipeline.** `resolvePipelineId` (`lib/pipelines.ts`) looks the id up with the lead's own `orgId`. An unknown id gets 400, and the lead is not updated (tested). The same check runs on create (`app/api/leads/route.ts`).
- **Opening `/pipeline?p=<other org's id>`.** The id is matched against the caller's own pipeline list, so it falls back to the default board. Leads are still filtered by `leadScope`.
- **Flooding.** There are at most 20 pipelines per org, and names are at most 60 characters.

## Data structures
- **`Pipeline`:** `id`, `orgId`, `name`, `createdAt`, with an index on `orgId`.
- **`Lead.pipelineId`:** nullable foreign key, `ON DELETE SET NULL`, with an index on `(orgId, pipelineId)` for the board query. Migration: `prisma/migrations/20261214020000_pipelines`.
- **Board query:** `leadScope(user)` plus `pipelineWhere(orgId, id)`. For the default pipeline the term is `pipelineId IS NULL OR = default`.

## Where it fails
- **Stages are shared.** A pipeline can't have its own stages yet. That is the next step if orgs run different processes.
- **Dashboard, reports and the daily email** count every pipeline together. There is no per-pipeline report yet.
- **Multi-org admins.** Pipelines belong to the caller's org. A multi-org admin sees a child org's leads on their default board but can't move them into their own pipelines ("Unknown pipeline").
- **Lost write.** Two people moving the same lead at once: the last write wins.
- **Inputs that ignore pipelines.** CSV import, sheet sync, intake forms, the rep form and the agent/MCP API always create leads in the default pipeline.
