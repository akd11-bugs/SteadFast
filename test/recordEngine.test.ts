import { describe, expect, it, beforeEach, vi } from 'vitest'
import { calls, results, resetHarness, session, asUser, params, prismaStub } from './routeHarness'

// vi.mock is hoisted, so these must sit at this file's top level.
vi.mock('@/lib/db', () => ({ prisma: prismaStub }))
vi.mock('@/lib/session', async () => {
  const { NextResponse } = await import('next/server')
  const { session } = await import('./routeHarness')
  const isAdmin = (u: { role?: string }) => u?.role === 'admin'
  const isOperations = (u: { role?: string }) => u?.role === 'operations'
  return {
    isAdmin,
    isOperations,
    // Mirrors lib/session.ts exactly.
    leadScope: (u: { role?: string; id: string; visibleOrgIds: string[] }) =>
      isAdmin(u) || isOperations(u) ? { orgId: { in: u.visibleOrgIds } } : { orgId: { in: u.visibleOrgIds }, ownerId: u.id },
    requireApiUser: async () => session.user ?? NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  }
})
vi.mock('@/lib/http', () => ({
  readJsonBody: async (req: Request) => {
    try {
      return await req.json()
    } catch {
      const { NextResponse } = await import('next/server')
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
    }
  },
}))

// Record-engine routes, run against an in-memory table per model whose
// findFirst/findMany/count/deleteMany honour the WHERE clause the route sent
// (equality, { in }, OR, and the `records: { none }` guard). A route that
// drops orgId or ownerId from its WHERE therefore sees the other row and
// fails these tests.

const objectsRoute = await import('@/app/api/objects/route')
const objectIdRoute = await import('@/app/api/objects/[id]/route')
const fieldsRoute = await import('@/app/api/objects/[id]/fields/route')
const fieldIdRoute = await import('@/app/api/fields/[id]/route')
const recordsRoute = await import('@/app/api/objects/[id]/records/route')
const recordIdRoute = await import('@/app/api/records/[id]/route')
const aggregateRoute = await import('@/app/api/objects/[id]/aggregate/route')
const importRoute = await import('@/app/api/objects/[id]/import/route')

type Row = { [k: string]: unknown }
const db: { [model: string]: Row[] } = {}

function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, cond]) => {
    if (k === 'OR') return (cond as Row[]).some((w) => matches(row, w))
    if (k === 'records') return !db.objectRecord.some((r) => r.objectTypeId === row.id)
    // JSON path filter: { path: ['a'], equals: x }
    if (cond && typeof cond === 'object' && 'path' in cond) {
      const { path, equals } = cond as { path: string[]; equals: unknown }
      return path.reduce<unknown>((v, p) => (v as Row | undefined)?.[p], row[k]) === equals
    }
    if (cond && typeof cond === 'object' && 'in' in cond) return (cond as { in: unknown[] }).in.includes(row[k])
    if (cond && typeof cond === 'object' && 'not' in cond) return row[k] !== (cond as { not: unknown }).not
    return row[k] === cond
  })
}

function fake(model: string) {
  const m = prismaStub[model as 'objectType'] as unknown as { [op: string]: (a?: Row) => Promise<unknown> }
  const rec = (op: string, args: Row) => calls.push({ model, op, args })
  m.findFirst = async (args: Row = {}) => {
    rec('findFirst', args)
    const row = db[model].find((r) => matches(r, args.where as Row))
    if (!row) return null
    // `select: { objectType }` on a record — return its parent.
    if ((args.select as Row | undefined)?.objectType) return { objectType: db.objectType.find((o) => o.id === row.objectTypeId) }
    return row
  }
  m.findMany = async (args: Row = {}) => (rec('findMany', args), db[model].filter((r) => matches(r, args.where as Row)))
  m.count = async (args: Row = {}) => (rec('count', args), db[model].filter((r) => matches(r, args.where as Row)).length)
  m.deleteMany = async (args: Row = {}) => {
    rec('deleteMany', args)
    const before = db[model].length
    db[model] = db[model].filter((r) => !matches(r, args.where as Row))
    return { count: before - db[model].length }
  }
}

const ADMIN = { id: 'u-admin', role: 'admin' }
const OBJ_A = { id: 'obj-a', orgId: 'org-a', key: 'deals_ab12', name: 'Deals', icon: null, position: 0, restrictToOwner: true }
const OBJ_B = { id: 'obj-b', orgId: 'org-b', key: 'deals_cd34', name: 'Deals', icon: null, position: 0, restrictToOwner: false }
const FIELD_A = { id: 'f-a', orgId: 'org-a', objectTypeId: 'obj-a', key: 'title_x1y2', label: 'Title', type: 'text', config: {}, required: false, position: 0 }
const FIELD_B = { ...FIELD_A, id: 'f-b', orgId: 'org-b', objectTypeId: 'obj-b' }
// Self-link on obj-a and a person field, for reference checks.
const LINK_A = { ...FIELD_A, id: 'f-link', key: 'rel_k', label: 'Related', type: 'link', config: { targetObjectTypeId: 'obj-a' }, position: 1 }
const PERSON_A = { ...FIELD_A, id: 'f-person', key: 'rep_k', label: 'Rep', type: 'person', position: 2 }
const LEAD_A = { ...FIELD_A, id: 'f-lead', key: 'lead_k', label: 'Lead', type: 'lead', position: 3 }
const rec = (id: string, orgId: string, objectTypeId: string, ownerId: string) => ({
  id, orgId, objectTypeId, ownerId, values: { title_x1y2: 'x' }, createdById: ownerId, createdAt: new Date(), updatedAt: new Date(),
})

function jsonReq(body: unknown, method = 'POST') {
  return new Request('http://test/api/x', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
const get = (url = 'http://test/api/x') => new Request(url)

beforeEach(() => {
  resetHarness()
  db.objectType = [{ ...OBJ_A }, { ...OBJ_B }]
  db.objectField = [{ ...FIELD_A }]
  db.user = [
    { id: 'u-sales', orgId: 'org-a', isActive: true },
    { id: 'u-other', orgId: 'org-a', isActive: true },
    { id: 'u-b', orgId: 'org-b', isActive: true },
  ]
  db.objectRecord = [rec('r-mine', 'org-a', 'obj-a', 'u-sales'), rec('r-other', 'org-a', 'obj-a', 'u-other'), rec('r-b', 'org-b', 'obj-b', 'u-b')]
  db.lead = [
    { id: 'l-mine', orgId: 'org-a', ownerId: 'u-sales' },
    { id: 'l-other', orgId: 'org-a', ownerId: 'u-other' },
    { id: 'l-b', orgId: 'org-b', ownerId: 'u-b' },
  ]
  for (const m of ['objectType', 'objectField', 'objectRecord', 'user', 'lead']) fake(m)
  results.set('organization.findFirst', { recordEngineEnabled: true })
  session.user = asUser()
})

describe('engine flag', () => {
  it('returns 404 on every route when the org has the engine off', async () => {
    results.set('organization.findFirst', { recordEngineEnabled: false })
    session.user = asUser(ADMIN)
    expect((await objectsRoute.GET()).status).toBe(404)
    expect((await objectsRoute.POST(jsonReq({ name: 'X' }))).status).toBe(404)
    expect((await recordIdRoute.GET(get(), params('r-mine'))).status).toBe(404)
    expect(calls.some((c) => c.op === 'create')).toBe(false)
  })
})

describe('tenant boundary', () => {
  it("returns 404 for another org's object, by id or key", async () => {
    session.user = asUser(ADMIN)
    expect((await fieldsRoute.GET(get(), params('obj-b'))).status).toBe(404)
    expect((await recordsRoute.POST(jsonReq({ values: {} }), params('deals_cd34'))).status).toBe(404)
    expect((await objectIdRoute.DELETE(get(), params('obj-b'))).status).toBe(404)
    expect(db.objectType).toHaveLength(2)
  })

  it("returns 404 for another org's record on read, edit and delete", async () => {
    session.user = asUser(ADMIN)
    expect((await recordIdRoute.GET(get(), params('r-b'))).status).toBe(404)
    expect((await recordIdRoute.PATCH(jsonReq({ values: {} }, 'PATCH'), params('r-b'))).status).toBe(404)
    expect((await recordIdRoute.DELETE(get(), params('r-b'))).status).toBe(404)
    expect(db.objectRecord.some((r) => r.id === 'r-b')).toBe(true)
  })

  it("returns 404 when editing or deleting another org's field", async () => {
    session.user = asUser(ADMIN)
    db.objectField.push({ ...FIELD_B })
    expect((await fieldIdRoute.PATCH(jsonReq({ label: 'Hacked' }, 'PATCH'), params('f-b'))).status).toBe(404)
    expect((await fieldIdRoute.DELETE(get(), params('f-b'))).status).toBe(404)
    expect(db.objectField.find((f) => f.id === 'f-b')?.label).toBe('Title')
    expect(calls.some((c) => c.op === '$executeRaw' || c.op === 'update')).toBe(false)
  })

  it('rejects a link field whose target object is in another org', async () => {
    session.user = asUser(ADMIN)
    const res = await fieldsRoute.POST(jsonReq({ label: 'Co', type: 'link', config: { targetObjectTypeId: 'obj-b' } }), params('obj-a'))
    expect(res.status).toBe(400)
  })
})

describe('schema edits', () => {
  it('forbids sales from creating fields', async () => {
    const res = await fieldsRoute.POST(jsonReq({ label: 'Amount', type: 'number' }), params('obj-a'))
    expect(res.status).toBe(403)
    expect(calls.some((c) => c.op === 'create')).toBe(false)
  })

  it('refuses to delete an object that still has records', async () => {
    session.user = asUser(ADMIN)
    const res = await objectIdRoute.DELETE(get(), params('obj-a'))
    expect(res.status).toBe(409)
    expect(db.objectType.some((o) => o.id === 'obj-a')).toBe(true)
  })

  it('refuses to delete an object that a link field in another object targets', async () => {
    session.user = asUser(ADMIN)
    db.objectType.push({ ...OBJ_A, id: 'obj-c', key: 'co_k', name: 'Companies', restrictToOwner: false })
    db.objectField.push({ ...LINK_A, config: { targetObjectTypeId: 'obj-c' } })
    const res = await objectIdRoute.DELETE(get(), params('obj-c'))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('link to Companies')
    expect(db.objectType.some((o) => o.id === 'obj-c')).toBe(true)
  })

  it('lets an object with only a link to itself be deleted', async () => {
    session.user = asUser(ADMIN)
    db.objectType.push({ ...OBJ_A, id: 'obj-c', key: 'co_k', name: 'Companies', restrictToOwner: false })
    db.objectField.push({ ...LINK_A, objectTypeId: 'obj-c', config: { targetObjectTypeId: 'obj-c' } })
    const res = await objectIdRoute.DELETE(get(), params('obj-c'))
    expect(res.status).toBe(200)
  })

  it('deletes a field and strips its key from records in one transaction', async () => {
    session.user = asUser(ADMIN)
    const tx = vi.spyOn(prismaStub, '$transaction')
    const res = await fieldIdRoute.DELETE(get(), params('f-a'))
    expect(res.status).toBe(200)
    expect(tx).toHaveBeenCalledTimes(1)
    expect(tx.mock.calls[0][0]).toHaveLength(2)
    const strip = calls.find((c) => c.op === '$executeRaw')!
    expect(strip.args.sql).toContain('"values" = "values" -')
    expect(strip.args.values).toEqual(['title_x1y2', 'org-a', 'obj-a', 'title_x1y2'])
  })

  it('409s when a config edit removes an option records still use', async () => {
    session.user = asUser(ADMIN)
    db.objectField.push({ ...FIELD_A, id: 'f-s', key: 'stage_k', type: 'status', config: { options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] } })
    results.set('$raw.$queryRaw', [{ n: BigInt(3) }])
    const res = await fieldIdRoute.PATCH(jsonReq({ config: { options: [{ key: 'a', label: 'A' }] } }, 'PATCH'), params('f-s'))
    expect(res.status).toBe(409)
    expect((await res.json()).count).toBe(3)
    expect(calls.find((c) => c.op === '$queryRaw')!.args.values).toContainEqual(['b'])
  })

  it('moves records off a removed stage and drops it in one transaction', async () => {
    session.user = asUser(ADMIN)
    db.objectField.push({ ...FIELD_A, id: 'f-s', key: 'stage_k', type: 'status', config: { options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] } })
    const tx = vi.spyOn(prismaStub, '$transaction')
    const res = await fieldIdRoute.PATCH(jsonReq({ config: { options: [{ key: 'a', label: 'A' }] }, reassign: 'a' }, 'PATCH'), params('f-s'))
    expect(res.status).toBe(200)
    expect(tx).toHaveBeenCalledTimes(1)
    const move = calls.find((c) => c.op === '$executeRaw')!
    expect(move.args.sql).toContain('jsonb_build_object')
    expect(move.args.values).toEqual(['stage_k', 'a', 'org-a', 'obj-a', 'stage_k', ['b']])
    expect(calls.some((c) => c.op === '$queryRaw')).toBe(false) // no 409 count when reassigning
  })

  it('rejects reassigning to a removed or unknown option', async () => {
    session.user = asUser(ADMIN)
    db.objectField.push({ ...FIELD_A, id: 'f-s', key: 'stage_k', type: 'status', config: { options: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] } })
    const res = await fieldIdRoute.PATCH(jsonReq({ config: { options: [{ key: 'a', label: 'A' }] }, reassign: 'b' }, 'PATCH'), params('f-s'))
    expect(res.status).toBe(400)
    expect(calls.some((c) => c.op === '$executeRaw')).toBe(false)
  })
})

describe('records', () => {
  it('rejects an unknown value key with details', async () => {
    const res = await recordsRoute.POST(jsonReq({ values: { nope: 1 } }), params('obj-a'))
    expect(res.status).toBe(400)
    expect((await res.json()).details).toEqual(['unknown field "nope"'])
  })

  it('400s on malformed filters JSON', async () => {
    const res = await recordsRoute.GET(get('http://test/api/x?filters=%5Bnot'), params('obj-a'))
    expect(res.status).toBe(400)
  })

  it("hides someone else's record from sales when restrictToOwner is on", async () => {
    expect((await recordIdRoute.GET(get(), params('r-other'))).status).toBe(404)
    expect((await recordIdRoute.GET(get(), params('r-mine'))).status).toBe(200)
  })

  it("never lets sales delete someone else's record, even when visible", async () => {
    expect((await recordIdRoute.DELETE(get(), params('r-other'))).status).toBe(404)
    db.objectType[0].restrictToOwner = false
    expect((await recordIdRoute.DELETE(get(), params('r-other'))).status).toBe(404)
    expect(db.objectRecord.some((r) => r.id === 'r-other')).toBe(true)
    expect((await recordIdRoute.DELETE(get(), params('r-mine'))).status).toBe(200)
  })

  it('lets admin delete any record in the org', async () => {
    session.user = asUser(ADMIN)
    expect((await recordIdRoute.DELETE(get(), params('r-other'))).status).toBe(200)
  })

  it('forbids a non-admin from setting ownerId', async () => {
    const create = await recordsRoute.POST(jsonReq({ values: {}, ownerId: 'u-other' }), params('obj-a'))
    expect(create.status).toBe(403)
    const patch = await recordIdRoute.PATCH(jsonReq({ ownerId: 'u-other' }, 'PATCH'), params('r-mine'))
    expect(patch.status).toBe(403)
    expect(calls.some((c) => c.op === 'create' || c.op === '$queryRaw')).toBe(false)
  })

  it('merges a patch in SQL, scoped by org and (for restricted sales) owner', async () => {
    results.set('$raw.$queryRaw', [rec('r-mine', 'org-a', 'obj-a', 'u-sales')])
    const res = await recordIdRoute.PATCH(jsonReq({ values: { title_x1y2: null } }, 'PATCH'), params('r-mine'))
    expect(res.status).toBe(200)
    const upd = calls.find((c) => c.op === '$queryRaw')!
    expect(upd.args.sql).toContain('("values" || ?::jsonb) - ?::text[]')
    expect(upd.args.values).toEqual(['{}', ['title_x1y2'], 'r-mine', 'org-a', 'obj-a', 'u-sales'])
  })

  it('400s when a new link points at a record the user cannot see', async () => {
    db.objectField.push({ ...LINK_A })
    // other org
    expect((await recordsRoute.POST(jsonReq({ values: { rel_k: ['r-b'] } }), params('obj-a'))).status).toBe(400)
    // same org, another owner's record in a restrictToOwner object
    expect((await recordsRoute.POST(jsonReq({ values: { rel_k: ['r-other'] } }), params('obj-a'))).status).toBe(400)
    expect(calls.some((c) => c.op === 'create')).toBe(false)
  })

  it("400s when a person value is another org's user", async () => {
    db.objectField.push({ ...PERSON_A })
    const res = await recordsRoute.POST(jsonReq({ values: { rep_k: 'u-b' } }), params('obj-a'))
    expect(res.status).toBe(400)
    expect(calls.some((c) => c.op === 'create')).toBe(false)
  })

  it("links a lead only when the caller can see it (own org; a rep's own leads)", async () => {
    db.objectField.push({ ...LEAD_A })
    expect((await recordsRoute.POST(jsonReq({ values: { lead_k: 'l-b' } }), params('obj-a'))).status).toBe(400)
    expect((await recordsRoute.POST(jsonReq({ values: { lead_k: 'l-other' } }), params('obj-a'))).status).toBe(400)
    expect(calls.some((c) => c.op === 'create')).toBe(false)
    const where = calls.find((c) => c.model === 'lead' && c.op === 'count')!.args.where
    expect(where).toEqual({ id: 'l-b', orgId: { in: ['org-a'] }, ownerId: 'u-sales' })
    session.user = asUser(ADMIN)
    expect((await recordsRoute.POST(jsonReq({ values: { lead_k: 'l-b' } }), params('obj-a'))).status).toBe(400)
  })

  it('checks only newly added link ids on edit, so a stale existing link does not block it', async () => {
    db.objectField.push({ ...LINK_A })
    db.objectRecord[0].values = { title_x1y2: 'x', rel_k: ['r-gone'] }
    results.set('$raw.$queryRaw', [rec('r-mine', 'org-a', 'obj-a', 'u-sales')])
    const ok = await recordIdRoute.PATCH(jsonReq({ values: { rel_k: ['r-gone', 'r-mine'] } }, 'PATCH'), params('r-mine'))
    expect(ok.status).toBe(200)
    const check = calls.find((c) => c.model === 'objectRecord' && c.op === 'count')!
    expect((check.args.where as { id: { in: string[] } }).id.in).toEqual(['r-mine'])
    const bad = await recordIdRoute.PATCH(jsonReq({ values: { rel_k: ['r-gone', 'r-other'] } }, 'PATCH'), params('r-mine'))
    expect(bad.status).toBe(400)
  })
})

describe('aggregate (dashboard widgets)', () => {
  it('counts through recordScope: org, object and (restricted sales) owner are bound', async () => {
    db.objectField.push({ ...FIELD_A, id: 'f-s', key: 'stage_k', type: 'status', config: { options: [{ key: 'a', label: 'A' }] } })
    results.set('$raw.$queryRaw', [{ key: 'a', value: BigInt(2) }])
    const res = await aggregateRoute.POST(jsonReq({ groupBy: 'stage_k', measure: 'count' }), params('obj-a'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [{ key: 'a', value: 2 }] })
    const q = calls.find((c) => c.op === '$queryRaw')!
    expect(q.args.sql).toContain('GROUP BY 1')
    expect(q.args.values).toEqual(expect.arrayContaining([['org-a'], 'obj-a', 'u-sales', 'stage_k']))
  })

  it("404s on another org's object and 400s on a non-allowlisted key", async () => {
    expect((await aggregateRoute.POST(jsonReq({ measure: 'count' }), params('obj-b'))).status).toBe(404)
    expect((await aggregateRoute.POST(jsonReq({ groupBy: 'x\"; DROP', measure: 'count' }), params('obj-a'))).status).toBe(400)
    expect((await aggregateRoute.POST(jsonReq({ measure: 'sum', measureField: 'title_x1y2' }), params('obj-a'))).status).toBe(400)
    expect(calls.some((c) => c.op === '$queryRaw')).toBe(false)
  })
})

describe('POST /api/objects/[id]/import', () => {
  it("404s on another org's object and imports nothing", async () => {
    const res = await importRoute.POST(jsonReq({ rows: [{ title_x1y2: 'a' }] }), params('obj-b'))
    expect(res.status).toBe(404)
    expect(calls.some((c) => c.op === 'createMany')).toBe(false)
  })

  it("creates good rows in the object's org, owned by the importer, and skips bad ones", async () => {
    db.objectField.push({ ...LEAD_A })
    results.set('objectType.update', { recordCounter: 7 })
    const rows = [{ title_x1y2: 'ok' }, 'junk', { title_x1y2: 'x', lead_k: 'Nobody' }]
    const res = await importRoute.POST(jsonReq({ rows }), params('obj-a'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.skipped.map((s: { row: number }) => s.row)).toEqual([3, 4])
    // Lead names are looked up only among leads this rep can see.
    expect(calls.find((c) => c.model === 'lead' && c.op === 'findMany')!.args.where).toEqual({ orgId: { in: ['org-a'] }, ownerId: 'u-sales' })
    const data = calls.find((c) => c.op === 'createMany')!.args.data as { orgId: string; ownerId: string; values: unknown }[]
    expect(data).toEqual([{ number: 7, orgId: 'org-a', objectTypeId: 'obj-a', values: { title_x1y2: 'ok' }, ownerId: 'u-sales', createdById: 'u-sales' }])
    // One atomic increment reserves the batch's numbers.
    expect(calls.find((c) => c.model === 'objectType' && c.op === 'update')!.args).toEqual({
      where: { id: 'obj-a' }, data: { recordCounter: { increment: 1 } }, select: { recordCounter: true },
    })
  })

  it('caps the row count', async () => {
    const rows = Array.from({ length: 2001 }, () => ({ title_x1y2: 'x' }))
    expect((await importRoute.POST(jsonReq({ rows }), params('obj-a'))).status).toBe(400)
  })
})

describe('task board template', () => {
  it('is admin only', async () => {
    const res = await objectsRoute.POST(jsonReq({ template: 'tasks' }))
    expect(res.status).toBe(403)
    expect(calls.some((c) => c.op === 'create')).toBe(false)
  })

  it("creates Tasks with its fields in the admin's own org; unknown templates are refused", async () => {
    session.user = asUser(ADMIN)
    results.set('objectType.create', { id: 'obj-new', fields: [] })
    expect((await objectsRoute.POST(jsonReq({ template: 'toString' }))).status).toBe(400)
    await objectsRoute.POST(jsonReq({ template: 'tasks', orgId: 'org-b' }))
    const data = calls.find((c) => c.model === 'objectType' && c.op === 'create')!.args.data as {
      orgId: string; name: string; restrictToOwner: boolean; fields: { create: { orgId: string; label: string }[] }
    }
    expect(data.orgId).toBe('org-a')
    expect(data.restrictToOwner).toBe(true)
    expect(data.fields.create.map((f) => f.label)).toEqual(['Title', 'Status', 'Priority', 'Due date', 'Lead', 'Description'])
    expect(data.fields.create.every((f) => f.orgId === 'org-a')).toBe(true)
  })
})
