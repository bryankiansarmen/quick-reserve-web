import { ImageOff } from 'lucide-react'

/**
 * Theme-aware stand-in for a listing without usable images. Fills its
 * positioned parent. Rendered instead of the static SVG so it follows the
 * light/dark tokens.
 */
export function ImagePlaceholder({ compact = false }: { compact?: boolean }) {
  return (
    <div
      data-testid="image-placeholder"
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-muted text-fg-muted"
    >
      <ImageOff className={compact ? 'h-6 w-6' : 'h-10 w-10'} aria-hidden="true" />
      <span className={compact ? 'text-xs' : 'text-sm'}>No image available</span>
    </div>
  )
}
