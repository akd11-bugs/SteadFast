'use client'

import { useState } from 'react'
import { Check, Plus, Tag as TagIcon, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { LeadTag } from '@/lib/types'
import { cn } from '@/lib/utils'

export function TagChip({ tag, onRemove, small }: { tag: LeadTag; onRemove?: () => void; small?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border font-medium',
        small ? 'px-1.5 py-0 text-[10px]' : 'px-2 py-0.5 text-xs',
      )}
      style={{ borderColor: `${tag.color}66`, backgroundColor: `${tag.color}1a`, color: tag.color }}
    >
      <span className="truncate">{tag.name}</span>
      {onRemove && (
        <button type="button" className="rounded-full hover:bg-black/10" aria-label={`Remove tag ${tag.name}`} onClick={onRemove}>
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  )
}

// Add or remove a lead's tags. Saves straight away (one PATCH of the whole
// list) and rolls back if the save fails. Typing a new name creates the tag.
export function TagPicker({
  leadId,
  tags,
  onChange,
  compact,
}: {
  leadId: string
  tags: LeadTag[]
  onChange: (tags: LeadTag[]) => void
  compact?: boolean
}) {
  const [orgTags, setOrgTags] = useState<LeadTag[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  function load() {
    if (orgTags) return
    fetch('/api/tags')
      .then((r) => r.json())
      .then((d) => setOrgTags(d.tags ?? []))
      .catch(() => setOrgTags([]))
  }

  async function save(next: LeadTag[]) {
    const previous = tags
    onChange(next)
    setError(null)
    const res = await fetch(`/api/leads/${leadId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tagIds: next.map((t) => t.id) }),
    }).catch(() => null)
    if (!res?.ok) {
      onChange(previous)
      setError((await res?.json().catch(() => null))?.error ?? 'Could not save tags')
    }
  }

  function toggle(tag: LeadTag) {
    save(tags.some((t) => t.id === tag.id) ? tags.filter((t) => t.id !== tag.id) : [...tags, tag])
  }

  async function create(name: string) {
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    }).catch(() => null)
    const d = await res?.json().catch(() => null)
    if (!res?.ok || !d?.tag) return setError(d?.error ?? 'Could not create the tag')
    setOrgTags((prev) => (prev && !prev.some((t) => t.id === d.tag.id) ? [...prev, d.tag].sort((a, b) => a.name.localeCompare(b.name)) : prev))
    setQuery('')
    if (!tags.some((t) => t.id === d.tag.id)) save([...tags, d.tag])
  }

  const q = query.trim()
  const shown = (orgTags ?? []).filter((t) => t.name.toLowerCase().includes(q.toLowerCase()))
  const exact = (orgTags ?? []).some((t) => t.name.toLowerCase() === q.toLowerCase())

  return (
    <div className="flex flex-wrap items-center gap-1">
      {tags.map((t) => (
        <TagChip key={t.id} tag={t} small={compact} onRemove={compact ? undefined : () => toggle(t)} />
      ))}
      <DropdownMenu onOpenChange={(open) => open && load()}>
        <DropdownMenuTrigger
          className={cn(
            'inline-flex items-center gap-1 rounded-full border border-dashed text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            compact ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-xs',
          )}
          aria-label="Add or remove tags"
        >
          {compact ? <TagIcon className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
          {!compact && 'Tag'}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <div className="p-1">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Keep typing in the box instead of the menu's jump-to-item keys.
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter' && q && !exact) create(q)
              }}
              placeholder="Find or create a tag…"
              className="h-8"
              aria-label="Find or create a tag"
              autoFocus
            />
          </div>
          {orgTags === null && <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</p>}
          <div className="max-h-56 overflow-y-auto">
            {shown.map((t) => {
              const on = tags.some((x) => x.id === t.id)
              return (
                <DropdownMenuItem key={t.id} onSelect={(e) => (e.preventDefault(), toggle(t))}>
                  <span className="mr-2 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: t.color }} aria-hidden="true" />
                  <span className="flex-1 truncate">{t.name}</span>
                  {on && <Check className="h-3.5 w-3.5" aria-label="On" />}
                </DropdownMenuItem>
              )
            })}
          </div>
          {q && !exact && orgTags !== null && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={(e) => (e.preventDefault(), create(q))}>
                <Plus className="mr-2 h-3.5 w-3.5" />
                Create “{q}”
              </DropdownMenuItem>
            </>
          )}
          {orgTags !== null && orgTags.length === 0 && !q && (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">No tags yet. Type a name, e.g. Partner or Reseller.</p>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && (
        <span className="text-xs text-destructive" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
