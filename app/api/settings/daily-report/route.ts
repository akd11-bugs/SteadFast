import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireApiUser, isAdmin } from '@/lib/session'
import { readJsonBody } from '@/lib/http'
import { checkRateLimit } from '@/lib/rateLimit'
import { sendDailyActivityReportEmail } from '@/lib/dailyReportEmail'
import { recordJobRun } from '@/lib/jobRun'

export const dynamic = 'force-dynamic'

const MAX_RECIPIENTS = 20
// Strict on purpose: the list is joined into one To: header, so no commas,
// spaces, angle brackets or line breaks may reach it.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

async function admin() {
  const user = await requireApiUser()
  if (user instanceof NextResponse) return user
  if (!isAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return user
}

export async function GET() {
  const user = await admin()
  if (user instanceof NextResponse) return user
  const [org, lastRun] = await Promise.all([
    prisma.organization.findUnique({ where: { id: user.orgId }, select: { dailyReportEnabled: true, dailyReportRecipients: true } }),
    prisma.jobRun.findFirst({
      where: { orgId: user.orgId, jobKey: 'daily-activity-report' },
      orderBy: { finishedAt: 'desc' },
      select: { status: true, finishedAt: true, error: true },
    }),
  ])
  return NextResponse.json({
    enabled: org?.dailyReportEnabled ?? true,
    recipients: org?.dailyReportRecipients ?? [],
    // Status and time only: the raw error can contain SMTP/Gmail internals.
    lastRun: lastRun && { status: lastRun.status, finishedAt: lastRun.finishedAt },
  })
}

export async function PUT(req: Request) {
  const user = await admin()
  if (user instanceof NextResponse) return user
  const body = await readJsonBody(req)
  if (body instanceof NextResponse) return body
  if (typeof body?.enabled !== 'boolean') return NextResponse.json({ error: 'enabled must be true or false' }, { status: 400 })
  if (!Array.isArray(body.recipients)) return NextResponse.json({ error: 'recipients must be a list' }, { status: 400 })
  const recipients = [...new Set(body.recipients.map((r: unknown) => String(r).trim().toLowerCase()).filter(Boolean))] as string[]
  if (recipients.length > MAX_RECIPIENTS) return NextResponse.json({ error: `At most ${MAX_RECIPIENTS} recipients` }, { status: 400 })
  const bad = recipients.find((r) => r.length > 254 || !EMAIL_RE.test(r))
  if (bad) return NextResponse.json({ error: `Not a valid email address: ${bad.slice(0, 60)}` }, { status: 400 })

  await prisma.organization.update({
    where: { id: user.orgId },
    data: { dailyReportEnabled: body.enabled, dailyReportRecipients: recipients },
  })
  return NextResponse.json({ enabled: body.enabled, recipients })
}

// "Send now": yesterday's report, straight away, to the saved recipients.
export async function POST() {
  const user = await admin()
  if (user instanceof NextResponse) return user
  const limit = checkRateLimit(`daily-report-now:${user.orgId}`, 3, 10 * 60 * 1000)
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Sent recently — try again in a few minutes' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } })
  }
  const startedAt = new Date()
  try {
    const result = await sendDailyActivityReportEmail(user.orgId, undefined, { force: true })
    await recordJobRun({ orgId: user.orgId, jobKey: 'daily-activity-report', status: 'success', startedAt })
    return NextResponse.json(result)
  } catch (err) {
    await recordJobRun({ orgId: user.orgId, jobKey: 'daily-activity-report', status: 'failure', startedAt, error: String(err) })
    console.error('settings/daily-report: send now failed', user.orgId, err)
    return NextResponse.json(
      { error: 'Could not send. Connect Gmail in Settings → General (recommended), or check the organisation mailbox.' },
      { status: 502 },
    )
  }
}
