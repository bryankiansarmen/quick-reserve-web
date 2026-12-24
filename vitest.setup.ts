import '@testing-library/jest-dom'
import { afterEach, vi } from 'vitest'
import { cleanup, configure } from '@testing-library/react'
import React from 'react'

// findBy and waitFor give up after 1 second by default, which a loaded machine
// can exceed. Kept below testTimeout, so a real failure still shows its own error.
configure({ asyncUtilTimeout: 5000 })

// Cleanup after each test
afterEach(() => {
  cleanup()
})

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter() {
    return {
      push: vi.fn(),
      replace: vi.fn(),
      prefetch: vi.fn(),
    }
  },
  useSearchParams() {
    return new URLSearchParams()
  },
  usePathname() {
    return ''
  },
}))

// Mock next/image
vi.mock('next/image', () => ({
  default: function MockImage(props: Record<string, unknown>) {
    return React.createElement('img', props)
  },
}))

