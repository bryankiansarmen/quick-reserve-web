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

// Dark mode: token text on a /20 tint of the dark surface falls below 4.5:1,
// so dark text uses `text-fg`; the icon and label still carry the meaning.
const NEUTRAL = 'bg-surface-muted text-fg-muted'
const config: Record<BadgeStatus, { label: string; icon: LucideIcon; classes: string }> = {
  pending: {
    label: 'Pending',
    icon: Clock,
    classes: 'bg-warning/10 text-warning dark:bg-warning/20 dark:text-fg',
  },
  confirmed: {
    label: 'Confirmed',
    icon: CircleCheck,
    classes: 'bg-success/10 text-success dark:bg-success/20 dark:text-fg',
  },
  published: {
    label: 'Published',
    icon: Globe,
    classes: 'bg-success/10 text-success dark:bg-success/20 dark:text-fg',
  },
  cancelled: {
    label: 'Cancelled',
    icon: CircleX,
    classes: 'bg-danger/10 text-danger dark:bg-danger/20 dark:text-fg',
  },
  completed: { label: 'Completed', icon: CheckCheck, classes: NEUTRAL },
  draft: { label: 'Draft', icon: FilePen, classes: NEUTRAL },
  archived: { label: 'Archived', icon: Archive, classes: NEUTRAL },
}

/** Status pill: always pairs colour with an icon and a text label. */
export function StatusBadge({ status }: { status: BadgeStatus }) {
  const { label, icon: Icon, classes } = config[status]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${classes}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </span>
  )
}
