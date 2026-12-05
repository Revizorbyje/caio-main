import { describe, expect, it } from 'vitest'
import * as authModule from './auth'
import { corsHeaders, isOriginAllowed, parseAllowedOrigins } from './lib/cors'

describe('auth security', () => {
  it('does not expose deleteAuthForEmail backdoor', () => {
    expect('deleteAuthForEmail' in authModule).toBe(false)
  })
})

describe('CORS allowlist', () => {
  it('ignores wildcard * and parses configured origins', () => {
    const origins = parseAllowedOrigins(
      'https://app.caio.ai/, *, http://localhost:5173',
      'https://caio.ai/',
    )
    expect(origins.has('https://app.caio.ai')).toBe(true)
    expect(origins.has('http://localhost:5173')).toBe(true)
    expect(origins.has('https://caio.ai')).toBe(true)
    expect(origins.has('*')).toBe(false)
  })

  it('allows listed origins and rejects unlisted origins without * fallback', () => {
    const allowed = parseAllowedOrigins('https://app.caio.ai', undefined)

    expect(isOriginAllowed('https://app.caio.ai', allowed)).toBe(true)
    expect(isOriginAllowed('https://evil.example.com', allowed)).toBe(false)
    expect(isOriginAllowed(null, allowed)).toBe(true)

    const allowedReq = new Request('https://example.convex.site/api/chat', {
      headers: { Origin: 'https://app.caio.ai' },
    })
    expect(corsHeaders(allowedReq, allowed)['Access-Control-Allow-Origin']).toBe(
      'https://app.caio.ai',
    )

    const evilReq = new Request('https://example.convex.site/api/chat', {
      headers: { Origin: 'https://evil.example.com' },
    })
    expect(
      corsHeaders(evilReq, allowed)['Access-Control-Allow-Origin'],
    ).toBeUndefined()
  })
})
