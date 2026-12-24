'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { PasswordInput } from './PasswordInput'
import { loginWithEmail } from '../actions'

export function LoginForm() {
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get('redirectTo') || '/dashboard'
  const urlError = searchParams.get('error')

  const [state, formAction, isPending] = useActionState(loginWithEmail, null)

  return (
    <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white/80 p-8 shadow-xl backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80">
      <div className="text-center space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Welcome back
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Sign in to your Quick Reserve account
        </p>
      </div>

      {(state?.error || urlError) && (
        <div
          id="login-error-alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300"
          role="alert"
        >
          {state?.error || urlError}
        </div>
      )}

      <form action={formAction} className="space-y-4">
        <input type="hidden" name="redirectTo" value={redirectTo} />

        <Field id="email" label="Email address">
          <Input
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
          />
        </Field>

        <Field id="password" label="Password">
          <PasswordInput
            name="password"
            autoComplete="current-password"
            required
            placeholder="••••••••"
          />
        </Field>

        <Button
          type="submit"
          id="login-submit-btn"
          fullWidth
          loading={isPending}
          loadingLabel="Signing in…"
        >
          Sign in
        </Button>
      </form>

      <div className="text-center text-sm text-slate-600 dark:text-slate-400">
        Don&apos;t have an account?{' '}
        <Link
          href="/signup"
          id="signup-link"
          className="font-semibold text-primary-fg hover:text-primary-dark dark:text-primary-fg"
        >
          Sign up
        </Link>
      </div>
    </div>
  )
}
