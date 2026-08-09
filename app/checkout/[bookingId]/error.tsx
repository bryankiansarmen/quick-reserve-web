'use client'

import { useEffect } from 'react'

/**
 * Checkout error boundary. Network errors or unexpected failures during page
 * load render a full-page error with a retry, per the design system's error
 * state guidance.
 */
export default function CheckoutError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[checkout] error boundary:', error)
  }, [error])

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-8">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50 mb-4">
          Something went wrong
        </h1>
        <p className="text-slate-600 dark:text-slate-400 mb-6">
          We couldn&apos;t load this checkout page. Please try again.
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={reset}
            className="flex-1 px-6 py-3 bg-primary text-white font-semibold rounded-lg hover:bg-primary-dark transition-colors"
          >
            Try again
          </button>
          <a
            href="/search"
            className="flex-1 px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            Back to search
          </a>
        </div>
      </div>
    </div>
  )
}
