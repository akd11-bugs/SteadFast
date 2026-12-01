import { describe, expect, it, vi } from 'vitest'

const leadFindMany = vi.fn()
const activityFindMany = vi.fn()
vi.mock('@/lib/db', () => ({ prisma: { lead: { findMany: (a: unknown) => leadFindMany(a) }, activity: { findMany: (a: unknown) => activityFindMany(a) } } }))
vi.mock('@/lib/pipelineConfig', () => ({
  getPendingSubStatusDefinitions: async () => [
    { key: 'ours', label: 'Ours', isDefault: true },
    { key: 'merchant', label: 'Merchant', isDefault: false },
  ],
}))

const { getReportsData } = await import('./reportsData')

describe('getReportsData', () => {
  it('scopes every query to the org, merges per-rep rows and buckets pending leads', async () => {
    const won = new Date()
    // Call order: created, won, activities, trend, daily.
    leadFindMany
      .mockResolvedValueOnce([
        { id: '1', ownerName: 'Asha', stage: 'pending', pendingSubStatus: null, wonAt: null, onboardedAt: null },
        { id: '2', ownerName: 'Asha', stage: 'pending', pendingSubStatus: 'merchant', wonAt: null, onboardedAt: null },
        { id: '3', ownerName: 'Ravi', stage: 'onboarding', pendingSubStatus: null, wonAt: won, onboardedAt: won },
      ])
      .mockResolvedValueOnce([{ id: '3', ownerName: 'Ravi' }])
      .mockResolvedValueOnce([])
    activityFindMany
      .mockResolvedValueOnce([
        { type: 'call', authorName: 'Asha', description: '' },
        { type: 'onboarding_step', authorName: 'Ops Meera', description: 'Moved (final_onboarded)' },
      ])
      .mockResolvedValueOnce([])

    const r = await getReportsData('month', ['org-a'])

    for (const c of [...leadFindMany.mock.calls, ...activityFindMany.mock.calls]) {
      expect(c[0].where.orgId).toEqual({ in: ['org-a'] })
    }
    expect(r.summary).toEqual({ leadsCreated: 3, wonAndOnboarded: 1, activitiesLogged: 1, onboarded: 1 })
    expect(r.salesByRep).toEqual([
      { name: 'Asha', created: 2, won: 0, activities: 1 },
      { name: 'Ravi', created: 1, won: 1, activities: 0 },
    ])
    expect(r.operationsOnboarded).toEqual([{ name: 'Ops Meera', count: 1 }])
    expect(r.funnel.pending.map((p) => p.count)).toEqual([1, 1]) // null sub-status falls into the default bucket
    expect(r.funnel).toMatchObject({ new: 3, onboarded: 1, live: 1 })
  })
})
