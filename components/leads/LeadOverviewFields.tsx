'use client'

import { useState } from 'react'
import { Loader2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CustomFieldsSection } from './CustomFieldsSection'
import type { LeadFieldOption, PipelineChoice } from '@/lib/hooks/usePipelineConfig'
import type { BoardColumn } from '@/lib/boardColumns'
import { formatCurrency, formatDate } from '@/lib/utils'
import {
  boardColumnFor,
  isSafeUrl,
  SOURCES,
  SOURCE_LABELS,
  QUALITY_LEVELS,
  QUALITY_LABELS,
  LEAD_TYPES,
  LEAD_TYPE_LABELS,
  BUSINESS_TYPES,
  BUSINESS_TYPE_LABELS,
  type Lead,
} from '@/lib/types'

type Draft = ReturnType<typeof draftFrom>

function draftFrom(lead: Lead) {
  return {
    email: lead.email,
    phone: lead.phone ?? '',
    poc: lead.person?.name ?? '',
    website: lead.website ?? '',
    industry: lead.industry ?? '',
    businessType: lead.businessType ?? '',
    source: lead.source as string,
    type: lead.type as string,
    quality: lead.quality as string,
    effort: lead.effort as string,
    estimatedVolume: String(lead.estimatedVolume),
    expectedCloseDate: lead.expectedCloseDate ? String(lead.expectedCloseDate).slice(0, 10) : '',
    painPoints: lead.painPoints,
    whatTheyWant: lead.whatTheyWant,
    notes: lead.notes,
    pipelineId: lead.pipelineId ?? '',
  }
}

// Turns the edited draft into a PATCH body holding only what changed, so one
// Save is one request and untouched fields are never rewritten.
export function overviewPatch(lead: Lead, draft: Draft): Record<string, unknown> | string {
  const before = draftFrom(lead)
  const patch: Record<string, unknown> = {}
  for (const key of Object.keys(draft) as (keyof Draft)[]) {
    if (draft[key] === before[key]) continue
    const v = draft[key].trim()
    if (key === 'email') {
      if (!v) return 'Email is required.'
      patch.email = v
    } else if (key === 'estimatedVolume') {
      const n = Number(v || 0)
      if (!Number.isFinite(n) || n < 0) return 'Est. volume must be a number of 0 or more.'
      patch.estimatedVolume = n
    } else if (key === 'expectedCloseDate') {
      patch.expectedCloseDate = v ? new Date(`${v}T00:00:00+05:30`).toISOString() : null
    } else if (key === 'painPoints' || key === 'whatTheyWant' || key === 'notes' || key === 'source' || key === 'type' || key === 'quality' || key === 'effort') {
      patch[key] = draft[key]
    } else {
      patch[key] = v || null
    }
  }
  return patch
}

/**
 * The lead's details, read-only until someone clicks Edit. Edits collect in a
 * draft and land in one PATCH on Save; Cancel throws them away. Stage stays its
 * own action (it needs a remark), and `readOnlyFields` (links, onboarding)
 * render as-is in both modes.
 */
export function LeadOverviewFields({
  lead,
  columns,
  saving,
  customFieldDefs,
  customFieldValues,
  readOnlyFields,
  pipelines = [],
  onSave,
  onStageSelect,
}: {
  lead: Lead
  columns: BoardColumn[]
  saving: boolean
  customFieldDefs: LeadFieldOption[]
  customFieldValues: Record<string, unknown>
  readOnlyFields?: React.ReactNode
  pipelines?: PipelineChoice[]
  onSave: (patch: Record<string, unknown>) => Promise<boolean>
  onStageSelect: (key: string, label: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Draft>(() => draftFrom(lead))
  const [customDraft, setCustomDraft] = useState<Record<string, unknown>>(customFieldValues)
  const [error, setError] = useState<string | null>(null)

  function startEdit() {
    setDraft(draftFrom(lead))
    setCustomDraft(customFieldValues)
    setError(null)
    setEditing(true)
  }

  async function save() {
    const patch = overviewPatch(lead, draft)
    if (typeof patch === 'string') return setError(patch)
    const changedCustom = Object.fromEntries(Object.entries(customDraft).filter(([k, v]) => v !== customFieldValues[k]))
    if (Object.keys(changedCustom).length) patch.customFields = changedCustom
    if (Object.keys(patch).length === 0) return setEditing(false)
    setError(null)
    if (await onSave(patch)) setEditing(false)
  }

  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))
  const stageKey = boardColumnFor(lead)
  const stageLabel = columns.find((c) => c.key === stageKey)?.label ?? stageKey

  function text(key: keyof Draft, label: string, opts: { type?: string; placeholder?: string } = {}) {
    return (
      <Field label={label}>
        {editing ? (
          <Input
            type={opts.type}
            value={draft[key]}
            placeholder={opts.placeholder}
            onChange={(e) => set(key)(e.target.value)}
            className="h-8"
            aria-label={label}
          />
        ) : (
          <Value>{lead[key as keyof Lead] as string | null}</Value>
        )}
      </Field>
    )
  }

  function choice(key: keyof Draft, label: string, options: readonly string[], labels: Record<string, string>, allowUnset = false) {
    return (
      <Field label={label}>
        {editing ? (
          <Select value={draft[key] || 'unset'} onValueChange={(v) => set(key)(v === 'unset' ? '' : v)}>
            <SelectTrigger className="h-8" aria-label={label}>
              <SelectValue placeholder="Not set" />
            </SelectTrigger>
            <SelectContent>
              {allowUnset && <SelectItem value="unset">Not set</SelectItem>}
              {options.map((o) => (
                <SelectItem key={o} value={o}>
                  {labels[o] ?? o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Value>{lead[key as keyof Lead] ? labels[lead[key as keyof Lead] as string] ?? String(lead[key as keyof Lead]) : null}</Value>
        )}
      </Field>
    )
  }

  function longText(key: 'painPoints' | 'whatTheyWant' | 'notes', label: string, rows: number, placeholder?: string) {
    return (
      <div className="space-y-1.5">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">{label}</Label>
        {editing ? (
          <Textarea rows={rows} value={draft[key]} placeholder={placeholder} onChange={(e) => set(key)(e.target.value)} aria-label={label} />
        ) : (
          <p className="whitespace-pre-wrap text-sm">{lead[key] || <span className="text-muted-foreground">Not set</span>}</p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Deal details</h3>
        {editing ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={startEdit} aria-label="Edit deal details">
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        )}
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <Field label="Email">
          {editing ? (
            <Input type="email" value={draft.email} onChange={(e) => set('email')(e.target.value)} className="h-8" aria-label="Email" />
          ) : (
            <Value>{lead.email && <a className="text-primary hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a>}</Value>
          )}
        </Field>
        <Field label="Phone">
          {editing ? (
            <Input type="tel" value={draft.phone} placeholder="Phone number" onChange={(e) => set('phone')(e.target.value)} className="h-8" aria-label="Phone" />
          ) : (
            <Value>{lead.phone && <a className="text-primary hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a>}</Value>
          )}
        </Field>
        <Field label="POC (optional)">
          {editing ? (
            <Input value={draft.poc} placeholder="Point of contact" onChange={(e) => set('poc')(e.target.value)} className="h-8" aria-label="Point of contact" />
          ) : (
            <Value>{lead.person?.name}</Value>
          )}
        </Field>
        <Field label="Website">
          {editing ? (
            <Input value={draft.website} placeholder="https://…" onChange={(e) => set('website')(e.target.value)} className="h-8" aria-label="Website" />
          ) : (
            <Value>
              {lead.website &&
                (isSafeUrl(lead.website) ? (
                  <a className="truncate text-primary hover:underline" href={lead.website} target="_blank" rel="noreferrer">
                    {lead.website}
                  </a>
                ) : (
                  lead.website
                ))}
            </Value>
          )}
        </Field>
        {text('industry', 'Industry', { placeholder: 'Fashion, Apparel, F&B…' })}
        {choice('businessType', 'Business type', BUSINESS_TYPES, BUSINESS_TYPE_LABELS, true)}
        <Field label="Stage">
          {editing ? (
            <Select
              value={stageKey}
              onValueChange={(v) => {
                if (v !== stageKey) onStageSelect(v, columns.find((c) => c.key === v)?.label ?? v)
              }}
            >
              <SelectTrigger className="h-8" aria-label="Stage">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {columns.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Value>{stageLabel}</Value>
          )}
        </Field>
        {pipelines.length > 1 && (
          <Field label="Pipeline">
            {editing ? (
              <Select
                value={draft.pipelineId || pipelines[0].id}
                onValueChange={(v) => set('pipelineId')(pipelines.find((p) => p.id === v)?.isDefault ? '' : v)}
              >
                <SelectTrigger className="h-8" aria-label="Pipeline">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pipelines.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Value>{(pipelines.find((p) => p.id === lead.pipelineId) ?? pipelines[0]).name}</Value>
            )}
          </Field>
        )}
        {choice('source', 'Source', SOURCES, SOURCE_LABELS)}
        {choice('type', 'Type', LEAD_TYPES, LEAD_TYPE_LABELS)}
        {choice('quality', 'Quality', QUALITY_LEVELS, QUALITY_LABELS)}
        {choice('effort', 'Effort', QUALITY_LEVELS, QUALITY_LABELS)}
        <Field label="Est. Volume (₹)">
          {editing ? (
            <Input
              type="text"
              inputMode="decimal"
              value={draft.estimatedVolume}
              onChange={(e) => set('estimatedVolume')(e.target.value)}
              className="h-8"
              aria-label="Estimated volume"
            />
          ) : (
            <Value>{formatCurrency(lead.estimatedVolume)}</Value>
          )}
        </Field>
        <Field label="Owner">
          {/* Read-only: free text drifted from the real owner. Admins reassign from the Leads list. */}
          <Value>{lead.ownerName}</Value>
        </Field>
        <Field label="Expected close date">
          {editing ? (
            <Input
              type="date"
              value={draft.expectedCloseDate}
              onChange={(e) => set('expectedCloseDate')(e.target.value)}
              className="h-8"
              aria-label="Expected close date"
            />
          ) : (
            <Value>{lead.expectedCloseDate ? formatDate(lead.expectedCloseDate) : null}</Value>
          )}
        </Field>
        {readOnlyFields}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {longText('painPoints', 'Pain points', 3, "What's hurting them today?")}
        {longText('whatTheyWant', 'What they want', 3, 'What are they actually asking for?')}
      </div>
      {longText('notes', 'Notes', 4)}

      <CustomFieldsSection
        fields={customFieldDefs}
        values={editing ? customDraft : customFieldValues}
        onChange={(key, value) => setCustomDraft((d) => ({ ...d, [key]: value }))}
        readOnly={!editing}
      />
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs uppercase tracking-wide text-muted-foreground">{label}</Label>
      <div>{children}</div>
    </div>
  )
}

function Value({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex min-h-8 items-center truncate text-sm">
      {children || children === 0 ? children : <span className="text-muted-foreground">Not set</span>}
    </p>
  )
}
