import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { readJsonBody } from '@/lib/http'
import { canEditSchema } from '@/lib/records/scope'
import { validateWidgets } from '@/lib/records/dashboard'
import { badRequest, engineUser, forbidden } from '@/lib/records/api'

export const dynamic = 'force-dynamic'

// Replaces the org's widget list (add, edit, reorder and remove are all a
// PUT of the new list). Admin only; every object and field key is checked
// against this org's own schema before it is stored.
export async function PUT(req: Request) {
  const user = await engineUser()
  if (user instanceof NextResponse) return user
  if (!canEditSchema(user)) return forbidden()
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body

  const objects = await prisma.objectType.findMany({
    where: { orgId: user.orgId },
    select: { id: true, fields: { select: { key: true, label: true, type: true, config: true, required: true } } },
  })
  const checked = validateWidgets(body?.widgets, new Map(objects.map((o) => [o.id, o.fields])))
  if ('error' in checked) return badRequest(checked.error)

  const widgets = checked.widgets as unknown as Prisma.InputJsonValue
  await prisma.dashboard.upsert({
    where: { orgId: user.orgId },
    create: { orgId: user.orgId, widgets },
    update: { widgets },
  })
  return NextResponse.json({ widgets: checked.widgets })
}
