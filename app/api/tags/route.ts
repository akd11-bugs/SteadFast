import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiUser } from '@/lib/session'
import { readJsonBody } from '@/lib/http'
import { parseTagInput } from '@/lib/tags'

export const dynamic = 'force-dynamic'

// shortcut: tags are per org, and the list is the caller's own org only; an
// admin who also sees a child org's leads can't tag those. Upgrade if
// multi-org admins start asking.
export async function GET() {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  const tags = await prisma.tag.findMany({ where: { orgId: user.orgId }, orderBy: { name: 'asc' } })
  return NextResponse.json({ tags })
}

// Any member can create a tag (straight from the lead's tag picker). Same name,
// any case, returns the existing tag instead of a near-duplicate.
export async function POST(req: Request) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  const input = parseTagInput(body, { requireName: true })
  if (typeof input === 'string') return NextResponse.json({ error: input }, { status: 400 })

  const name = input.name as string
  const existing = await prisma.tag.findFirst({ where: { orgId: user.orgId, name: { equals: name, mode: 'insensitive' } } })
  if (existing) return NextResponse.json({ tag: existing })
  if ((await prisma.tag.count({ where: { orgId: user.orgId } })) >= 200) {
    return NextResponse.json({ error: 'This organisation already has 200 tags. Delete some in Settings first.' }, { status: 400 })
  }
  try {
    const tag = await prisma.tag.create({ data: { orgId: user.orgId, name, ...(input.color && { color: input.color }) } })
    return NextResponse.json({ tag }, { status: 201 })
  } catch {
    // Two people created the same name at once: the unique index kept one.
    const tag = await prisma.tag.findFirst({ where: { orgId: user.orgId, name } })
    if (tag) return NextResponse.json({ tag })
    return NextResponse.json({ error: 'Could not create the tag' }, { status: 500 })
  }
}
