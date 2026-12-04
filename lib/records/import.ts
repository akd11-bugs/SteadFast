import { readConfig, type FieldDef, type Value } from './fieldTypes'

// Turns one spreadsheet row (field key -> cell text) into API values. The
// result still goes through validateValues; this only translates what people
// type in a sheet ("Live", "yes", "Priya", "Acme Pvt Ltd") into what the
// engine stores (option keys, booleans, user ids, lead ids).
// People and leads come in as name -> id maps the caller built from scoped
// queries, so an id here is always one the importer may use.
export interface ImportLookups {
  people: Map<string, string> // lower-cased name or email -> user id
  leads: Map<string, string | null> // lower-cased company/person name -> lead id; null = more than one match
}

export const IMPORT_MAX_ROWS = 2000
// shortcut: link fields aren't importable (no title -> record id lookup yet); add when a template needs it.
export const NOT_IMPORTABLE = new Set(['link'])

export function convertRow(
  fields: FieldDef[],
  row: { [key: string]: unknown },
  lookups: ImportLookups,
): { values: { [key: string]: Value } } | { error: string } {
  const values: { [key: string]: Value } = {}
  for (const f of fields) {
    if (NOT_IMPORTABLE.has(f.type) || !(f.key in row)) continue
    const raw = row[f.key]
    const s = raw === null || raw === undefined ? '' : String(raw).trim()
    if (s === '') continue
    const options = readConfig(f.config).options ?? []
    const option = (t: string) => options.find((o) => o.label.toLowerCase() === t.toLowerCase() || o.key === t)?.key
    switch (f.type) {
      case 'status':
      case 'select': {
        const k = option(s)
        if (!k) return { error: `${f.label}: "${s}" is not one of the options` }
        values[f.key] = k
        break
      }
      case 'multi_select': {
        const keys = s.split(/[,;]/).map((t) => t.trim()).filter(Boolean).map((t) => [t, option(t)] as const)
        const bad = keys.find(([, k]) => !k)
        if (bad) return { error: `${f.label}: "${bad[0]}" is not one of the options` }
        values[f.key] = keys.map(([, k]) => k as string)
        break
      }
      case 'checkbox': {
        const t = s.toLowerCase()
        if (['yes', 'y', 'true', '1'].includes(t)) values[f.key] = true
        else if (['no', 'n', 'false', '0'].includes(t)) values[f.key] = false
        else return { error: `${f.label}: "${s}" is not yes or no` }
        break
      }
      case 'person': {
        const id = lookups.people.get(s.toLowerCase())
        if (!id) return { error: `${f.label}: no active user "${s}"` }
        values[f.key] = id
        break
      }
      case 'lead': {
        const id = lookups.leads.get(s.toLowerCase())
        if (id === null) return { error: `${f.label}: more than one lead named "${s}"` }
        if (!id) return { error: `${f.label}: no lead named "${s}"` }
        values[f.key] = id
        break
      }
      case 'date': {
        // Day-first (Indian) sheets: 4/12/2026 or 04-12-2026 -> 2026-12-04. ISO passes through.
        const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
        values[f.key] = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s
        break
      }
      case 'number':
      case 'currency':
        // Sheets often format numbers as "1,20,000" or "₹ 5,000".
        values[f.key] = s.replace(/[,\s₹$€£]/g, '')
        break
      default:
        values[f.key] = s
    }
  }
  return { values }
}
