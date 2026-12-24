'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { PasswordInput } from './PasswordInput'
import { signupWithEmail } from '../actions'

export function SignupForm() {
  const [state, formAction, isPending] = useActionState(signupWithEmail, null)

  return (
    <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white/80 p-8 shadow-xl backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80">
      <div className="text-center space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Create an account
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Get started with Quick Reserve today
        </p>
      </div>

      {state?.error && (
        <div
          id="signup-error-alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300"
          role="alert"
        >
          {state.error}
        </div>
      )}

      {state?.success && (
        <div
          id="signup-success-alert"
          className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          role="status"
        >
          {state.success}
        </div>
      )}

      <form action={formAction} className="space-y-4">
        <Field id="fullName" label="Full name">
          <Input
            name="fullName"
            type="text"
            autoComplete="name"
            required
            placeholder="Jane Doe"
          />
        </Field>

        <Field id="email" label="Email address">
          <Input
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
          />
        </Field>

        <Field id="password" label="Password" hint="At least 6 characters">
          <PasswordInput
            name="password"
            autoComplete="new-password"
            required
            placeholder="••••••••"
          />
        </Field>

        <Field id="confirmPassword" label="Confirm Password">
          <PasswordInput
            name="confirmPassword"
            autoComplete="new-password"
            required
            placeholder="••••••••"
          />
        </Field>

        <Button
          type="submit"
          id="signup-submit-btn"
          fullWidth
          loading={isPending}
          loadingLabel="Creating account…"
        >
          Create Account
        </Button>
      </form>

      <div className="text-center text-sm text-slate-600 dark:text-slate-400">
        Already have an account?{' '}
        <Link
          href="/login"
          id="login-link"
          className="font-semibold text-primary-fg hover:text-primary-dark dark:text-primary-fg"
        >
          Sign in
        </Link>
      </div>
    </div>
  )
}
