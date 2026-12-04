'use client'

import { useState } from 'react'
import * as XLSX from 'xlsx'
import { Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { api, errorMessage, type FieldDTO, type ObjectTypeDTO } from '@/lib/records/client'
import { IMPORT_MAX_ROWS, NOT_IMPORTABLE } from '@/lib/records/import'

// The file is parsed in the browser (SheetJS, same as lead import) and only the
// mapped cells are sent; the server converts and validates every row.
const SKIP = '__skip__'

type Result = { created: number; skipped: { row: number; reason: string }[]; skippedCount: number }

export function ImportRecordsDialog({
  open,
  onOpenChange,
  object,
  fields,
  onImported,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  object: Pick<ObjectTypeDTO, 'id' | 'name'>
  fields: FieldDTO[]
  onImported: () => void
}) {
  const importable = fields.filter((f) => !NOT_IMPORTABLE.has(f.type))
  const [file, setFile] = useState<{ headers: string[]; rows: Record<string, unknown>[] } | null>(null)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)

  function reset() {
    setFile(null)
    setMapping({})
    setError(null)
    setResult(null)
  }

  async function read(f: File) {
    reset()
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false })
      // raw: false gives the text people see (dates as typed, not Excel serials).
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false })
      if (!rows.length) return setError('No rows found in that file.')
      if (rows.length > IMPORT_MAX_ROWS) return setError(`At most ${IMPORT_MAX_ROWS} rows per import; split the file.`)
      const headers = Object.keys(rows[0])
      // Auto-match a column to the field with the same label.
      const auto: Record<string, string> = {}
      for (const h of headers) {
        const fd = importable.find((x) => x.label.trim().toLowerCase() === h.trim().toLowerCase())
        if (fd && !Object.values(auto).includes(fd.key)) auto[h] = fd.key
      }
      setFile({ headers, rows })
      setMapping(auto)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.')
    }
  }

  async function run() {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const pairs = Object.entries(mapping).filter(([, k]) => k && k !== SKIP)
      const rows = file.rows.map((r) => Object.fromEntries(pairs.map(([h, k]) => [k, r[h]])))
      const res = await api<Result>(`/api/objects/${encodeURIComponent(object.id)}/import`, { method: 'POST', body: { rows } })
      setResult(res)
      if (res.created) onImported()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const mapped = Object.values(mapping).filter((k) => k && k !== SKIP).length

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import {object.name}</DialogTitle>
          <DialogDescription>
            Upload a .csv or .xlsx file with a header row. Stages and options match by name, people by name or email, leads by
            company or person name. Dates can be YYYY-MM-DD or DD/MM/YYYY.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-2 text-sm" aria-live="polite">
            <p>
              Imported <strong>{result.created}</strong> record{result.created === 1 ? '' : 's'}.
              {result.skippedCount > 0 && ` Skipped ${result.skippedCount}.`}
            </p>
            {result.skipped.length > 0 && (
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
                {result.skipped.map((s) => (
                  <li key={s.row}>
                    Row {s.row}: {s.reason}
                  </li>
                ))}
                {result.skippedCount > result.skipped.length && <li>…and {result.skippedCount - result.skipped.length} more</li>}
              </ul>
            )}
          </div>
        ) : !file ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed p-6 text-sm text-muted-foreground hover:bg-muted/50">
            <Upload className="h-5 w-5" aria-hidden />
            Choose a file
            <input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
          </label>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">
              {file.rows.length} row{file.rows.length === 1 ? '' : 's'} found. Match each column to a field:
            </p>
            {file.headers.map((h, i) => (
              <div key={h} className="grid grid-cols-1 items-center gap-1 sm:grid-cols-2 sm:gap-3">
                <Label htmlFor={`imp-${i}`} className="truncate text-sm font-normal">
                  {h}
                </Label>
                <Select value={mapping[h] ?? SKIP} onValueChange={(v) => setMapping((m) => ({ ...m, [h]: v }))}>
                  <SelectTrigger id={`imp-${i}`} className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SKIP}>
                      <span className="text-muted-foreground">Don&apos;t import</span>
                    </SelectItem>
                    {importable.map((f) => (
                      <SelectItem key={f.key} value={f.key} disabled={Object.entries(mapping).some(([col, k]) => k === f.key && col !== h)}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
            {fields.some((f) => NOT_IMPORTABLE.has(f.type)) && (
              <p className="text-xs text-muted-foreground">Link-to-record fields can&apos;t be imported yet; fill them in after.</p>
            )}
          </div>
        )}

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <Button onClick={run} disabled={!file || mapped === 0 || busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Import {file ? `${file.rows.length} row${file.rows.length === 1 ? '' : 's'}` : ''}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
