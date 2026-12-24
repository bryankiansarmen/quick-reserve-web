import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LoginForm } from '../components/LoginForm'
import { SignupForm } from '../components/SignupForm'

vi.mock('../actions', () => ({
  loginWithEmail: vi.fn(),
  signupWithEmail: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}))

describe('auth forms', () => {
  it('offers only email sign-in', () => {
    render(<LoginForm />)

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(screen.queryByText(/google|continue with/i)).not.toBeInTheDocument()
  })

  it('offers only email sign-up', () => {
    render(<SignupForm />)

    expect(screen.getByRole('button', { name: 'Create Account' })).toBeEnabled()
    expect(screen.queryByText(/google|or sign up with/i)).not.toBeInTheDocument()
  })
})
