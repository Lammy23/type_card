import { describe, expect, it } from 'vitest'
import { offerPending, setOfferPending, starterPlan, type PendingStore } from './starter.ts'

function memory(): PendingStore {
  let all: Record<string, boolean> = {}
  return { read: () => all, write: (next) => (all = next) }
}

describe('the starter set offer', () => {
  it('is pending for a new vault until it is answered', () => {
    const store = memory()
    expect(offerPending(store, '/v')).toBe(false)
    setOfferPending(store, '/v', true)
    expect(offerPending(store, '/v')).toBe(true)
    expect(offerPending(store, '/other')).toBe(false)
    setOfferPending(store, '/v', false)
    expect(offerPending(store, '/v')).toBe(false)
  })

  it('copies every starter set into an empty vault', () => {
    expect(starterPlan(['a', 'b', 'c'], []).copy).toEqual(['a', 'b', 'c'])
  })

  it('copies nothing again once the sets are there', () => {
    expect(starterPlan(['a', 'b'], ['a', 'b', 'mine']).copy).toEqual([])
    expect(starterPlan(['a', 'b'], ['a']).copy).toEqual(['b'])
  })
})
