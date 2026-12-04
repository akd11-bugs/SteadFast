'use client'

import { useEffect, useState } from 'react'
import { Loader2, MoreHorizontal, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { Widget, WidgetType } from '@/lib/records/dashboard'
import { api, errorMessage, formatCurrency, formatNumber, newOptionKey, type FieldDTO, type PersonDTO } from '@/lib/records/client'

export interface DashboardObject {
  id: string
  key: string
  name: string
  fields: FieldDTO[]
}

const TYPE_LABEL: Record<WidgetType, string> = { number: 'Number', bar: 'Bar chart', funnel: 'Funnel', progress: 'Progress bar' }
const GROUPABLE = new Set(['status', 'select', 'person', 'checkbox'])
const STAGED = new Set(['status', 'select'])
const NUMERIC = new Set(['number', 'currency'])

export function RecordsDashboard({
  initial,
  objects,
  people,
  admin,
}: {
  initial: Widget[]
  objects: DashboardObject[]
  people: PersonDTO[]
  admin: boolean
}) {
  const [widgets, setWidgets] = useState(initial)
  const [editing, setEditing] = useState<Widget | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const byId = new Map(objects.map((o) => [o.id, o]))

  async function save(next: Widget[]) {
    setError(null)
    try {
      const res = await api<{ widgets: Widget[] }>('/api/dashboard', { method: 'PUT', body: { widgets: next } })
      setWidgets(res.widgets)
    } catch (e) {
      setError(errorMessage(e))
      throw e
    }
  }
  const shift = (i: number, d: -1 | 1) => {
    const next = [...widgets]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    save(next).catch(() => {})
  }

  if (!widgets.length && !admin) return null
  return (
    <section className="space-y-3" aria-label="Dashboard">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Dashboard</h2>
        {admin && objects.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" />
            Add widget
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {widgets.length === 0 ? (
        <p className="text-sm text-muted-foreground">No widgets yet. Add one to chart any record type.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {widgets.map((w, i) => (
            <WidgetCard
              key={w.id}
              widget={w}
              object={byId.get(w.objectTypeId)}
              people={people}
              menu={
                admin && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Options for ${w.title}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(w)}>Edit…</DropdownMenuItem>
                      <DropdownMenuItem disabled={i === 0} onSelect={() => shift(i, -1)}>
                        Move earlier
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={i === widgets.length - 1} onSelect={() => shift(i, 1)}>
                        Move later
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive" onSelect={() => save(widgets.filter((x) => x.id !== w.id)).catch(() => {})}>
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              }
            />
          ))}
        </div>
      )}
      {editing && (
        <WidgetDialog
          key={editing === 'new' ? 'new' : editing.id}
          initial={editing === 'new' ? null : editing}
          objects={objects}
          onClose={() => setEditing(null)}
          onSave={(w) => save(editing === 'new' ? [...widgets, w] : widgets.map((x) => (x.id === w.id ? w : x)))}
        />
      )}
    </section>
  )
}

interface Bucket {
  key: string
  label: string
  color?: string
  value: number
}

// Buckets come from the field's own options first, so a stage with no records
// still shows (at 0) and a new stage can never be silently dropped.
function buckets(field: FieldDTO, rows: { key: string | null; value: number }[], people: PersonDTO[]): Bucket[] {
  const got = new Map(rows.map((r) => [r.key ?? '', r.value]))
  const out: Bucket[] = []
  const used = new Set<string>()
  const add = (key: string, label: string, color?: string) => {
    used.add(key)
    out.push({ key, label, color, value: got.get(key) ?? 0 })
  }
  if (STAGED.has(field.type)) for (const o of field.config.options ?? []) add(o.key, o.label, o.color)
  else if (field.type === 'checkbox') {
    add('true', 'Yes')
    add('false', 'No')
  } else for (const r of rows) if (r.key) add(r.key, people.find((p) => p.id === r.key)?.name ?? 'Unknown person')
  const rest = rows.filter((r) => !used.has(r.key ?? '')).reduce((n, r) => n + r.value, 0)
  if (rest) out.push({ key: '', label: `No ${field.label.toLowerCase()}`, value: rest })
  return field.type === 'person' ? out.sort((a, b) => b.value - a.value) : out
}

function WidgetCard({
  widget,
  object,
  people,
  menu,
}: {
  widget: Widget
  object: DashboardObject | undefined
  people: PersonDTO[]
  menu: React.ReactNode
}) {
  const [rows, setRows] = useState<{ key: string | null; value: number }[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const objectId = object?.id
  const spec = JSON.stringify({ groupBy: widget.groupBy, measure: widget.measure, measureField: widget.measureField, filters: widget.filters ?? [] })

  useEffect(() => {
    if (!objectId) return
    const ctrl = new AbortController()
    setError(null)
    api<{ rows: { key: string | null; value: number }[] }>(`/api/objects/${objectId}/aggregate`, { method: 'POST', body: JSON.parse(spec), signal: ctrl.signal })
      .then((d) => setRows(d.rows))
      .catch((e) => !ctrl.signal.aborted && setError(errorMessage(e)))
    return () => ctrl.abort()
  }, [objectId, spec])

  const measureField = object?.fields.find((f) => f.key === widget.measureField)
  const fmt = (n: number) =>
    measureField?.type === 'currency' ? formatCurrency(n, measureField.config.currency) : formatNumber(Math.round(n * 100) / 100)
  const groupField = object?.fields.find((f) => f.key === widget.groupBy)

  let body: React.ReactNode
  if (!object) body = <p className="text-sm text-muted-foreground">This record type was deleted.</p>
  else if (error) body = <p className="text-sm text-destructive">{error}</p>
  else if (!rows) body = <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />
  else if (widget.type === 'number') body = <p className="text-3xl font-semibold tabular-nums">{fmt(rows[0]?.value ?? 0)}</p>
  else if (!groupField) body = <p className="text-sm text-muted-foreground">The grouping field was deleted.</p>
  else {
    const bs = buckets(groupField, rows, people)
    const total = bs.reduce((n, b) => n + b.value, 0)
    const max = Math.max(1, ...bs.map((b) => b.value))
    if (widget.type === 'progress') {
      body = (
        <div className="space-y-2">
          <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={bs.map((b) => `${b.label} ${fmt(b.value)}`).join(', ')}>
            {total > 0 &&
              bs.map((b) => (
                <div key={b.key} className="h-full bg-primary" style={{ width: `${(b.value / total) * 100}%`, ...(b.color ? { backgroundColor: b.color } : {}) }} />
              ))}
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {bs.map((b) => (
              <li key={b.key} className="flex items-center gap-1">
                <span aria-hidden className="h-2 w-2 rounded-full bg-primary" style={b.color ? { backgroundColor: b.color } : undefined} />
                {b.label} <span className="tabular-nums text-foreground">{total ? Math.round((b.value / total) * 100) : 0}%</span>
              </li>
            ))}
          </ul>
        </div>
      )
    } else {
      const first = bs[0]?.value ?? 0
      body = (
        <ul className="space-y-1.5 text-sm">
          {bs.map((b) => (
            <li key={b.key} className="space-y-0.5">
              <div className="flex justify-between gap-2">
                <span className="truncate">{b.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {fmt(b.value)}
                  {widget.type === 'funnel' && first > 0 && b !== bs[0] ? ` · ${Math.round((b.value / first) * 100)}%` : ''}
                </span>
              </div>
              <div className="h-2 rounded bg-muted">
                <div className="h-2 rounded bg-primary" style={{ width: `${(b.value / max) * 100}%`, ...(b.color ? { backgroundColor: b.color } : {}) }} />
              </div>
            </li>
          ))}
        </ul>
      )
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0 p-4 pb-2 md:p-5 md:pb-2">
        <div className="min-w-0">
          <CardTitle className="truncate text-sm font-medium">{widget.title}</CardTitle>
          <p className="truncate text-xs text-muted-foreground">{object?.name ?? '—'}</p>
        </div>
        {menu}
      </CardHeader>
      <CardContent className="p-4 pt-0 md:p-5 md:pt-0">{body}</CardContent>
    </Card>
  )
}

function WidgetDialog({
  initial,
  objects,
  onClose,
  onSave,
}: {
  initial: Widget | null
  objects: DashboardObject[]
  onClose: () => void
  onSave: (w: Widget) => Promise<void>
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [type, setType] = useState<WidgetType>(initial?.type ?? 'bar')
  const [objectId, setObjectId] = useState(initial?.objectTypeId ?? objects[0]?.id ?? '')
  const [groupBy, setGroupBy] = useState(initial?.groupBy ?? '')
  const [measure, setMeasure] = useState<Widget['measure']>(initial?.measure ?? 'count')
  const [measureField, setMeasureField] = useState(initial?.measureField ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fields = objects.find((o) => o.id === objectId)?.fields ?? []
  const groupChoices = fields.filter((f) => (type === 'bar' ? GROUPABLE : STAGED).has(f.type))
  const numberChoices = fields.filter((f) => NUMERIC.has(f.type))
  const group = groupChoices.some((f) => f.key === groupBy) ? groupBy : (groupChoices[0]?.key ?? '')
  const mField = numberChoices.some((f) => f.key === measureField) ? measureField : (numberChoices[0]?.key ?? '')
  const ready = title.trim() && objectId && (type === 'number' || group) && (measure === 'count' || mField)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    setError(null)
    try {
      await onSave({
        id: initial?.id ?? newOptionKey(),
        type,
        title: title.trim(),
        objectTypeId: objectId,
        measure,
        ...(type !== 'number' ? { groupBy: group } : {}),
        ...(measure !== 'count' ? { measureField: mField } : {}),
        ...(initial?.filters ? { filters: initial.filters } : {}),
      })
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const pick = (id: string, label: string, value: string, onChange: (v: string) => void, items: { key: string; label: string }[]) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="None available" />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.key} value={i.key}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? 'Edit widget' : 'Add widget'}</DialogTitle>
          <DialogDescription>Everyone in your organisation sees the dashboard; each person&apos;s numbers cover only records they can see.</DialogDescription>
        </DialogHeader>
        <form id="widget-form" onSubmit={submit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="w-title">Title</Label>
            <Input id="w-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          {pick('w-type', 'Type', type, (v) => setType(v as WidgetType), Object.entries(TYPE_LABEL).map(([key, label]) => ({ key, label })))}
          {pick('w-object', 'Record type', objectId, setObjectId, objects.map((o) => ({ key: o.id, label: o.name })))}
          {type !== 'number' &&
            pick('w-group', type === 'bar' ? 'Group by' : 'Stages from', group, setGroupBy, groupChoices.map((f) => ({ key: f.key, label: f.label })))}
          {pick('w-measure', 'Measure', measure, (v) => setMeasure(v as Widget['measure']), [
            { key: 'count', label: 'Count of records' },
            { key: 'sum', label: 'Sum of…' },
            { key: 'avg', label: 'Average of…' },
          ])}
          {measure !== 'count' && pick('w-mfield', 'Of field', mField, setMeasureField, numberChoices.map((f) => ({ key: f.key, label: f.label })))}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="widget-form" disabled={busy || !ready}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
