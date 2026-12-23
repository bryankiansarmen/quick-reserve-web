interface ImageRemotePattern {
  protocol: 'http' | 'https'
  hostname: string
  port?: string
}

/**
 * Local Supabase storage is an image source everywhere except production.
 * Next.js inlines `NODE_ENV` into client bundles, so the browser and
 * `next.config.ts` always agree on this value.
 */
export const ALLOW_LOCAL_IMAGES = process.env.NODE_ENV !== 'production'

const LOCAL_REMOTE_PATTERNS: ImageRemotePattern[] = [
  { protocol: 'http', hostname: '127.0.0.1', port: '54321' },
]

/** Remote hosts `next/image` may load from. */
export const IMAGE_REMOTE_PATTERNS: ImageRemotePattern[] = [
  ...(ALLOW_LOCAL_IMAGES ? LOCAL_REMOTE_PATTERNS : []),
  { protocol: 'https', hostname: '*.supabase.co' },
  { protocol: 'https', hostname: 'images.unsplash.com' },
  { protocol: 'https', hostname: '*.unsplash.com' },
]
