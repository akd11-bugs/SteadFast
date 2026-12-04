import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { isAdmin, requireApiUser, type SessionUser } from '@/lib/session'
import { readJsonBody } from '@/lib/http'

export const dynamic = 'force-dynamic'

const VIEW_TYPES = ['leads', 'companies']
const MAX_STATE_CHARS = 10_000

// "leads", "companies", or "record:<ObjectType.id>" for an object in the
// caller's org. Anything else is null, so a view can't be filed under another
// org's object.
async function resolveViewType(user: SessionUser, raw: unknown): Promise<string | null> {
  if (raw === undefined) return 'leads'
  if (typeof raw !== 'string') return null
  if (VIEW_TYPES.includes(raw)) return raw
  if (!raw.startsWith('record:')) return null
  const n = await prisma.objectType.count({ where: { id: raw.slice(7), orgId: user.orgId } })
  return n ? raw : null
}

export async function GET(req: Request) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  const viewType = await resolveViewType(user, new URL(req.url).searchParams.get('type') ?? undefined)
  if (!viewType) return NextResponse.json({ views: [] })
  const views = await prisma.savedView.findMany({
    where: { orgId: user.orgId, viewType, OR: [{ userId: user.id }, { shared: true }] },
    orderBy: [{ shared: 'desc' }, { createdAt: 'desc' }],
  })
  return NextResponse.json({
    views: views.map((v) => ({
      id: v.id,
      name: v.name,
      filters: JSON.parse(v.filtersJson),
      shared: v.shared,
      mine: v.userId === user.id,
      createdAt: v.createdAt,
    })),
  })
}

export async function POST(req: Request) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  const name = String(body.name ?? '').trim()
  if (!name || name.length > 60) return NextResponse.json({ error: 'name must be 1-60 characters' }, { status: 400 })
  if (typeof body.filters !== 'object' || body.filters === null) {
    return NextResponse.json({ error: 'filters must be an object' }, { status: 400 })
  }
  const filtersJson = JSON.stringify(body.filters)
  if (filtersJson.length > MAX_STATE_CHARS) return NextResponse.json({ error: 'view is too large' }, { status: 400 })
  const viewType = await resolveViewType(user, body.viewType)
  if (!viewType) return NextResponse.json({ error: 'unknown view type' }, { status: 400 })
  const shared = body.shared === true
  if (shared && (!isAdmin(user) || !viewType.startsWith('record:'))) {
    return NextResponse.json({ error: 'only admins can share views' }, { status: 403 })
  }
  const view = await prisma.savedView.create({
    data: { orgId: user.orgId, userId: user.id, name, viewType, filtersJson, shared },
  })
  return NextResponse.json({
    view: { id: view.id, name: view.name, filters: body.filters, shared, mine: true, createdAt: view.createdAt },
  })
}
