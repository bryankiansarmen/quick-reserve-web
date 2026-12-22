import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Field, Input } from '../ui/Field'

describe('Field', () => {
  it('wires error state: aria-invalid, aria-describedby and a polite live region', () => {
    render(
      <Field id="x" label="Email" error="Required">
        <Input />
      </Field>
    )
    const input = screen.getByLabelText('Email')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toContain('x-error')
    const err = screen.getByText('Required')
    expect(err).toHaveAttribute('id', 'x-error')
    expect(err).toHaveAttribute('aria-live', 'polite')
  })

  it('describes the input by the hint when there is no error', () => {
    render(
      <Field id="x" label="Password" hint="At least 6 characters">
        <Input />
      </Field>
    )
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('aria-describedby', 'x-hint')
    expect(input).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByText('At least 6 characters')).toHaveAttribute('id', 'x-hint')
  })

  it('includes both hint and error ids when both are present', () => {
    render(
      <Field id="x" label="Name" hint="Hint" error="Bad">
        <Input />
      </Field>
    )
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-describedby', 'x-hint x-error')
  })

  it('hides the label visually with srOnlyLabel but keeps it associated', () => {
    render(
      <Field id="x" label="Min price" srOnlyLabel>
        <Input />
      </Field>
    )
    expect(screen.getByText('Min price')).toHaveClass('sr-only')
    expect(screen.getByLabelText('Min price')).toHaveAttribute('id', 'x')
  })
})
