import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiUser, isAdmin } from '@/lib/session'
import { readJsonBody } from '@/lib/http'
import { logAudit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// Admin adds or removes the Records section for their own org. It flips one
// boolean (same as scripts/record-engine-flag.mjs); records, objects and views
// are kept when it is switched off, so switching back on restores them.
export async function PUT(req: Request) {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  if (typeof body?.enabled !== 'boolean') {
    return NextResponse.json({ error: 'enabled must be true or false' }, { status: 400 })
  }

  // orgId from the session only; an admin can never switch another org.
  await prisma.organization.update({ where: { id: user.orgId }, data: { recordEngineEnabled: body.enabled } })
  await logAudit({ action: body.enabled ? 'records_enabled' : 'records_disabled', actorUserId: user.id, metadata: { orgId: user.orgId } })
  return NextResponse.json({ enabled: body.enabled })
}
