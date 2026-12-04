import { describe, expect, it } from 'vitest'
import { convertRow, type ImportLookups } from './import'

const f = (key: string, type: string, config: unknown = {}) => ({ key, label: key, type, config, required: false })
const STATUS = f('stage', 'status', { options: [{ key: 'live_k', label: 'Live' }, { key: 'applied_k', label: 'Applied' }] })
const lookups: ImportLookups = {
  people: new Map([['priya', 'u-1'], ['priya@acme.in', 'u-1']]),
  leads: new Map<string, string | null>([['acme pvt ltd', 'l-1'], ['twin co', null]]),
}

describe('convertRow', () => {
  it('translates sheet text into stored values', () => {
    const fields = [STATUS, f('owner', 'person'), f('merchant', 'lead'), f('vol', 'currency'), f('live', 'date'), f('ok', 'checkbox'), f('mid', 'text')]
    expect(
      convertRow(fields, { stage: 'live', owner: 'PRIYA@acme.in', merchant: 'Acme Pvt Ltd', vol: '₹ 1,20,000', live: '4/12/2026', ok: 'Yes', mid: ' M-1 ', extra: 'x' }, lookups),
    ).toEqual({ values: { stage: 'live_k', owner: 'u-1', merchant: 'l-1', vol: '120000', live: '2026-12-04', ok: true, mid: 'M-1' } })
  })

  it('reports rows it cannot place instead of guessing', () => {
    expect(convertRow([STATUS], { stage: 'Rejected' }, lookups)).toHaveProperty('error')
    expect(convertRow([f('m', 'lead')], { m: 'Twin Co' }, lookups)).toEqual({ error: 'm: more than one lead named "Twin Co"' })
    expect(convertRow([f('m', 'lead')], { m: 'Nobody' }, lookups)).toHaveProperty('error')
    expect(convertRow([f('o', 'person')], { o: 'stranger' }, lookups)).toHaveProperty('error')
  })

  it('ignores link fields and blank cells', () => {
    expect(convertRow([f('rel', 'link'), f('mid', 'text')], { rel: 'abc', mid: '' }, lookups)).toEqual({ values: {} })
  })
})
