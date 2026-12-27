import { describe, expect, it } from 'vitest'
import { isNewer, versionOf } from './version.ts'

describe('comparing versions', () => {
  it('reads the version out of a release tag', () => {
    expect(versionOf('v0.1.2')).toBe('0.1.2')
    expect(versionOf('1.20.3')).toBe('1.20.3')
  })

  it('reads nothing out of a tag that is not three numbers', () => {
    for (const tag of ['', 'v1.2', 'nightly', 'v1.2.3-beta', 'v1.2.3.4']) expect(versionOf(tag)).toBeNull()
  })

  it('knows which version comes after which, number by number', () => {
    expect(isNewer('0.1.10', '0.1.9')).toBe(true)
    expect(isNewer('1.0.0', '0.9.9')).toBe(true)
    expect(isNewer('0.2.0', '0.1.9')).toBe(true)
    expect(isNewer('0.1.1', '0.1.1')).toBe(false)
    expect(isNewer('0.1.9', '0.1.10')).toBe(false)
  })
})
