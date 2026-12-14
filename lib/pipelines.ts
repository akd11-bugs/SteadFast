import { prisma } from '@/lib/db'

export const defaultPipelineId = (orgId: string) => `pl_default_${orgId}`

export interface PipelineOption {
  id: string
  name: string
  isDefault: boolean
}

// Every org has a default pipeline. It is created the first time anyone asks,
// with a fixed id so two requests at once can't make two (upsert on the id).
export async function getPipelines(orgId: string): Promise<PipelineOption[]> {
  const id = defaultPipelineId(orgId)
  let rows = await prisma.pipeline.findMany({ where: { orgId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  if (!rows.some((r) => r.id === id)) {
    await prisma.pipeline.upsert({ where: { id }, create: { id, orgId, name: 'Sales pipeline' }, update: {} })
    rows = await prisma.pipeline.findMany({ where: { orgId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  }
  // Default first, the rest in the order they were made.
  return rows
    .map((r) => ({ id: r.id, name: r.name, isDefault: r.id === id }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}

// The `where` term for "leads on this pipeline". The default pipeline also
// holds leads with no pipeline set (every create path leaves it null).
export function pipelineWhere(orgId: string, pipelineId: string) {
  return pipelineId === defaultPipelineId(orgId) ? { OR: [{ pipelineId: null }, { pipelineId }] } : { pipelineId }
}

export function parsePipelineName(value: unknown): string | null {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  return name && name.length <= 60 ? name : null
}

// A client-supplied pipeline id for a lead of `orgId`: the default (or empty)
// becomes null, another org's or unknown id is `false`.
export async function resolvePipelineId(orgId: string, value: unknown): Promise<string | null | false> {
  if (value === null || value === '' || value === defaultPipelineId(orgId)) return null
  if (typeof value !== 'string') return false
  const found = await prisma.pipeline.findFirst({ where: { id: value, orgId }, select: { id: true } })
  return found ? found.id : false
}
