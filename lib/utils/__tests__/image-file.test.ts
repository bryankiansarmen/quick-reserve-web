import { describe, it, expect } from 'vitest'
import { validateImageFile } from '../image-file'

describe('validateImageFile', () => {
  it('accepts valid image MIME types under 5MB', () => {
    const validFile = new File(['dummy content'], 'photo.jpg', { type: 'image/jpeg' })
    expect(validateImageFile(validFile)).toEqual({ valid: true })
  })

  it('rejects non-image MIME types', () => {
    const pdfFile = new File(['dummy content'], 'doc.pdf', { type: 'application/pdf' })
    const res = validateImageFile(pdfFile)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('File type is not supported')
  })

  it('rejects files larger than 5MB', () => {
    const largeBlob = new Uint8Array(5 * 1024 * 1024 + 1)
    const largeFile = new File([largeBlob], 'big.png', { type: 'image/png' })
    const res = validateImageFile(largeFile)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('exceeds the 5MB limit')
  })
})
