'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { PipelineOption } from '@/lib/pipelines'

// One tab per pipeline. Admins (enforced in app/api/pipelines) can add one,
// rename the open one, or delete it once it is empty.
export function PipelineTabs({ pipelines, currentId, canEdit }: { pipelines: PipelineOption[]; currentId: string; canEdit: boolean }) {
  const router = useRouter()
  const [mode, setMode] = useState<'rename' | 'create' | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = pipelines.find((p) => p.id === currentId)

  function open(next: 'rename' | 'create') {
    setMode(next)
    setName(next === 'rename' ? (current?.name ?? '') : '')
    setError(null)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    const res = await fetch(mode === 'rename' ? `/api/pipelines/${currentId}` : '/api/pipelines', {
      method: mode === 'rename' ? 'PATCH' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    }).catch(() => null)
    const d = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(d?.error ?? 'Could not save')
    setMode(null)
    if (mode === 'create') router.push(`/pipeline?p=${d.pipeline.id}`)
    router.refresh()
  }

  async function remove() {
    if (!current || !window.confirm(`Delete the pipeline “${current.name}”?`)) return
    setError(null)
    const res = await fetch(`/api/pipelines/${currentId}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) return setError((await res?.json().catch(() => null))?.error ?? 'Could not delete')
    router.push('/pipeline')
    router.refresh()
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 border-b">
        <nav aria-label="Pipelines" className="-mb-px flex flex-wrap gap-1 overflow-x-auto">
          {pipelines.map((p) => (
            <Link
              key={p.id}
              href={p.isDefault ? '/pipeline' : `/pipeline?p=${p.id}`}
              aria-current={p.id === currentId ? 'page' : undefined}
              className={cn(
                'whitespace-nowrap border-b-2 px-3 py-2 text-sm',
                p.id === currentId ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {p.name}
            </Link>
          ))}
        </nav>
        {canEdit && mode === null && (
          <div className="ml-auto flex items-center gap-1 pb-1">
            <Button size="sm" variant="ghost" onClick={() => open('rename')} aria-label="Rename this pipeline">
              <Pencil className="h-3.5 w-3.5" />
              Rename
            </Button>
            {current && !current.isDefault && (
              <Button size="sm" variant="ghost" onClick={remove} aria-label="Delete this pipeline">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => open('create')}>
              <Plus className="h-3.5 w-3.5" />
              New pipeline
            </Button>
          </div>
        )}
      </div>
      {mode && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
              if (e.key === 'Escape') setMode(null)
            }}
            placeholder={mode === 'create' ? 'e.g. Partners / ISOs' : 'Pipeline name'}
            aria-label={mode === 'create' ? 'New pipeline name' : 'Pipeline name'}
            className="h-8 w-64"
            autoFocus
          />
          <Button size="sm" onClick={submit} disabled={busy || !name.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {mode === 'create' ? 'Create' : 'Save'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode(null)} aria-label="Cancel">
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
