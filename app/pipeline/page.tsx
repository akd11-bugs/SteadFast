import { prisma } from '@/lib/db'
import { KanbanBoard } from '@/components/kanban/KanbanBoard'
import { PipelineTabs } from '@/components/kanban/PipelineTabs'
import { requireUser, leadScope, isAdmin } from '@/lib/session'
import { getPipelines, pipelineWhere } from '@/lib/pipelines'

export const dynamic = 'force-dynamic'

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireUser()
  const { p } = await searchParams
  const pipelines = await getPipelines(user.orgId)
  // An unknown or another org's ?p= falls back to the default pipeline.
  const current = pipelines.find((x) => x.id === p) ?? pipelines[0]
  const leads = await prisma.lead.findMany({
    where: { ...leadScope(user), ...pipelineWhere(user.orgId, current.id) },
    orderBy: [{ stage: 'asc' }, { position: 'asc' }],
    include: { company: true, person: true, tags: { select: { id: true, name: true, color: true }, orderBy: { name: 'asc' } } },
  })
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
        <p className="text-sm text-muted-foreground">
          Drag a lead between columns, or use the ⇄ button on a card, to change its stage. Stale leads (no activity past 21 days) are flagged.
        </p>
      </div>
      <PipelineTabs pipelines={pipelines} currentId={current.id} canEdit={isAdmin(user)} />
      <KanbanBoard
        key={current.id}
        initialLeads={leads as never}
        pipelineTargets={pipelines.filter((x) => x.id !== current.id).map(({ id, name }) => ({ id, name }))}
      />
    </div>
  )
}
