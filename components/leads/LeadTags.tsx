'use client'

import { useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { LeadFieldOption } from '@/lib/hooks/usePipelineConfig'
import type { BoardColumn } from '@/lib/boardColumns'
import { boardColumnFor, QUALITY_LEVELS, QUALITY_LABELS, type Lead } from '@/lib/types'
import { cn } from '@/lib/utils'

export function customValues(lead: Lead): Record<string, unknown> {
  try {
    return lead.customFieldsJson ? JSON.parse(lead.customFieldsJson) : {}
  } catch {
    return {}
  }
}

/**
 * A lead's tags: one dropdown chip each for Stage, Quality and every dropdown
 * the org's admins added (Settings → Pipeline → Tags, stored as select-type
 * custom fields). Picking a value saves at once; Stage hands off to the
 * caller because a stage change needs a remark.
 */
export function LeadTags({
  lead,
  fields,
  columns,
  onStageSelect,
  onPatch,
  compact,
}: {
  lead: Lead
  fields: LeadFieldOption[]
  columns?: BoardColumn[]
  onStageSelect?: (key: string, label: string) => void
  onPatch: (patch: Record<string, unknown>) => Promise<boolean>
  compact?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const values = customValues(lead)
  const dropdowns = fields.filter((f) => f.type === 'select' && f.options?.length)
  const set = dropdowns.filter((f) => values[f.key] != null && values[f.key] !== '')
  const unset = dropdowns.filter((f) => !set.includes(f))

  async function save(patch: Record<string, unknown>) {
    setBusy(true)
    await onPatch(patch)
    setBusy(false)
  }

  const stageKey = boardColumnFor(lead)
  const stage = columns?.find((c) => c.key === stageKey)

  return (
    <div className="flex flex-wrap items-center gap-1">
      {onStageSelect && columns && (
        <Chip label="Stage" value={stage?.label ?? stageKey} color={stage?.color} compact={compact} disabled={busy}>
          {columns.map((c) => (
            <Option key={c.key} on={c.key === stageKey} onSelect={() => c.key !== stageKey && onStageSelect(c.key, c.label)}>
              {c.label}
            </Option>
          ))}
        </Chip>
      )}
      <Chip label="Quality" value={QUALITY_LABELS[lead.quality as keyof typeof QUALITY_LABELS] ?? lead.quality} compact={compact} disabled={busy}>
        {QUALITY_LEVELS.map((q) => (
          <Option key={q} on={q === lead.quality} onSelect={() => q !== lead.quality && save({ quality: q })}>
            {QUALITY_LABELS[q]}
          </Option>
        ))}
      </Chip>
      {set.map((f) => (
        <Chip key={f.key} label={f.label} value={String(values[f.key])} compact={compact} disabled={busy}>
          {f.options!.map((o) => (
            <Option key={o} on={o === values[f.key]} onSelect={() => o !== values[f.key] && save({ customFields: { [f.key]: o } })}>
              {o}
            </Option>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-muted-foreground" onSelect={() => save({ customFields: { [f.key]: null } })}>
            Remove tag
          </DropdownMenuItem>
        </Chip>
      ))}
      {unset.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={busy}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border border-dashed text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              compact ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-xs',
            )}
            aria-label="Add a tag"
          >
            <Plus className="h-3 w-3" />
            {!compact && 'Add tag'}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 w-56 overflow-y-auto">
            {unset.map((f, i) => (
              <div key={f.key}>
                {i > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-xs text-muted-foreground">{f.label}</DropdownMenuLabel>
                {f.options!.map((o) => (
                  <DropdownMenuItem key={o} onSelect={() => save({ customFields: { [f.key]: o } })}>
                    {o}
                  </DropdownMenuItem>
                ))}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

function Chip({
  label,
  value,
  color,
  compact,
  disabled,
  children,
}: {
  label: string
  value: string
  color?: string | null
  compact?: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className={cn(
          'inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          compact ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-xs',
        )}
        aria-label={`${label}: ${value}. Change`}
      >
        {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />}
        {!compact && <span className="text-muted-foreground">{label}:</span>}
        <span className="truncate font-medium">{value}</span>
        {!compact && <ChevronDown className="h-3 w-3 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 w-52 overflow-y-auto">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Option({ on, onSelect, children }: { on: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <DropdownMenuItem onSelect={onSelect}>
      <span className="flex-1 truncate">{children}</span>
      {on && <Check className="h-3.5 w-3.5" aria-label="Current" />}
    </DropdownMenuItem>
  )
}
