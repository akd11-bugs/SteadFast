import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { readJsonBody } from '@/lib/http'
import { makeKey, validateConfig, type FieldConfig } from '@/lib/records/fieldTypes'
import { TEMPLATES, isTemplateId } from '@/lib/records/templates'
import { canEditSchema } from '@/lib/records/scope'
import { badRequest, engineUser, fieldOut, forbidden, randomSuffix } from '@/lib/records/api'

export const dynamic = 'force-dynamic'

const OBJECT_SELECT = { id: true, key: true, name: true, icon: true, position: true, restrictToOwner: true } as const

export async function GET() {
  const user = await engineUser()
  if (user instanceof NextResponse) return user
  const objects = await prisma.objectType.findMany({
    where: { orgId: user.orgId },
    orderBy: { position: 'asc' },
    select: OBJECT_SELECT,
  })
  return NextResponse.json({ objects })
}

export async function POST(req: Request) {
  const user = await engineUser()
  if (user instanceof NextResponse) return user
  if (!canEditSchema(user)) return forbidden()

  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  if (body?.template !== undefined) return createFromTemplate(user.orgId, body.template)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 60) return badRequest('name must be 1-60 characters')
  if (body.icon !== undefined && body.icon !== null && (typeof body.icon !== 'string' || body.icon.length > 40)) {
    return badRequest('icon must be a short string')
  }

  const last = await prisma.objectType.findFirst({
    where: { orgId: user.orgId },
    orderBy: { position: 'desc' },
    select: { position: true },
  })
  const object = await prisma.objectType.create({
    data: {
      orgId: user.orgId,
      key: makeKey(name, randomSuffix()),
      name,
      icon: body.icon ?? null,
      restrictToOwner: body.restrictToOwner === true,
      position: (last?.position ?? -1) + 1,
    },
    select: OBJECT_SELECT,
  })
  return NextResponse.json({ object })
}

// One record type plus all its fields, in one write (nested create is a single transaction).
async function createFromTemplate(orgId: string, id: unknown) {
  if (!isTemplateId(id)) return badRequest('unknown template')
  const t = TEMPLATES[id]
  const last = await prisma.objectType.findFirst({ where: { orgId }, orderBy: { position: 'desc' }, select: { position: true } })
  const object = await prisma.objectType.create({
    data: {
      orgId,
      key: makeKey(t.name, randomSuffix()),
      name: t.name,
      restrictToOwner: t.restrictToOwner,
      position: (last?.position ?? -1) + 1,
      fields: {
        create: t.fields.map((f, i) => {
          const checked = validateConfig(f.type, 'config' in f ? f.config : undefined)
          return {
            orgId,
            key: makeKey(f.label, randomSuffix()),
            label: f.label,
            type: f.type,
            config: ('config' in checked ? checked.config : {}) as FieldConfig as object,
            required: 'required' in f && f.required === true,
            position: i,
          }
        }),
      },
    },
    select: { ...OBJECT_SELECT, fields: { orderBy: { position: 'asc' } } },
  })
  const { fields, ...rest } = object
  return NextResponse.json({ object: rest, fields: fields.map(fieldOut) })
}
