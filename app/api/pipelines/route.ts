import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiUser, isAdmin } from '@/lib/session'
import { readJsonBody } from '@/lib/http'
import { getPipelines, parsePipelineName } from '@/lib/pipelines'

export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  return NextResponse.json({ pipelines: await getPipelines(user.orgId) })
}

// Admin adds a pipeline to their own org. It shares the org's stages.
export async function POST(req: Request) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  const name = parsePipelineName(body?.name)
  if (!name) return NextResponse.json({ error: 'Pipeline name is required (up to 60 characters).' }, { status: 400 })
  await getPipelines(user.orgId) // makes sure the default exists first, so it stays the oldest
  if ((await prisma.pipeline.count({ where: { orgId: user.orgId } })) >= 20) {
    return NextResponse.json({ error: 'An organisation can have up to 20 pipelines.' }, { status: 400 })
  }
  const pipeline = await prisma.pipeline.create({ data: { orgId: user.orgId, name } })
  return NextResponse.json({ pipeline: { id: pipeline.id, name: pipeline.name, isDefault: false } }, { status: 201 })
}
