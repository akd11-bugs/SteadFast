import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { readJsonBody } from '@/lib/http'
import { leadScope } from '@/lib/session'
import { validateValues, type Value } from '@/lib/records/fieldTypes'
import { findObjectType, listFields, reserveNumbers } from '@/lib/records/scope'
import { convertRow, IMPORT_MAX_ROWS, type ImportLookups } from '@/lib/records/import'
import { badRequest, engineUser, notFound } from '@/lib/records/api'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

// Bulk-creates records from spreadsheet rows the browser already mapped to
// field keys. Same rules as POST .../records, row by row: bad rows are skipped
// and reported, good rows are created, owned by the importer.
export async function POST(req: Request, { params }: Ctx) {
  const user = await engineUser()
  if (user instanceof NextResponse) return user
  const object = await findObjectType(user, (await params).id)
  if (!object) return notFound()

  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  const rows: unknown[] = Array.isArray(body?.rows) ? body.rows : []
  if (rows.length === 0) return badRequest('rows must be a non-empty list')
  if (rows.length > IMPORT_MAX_ROWS) return badRequest(`at most ${IMPORT_MAX_ROWS} rows per import`)

  const fields = await listFields(object.id, object.orgId)
  const needs = new Set(fields.map((f) => f.type))
  const lookups: ImportLookups = { people: new Map(), leads: new Map() }
  if (needs.has('person')) {
    const users = await prisma.user.findMany({ where: { orgId: user.orgId, isActive: true }, select: { id: true, name: true, email: true } })
    for (const u of users) {
      if (u.email) lookups.people.set(u.email.toLowerCase(), u.id)
      if (u.name) lookups.people.set(u.name.toLowerCase(), u.id)
    }
  }
  if (needs.has('lead')) {
    // leadScope: a rep can only attach records to leads they can see.
    // shortcut: loads every visible lead's name once per import; fine to tens of thousands, then match in SQL.
    const leads = await prisma.lead.findMany({
      where: leadScope(user),
      select: { id: true, company: { select: { name: true } }, person: { select: { name: true } } },
    })
    const add = (name: string | undefined | null, id: string) => {
      if (!name) return
      const k = name.trim().toLowerCase()
      lookups.leads.set(k, lookups.leads.has(k) && lookups.leads.get(k) !== id ? null : id)
    }
    for (const l of leads) {
      add(l.company?.name, l.id)
      add(l.person?.name, l.id)
    }
  }

  const good: { [key: string]: Value }[] = []
  const skipped: { row: number; reason: string }[] = []
  rows.forEach((raw, i) => {
    const row = i + 2 // spreadsheet row number, after the header
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return skipped.push({ row, reason: 'not a row' })
    const converted = convertRow(fields, raw as { [key: string]: unknown }, lookups)
    if ('error' in converted) return skipped.push({ row, reason: converted.error })
    const checked = validateValues(fields, converted.values, { partial: false })
    if ('errors' in checked) return skipped.push({ row, reason: checked.errors.join('; ') })
    good.push(Object.fromEntries(Object.entries(checked.values).filter(([, v]) => v !== null)))
  })

  const first = good.length ? await reserveNumbers(object.id, good.length) : 0
  const { count } = good.length
    ? await prisma.objectRecord.createMany({
        data: good.map((values, i) => ({
          number: first + i,
          orgId: object.orgId,
          objectTypeId: object.id,
          values: values as Prisma.InputJsonObject,
          ownerId: user.id,
          createdById: user.id,
        })),
      })
    : { count: 0 }
  return NextResponse.json({ created: count, skipped: skipped.slice(0, 200), skippedCount: skipped.length })
}
