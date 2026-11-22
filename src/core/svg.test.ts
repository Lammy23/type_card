import { describe, expect, it } from 'vitest'
import { readSvgSize, svgSizeProblem, withSvgSize } from './svg.ts'

const denmark =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 37 28"><path stroke="#fff" stroke-width="4" d="M0 14h37"/></svg>'
const france = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><path d="M0 0h900v600H0"/></svg>'
const sweden = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 8 5"><path d="M0 0h8v5H0Z"/></svg>'

describe('readSvgSize', () => {
  it('reads width, height and viewBox from the root tag', () => {
    expect(readSvgSize(sweden)).toEqual({ width: 1600, height: 1000, viewBox: [0, 0, 8, 5] })
  })

  it('does not mistake stroke-width for width', () => {
    const svg = '<svg stroke-width="4" viewBox="0 0 3 2"/>'
    expect(readSvgSize(svg)).toEqual({ width: null, height: null, viewBox: [0, 0, 3, 2] })
  })

  it('accepts px, single quotes and commas, and refuses lengths that are not pixels', () => {
    expect(readSvgSize("<svg width='30px' height='20px' viewBox='0,0,3,2'>")).toEqual({
      width: 30,
      height: 20,
      viewBox: [0, 0, 3, 2],
    })
    expect(readSvgSize('<svg width="100%" height="2em">')).toEqual({ width: null, height: null, viewBox: null })
  })

  it('reads a length written with an exponent', () => {
    expect(readSvgSize('<svg width="1e3px" height="500px">')).toEqual({ width: 1000, height: 500, viewBox: null })
  })

  it('throws on text that is not an SVG', () => {
    expect(() => readSvgSize('<html></html>')).toThrow(/not an SVG/)
  })
})

describe('svgSizeProblem', () => {
  it('names what is missing', () => {
    expect(svgSizeProblem(denmark)).toBe('the <svg> tag has no usable width, height')
    expect(svgSizeProblem(france)).toBe('the <svg> tag has no usable viewBox')
    expect(svgSizeProblem(sweden)).toBeNull()
  })
})

describe('withSvgSize', () => {
  it('gives a viewBox-only SVG a size with exactly the same proportions', () => {
    const fixed = withSvgSize(denmark)
    expect(readSvgSize(fixed)).toEqual({ width: 407, height: 308, viewBox: [0, 0, 37, 28] })
    expect(407 / 308).toBe(37 / 28)
    // Nothing but the root tag changes.
    expect(fixed.slice(fixed.indexOf('>'))).toBe(denmark.slice(denmark.indexOf('>')))
    expect(fixed).toContain('stroke-width="4"')
  })

  it('gives a sized SVG the viewBox that matches its size', () => {
    expect(readSvgSize(withSvgSize(france))).toEqual({ width: 900, height: 600, viewBox: [0, 0, 900, 600] })
  })

  it('leaves a complete SVG alone', () => {
    expect(withSvgSize(sweden)).toBe(sweden)
  })

  it('replaces a size that is not in pixels', () => {
    const fixed = withSvgSize('<svg width="100%" height="100%" viewBox="-5 -5 945 630"/>')
    expect(fixed).toBe('<svg width="945" height="630" viewBox="-5 -5 945 630"/>')
  })

  it('refuses an SVG with nothing to size it by', () => {
    expect(() => withSvgSize('<svg xmlns="http://www.w3.org/2000/svg"><path/></svg>')).toThrow(/size is unknown/)
  })
})
