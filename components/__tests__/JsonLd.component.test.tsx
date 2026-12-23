import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { JsonLd } from '@/components/seo/JsonLd'

describe('JsonLd', () => {
  it('cannot be closed early by listing content', () => {
    const name = '</script><script>alert(1)</script>'
    const { container } = render(<JsonLd data={{ name }} />)
    const script = container.querySelector('script[type="application/ld+json"]')!
    expect(script.innerHTML).not.toContain('<')
    expect(JSON.parse(script.innerHTML).name).toBe(name)
  })
})
