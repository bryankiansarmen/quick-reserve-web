import { describe, expect, it } from 'vitest'
import { securityHeaders } from '../security-headers'

type Options = Parameters<typeof securityHeaders>[0]

const prod: Options = { supabaseUrl: 'http://127.0.0.1:54321/', isDev: false }

function value(key: string, options: Options): string {
  return securityHeaders(options).find((header) => header.key === key)?.value ?? ''
}

/** The sources of one Content-Security-Policy directive. */
function directive(name: string, options: Options): string[] {
  const found = value('Content-Security-Policy', options)
    .split(';')
    .map((part) => part.trim().split(' '))
    .find(([key]) => key === name)
  return found?.slice(1) ?? []
}

describe('securityHeaders', () => {
  it('allows Stripe scripts, frames and requests', () => {
    expect(directive('script-src', prod)).toContain('https://js.stripe.com')
    expect(directive('frame-src', prod)).toContain('https://hooks.stripe.com')
    expect(directive('connect-src', prod)).toContain('https://api.stripe.com')
  })

  it('allows uploads to, and images from, the configured Supabase origin', () => {
    expect(directive('connect-src', prod)).toContain('http://127.0.0.1:54321')
    expect(directive('img-src', prod)).toContain('http://127.0.0.1:54321')
  })

  it('allows eval in development only', () => {
    expect(value('Content-Security-Policy', prod)).not.toContain('unsafe-eval')
    expect(directive('script-src', { ...prod, isDev: true })).toContain("'unsafe-eval'")
  })

  it('works without a Supabase URL', () => {
    const csp = value('Content-Security-Policy', { supabaseUrl: undefined, isDev: false })
    expect(csp).toContain("connect-src 'self' https://api.stripe.com")
    expect(csp).not.toContain('undefined')
  })

  it('refuses to be framed', () => {
    expect(directive('frame-ancestors', prod)).toEqual(["'none'"])
    expect(value('X-Frame-Options', prod)).toBe('DENY')
  })
})
