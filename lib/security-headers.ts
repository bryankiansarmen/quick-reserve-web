interface SecurityHeaderOptions {
  supabaseUrl: string | undefined
  isDev: boolean
}

/**
 * Response headers for every page.
 *
 * `'unsafe-inline'` scripts are accepted: Next.js and the JSON-LD tags write
 * inline scripts, and allowing only those would need a nonce made for every
 * request in `proxy.ts`. `form-action` is not set; signing in through another
 * site, such as Google, would need it to allow that site.
 */
export function securityHeaders({
  supabaseUrl,
  isDev,
}: SecurityHeaderOptions): { key: string; value: string }[] {
  const supabase = supabaseUrl ? [new URL(supabaseUrl).origin] : []
  const stripeScripts = ['https://js.stripe.com', 'https://*.js.stripe.com']

  const policy: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      ...(isDev ? ["'unsafe-eval'"] : []),
      ...stripeScripts,
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': [
      "'self'",
      'blob:',
      'data:',
      ...supabase,
      'https://*.supabase.co',
      'https://images.unsplash.com',
      'https://*.unsplash.com',
    ],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...supabase, 'https://api.stripe.com', ...(isDev ? ['ws:'] : [])],
    'frame-src': [...stripeScripts, 'https://hooks.stripe.com'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'frame-ancestors': ["'none'"],
  }

  return [
    {
      key: 'Content-Security-Policy',
      value: Object.entries(policy)
        .map(([directive, sources]) => [directive, ...sources].join(' '))
        .join('; '),
    },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ]
}
