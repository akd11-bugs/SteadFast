'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'

// Admin-only (enforced in app/api/settings/records). Adds the Records section
// next to the org's leads; leads are never touched.
export function RecordsAddonCard({ enabled }: { enabled: boolean }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function set(next: boolean) {
    if (!next && !window.confirm('Hide the Records section for everyone? Your records are kept and come back if you add it again.')) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/settings/records', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not save')
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Records</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Track anything beyond leads — merchant accounts, banks and PGs, operations work — with your own fields,
          boards and dashboards. Your leads and pipeline stay exactly as they are.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant={enabled ? 'outline' : 'default'} disabled={saving} onClick={() => set(!enabled)}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {enabled ? 'Remove Records section' : 'Add Records section'}
          </Button>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {enabled ? 'On — shown in the sidebar for everyone in your organisation.' : 'Off'}
          </span>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </CardContent>
    </Card>
  )
}
