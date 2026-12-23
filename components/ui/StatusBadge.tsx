import {
  Archive,
  CheckCheck,
  CircleCheck,
  CircleX,
  Clock,
  FilePen,
  Globe,
  type LucideIcon,
} from 'lucide-react'

export type BadgeStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'completed'
  | 'draft'
  | 'published'
  | 'archived'

// Label text is always `text-fg` (4.5:1 on every tint in both modes). Status
// colour lives in the tinted background and the icon, and the text label
// means colour is never the only signal.
const NEUTRAL = { bg: 'bg-surface-muted', icon: 'text-fg-muted' }
const config: Record<BadgeStatus, { label: string; icon: LucideIcon; bg: string; iconColor: string }> = {
  pending: { label: 'Pending', icon: Clock, bg: 'bg-warning/10 dark:bg-warning/20', iconColor: 'text-warning' },
  confirmed: { label: 'Confirmed', icon: CircleCheck, bg: 'bg-success/10 dark:bg-success/20', iconColor: 'text-success' },
  published: { label: 'Published', icon: Globe, bg: 'bg-success/10 dark:bg-success/20', iconColor: 'text-success' },
  cancelled: { label: 'Cancelled', icon: CircleX, bg: 'bg-danger/10 dark:bg-danger/20', iconColor: 'text-danger' },
  completed: { label: 'Completed', icon: CheckCheck, bg: NEUTRAL.bg, iconColor: NEUTRAL.icon },
  draft: { label: 'Draft', icon: FilePen, bg: NEUTRAL.bg, iconColor: NEUTRAL.icon },
  archived: { label: 'Archived', icon: Archive, bg: NEUTRAL.bg, iconColor: NEUTRAL.icon },
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Status pill: always pairs colour with an icon and a text label. */
export function StatusBadge({ status }: { status: BadgeStatus | (string & {}) }) {
  const known = config[status as BadgeStatus]
  const { label, icon: Icon, bg, iconColor } = known ?? {
    label: capitalise(String(status)),
    icon: Archive,
    bg: NEUTRAL.bg,
    iconColor: NEUTRAL.icon,
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-fg ${bg}`}
    >
      <Icon className={`h-3.5 w-3.5 ${iconColor}`} aria-hidden="true" />
      {label}
    </span>
  )
}
