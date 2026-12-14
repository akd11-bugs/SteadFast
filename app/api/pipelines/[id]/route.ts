import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiUser, isAdmin } from '@/lib/session'
import { readJsonBody } from '@/lib/http'
import { defaultPipelineId, parsePipelineName } from '@/lib/pipelines'

export const dynamic = 'force-dynamic'

// Admin renames a pipeline of their own org; another org's id is a 404.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  const name = parsePipelineName(body?.name)
  if (!name) return NextResponse.json({ error: 'Pipeline name is required (up to 60 characters).' }, { status: 400 })
  const { count } = await prisma.pipeline.updateMany({ where: { id, orgId: user.orgId }, data: { name } })
  if (count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ pipeline: { id, name, isDefault: id === defaultPipelineId(user.orgId) } })
}

// Only an empty, non-default pipeline can be deleted, so no lead is ever
// moved without someone choosing where it goes.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params
  const pipeline = await prisma.pipeline.findFirst({ where: { id, orgId: user.orgId }, select: { id: true } })
  if (!pipeline) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (id === defaultPipelineId(user.orgId)) {
    return NextResponse.json({ error: "The default pipeline can't be deleted. Rename it instead." }, { status: 400 })
  }
  const leads = await prisma.lead.count({ where: { pipelineId: id } })
  if (leads > 0) {
    return NextResponse.json({ error: `Move its ${leads} lead${leads === 1 ? '' : 's'} to another pipeline first.` }, { status: 400 })
  }
  await prisma.pipeline.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
