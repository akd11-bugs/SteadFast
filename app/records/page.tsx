import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Database } from 'lucide-react'
import { prisma } from '@/lib/db'
import { requireUser, isAdmin } from '@/lib/session'
import { engineEnabled } from '@/lib/records/scope'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { toFieldDTO } from '@/lib/records/client'
import type { Widget } from '@/lib/records/dashboard'
import { RecordsDashboard } from '@/components/records/Dashboard'

export const dynamic = 'force-dynamic'

export default async function RecordsIndexPage() {
  const user = await requireUser()
  if (!(await engineEnabled(user))) notFound()

  const objects = await prisma.objectType.findMany({
    where: { orgId: { in: user.visibleOrgIds } },
    orderBy: { position: 'asc' },
    select: { id: true, key: true, name: true, fields: { orderBy: { position: 'asc' } } },
  })
  const admin = isAdmin(user)
  const [dashboard, people] = await Promise.all([
    prisma.dashboard.findUnique({ where: { orgId: user.orgId }, select: { widgets: true } }),
    prisma.user.findMany({ where: { orgId: user.orgId }, select: { id: true, name: true, isActive: true }, orderBy: { name: 'asc' } }),
  ])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Records</h1>
          <p className="text-sm text-muted-foreground">Every kind of record your organisation tracks.</p>
        </div>
        {admin && objects.length > 0 && (
          <Link href="/settings/objects">
            <Button variant="outline" size="sm">
              Manage objects
            </Button>
          </Link>
        )}
      </div>

      {objects.length > 0 && (
        <RecordsDashboard
          // Validated on write (PUT /api/dashboard); the cards cope with deleted objects/fields.
          initial={(Array.isArray(dashboard?.widgets) ? dashboard.widgets : []) as unknown as Widget[]}
          objects={objects.map((o) => ({ id: o.id, key: o.key, name: o.name, fields: o.fields.map(toFieldDTO) }))}
          people={people}
          admin={admin}
        />
      )}

      {objects.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <Database className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="font-medium">No objects yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {admin
                ? 'Define what your team tracks — Orders, Shipments, anything — and the fields each one has.'
                : 'An admin needs to set up the objects your team tracks.'}
            </p>
            {admin && (
              <Link href="/settings/objects">
                <Button>Set up objects</Button>
              </Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {objects.map((o) => (
            <Link key={o.id} href={`/records/${encodeURIComponent(o.key)}`} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardContent className="flex items-center gap-3 pt-6">
                  <Database className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{o.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {o.fields.length} field{o.fields.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
