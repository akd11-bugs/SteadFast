import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import { requireUser, leadScope, type SessionUser } from '@/lib/session'
import { listFields, recordScope } from '@/lib/records/scope'
import type { Value } from '@/lib/records/fieldTypes'
import { recordTitle } from '@/lib/records/client'
import { RecordNavigator } from '@/components/shared/RecordNavigator'
import { LeadPageView } from '@/components/leads/LeadPageView'
import type { Lead } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  // findFirst + leadScope, never findUnique by id: the id is global, so only
  // the scope keeps another org's (or another rep's) lead out. Miss = 404.
  const lead = await prisma.lead.findFirst({
    where: { id, ...leadScope(user) },
    include: {
      activities: { orderBy: { date: 'desc' } },
      skillRuns: { orderBy: { createdAt: 'desc' }, take: 30 },
      company: true,
      person: true,
      tags: { select: { id: true, name: true, color: true }, orderBy: { name: 'asc' } },
    },
  })
  if (!lead) notFound()

  // Same default ordering the main /leads table uses (newest created first),
  // so "N of M" and the prev/next arrows step through the set it was opened from.
  const siblingIds = await prisma.lead.findMany({
    where: leadScope(user),
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  const index = siblingIds.findIndex((l) => l.id === id)
  const prevId = index > 0 ? siblingIds[index - 1].id : null
  const nextId = index >= 0 && index < siblingIds.length - 1 ? siblingIds[index + 1].id : null
  const linked = user.recordEngineEnabled ? await recordsLinkedToLead(user, lead.orgId, lead.id) : []

  return (
    <div className="space-y-4 max-w-4xl">
      <RecordNavigator
        backHref="/leads"
        backLabel="Back to leads"
        prevHref={prevId ? `/leads/${prevId}` : null}
        nextHref={nextId ? `/leads/${nextId}` : null}
        index={index + 1}
        total={siblingIds.length}
        listLabel="Leads"
      />
      <LeadPageView initialLead={lead as unknown as Lead} />
      {linked.map((b) => (
        <section key={b.fieldId} className="space-y-2 rounded-md border p-4">
          <h2 className="text-sm font-medium">
            {b.objectName} <span className="font-normal text-muted-foreground">· via {b.fieldLabel} · {b.items.length}{b.items.length === LINKED_LIMIT ? '+' : ''}</span>
          </h2>
          {b.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">None yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {b.items.map((i) => (
                <li key={i.id}>
                  <Link href={`/records/${encodeURIComponent(b.objectKey)}/${i.id}`} className="block py-1.5 hover:underline">
                    {i.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}

const LINKED_LIMIT = 50

// Records whose "Lead" field points at this lead (e.g. Merchant accounts for
// this merchant). Each record type's own recordScope applies.
async function recordsLinkedToLead(user: SessionUser, orgId: string, leadId: string) {
  const leadFields = await prisma.objectField.findMany({
    where: { orgId, type: 'lead' },
    include: { objectType: true },
    orderBy: [{ objectType: { position: 'asc' } }, { position: 'asc' }],
  })
  return Promise.all(
    leadFields.map(async (f) => {
      const [rows, srcFields] = await Promise.all([
        prisma.objectRecord.findMany({
          where: { ...recordScope(user, f.objectType), values: { path: [f.key], equals: leadId } },
          orderBy: { updatedAt: 'desc' },
          take: LINKED_LIMIT,
          select: { id: true, values: true },
        }),
        listFields(f.objectTypeId, orgId),
      ])
      return {
        fieldId: f.id,
        fieldLabel: f.label,
        objectKey: f.objectType.key,
        objectName: f.objectType.name,
        items: rows.map((r) => ({ id: r.id, title: recordTitle(srcFields, (r.values ?? {}) as { [key: string]: Value }, r.id) })),
      }
    }),
  )
}
