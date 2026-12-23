import { IMAGE_REMOTE_PATTERNS } from '@/lib/constants/image-hosts'

export const PLACEHOLDER_IMAGE = '/placeholder-listing.svg'

/**
 * Returns `true` if the URL can be safely passed to `next/image`:
 * - local public assets (starting with `/`),
 * - or a host in `IMAGE_REMOTE_PATTERNS`, the list `next.config.ts` uses.
 *   `next/image` throws for any other host.
 */
export function isAllowedImageSrc(src: string): boolean {
  if (src.startsWith('/')) return true

  let url: URL
  try {
    url = new URL(src)
  } catch {
    return false
  }

  return IMAGE_REMOTE_PATTERNS.some(pattern => {
    if (pattern.protocol !== url.protocol.replace(':', '')) return false
    if (pattern.hostname === '*') return true
    if (pattern.hostname.startsWith('*.')) {
      const suffix = pattern.hostname.slice(1)
      const baseHost = pattern.hostname.slice(2)
      return url.hostname.endsWith(suffix) || url.hostname === baseHost
    }
    if (url.hostname !== pattern.hostname) return false
    return !pattern.port || url.port === pattern.port
  })
}

/**
 * Returns the first allowed image URL, or the placeholder for listings without
 * usable images. Prevents `next/image` runtime errors for unconfigured hosts.
 */
export function getFirstAllowedImage(images: string[]): string {
  const image = images.find(isAllowedImageSrc)
  return image ?? PLACEHOLDER_IMAGE
}

/**
 * Filters an image list down to URLs `next/image` can render.
 */
export function filterAllowedImages(images: string[]): string[] {
  return images.filter(isAllowedImageSrc)
}
