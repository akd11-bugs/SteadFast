import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { requireApiUser, leadScope } from '@/lib/session'
import { checkRateLimit } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

// Backs the TopBar's universal search typeahead (People side of the
// Companies/People split) — same contains/insensitive pattern already
// proven in app/api/rep/leads/search/route.ts, promoted here for the main
// dashboard's own search bar instead of inventing a second convention.
export async function GET(req: Request) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user

  const rateLimit = checkRateLimit(`lead-search:${user.id}`, 120, 5 * 60 * 1000)
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Too many requests — try again shortly' }, { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } })
  }

  const url = new URL(req.url)
  const q = url.searchParams.get('q')?.trim() ?? ''
  if (q.length < 2) return NextResponse.json({ leads: [] })

  // Phone numbers are stored as typed ("+91 98765 43210"), so match on digits
  // only. The raw query just finds candidate ids within the user's orgs; the
  // findMany below re-applies the full leadScope (a rep's own leads only).
  const digits = q.replace(/\D/g, '')
  const phoneIds =
    digits.length >= 4
      ? (
          await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
            SELECT l."id" FROM "Lead" l LEFT JOIN "Person" p ON p."id" = l."personId"
            WHERE l."orgId" = ANY(${user.visibleOrgIds})
              AND (regexp_replace(COALESCE(l."phone", ''), '\\D', '', 'g') LIKE ${`%${digits}%`}
                OR regexp_replace(COALESCE(p."phone", ''), '\\D', '', 'g') LIKE ${`%${digits}%`})
            LIMIT 50`)
        ).map((r) => r.id)
      : []

  const leads = await prisma.lead.findMany({
    where: {
      ...leadScope(user),
      OR: [
        { company: { is: { name: { contains: q, mode: 'insensitive' } } } },
        { person: { is: { name: { contains: q, mode: 'insensitive' } } } },
        { email: { contains: q, mode: 'insensitive' } },
        { person: { is: { email: { contains: q, mode: 'insensitive' } } } },
        ...(phoneIds.length ? [{ id: { in: phoneIds } }] : []),
      ],
    },
    select: { id: true, stage: true, company: { select: { name: true } }, person: { select: { name: true } } },
    take: 8,
    orderBy: { lastActivityAt: 'desc' },
  })
  return NextResponse.json({ leads })
}
