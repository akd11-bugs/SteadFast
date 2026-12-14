import type { TableColumn } from '@/lib/tableColumns'
import type { Lead } from '@/lib/types'

// Per-field filters for the Leads table. They run in the browser over the
// leads the page already loaded (leadScope applied server-side), so a filter
// can only narrow what the user may see.
export type ColumnFilter =
  | { key: string; op: 'contains'; value: string }
  | { key: string; op: 'empty' | 'not_empty' }
  | { key: string; op: 'in'; values: string[] }
  | { key: string; op: 'between'; min?: string; max?: string }

export const EMPTY_LABEL = '—'

export function filterValue<T>(col: TableColumn<T>, row: T): string | number | null {
  if (col.type === 'number' && col.getNumericValue) return col.getNumericValue(row)
  const v = col.getFilterValue ? col.getFilterValue(row) : col.getValue(row)
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' || s === EMPTY_LABEL ? null : s
}

export function matchesFilter<T>(row: T, col: TableColumn<T>, f: ColumnFilter): boolean {
  const v = filterValue(col, row)
  switch (f.op) {
    case 'empty':
      return v === null
    case 'not_empty':
      return v !== null
    case 'contains':
      return v !== null && String(v).toLowerCase().includes(f.value.trim().toLowerCase())
    case 'in':
      if (f.values.length && col.getFilterValues) {
        const vals = col.getFilterValues(row)
        return vals.length ? vals.some((x) => f.values.includes(x)) : f.values.includes(EMPTY_LABEL)
      }
      // EMPTY_LABEL in the list picks leads with no value.
      return f.values.length === 0 || f.values.includes(v === null ? EMPTY_LABEL : String(v))
    case 'between': {
      if (v === null) return false
      if (col.type === 'number') {
        const n = Number(v)
        const lo = f.min !== undefined && f.min !== '' ? Number(f.min) : -Infinity
        const hi = f.max !== undefined && f.max !== '' ? Number(f.max) : Infinity
        return n >= lo && n <= hi
      }
      // Dates are YYYY-MM-DD, so string order is date order (inclusive both ends).
      const s = String(v)
      return (!f.min || s >= f.min) && (!f.max || s <= f.max)
    }
  }
}

// Drops filters on columns that no longer exist (a deleted custom field in a saved view).
export function applyFilters<T>(rows: T[], columns: TableColumn<T>[], filters: ColumnFilter[]): T[] {
  const byKey = new Map(columns.map((c) => [c.key, c]))
  const active = filters.flatMap((f) => {
    const col = byKey.get(f.key)
    return col ? [{ f, col }] : []
  })
  return active.length ? rows.filter((r) => active.every(({ f, col }) => matchesFilter(r, col, f))) : rows
}

// Free-text search: company, POC, emails, industry, plus phone numbers by
// digits, so "98765" finds "+91 98765 43210".
export function matchesSearch(l: Lead, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const text = `${l.company?.name ?? ''} ${l.person?.name ?? ''} ${l.email} ${l.person?.email ?? ''} ${l.industry ?? ''} ${l.phone ?? ''} ${l.person?.phone ?? ''}`
  if (text.toLowerCase().includes(q)) return true
  const digits = q.replace(/\D/g, '')
  return digits.length >= 3 && `${l.phone ?? ''} ${l.person?.phone ?? ''}`.replace(/\D/g, '').includes(digits)
}
