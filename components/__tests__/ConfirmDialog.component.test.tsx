import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'

function Harness({
  isDestructive = false,
  loading = false,
  onCancel = () => {},
}: {
  isDestructive?: boolean
  loading?: boolean
  onCancel?: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <ConfirmDialog
        isOpen={open}
        title="Sure?"
        message="This does a thing."
        confirmLabel="Do it"
        cancelLabel="Nope"
        isDestructive={isDestructive}
        loading={loading}
        onConfirm={() => {}}
        onCancel={() => {
          onCancel()
          setOpen(false)
        }}
      />
    </>
  )
}

describe('ConfirmDialog', () => {
  it('moves focus to the confirm button on open', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByText('Open'))
    expect(screen.getByRole('button', { name: 'Do it' })).toHaveFocus()
  })

  it('moves focus to the cancel button on open when destructive', async () => {
    const user = userEvent.setup()
    render(<Harness isDestructive />)
    await user.click(screen.getByText('Open'))
    expect(screen.getByRole('button', { name: 'Nope' })).toHaveFocus()
  })

  it('describes the dialog with its message', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByText('Open'))
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('This does a thing.')
  })

  it('traps focus inside the dialog', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByText('Open'))
    const cancel = screen.getByRole('button', { name: 'Nope' })
    const confirm = screen.getByRole('button', { name: 'Do it' })
    expect(confirm).toHaveFocus()
    await user.tab()
    expect(cancel).toHaveFocus()
    await user.tab({ shift: true })
    expect(confirm).toHaveFocus()
  })

  it('returns focus to the opener on close', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByText('Open')
    await user.click(opener)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('ignores Escape while loading', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<Harness loading onCancel={onCancel} />)
    await user.click(screen.getByText('Open'))
    await user.keyboard('{Escape}')
    expect(onCancel).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('renders the confirm button as a busy Button while loading', async () => {
    const user = userEvent.setup()
    render(<Harness loading />)
    await user.click(screen.getByText('Open'))
    expect(screen.getByRole('button', { name: 'Do it' })).toHaveAttribute('aria-busy', 'true')
  })
})
