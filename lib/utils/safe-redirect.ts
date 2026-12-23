/**
 * Returns a same-site path safe to redirect to, or the fallback.
 * Prevents open redirects via `//host`, `/\host`, `/.//host`, tab/newline tricks,
 * and absolute URLs by normalising through the URL parser.
 */
export function safeRedirectPath(
  path: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!path || !path.startsWith('/')) return fallback

  const base = 'http://localhost'
  let url: URL
  try {
    url = new URL(path, base)
  } catch {
    return fallback
  }

  if (url.origin !== base || url.pathname.startsWith('//')) return fallback
  return url.pathname + url.search + url.hash
}
