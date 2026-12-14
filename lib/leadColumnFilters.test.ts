import { describe, expect, it } from 'vitest'
import { applyFilters, matchesSearch, type ColumnFilter } from './leadColumnFilters'
import type { TableColumn } from './tableColumns'
import type { Lead } from './types'

type Row = { name: string; vol: number | null; day: string | null; stage: string }
const cols: TableColumn<Row>[] = [
  { key: 'name', label: 'Name', type: 'text', getValue: (r) => r.name },
  { key: 'vol', label: 'Vol', type: 'number', getValue: (r) => String(r.vol), getNumericValue: (r) => r.vol },
  { key: 'day', label: 'Day', type: 'date', getValue: (r) => r.day ?? '—', getFilterValue: (r) => r.day },
  { key: 'stage', label: 'Stage', type: 'select', getValue: (r) => r.stage },
]
const rows: Row[] = [
  { name: 'Acme', vol: 100, day: '2026-11-01', stage: 'New' },
  { name: 'Beta', vol: 500, day: '2026-11-30', stage: 'Won' },
  { name: 'Gamma', vol: null, day: null, stage: 'New' },
]
const names = (f: ColumnFilter[]) => applyFilters(rows, cols, f).map((r) => r.name)

describe('lead column filters', () => {
  it('ranges are inclusive and skip empty values', () => {
    expect(names([{ key: 'vol', op: 'between', min: '100', max: '499' }])).toEqual(['Acme'])
    expect(names([{ key: 'day', op: 'between', min: '2026-11-30' }])).toEqual(['Beta'])
    expect(names([{ key: 'day', op: 'between', max: '2026-11-30' }])).toEqual(['Acme', 'Beta'])
  })

  it('combines filters with AND; "in" picks several values', () => {
    expect(names([{ key: 'stage', op: 'in', values: ['New', 'Won'] }, { key: 'vol', op: 'not_empty' }])).toEqual(['Acme', 'Beta'])
    expect(names([{ key: 'vol', op: 'empty' }])).toEqual(['Gamma'])
    expect(names([{ key: 'name', op: 'contains', value: 'ET' }])).toEqual(['Beta'])
  })

  it('tag filter matches leads with any picked tag, or none', () => {
    const tagged = [
      { name: 'A', tags: ['Partner', 'Reseller'] },
      { name: 'B', tags: ['Reseller'] },
      { name: 'C', tags: [] as string[] },
    ]
    const tagCols: TableColumn<(typeof tagged)[number]>[] = [
      { key: 'tags', label: 'Tags', type: 'select', getValue: (r) => r.tags.join(', ') || '—', getFilterValues: (r) => r.tags },
    ]
    const pick = (values: string[]) => applyFilters(tagged, tagCols, [{ key: 'tags', op: 'in', values }]).map((r) => r.name)
    expect(pick(['Partner'])).toEqual(['A'])
    expect(pick(['Reseller'])).toEqual(['A', 'B'])
    expect(pick(['—'])).toEqual(['C'])
  })

  it('ignores filters on fields that no longer exist', () => {
    expect(names([{ key: 'custom:gone', op: 'contains', value: 'x' }])).toEqual(['Acme', 'Beta', 'Gamma'])
  })
})

describe('lead search', () => {
  const lead = {
    company: { name: 'Northwind' },
    person: { name: 'Priya', email: 'priya@nw.in', phone: '+91 98765 43210' },
    email: 'sales@nw.in',
    phone: null,
    industry: 'Payments',
  } as unknown as Lead
  it('matches phone numbers by digits and emails by text', () => {
    expect(matchesSearch(lead, '98765 43')).toBe(true)
    expect(matchesSearch(lead, '9876543210')).toBe(true)
    expect(matchesSearch(lead, 'priya@nw')).toBe(true)
    expect(matchesSearch(lead, '12345')).toBe(false)
    expect(matchesSearch(lead, '(000)')).toBe(false)
  })
})
