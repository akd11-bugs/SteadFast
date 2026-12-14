'use client'

import { useMemo, useState } from 'react'
import { Filter, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn, formatDate } from '@/lib/utils'
import type { TableColumn } from '@/lib/tableColumns'
import { EMPTY_LABEL, filterValue, type ColumnFilter } from '@/lib/leadColumnFilters'

type TextOp = 'contains' | 'empty' | 'not_empty'

// "Add filter" for any lead field: text contains / empty, pick-any-of for
// choice fields, from-to ranges for numbers and dates. Filters AND together.
export function LeadFilterBar<T>({
  columns,
  rows,
  filters,
  onChange,
}: {
  columns: TableColumn<T>[]
  rows: T[]
  filters: ColumnFilter[]
  onChange: (f: ColumnFilter[]) => void
}) {
  const [key, setKey] = useState('')
  const [textOp, setTextOp] = useState<TextOp>('contains')
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const col = columns.find((c) => c.key === key)

  // Choice values come from the leads themselves, so custom stages, owners and
  // custom select options all appear without a separate list.
  const choices = useMemo(() => {
    if (!col || col.type !== 'select') return []
    const seen = new Set<string>()
    for (const r of rows) {
      const many = col.getFilterValues?.(r)
      if (many) {
        if (many.length) many.forEach((x) => seen.add(x))
        else seen.add(EMPTY_LABEL)
        continue
      }
      const v = filterValue(col, r)
      seen.add(v === null ? EMPTY_LABEL : String(v))
    }
    return [...seen].sort((a, b) => (a === EMPTY_LABEL ? 1 : b === EMPTY_LABEL ? -1 : a.localeCompare(b)))
  }, [col, rows])

  function pick(k: string) {
    setKey(k)
    setTextOp('contains')
    setText('')
    setPicked([])
    setMin('')
    setMax('')
  }

  const draft: ColumnFilter | null = !col
    ? null
    : col.type === 'select'
      ? picked.length
        ? { key: col.key, op: 'in', values: picked }
        : null
      : col.type === 'number' || col.type === 'date'
        ? min || max
          ? { key: col.key, op: 'between', ...(min ? { min } : {}), ...(max ? { max } : {}) }
          : null
        : textOp === 'contains'
          ? text.trim()
            ? { key: col.key, op: 'contains', value: text.trim() }
            : null
          : { key: col.key, op: textOp }

  function add() {
    if (!draft) return
    // One filter per field: a new one replaces the old.
    onChange([...filters.filter((f) => f.key !== draft.key), draft])
    pick('')
  }

  function describe(f: ColumnFilter): string {
    const c = columns.find((x) => x.key === f.key)
    const label = c?.label ?? f.key
    const show = (v: string) => (c?.type === 'date' ? formatDate(`${v}T00:00:00+05:30`) : Number(v).toLocaleString('en-IN'))
    switch (f.op) {
      case 'contains':
        return `${label} contains “${f.value}”`
      case 'empty':
        return `${label} is empty`
      case 'not_empty':
        return `${label} is not empty`
      case 'in':
        return `${label}: ${f.values.map((v) => (v === EMPTY_LABEL ? 'empty' : v)).join(', ')}`
      case 'between':
        return f.min && f.max ? `${label}: ${show(f.min)} – ${show(f.max)}` : f.min ? `${label} from ${show(f.min)}` : `${label} up to ${show(f.max ?? '')}`
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={key} onValueChange={pick}>
          <SelectTrigger className="h-8 w-auto min-w-[9rem]" aria-label="Add filter on field">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <SelectValue placeholder="Add filter…" />
          </SelectTrigger>
          <SelectContent>
            {columns.map((c) => (
              <SelectItem key={c.key} value={c.key}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {col && (col.type === 'text' || !col.type) && (
          <>
            <Select value={textOp} onValueChange={(v) => setTextOp(v as TextOp)}>
              <SelectTrigger className="h-8 w-auto" aria-label="Condition">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="contains">contains</SelectItem>
                <SelectItem value="empty">is empty</SelectItem>
                <SelectItem value="not_empty">is not empty</SelectItem>
              </SelectContent>
            </Select>
            {textOp === 'contains' && (
              <Input
                className="h-8 w-48"
                aria-label={`${col.label} contains`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
                autoFocus
              />
            )}
          </>
        )}

        {col && (col.type === 'number' || col.type === 'date') && (
          <>
            <Input
              className="h-8 w-40"
              type={col.type === 'date' ? 'date' : 'text'}
              inputMode={col.type === 'number' ? 'decimal' : undefined}
              placeholder="From"
              aria-label={`${col.label} from`}
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
            <span className="text-sm text-muted-foreground">to</span>
            <Input
              className="h-8 w-40"
              type={col.type === 'date' ? 'date' : 'text'}
              inputMode={col.type === 'number' ? 'decimal' : undefined}
              placeholder="To"
              aria-label={`${col.label} to`}
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </>
        )}

        {col && (
          <>
            <Button size="sm" className="h-8" onClick={add} disabled={!draft}>
              <Plus className="h-3.5 w-3.5" />
              Apply
            </Button>
            <Button size="sm" variant="ghost" className="h-8" onClick={() => pick('')}>
              Cancel
            </Button>
          </>
        )}
      </div>

      {col?.type === 'select' && (
        <div role="group" aria-label={`${col.label} values`} className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-md border p-2">
          {choices.length === 0 && <span className="text-xs text-muted-foreground">No values in these leads.</span>}
          {choices.map((v) => {
            const on = picked.includes(v)
            return (
              <button
                key={v}
                type="button"
                aria-pressed={on}
                onClick={() => setPicked((p) => (on ? p.filter((x) => x !== v) : [...p, v]))}
                className={cn(
                  'rounded-md border px-2 py-1 text-xs',
                  on ? 'border-primary bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {v === EMPTY_LABEL ? '(empty)' : v}
              </button>
            )
          })}
        </div>
      )}

      {filters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {filters.map((f) => (
            <span key={f.key} className="inline-flex items-center gap-1 rounded-md border bg-muted/40 py-0.5 pl-2 pr-1 text-xs">
              {describe(f)}
              <button
                type="button"
                aria-label={`Remove filter: ${describe(f)}`}
                className="rounded p-0.5 hover:bg-muted"
                onClick={() => onChange(filters.filter((x) => x.key !== f.key))}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => onChange([])}>
            Clear all
          </button>
        </div>
      )}
    </div>
  )
}
