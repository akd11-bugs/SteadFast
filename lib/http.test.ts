import { afterEach, describe, expect, it, vi } from 'vitest'
import { safeEqual, readJsonBody, trustedAppOrigin } from '@/lib/http'

describe('safeEqual', () => {
  it('returns true for identical strings', () => {
    expect(safeEqual('secret-key', 'secret-key')).toBe(true)
  })

  it('returns false for different strings of the same length', () => {
    expect(safeEqual('secret-key', 'secret-kex')).toBe(false)
  })

  it('returns false (not throws) for different-length strings', () => {
    expect(safeEqual('short', 'a-lot-longer')).toBe(false)
  })

  it('returns false for an empty candidate against a real key', () => {
    expect(safeEqual('', 'secret-key')).toBe(false)
  })
})

describe('readJsonBody', () => {
  it('parses a valid JSON body', async () => {
    const req = new Request('http://x', { method: 'POST', body: JSON.stringify({ a: 1 }) })
    await expect(readJsonBody(req)).resolves.toEqual({ a: 1 })
  })

  it('returns a 400 NextResponse for invalid JSON', async () => {
    const req = new Request('http://x', { method: 'POST', body: '{not json' })
    const result = await readJsonBody(req)
    expect(result).toHaveProperty('status', 400)
  })
})

const evil = new Request('https://evil.example/api/signup/request', { headers: { host: 'evil.example' } })

afterEach(() => vi.unstubAllEnvs())

describe('trustedAppOrigin', () => {
  it('ignores the request host when an origin is configured', () => {
    vi.stubEnv('ADMIN_ORIGIN', 'https://app.example.com/')
    expect(trustedAppOrigin(evil)).toBe('https://app.example.com')
  })

  it('falls back to Render\'s own URL', () => {
    vi.stubEnv('ADMIN_ORIGIN', '')
    vi.stubEnv('RENDER_EXTERNAL_URL', 'https://lms.onrender.com')
    expect(trustedAppOrigin(evil)).toBe('https://lms.onrender.com')
  })

  it('refuses in production with nothing configured, and trusts the request only in dev', () => {
    vi.stubEnv('ADMIN_ORIGIN', '')
    vi.stubEnv('RENDER_EXTERNAL_URL', '')
    vi.stubEnv('NODE_ENV', 'production')
    expect(trustedAppOrigin(evil)).toBeNull()
    vi.stubEnv('NODE_ENV', 'development')
    expect(trustedAppOrigin(evil)).toBe('https://evil.example')
  })
})
