'use client'

import { useState } from 'react'
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface TagField {
  id: string
  key: string
  label: string
  options: string[] | null
}

const splitOptions = (text: string) => text.split(',').map((o) => o.trim()).filter(Boolean)

// Admin-only (enforced in app/api/lead-field-definitions). A tag is a dropdown
// (a select-type custom field): e.g. Organisation → Razorpay, Cashfree, PayU.
// Stage and Quality are built-in tags and are managed elsewhere.
export function TagsCard({ initialFields }: { initialFields: TagField[] }) {
  const [fields, setFields] = useState(initialFields)
  const [editing, setEditing] = useState<{ id: string | null; label: string; options: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!editing) return
    const options = splitOptions(editing.options)
    if (!editing.label.trim() || options.length === 0) return setError('Give the tag a name and at least one option.')
    setBusy(true)
    setError(null)
    const res = await fetch(editing.id ? `/api/lead-field-definitions/${editing.id}` : '/api/lead-field-definitions', {
      method: editing.id ? 'PATCH' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: editing.label.trim(), options, ...(editing.id ? {} : { type: 'select' }) }),
    }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok || !d?.field) return setError(d?.error ?? 'Could not save')
    setFields((prev) => (editing.id ? prev.map((f) => (f.id === d.field.id ? d.field : f)) : [...prev, d.field]))
    setEditing(null)
  }

  async function remove(f: TagField) {
    if (!window.confirm(`Delete the tag “${f.label}”? It disappears from every lead.`)) return
    setError(null)
    const res = await fetch(`/api/lead-field-definitions/${f.id}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) return setError('Could not delete the tag')
    setFields((prev) => prev.filter((x) => x.id !== f.id))
  }

  const form = editing && (
    <div className="space-y-2 rounded-md border p-3">
      <div className="space-y-1">
        <Label htmlFor="tag-name" className="text-xs">Tag name</Label>
        <Input id="tag-name" className="h-8" value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} placeholder="e.g. Organisation" autoFocus />
      </div>
      <div className="space-y-1">
        <Label htmlFor="tag-options" className="text-xs">Options (comma-separated)</Label>
        <Input
          id="tag-options"
          className="h-8"
          value={editing.options}
          onChange={(e) => setEditing({ ...editing, options: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          placeholder="Razorpay, Cashfree, PayU"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
          <X className="h-4 w-4" />
          Cancel
        </Button>
        <Button size="sm" onClick={save} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Save
        </Button>
      </div>
    </div>
  )

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Tags</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Every lead shows its tags as dropdowns: Stage and Quality, plus the ones you add here (Organisation, Partner type…).
          Anyone can set a lead&apos;s tags from the lead or its pipeline card.
        </p>
        <ul className="space-y-1.5">
          {fields.map((f) =>
            editing?.id === f.id ? (
              <li key={f.id}>{form}</li>
            ) : (
              <li key={f.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{f.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{(f.options ?? []).join(', ')}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Edit tag ${f.label}`} onClick={() => setEditing({ id: f.id, label: f.label, options: (f.options ?? []).join(', ') })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete tag ${f.label}`} onClick={() => remove(f)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ),
          )}
          {fields.length === 0 && !editing && <p className="text-sm text-muted-foreground">No tags of your own yet.</p>}
        </ul>
        {editing?.id === null ? (
          form
        ) : (
          <Button size="sm" variant="outline" onClick={() => setEditing({ id: null, label: '', options: '' })}>
            <Plus className="h-3.5 w-3.5" />
            New tag
          </Button>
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
