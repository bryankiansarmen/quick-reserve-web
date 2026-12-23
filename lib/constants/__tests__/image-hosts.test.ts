import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const LOCAL_IMAGE = 'http://127.0.0.1:54321/storage/v1/object/public/listing-images/a.jpg'
const HOSTED_IMAGE =
  'https://abcdefgh.supabase.co/storage/v1/object/public/listing-images/a.jpg'

/** The host list is fixed at import, so each environment needs a fresh import. */
async function loadFor(nodeEnv: 'production' | 'development' | 'test') {
  vi.stubEnv('NODE_ENV', nodeEnv)
  const [{ IMAGE_REMOTE_PATTERNS }, { isAllowedImageSrc }, { default: nextConfig }] =
    await Promise.all([
      import('../image-hosts'),
      import('@/lib/utils/image'),
      import('@/next.config'),
    ])
  return { patterns: IMAGE_REMOTE_PATTERNS, isAllowedImageSrc, images: nextConfig.images }
}

describe('image host allowlist', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('excludes local hosts in production', async () => {
    const { patterns, isAllowedImageSrc, images } = await loadFor('production')

    expect(patterns.map(pattern => pattern.hostname)).toEqual([
      '*.supabase.co',
      'images.unsplash.com',
      '*.unsplash.com',
    ])
    expect(images?.remotePatterns).toEqual(patterns)
    expect(images?.dangerouslyAllowLocalIP).toBe(false)
    expect(isAllowedImageSrc(LOCAL_IMAGE)).toBe(false)
    expect(isAllowedImageSrc(HOSTED_IMAGE)).toBe(true)
  })

  it.each(['development', 'test'] as const)(
    'allows local Supabase storage when NODE_ENV is %s',
    async nodeEnv => {
      const { patterns, isAllowedImageSrc, images } = await loadFor(nodeEnv)

      expect(patterns).toContainEqual({
        protocol: 'http',
        hostname: '127.0.0.1',
        port: '54321',
      })
      expect(images?.remotePatterns).toEqual(patterns)
      expect(images?.dangerouslyAllowLocalIP).toBe(true)
      expect(isAllowedImageSrc(LOCAL_IMAGE)).toBe(true)
      expect(isAllowedImageSrc(HOSTED_IMAGE)).toBe(true)
    },
  )
})
