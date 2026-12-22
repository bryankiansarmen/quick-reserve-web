'use client'

import { useState, useTransition } from 'react'
import { updateListingStatusAction } from '../actions'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'

interface ListingStatusToggleProps {
  listingId: string
  currentStatus: 'draft' | 'published' | 'archived'
  hasImages: boolean
}

export default function ListingStatusToggle({
  listingId,
  currentStatus,
  hasImages,
}: ListingStatusToggleProps) {
  const [isPending, startTransition] = useTransition()
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const { show } = useToast()

  const handleStatusChange = async (newStatus: 'draft' | 'published' | 'archived') => {
    // Clear any previous error
    setErrorMessage(null)

    if (newStatus === 'published' && !hasImages) {
      setErrorMessage('Add at least 1 image before publishing.')
      return
    }

    startTransition(async () => {
      try {
        const result = await updateListingStatusAction(listingId, newStatus)
        if (result.generalError) {
          setErrorMessage(result.generalError)
        } else if (newStatus === 'published') {
          show('Listing published')
        } else if (newStatus === 'archived') {
          show('Listing archived')
        }
      } catch {
        setErrorMessage('An unexpected error occurred. Please try again.')
      }
    })
  }

  const handleArchiveConfirmed = () => {
    setArchiveConfirmOpen(false)
    handleStatusChange('archived')
  }

  const renderStatusButton = () => {
    switch (currentStatus) {
      case 'draft':
        return (
          <button
            onClick={() => handleStatusChange('published')}
            disabled={isPending}
            className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary-fg disabled:opacity-50 transition-colors"
            aria-busy={isPending}
          >
            {isPending ? 'Publishing...' : 'Publish'}
          </button>
        )
      case 'published':
        return (
          <button
            onClick={() => setArchiveConfirmOpen(true)}
            disabled={isPending}
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-red-600 shadow-sm hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 dark:border-slate-800 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/20 transition-colors"
            aria-busy={isPending}
          >
            {isPending ? 'Archiving...' : 'Archive'}
          </button>
        )
      case 'archived':
        return (
          <button
            onClick={() => handleStatusChange('published')}
            disabled={isPending}
            // Same treatment as Publish: white on success (#16A34A) is only 3.3:1.
            className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary-fg disabled:opacity-50 transition-colors"
            aria-busy={isPending}
          >
            {isPending ? 'Re-publishing...' : 'Re-publish'}
          </button>
        )
      default:
        return null
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      {renderStatusButton()}

      <ConfirmDialog
        isOpen={archiveConfirmOpen}
        title="Archive this listing?"
        message="Are you sure you want to archive this listing? It will no longer be visible in public search results."
        confirmLabel={isPending ? 'Archiving...' : 'Archive'}
        cancelLabel="Keep listing"
        loading={isPending}
        onConfirm={handleArchiveConfirmed}
        onCancel={() => setArchiveConfirmOpen(false)}
        isDestructive
      />

      {errorMessage && (
        <span
          role="alert"
          aria-live="polite"
          className="text-xs font-medium text-red-600 dark:text-red-400 max-w-[200px] text-right"
        >
          {errorMessage}
        </span>
      )}
    </div>
  )
}
