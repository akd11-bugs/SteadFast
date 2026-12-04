'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Loader2, MoreHorizontal, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { FieldOption } from '@/lib/records/fieldTypes'
import { errorMessage, findOption, formatDate, monthCells, newOptionKey, recordTitle, ticketKey, type FieldDTO, type ObjectTypeDTO, type PersonDTO, type RecordDTO } from '@/lib/records/client'

const NONE = '__none__'

// Kanban over one status field. Native drag for mouse; the status menu on
// each card does the same move for keyboard and touch users.
export function RecordsBoard({
  object,
  fields,
  field,
  records,
  onMove,
  onEditStages,
  people,
  onAssign,
}: {
  object: ObjectTypeDTO
  fields: FieldDTO[]
  field: FieldDTO
  records: RecordDTO[]
  onMove: (id: string, option: string | null) => void
  people: PersonDTO[]
  // Admin/operations only: hands the ticket to another member (its owner).
  onAssign?: (id: string, ownerId: string) => void
  // Admins only: saves the field's new option list (the pipeline's stages).
  // reassign moves records off removed stages; undefined means none removed.
  onEditStages?: (options: FieldOption[], reassign?: string | null) => Promise<void>
}) {
  const [over, setOver] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ mode: 'edit' | 'new' | 'delete'; key?: string } | null>(null)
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
              <span className="truncate">{c.label}</span>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">{items.length}</span>
              {onEditStages && c.key !== NONE && (
                <StageMenu
                  label={c.label}
                  first={c.key === options[0]?.key}
                  last={c.key === options[options.length - 1]?.key}
                  onEdit={() => setEditing({ mode: 'edit', key: c.key })}
                  onDelete={() => setEditing({ mode: 'delete', key: c.key })}
                  onShift={(d) => {
                    const i = options.findIndex((o) => o.key === c.key)
                    const next = [...options]
                    ;[next[i], next[i + d]] = [next[i + d], next[i]]
                    onEditStages(next).catch(() => {}) // shown by the caller
                  }}
                />
              )}
            </header>
            <ul className="flex min-h-[4rem] flex-col gap-2 px-2 pb-2">
              {items.map((r) => (
                <TicketCard
                  key={r.id}
                  object={object}
                  fields={fields}
                  field={field}
                  record={r}
                  columns={columns}
                  column={columnOf(r)}
                  people={people}
                  onMove={onMove}
                  onAssign={onAssign}
                />
              ))}
            </ul>
          </section>
        )
      })}
      {onEditStages && (
        <div className="shrink-0">
          <Button variant="outline" size="sm" onClick={() => setEditing({ mode: 'new' })}>
            <Plus className="h-4 w-4" />
            Add stage
          </Button>
        </div>
      )}
      {onEditStages && editing && (
        <StageDialog
          key={`${editing.mode}:${editing.key ?? ''}`}
          mode={editing.mode}
          field={field}
          options={options}
          optionKey={editing.key}
          count={editing.key ? records.filter((r) => r.values[field.key] === editing.key).length : 0}
          onClose={() => setEditing(null)}
          onSave={onEditStages}
        />
      )}
    </div>
  )
}

function StageMenu({
  label,
  first,
  last,
  onEdit,
  onDelete,
  onShift,
}: {
  label: string
  first: boolean
  last: boolean
  onEdit: () => void
  onDelete: () => void
  onShift: (d: -1 | 1) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Stage options for ${label}`}>
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>Rename or recolour…</DropdownMenuItem>
        <DropdownMenuItem disabled={first} onSelect={() => onShift(-1)}>
          Move left
        </DropdownMenuItem>
        <DropdownMenuItem disabled={last} onSelect={() => onShift(1)}>
          Move right
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive" onSelect={onDelete}>
          Delete stage…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// One dialog for add, rename/recolour and delete. Delete asks where the
// stage's records go (the server moves them in the same transaction).
function StageDialog({
  mode,
  field,
  options,
  optionKey,
  count,
  onClose,
  onSave,
}: {
  mode: 'edit' | 'new' | 'delete'
  field: FieldDTO
  options: FieldOption[]
  optionKey?: string
  count: number
  onClose: () => void
  onSave: (options: FieldOption[], reassign?: string | null) => Promise<void>
}) {
  const current = options.find((o) => o.key === optionKey)
  const [label, setLabel] = useState(current?.label ?? '')
  const [color, setColor] = useState(current?.color ?? '#64748b')
  const others = options.filter((o) => o.key !== optionKey)
  const [target, setTarget] = useState(others[0]?.key ?? NONE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (mode === 'delete') await onSave(others, target === NONE ? null : target)
      else if (mode === 'new') await onSave([...options, { key: newOptionKey(), label: label.trim(), color }])
      else await onSave(options.map((o) => (o.key === optionKey ? { ...o, label: label.trim(), color } : o)))
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const title = mode === 'new' ? 'Add stage' : mode === 'edit' ? 'Edit stage' : `Delete “${current?.label ?? ''}”`
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === 'delete' ? `Records in this stage move to the stage you pick.` : `A stage of ${field.label}.`}
          </DialogDescription>
        </DialogHeader>
        <form id="stage-form" onSubmit={submit} className="space-y-3">
          {mode === 'delete' ? (
            <div className="space-y-1">
              <Label htmlFor="stage-target">Move its records to</Label>
              <Select value={target} onValueChange={setTarget}>
                <SelectTrigger id="stage-target">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {others.map((o) => (
                    <SelectItem key={o.key} value={o.key}>
                      {o.label}
                    </SelectItem>
                  ))}
                  {!field.required && <SelectItem value={NONE}>No {field.label.toLowerCase()}</SelectItem>}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {count} loaded record(s) are in this stage. Records beyond the board&apos;s first 100 move too.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor="stage-label">Name</Label>
                <Input id="stage-label" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} autoFocus />
              </div>
              <div className="space-y-1">
                <Label htmlFor="stage-color">Colour</Label>
                <input id="stage-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-16 cursor-pointer rounded border bg-background" />
              </div>
            </>
          )}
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
          <Button
            type="submit"
            form="stage-form"
            variant={mode === 'delete' ? 'destructive' : 'default'}
            disabled={busy || (mode !== 'delete' && !label.trim()) || (mode === 'delete' && field.required && others.length === 0)}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {mode === 'delete' ? 'Delete stage' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
}

function Avatar({ person }: { person?: PersonDTO }) {
  return (
    <span
      title={person ? `Assigned to ${person.name}` : 'Unassigned'}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-foreground"
    >
      {person ? initials(person.name) : '–'}
    </span>
  )
}

// One Jira-style card: key, title, priority (the object's first select field),
// due date (first date field, red when past) and the assignee (record owner).
function TicketCard({
  object,
  fields,
  field,
  record: r,
  columns,
  column,
  people,
  onMove,
  onAssign,
}: {
  object: ObjectTypeDTO
  fields: FieldDTO[]
  field: FieldDTO
  record: RecordDTO
  columns: { key: string; label: string }[]
  column: string
  people: PersonDTO[]
  onMove: (id: string, option: string | null) => void
  onAssign?: (id: string, ownerId: string) => void
}) {
  const title = recordTitle(fields, r.values, r.id)
  const key = ticketKey(object.name, r.number)
  const priorityField = fields.find((f) => f.type === 'select' && f.key !== field.key)
  const priority = priorityField ? findOption(priorityField.config, String(r.values[priorityField.key] ?? '')) : undefined
  const dueField = fields.find((f) => f.type === 'date')
  const due = dueField ? r.values[dueField.key] : null
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const overdue = typeof due === 'string' && due < today && !findOption(field.config, column)?.isWon
  const owner = people.find((p) => p.id === r.ownerId)

  return (
    <li
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', r.id)}
      className="space-y-2 rounded-md border bg-card p-3 text-sm shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="flex items-start gap-2">
        <Link href={`/records/${encodeURIComponent(object.key)}/${r.id}`} className="min-w-0 flex-1 font-medium leading-snug hover:underline">
          {title}
        </Link>
        {!onAssign && <Avatar person={owner} />}
      </div>
      {(priority || typeof due === 'string') && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {priority && (
            <span className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5">
              <span aria-hidden className="h-2 w-2 rounded-full bg-muted-foreground" style={priority.color ? { backgroundColor: priority.color } : undefined} />
              {priority.label}
            </span>
          )}
          {typeof due === 'string' && (
            <span className={`rounded px-1.5 py-0.5 ${overdue ? 'bg-destructive/10 font-medium text-destructive' : 'text-muted-foreground'}`}>
              {overdue ? 'Overdue · ' : 'Due '}
              {formatDate(due)}
            </span>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        {key && <span className="text-xs font-medium tabular-nums text-muted-foreground">{key}</span>}
        <Select value={column} onValueChange={(v) => v !== column && onMove(r.id, v === NONE ? null : v)}>
          <SelectTrigger className="ml-auto h-7 w-auto max-w-[8rem] text-xs" aria-label={`${field.label} of ${title}`}>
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
        {onAssign && (
          <Select value={r.ownerId ?? NONE} onValueChange={(v) => v !== NONE && v !== r.ownerId && onAssign(r.id, v)}>
            <SelectTrigger className="h-7 w-auto gap-1 px-1.5" aria-label={`Assignee of ${title}: ${owner?.name ?? 'unassigned'}`}>
              <Avatar person={owner} />
            </SelectTrigger>
            <SelectContent>
              {r.ownerId === null && (
                <SelectItem value={NONE} disabled>
                  Unassigned
                </SelectItem>
              )}
              {people
                .filter((p) => p.isActive || p.id === r.ownerId)
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </li>
  )
}
