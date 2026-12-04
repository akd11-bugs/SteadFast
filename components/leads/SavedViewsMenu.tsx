'use client'

import { useEffect, useState } from 'react'
import { Bookmark, Trash2, Plus, Check, X, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

// LeadViewFilters kept as the concrete shape the Leads table actually saves
// (search/stageFilter/sourceFilter/sortKey, now also columns/calculations —
// see LeadsTable.tsx) — SavedViewsMenu itself is generic (see below) so the
// same component also serves the Companies list with its own filter shape.
export interface LeadViewFilters {
  search: string
  stageFilter: string
  sourceFilter: string
  sortKey: string
  columns?: string[]
  calculations?: Record<string, string>
  // Per-field filters (lib/leadColumnFilters.ts); older views have none.
  fieldFilters?: import('@/lib/leadColumnFilters').ColumnFilter[]
  // A fixed set of lead ids — how the whiteboard's "save a circled group of
  // notes as a segment" action creates a view. When present, the leads page
  // shows exactly these leads and ignores stageFilter/sourceFilter/search;
  // a predicate-based view never sets this.
  leadIds?: string[]
}

interface SavedView<TFilters> {
  id: string
  name: string
  filters: TFilters
  shared?: boolean
  mine?: boolean
}

export function SavedViewsMenu<TFilters>({
  viewType,
  filters,
  onApply,
  canShare = false,
}: {
  // "leads" | "companies" — see SavedView.viewType in prisma/schema.prisma;
  // one model, one component, scoped by this so each table's saved views
  // never leak into the other's list.
  viewType: string
  filters: TFilters
  onApply: (filters: TFilters) => void
  // Admins on record tables may save a view for the whole org.
  canShare?: boolean
}) {
  const [views, setViews] = useState<SavedView<TFilters>[]>([])
  const [showSaveForm, setShowSaveForm] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [share, setShare] = useState(false)

  useEffect(() => {
    fetch(`/api/views?type=${viewType}`)
      .then((res) => (res.ok ? res.json() : { views: [] }))
      .then((data) => setViews(data.views ?? []))
      .catch(() => {})
  }, [viewType])

  async function saveCurrentView() {
    const trimmed = name.trim()
    if (!trimmed) return
    setSaving(true)
    try {
      const res = await fetch('/api/views', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: trimmed, filters, viewType, shared: canShare && share }),
      })
      if (res.ok) {
        const { view } = await res.json()
        setViews((prev) => [view, ...prev])
        setName('')
        setShare(false)
        setShowSaveForm(false)
      }
    } finally {
      setSaving(false)
    }
  }

  async function deleteView(id: string) {
    setViews((prev) => prev.filter((v) => v.id !== id))
    await fetch(`/api/views/${id}`, { method: 'DELETE' })
  }

  return (
    <div className="flex items-center gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9">
            <Bookmark className="h-3.5 w-3.5" />
            Views
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuLabel>Saved views</DropdownMenuLabel>
          {views.length === 0 && (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">No saved views yet.</p>
          )}
          {views.map((view) => (
            <DropdownMenuItem key={view.id} onSelect={() => onApply(view.filters)} className="justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                {view.shared && <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Shared with everyone" />}
                <span className="truncate">{view.name}</span>
              </span>
              {(view.mine !== false || (view.shared && canShare)) && <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  deleteView(view.id)
                }}
                className="text-muted-foreground hover:text-destructive"
                aria-label={`Delete view ${view.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault()
              setShowSaveForm(true)
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Save current view…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {showSaveForm && (
        <div className="flex items-center gap-1">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveCurrentView()
              if (e.key === 'Escape') setShowSaveForm(false)
            }}
            placeholder="View name…"
            className="h-9 w-40"
          />
          {canShare && (
            <label className="flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
              Share with everyone
            </label>
          )}
          <Button size="icon" variant="outline" className="h-9 w-9" disabled={saving || !name.trim()} onClick={saveCurrentView}>
            <Check className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => setShowSaveForm(false)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  )
}
