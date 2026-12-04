import { beforeEach, describe, expect, it, vi } from 'vitest'

const org = vi.fn()
const sendEmailAs = vi.fn()
vi.mock('@/lib/db', () => ({
  prisma: {
    organization: { findUnique: (...a: unknown[]) => org(...a) },
    user: { findMany: async () => [{ id: 'u-admin', email: 'admin@acme.in', gmailRefreshTokenEnc: null }] },
    lead: { count: async () => 0 },
    activity: { findMany: async () => [] },
  },
}))
vi.mock('@/lib/email', () => ({ sendEmailAs: (...a: unknown[]) => sendEmailAs(...a) }))

const { sendDailyActivityReportEmail } = await import('./dailyReportEmail')

beforeEach(() => {
  org.mockReset()
  sendEmailAs.mockReset()
})

describe('daily activity report recipients', () => {
  it("sends to the org's own list when set, from an admin's mailbox", async () => {
    org.mockResolvedValue({ dailyReportEnabled: true, dailyReportRecipients: ['ceo@acme.in', 'cfo@acme.in'] })
    const r = await sendDailyActivityReportEmail('org-a')
    expect(r.recipients).toEqual(['ceo@acme.in', 'cfo@acme.in'])
    expect(sendEmailAs).toHaveBeenCalledWith('u-admin', expect.objectContaining({ to: 'ceo@acme.in, cfo@acme.in' }))
  })

  it('falls back to all admins when the list is empty', async () => {
    org.mockResolvedValue({ dailyReportEnabled: true, dailyReportRecipients: [] })
    expect((await sendDailyActivityReportEmail('org-a')).recipients).toEqual(['admin@acme.in'])
  })

  it('skips a switched-off org unless forced ("Send now")', async () => {
    org.mockResolvedValue({ dailyReportEnabled: false, dailyReportRecipients: [] })
    expect((await sendDailyActivityReportEmail('org-a')).skipped).toBe('disabled')
    expect(sendEmailAs).not.toHaveBeenCalled()
    await sendDailyActivityReportEmail('org-a', undefined, { force: true })
    expect(sendEmailAs).toHaveBeenCalledTimes(1)
  })
})
