import { NextResponse } from 'next/server'
import { readJsonBody } from '@/lib/http'
import { findObjectType, listFields } from '@/lib/records/scope'
import { aggregateRecords, type Filter } from '@/lib/records/query'
import { badRequest, engineUser, notFound } from '@/lib/records/api'

export const dynamic = 'force-dynamic'

// Totals for one dashboard widget, computed through recordScope, so a sales
// rep's numbers cover only records they may see.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await engineUser()
  if (user instanceof NextResponse) return user
  const object = await findObjectType(user, (await params).id)
  if (!object) return notFound()
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body

  const filters: unknown = body?.filters ?? []
  if (!Array.isArray(filters) || !filters.every((f) => f && typeof f === 'object' && typeof f.field === 'string')) {
    return badRequest('filters must be a list of {field, op, value?}')
  }
  const fields = await listFields(object.id, object.orgId)
  const result = await aggregateRecords(user, object, fields, {
    groupBy: typeof body?.groupBy === 'string' ? body.groupBy : undefined,
    measure: body?.measure,
    measureField: typeof body?.measureField === 'string' ? body.measureField : undefined,
    filters: filters as Filter[],
  })
  if ('error' in result) return badRequest(result.error)
  return NextResponse.json(result)
}
