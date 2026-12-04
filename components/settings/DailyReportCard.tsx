'use client'

import { useEffect, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/utils'

type LastRun = { status: string; finishedAt: string } | null

// Admin-only (enforced in app/api/settings/daily-report). Who gets the
// 8:30 am IST report of yesterday's activity, and a "Send now" to check delivery.
export function DailyReportCard() {
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(true)
  const [text, setText] = useState('')
  const [lastRun, setLastRun] = useState<LastRun>(null)
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    fetch('/api/settings/daily-report')
      .then((r) => r.json())
      .then((d) => {
        setEnabled(d.enabled ?? true)
        setText((d.recipients ?? []).join('\n'))
        setLastRun(d.lastRun ?? null)
      })
      .finally(() => setLoading(false))
  }, [])

  const recipients = text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean)

  async function call(method: 'PUT' | 'POST') {
    setBusy(method === 'PUT' ? 'save' : 'send')
    setMessage(null)
    try {
      const res = await fetch('/api/settings/daily-report', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify({ enabled, recipients }) : undefined,
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) return setMessage({ ok: false, text: d.error ?? 'Something went wrong' })
      if (method === 'PUT') {
        setText((d.recipients ?? []).join('\n'))
        setMessage({ ok: true, text: 'Saved' })
      } else if (d.skipped === 'no_admin') {
        setMessage({ ok: false, text: 'No active admin to send from.' })
      } else {
        setMessage({ ok: true, text: `Sent ${d.reportDate} report to ${d.recipients.length} recipient${d.recipients.length === 1 ? '' : 's'}.` })
        setLastRun({ status: 'success', finishedAt: new Date().toISOString() })
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Daily activity report</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Every morning at 8:30 am (IST), an email with yesterday&apos;s leads created, deals won and every call, email,
          meeting and stage change, rep by rep. Sent from an admin&apos;s connected Gmail, or the organisation mailbox.
        </p>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Send the report every morning
            </label>
            <div className="space-y-1">
              <Label htmlFor="report-recipients">Send to</Label>
              <Textarea
                id="report-recipients"
                rows={3}
                value={text}
                placeholder={'ceo@yourcompany.com\nsales.head@yourcompany.com'}
                onChange={(e) => setText(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                One address per line, up to 20. They don&apos;t need an account. Leave empty to send to all admins.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => call('PUT')} disabled={busy !== null}>
                {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => call('POST')} disabled={busy !== null}>
                {busy === 'send' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send yesterday&apos;s report now
              </Button>
            </div>
            {message && (
              <p className={`text-sm ${message.ok ? 'text-muted-foreground' : 'text-destructive'}`} role={message.ok ? 'status' : 'alert'}>
                {message.text}
              </p>
            )}
            {lastRun && (
              <p className="text-xs text-muted-foreground">
                Last report: {lastRun.status === 'success' ? 'sent' : 'failed'} · {formatDateTime(lastRun.finishedAt)}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
