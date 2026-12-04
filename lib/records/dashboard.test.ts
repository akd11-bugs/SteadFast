import { describe, expect, it } from 'vitest'
import { validateWidgets } from './dashboard'
import type { FieldDef } from './fieldTypes'

const F: FieldDef[] = [
  { key: 'stage', label: 'Stage', type: 'status', required: false, config: { options: [{ key: 'a', label: 'A' }] } },
  { key: 'amt', label: 'Amount', type: 'currency', required: false, config: {} },
  { key: 'name', label: 'Name', type: 'text', required: false, config: {} },
]
const objs = new Map([['obj-a', F]])
const base = { id: 'w1abcd', title: 'T', objectTypeId: 'obj-a', measure: 'count' }

describe('validateWidgets', () => {
  it('accepts each widget type with valid keys', () => {
    const r = validateWidgets(
      [
        { ...base, id: 'w1abcd', type: 'number', measure: 'sum', measureField: 'amt' },
        { ...base, id: 'w2abcd', type: 'bar', groupBy: 'stage' },
        { ...base, id: 'w3abcd', type: 'funnel', groupBy: 'stage', filters: [{ field: 'name', op: 'contains', value: 'x' }] },
        { ...base, id: 'w4abcd', type: 'progress', groupBy: 'stage' },
      ],
      objs,
    )
    expect('widgets' in r && r.widgets).toHaveLength(4)
  })

  it('rejects unknown objects, keys from another object, and bad shapes', () => {
    const bad = (w: object) => 'error' in validateWidgets([{ ...base, type: 'bar', groupBy: 'stage', ...w }], objs)
    expect(bad({ objectTypeId: 'obj-b' })).toBe(true) // not in this org's map
    expect(bad({ groupBy: 'name' })).toBe(true) // text is not groupable
    expect(bad({ type: 'funnel', groupBy: 'nope' })).toBe(true)
    expect(bad({ measure: 'sum', measureField: 'name' })).toBe(true)
    expect(bad({ filters: [{ field: 'x"; DROP', op: 'eq', value: 1 }] })).toBe(true)
    expect(bad({ filters: [{ field: 'name', op: 'regex', value: 1 }] })).toBe(true)
    expect(bad({ id: 'BAD ID' })).toBe(true)
    expect('error' in validateWidgets([{ ...base, type: 'bar', groupBy: 'stage' }, { ...base, type: 'bar', groupBy: 'stage' }], objs)).toBe(true)
  })

  it('drops fields that do not apply to the widget type', () => {
    const r = validateWidgets([{ ...base, type: 'number', groupBy: undefined, measureField: 'amt', extra: 'x' }], objs)
    expect(r).toEqual({ widgets: [{ id: 'w1abcd', type: 'number', title: 'T', objectTypeId: 'obj-a', measure: 'count' }] })
  })
})
