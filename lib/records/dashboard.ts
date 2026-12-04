// Dashboard widgets: shape and validation. Pure — no prisma — so the PUT
// route and its test share it. Keys reference fields by their stable key;
// every key must exist on that object (invariant 2).
import type { FieldDef } from './fieldTypes'

export const WIDGET_TYPES = ['number', 'bar', 'funnel', 'progress'] as const
export type WidgetType = (typeof WIDGET_TYPES)[number]
const OPS = new Set(['eq', 'contains', 'gt', 'lt', 'empty', 'not_empty'])
const NUMERIC = new Set(['number', 'currency'])
const GROUPABLE = new Set(['status', 'select', 'person', 'checkbox'])
const STAGED = new Set(['status', 'select']) // funnel and progress follow option order
export const MAX_WIDGETS = 24

export interface Widget {
  id: string
  type: WidgetType
  title: string
  objectTypeId: string
  groupBy?: string
  measure: 'count' | 'sum' | 'avg'
  measureField?: string
  filters?: { field: string; op: string; value?: string | number | boolean }[]
}

export function validateWidgets(
  raw: unknown,
  fieldsByObject: Map<string, FieldDef[]>,
): { widgets: Widget[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'widgets must be a list' }
  if (raw.length > MAX_WIDGETS) return { error: `at most ${MAX_WIDGETS} widgets` }
  const out: Widget[] = []
  const ids = new Set<string>()
  for (const [i, w] of raw.entries()) {
    const at = `widget ${i + 1}`
    if (!w || typeof w !== 'object') return { error: `${at}: not an object` }
    const id = typeof w.id === 'string' && /^[a-z0-9]{4,40}$/.test(w.id) ? w.id : ''
    if (!id || ids.has(id)) return { error: `${at}: missing or duplicate id` }
    ids.add(id)
    if (!WIDGET_TYPES.includes(w.type)) return { error: `${at}: unknown type` }
    const title = typeof w.title === 'string' ? w.title.trim() : ''
    if (!title || title.length > 80) return { error: `${at}: title must be 1-80 characters` }
    const fields = typeof w.objectTypeId === 'string' ? fieldsByObject.get(w.objectTypeId) : undefined
    if (!fields) return { error: `${at}: unknown object` }
    const byKey = new Map(fields.map((f) => [f.key, f]))

    if (w.measure !== 'count' && w.measure !== 'sum' && w.measure !== 'avg') return { error: `${at}: unknown measure` }
    if (w.measure !== 'count' && !NUMERIC.has(byKey.get(w.measureField)?.type ?? '')) {
      return { error: `${at}: sum and average need a number or currency field` }
    }
    if (w.type === 'number') {
      if (w.groupBy) return { error: `${at}: a number widget is not grouped` }
    } else {
      const g = byKey.get(w.groupBy)?.type ?? ''
      if (!(w.type === 'bar' ? GROUPABLE : STAGED).has(g)) {
        return { error: `${at}: ${w.type === 'bar' ? 'group by needs a status, select, person or checkbox field' : 'needs a status or select field'}` }
      }
    }
    const filters = w.filters ?? []
    if (!Array.isArray(filters) || filters.length > 20) return { error: `${at}: at most 20 filters` }
    for (const f of filters) {
      if (!f || !byKey.has(f.field) || !OPS.has(f.op)) return { error: `${at}: bad filter` }
      if (f.value !== undefined && !['string', 'number', 'boolean'].includes(typeof f.value)) return { error: `${at}: bad filter value` }
    }
    out.push({
      id,
      type: w.type,
      title,
      objectTypeId: w.objectTypeId,
      measure: w.measure,
      ...(w.type !== 'number' ? { groupBy: w.groupBy } : {}),
      ...(w.measure !== 'count' ? { measureField: w.measureField } : {}),
      // Rebuilt, so unknown keys a client sent are never stored.
      ...(filters.length
        ? { filters: filters.map((f: { field: string; op: string; value?: string | number | boolean }) => ({ field: f.field, op: f.op, ...(f.value !== undefined ? { value: f.value } : {}) })) }
        : {}),
    })
  }
  return { widgets: out }
}
