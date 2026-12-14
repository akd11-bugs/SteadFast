import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiUser, isAdmin } from '@/lib/session'
import { readJsonBody } from '@/lib/http'
import { parseTagInput } from '@/lib/tags'

export const dynamic = 'force-dynamic'

// Admins rename, recolour or delete a tag. The tag is looked up with the
// session org, so another org's id is a 404.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  const input = parseTagInput(body, { requireName: false })
  if (typeof input === 'string') return NextResponse.json({ error: input }, { status: 400 })

  const tag = await prisma.tag.findFirst({ where: { id, orgId: user.orgId } })
  if (!tag) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (input.name) {
    const clash = await prisma.tag.findFirst({ where: { orgId: user.orgId, id: { not: id }, name: { equals: input.name, mode: 'insensitive' } } })
    if (clash) return NextResponse.json({ error: `A tag called “${clash.name}” already exists.` }, { status: 409 })
  }
  const updated = await prisma.tag.update({ where: { id }, data: input })
  return NextResponse.json({ tag: updated })
}

// Deleting a tag removes it from every lead (the join rows cascade); leads stay.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params
  const { count } = await prisma.tag.deleteMany({ where: { id, orgId: user.orgId } })
  if (count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
