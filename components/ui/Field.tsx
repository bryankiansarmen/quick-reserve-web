import {
  cloneElement,
  forwardRef,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'

const controlClass =
  'block w-full rounded-lg border border-default bg-surface px-3 py-2 text-sm text-fg ' +
  'placeholder:text-fg-muted focus:outline-none focus-visible:ring-2 ring-primary-fg ' +
  'aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:opacity-50'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = '', ...props }, ref) {
    return <input ref={ref} className={`${controlClass} ${className}`} {...props} />
  }
)

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = '', ...props }, ref) {
    return <select ref={ref} className={`${controlClass} ${className}`} {...props} />
  }
)

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = '', ...props }, ref) {
  return <textarea ref={ref} className={`${controlClass} ${className}`} {...props} />
})

interface FieldProps {
  id: string
  label: ReactNode
  hint?: string
  error?: string
  srOnlyLabel?: boolean
  children: ReactElement<Record<string, unknown>>
}

/**
 * Field: label + control + hint + inline error. Clones its single child to
 * inject `id`, `aria-invalid` and `aria-describedby`.
 */
export function Field({ id, label, hint, error, srOnlyLabel = false, children }: FieldProps) {
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ')

  return (
    <div>
      <label
        htmlFor={id}
        className={
          srOnlyLabel ? 'sr-only' : 'mb-1 block text-sm font-medium text-fg'
        }
      >
        {label}
      </label>
      {cloneElement(children, {
        id,
        'aria-invalid': !!error,
        'aria-describedby': describedBy || undefined,
      })}
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-fg-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} aria-live="polite" className="mt-1 text-xs text-danger dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
