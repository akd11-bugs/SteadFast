import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { prisma } from '@/lib/db'
import { isAdmin, isOperations, requireUser, type SessionUser } from '@/lib/session'
import { engineEnabled, findObjectType, listFields, recordScope } from '@/lib/records/scope'
import { readConfig, type Value } from '@/lib/records/fieldTypes'
import { recordTitle, ticketKey, toFieldDTO } from '@/lib/records/client'
import { AssigneeControl } from '@/components/records/AssigneeControl'
import { RecordDetail } from '@/components/records/RecordDetail'

export const dynamic = 'force-dynamic'

export default async function RecordDetailPage({ params }: { params: Promise<{ objectKey: string; recordId: string }> }) {
  const user = await requireUser()
  if (!(await engineEnabled(user))) notFound()
  const { objectKey, recordId } = await params
  const object = await findObjectType(user, objectKey)
  if (!object) notFound()
  // findFirst + recordScope: the id is global, only the scope keeps other orgs' (and others' owned) records out.
  const record = await prisma.objectRecord.findFirst({ where: { id: recordId, ...recordScope(user, object) } })
  if (!record) notFound()

  const [fields, people] = await Promise.all([
    listFields(object.id, object.orgId),
    // All org users, deactivated too, so stored people still show by name; inputs offer only active ones.
    prisma.user.findMany({ where: { orgId: user.orgId }, select: { id: true, name: true, isActive: true }, orderBy: { name: 'asc' } }),
  ])
  const backlinks = await linkedFrom(user, object.orgId, object.id, record.id)
  const raw = record.values
  const values = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as { [key: string]: Value }
  const listHref = `/records/${encodeURIComponent(object.key)}`

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <Link href={listHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> {object.name}
        </Link>
        {ticketKey(object.name, record.number) && <p className="mt-2 text-xs font-medium tabular-nums text-muted-foreground">{ticketKey(object.name, record.number)}</p>}
        <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight">{recordTitle(fields, values, record.id)}</h1>
        <p className="text-xs text-muted-foreground">
          Created {record.createdAt.toLocaleDateString('en-IN')} · Updated {record.updatedAt.toLocaleDateString('en-IN')}
        </p>
      </div>
      <AssigneeControl recordId={record.id} ownerId={record.ownerId} people={people} canAssign={isAdmin(user) || isOperations(user)} />
      <RecordDetail recordId={record.id} listHref={listHref} fields={fields.map(toFieldDTO)} initialValues={values} people={people} />
      {backlinks.map((b) => (
        <section key={b.fieldId} className="space-y-2 rounded-md border p-4">
          <h2 className="text-sm font-medium">
            {b.objectName} <span className="font-normal text-muted-foreground">· via {b.fieldLabel} · {b.items.length}{b.items.length === BACKLINK_LIMIT ? '+' : ''}</span>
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

// shortcut: shows the newest 50 per link field; link to a filtered list view if records get more than that.
const BACKLINK_LIMIT = 50

// Records of any object whose link field points at this record ("Merchant
// accounts via Bank/PG"). Each source object's own recordScope applies, so a
// rep never sees linking records they couldn't open.
async function linkedFrom(user: SessionUser, orgId: string, objectTypeId: string, recordId: string) {
  const linkFields = await prisma.objectField.findMany({
    where: { orgId, type: 'link' },
    include: { objectType: true },
    orderBy: [{ objectType: { position: 'asc' } }, { position: 'asc' }],
  })
  const pointing = linkFields.filter((f) => readConfig(f.config).targetObjectTypeId === objectTypeId)
  return Promise.all(
    pointing.map(async (f) => {
      const [rows, srcFields] = await Promise.all([
        prisma.objectRecord.findMany({
          where: { ...recordScope(user, f.objectType), values: { path: [f.key], array_contains: [recordId] } },
          orderBy: { updatedAt: 'desc' },
          take: BACKLINK_LIMIT,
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
