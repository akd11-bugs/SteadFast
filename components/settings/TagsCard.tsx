'use client'

import { useEffect, useState } from 'react'
import { Check, Loader2, Pencil, Trash2, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TagChip } from '@/components/leads/TagPicker'
import { TAG_COLORS } from '@/lib/tags'
import type { LeadTag } from '@/lib/types'

// Admin-only (enforced in app/api/tags/[id]). Rename, recolour or delete the
// org's tags. New tags are made from any lead's tag picker.
export function TagsCard() {
  const [tags, setTags] = useState<LeadTag[] | null>(null)
  const [editing, setEditing] = useState<{ id: string; name: string; color: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/tags')
      .then((r) => r.json())
      .then((d) => setTags(d.tags ?? []))
      .catch(() => setTags([]))
  }, [])

  async function save() {
    if (!editing) return
    setBusy(true)
    setError(null)
    const res = await fetch(`/api/tags/${editing.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: editing.name, color: editing.color }),
    }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(d?.error ?? 'Could not save')
    setTags((prev) => (prev ?? []).map((t) => (t.id === d.tag.id ? d.tag : t)).sort((a, b) => a.name.localeCompare(b.name)))
    setEditing(null)
  }

  async function remove(tag: LeadTag) {
    if (!window.confirm(`Delete the tag “${tag.name}”? It comes off every lead that has it. The leads stay.`)) return
    setError(null)
    const res = await fetch(`/api/tags/${tag.id}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) return setError('Could not delete the tag')
    setTags((prev) => (prev ?? []).filter((t) => t.id !== tag.id))
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Lead tags</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Label leads as Partner, Reseller, the organisation a deal came through, or anything else. Anyone can add a tag
          from a lead or a pipeline card; rename or delete them here.
        </p>
        {tags === null ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : tags.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tags yet.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {tags.map((t) =>
              editing?.id === t.id ? (
                <li key={t.id} className="space-y-2 p-2">
                  <div className="flex items-center gap-2">
                    <Input
                      value={editing.name}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && save()}
                      className="h-8"
                      aria-label="Tag name"
                      autoFocus
                    />
                    <Button size="sm" onClick={save} disabled={busy} aria-label="Save tag">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)} aria-label="Cancel">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tag colour">
                    {TAG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={editing.color === c}
                        aria-label={c}
                        onClick={() => setEditing({ ...editing, color: c })}
                        className={`h-6 w-6 rounded-full border-2 ${editing.color === c ? 'border-foreground' : 'border-transparent'}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </li>
              ) : (
                <li key={t.id} className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <TagChip tag={t} />
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing({ id: t.id, name: t.name, color: t.color })} aria-label={`Edit tag ${t.name}`}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(t)} aria-label={`Delete tag ${t.name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
