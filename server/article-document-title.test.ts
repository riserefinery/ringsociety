import { describe, expect, it } from 'vitest'
import { articleDocumentTitle } from '../src/lib/articleSeo'

const approved = '2027 Engagement Ring Trends & Diamond Shapes | Ring Society'

describe('article document title', () => {
  it('preserves the exact approved 2027 title on a noindex host', () => {
    expect(articleDocumentTitle(approved, true)).toBe(approved)
  })

  it('retains the legacy suffix on unbranded noindex titles', () => {
    expect(articleDocumentTitle('An older guide', true)).toBe('An older guide | Ring Society')
    expect(articleDocumentTitle('Ring Society shares a guide', true)).toBe('Ring Society shares a guide | Ring Society')
    expect(articleDocumentTitle('Spring Society', true)).toBe('Spring Society | Ring Society')
  })

  it.each(['Guide - Ring Society', 'Guide | ring society  ', 'Ring Society', 'Guide — RING  SOCIETY'])
    ('does not repeat a terminal brand in %s', (title) => {
      expect(articleDocumentTitle(title, true)).toBe(title)
    })

  it.each([approved, 'An older guide', 'Title | ring society  '])
    ('keeps indexed title exactly as supplied: %s', (title) => {
      expect(articleDocumentTitle(title, false)).toBe(title)
    })
})
