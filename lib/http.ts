import { NextResponse } from 'next/server'
import crypto from 'crypto'

// Callers check `instanceof NextResponse` and return it directly — same
// convention as requireApiUser() in lib/session.ts. Returns `any` (matching
// the untyped body every route already assumed from a raw `req.json()`)
// rather than `unknown`, so existing `body.field` access keeps compiling.
export async function readJsonBody(req: Request): Promise<any | NextResponse> {
  try {
    return await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }
}

// Constant-time comparison for static API keys (the external reports API,
// the cron sync key) — a plain `!==` leaks timing information an attacker
// can use to brute-force the key one byte at a time. Same technique
// lib/repSession.ts already uses for its signed cookie MAC.
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

// Origin for links we email out. Never the request's own origin in
// production: it comes from the Host header, so someone could request a
// signup for a victim's email with `Host: evil.example` and the victim would
// get a link that hands the token to evil.example. Render sets
// RENDER_EXTERNAL_URL on every web service; ADMIN_ORIGIN overrides it
// (e.g. a custom domain). Null in production with neither set: callers refuse.
export function trustedAppOrigin(req: Request): string | null {
  const configured = process.env.ADMIN_ORIGIN?.trim() || process.env.RENDER_EXTERNAL_URL?.trim()
  if (configured) return new URL(configured).origin
  return process.env.NODE_ENV === 'production' ? null : new URL(req.url).origin
}
