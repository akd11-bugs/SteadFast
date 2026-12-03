'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { monthCells, recordTitle, type FieldDTO, type ObjectTypeDTO, type RecordDTO } from '@/lib/records/client'

const NONE = '__none__'

// Kanban over one status field. Native drag for mouse; the status menu on
// each card does the same move for keyboard and touch users.
export function RecordsBoard({
  object,
  fields,
  field,
  records,
  onMove,
}: {
  object: ObjectTypeDTO
  fields: FieldDTO[]
  field: FieldDTO
  records: RecordDTO[]
  onMove: (id: string, option: string | null) => void
}) {
  const [over, setOver] = useState<string | null>(null)
  const options = field.config.options ?? []
  const known = new Set(options.map((o) => o.key))
  const columns = [
    ...options.map((o) => ({ key: o.key, label: o.label, color: o.color })),
    // Records with no value, or a value whose option was deleted, stay visible.
    { key: NONE, label: `No ${field.label.toLowerCase()}`, color: undefined },
  ]
  const columnOf = (r: RecordDTO) => {
    const v = r.values[field.key]
    return typeof v === 'string' && known.has(v) ? v : NONE
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {columns.map((c) => {
        const items = records.filter((r) => columnOf(r) === c.key)
        if (c.key === NONE && items.length === 0) return null
        return (
          <section
            key={c.key}
            aria-label={c.label}
            className={`flex w-72 shrink-0 flex-col rounded-md border bg-muted/30 ${over === c.key ? 'ring-2 ring-ring' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(c.key)
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              const id = e.dataTransfer.getData('text/plain')
              const r = records.find((x) => x.id === id)
              if (r && columnOf(r) !== c.key) onMove(id, c.key === NONE ? null : c.key)
            }}
          >
            <header className="flex items-center gap-2 px-3 py-2 text-sm font-medium">
              <span aria-hidden className="h-2 w-2 rounded-full bg-muted-foreground" style={c.color ? { backgroundColor: c.color } : undefined} />
              {c.label}
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">{items.length}</span>
            </header>
            <ul className="flex min-h-[4rem] flex-col gap-2 px-2 pb-2">
              {items.map((r) => (
                <li
                  key={r.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', r.id)}
                  className="space-y-2 rounded-md border bg-card p-3 text-sm shadow-sm"
                >
                  <Link href={`/records/${encodeURIComponent(object.key)}/${r.id}`} className="block font-medium hover:underline">
                    {recordTitle(fields, r.values, r.id)}
                  </Link>
                  <Select value={columnOf(r)} onValueChange={(v) => v !== columnOf(r) && onMove(r.id, v === NONE ? null : v)}>
                    <SelectTrigger className="h-7 text-xs" aria-label={`${field.label} of ${recordTitle(fields, r.values, r.id)}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {columns.map((o) => (
                        <SelectItem key={o.key} value={o.key}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

// Month grid over one date field. The caller fetches only this month's range.
export function RecordsCalendar({
  object,
  fields,
  field,
  records,
  year,
  month,
  onMonth,
}: {
  object: ObjectTypeDTO
  fields: FieldDTO[]
  field: FieldDTO
  records: RecordDTO[]
  year: number
  month: number
  onMonth: (year: number, month: number) => void
}) {
  const cells = monthCells(year, month)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const label = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month, 1)))
  const step = (d: number) => {
    const n = new Date(Date.UTC(year, month + d, 1))
    onMonth(n.getUTCFullYear(), n.getUTCMonth())
  }
  const inMonth = (ymd: string) => Number(ymd.slice(5, 7)) - 1 === month

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Previous month" onClick={() => step(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-[9rem] text-center text-sm font-medium">{label}</span>
        <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Next month" onClick={() => step(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[42rem] grid-cols-7 overflow-hidden rounded-md border text-sm">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="border-b bg-muted/50 px-2 py-1 text-xs font-medium text-muted-foreground">
              {d}
            </div>
          ))}
          {cells.map((ymd) => {
            const items = records.filter((r) => r.values[field.key] === ymd)
            return (
              <div key={ymd} className={`min-h-[6rem] border-b border-r p-1 ${inMonth(ymd) ? '' : 'bg-muted/30 text-muted-foreground'}`}>
                <div className={`mb-1 text-xs ${ymd === today ? 'font-semibold text-primary' : ''}`}>{Number(ymd.slice(8))}</div>
                <ul className="space-y-1">
                  {items.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/records/${encodeURIComponent(object.key)}/${r.id}`}
                        className="block truncate rounded bg-primary/10 px-1.5 py-0.5 text-xs hover:bg-primary/20"
                      >
                        {recordTitle(fields, r.values, r.id)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
