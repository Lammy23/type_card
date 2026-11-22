/**
 * What an SVG file says about its own size.
 *
 * A picture drawn by the app needs a size of its own to be laid out. An SVG
 * may give one (`width` and `height`), only a shape (`viewBox`), or neither.
 * One with only a `viewBox` has proportions but no size, and in some layouts
 * that collapses to nothing: six flags once went missing that way.
 */
export interface SvgSize {
  /** In pixels. Null when absent or not a plain length, such as `100%`. */
  width: number | null
  height: number | null
  /** min-x, min-y, width, height. Null when absent or malformed. */
  viewBox: [number, number, number, number] | null
}

const ROOT = /<svg\b[^>]*>/
const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)

function lengthOf(tag: string, name: string): number | null {
  const found = attribute(tag, name)
  // A plain number, with or without `px`. Afghanistan's flag says `1e3px`.
  const match = /^\s*((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(?:px)?\s*$/i.exec(found?.[1] ?? found?.[2] ?? '')
  const value = match ? Number(match[1]) : NaN
  return value > 0 ? value : null
}

/** Read the size from an SVG's root tag. Throws if the text is not an SVG. */
export function readSvgSize(svg: string): SvgSize {
  const tag = ROOT.exec(svg)?.[0]
  if (!tag) throw new Error('not an SVG: no <svg> tag')
  const found = attribute(tag, 'viewBox')
  const numbers = (found?.[1] ?? found?.[2] ?? '').trim().split(/[\s,]+/).map(Number)
  const viewBox =
    numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2] > 0 && numbers[3] > 0
      ? (numbers as [number, number, number, number])
      : null
  return { width: lengthOf(tag, 'width'), height: lengthOf(tag, 'height'), viewBox }
}

/** What is wrong with an SVG as a picture for a card, in words. Null if nothing is. */
export function svgSizeProblem(svg: string): string | null {
  let size: SvgSize
  try {
    size = readSvgSize(svg)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  const missing = [
    size.width === null && 'width',
    size.height === null && 'height',
    size.viewBox === null && 'viewBox',
  ].filter(Boolean)
  return missing.length ? `the <svg> tag has no usable ${missing.join(', ')}` : null
}

/**
 * The same SVG with `width`, `height` and `viewBox` all present, filling in
 * whichever is missing from the others. Throws when there is nothing to go on.
 */
export function withSvgSize(svg: string): string {
  const { width, height, viewBox } = readSvgSize(svg)
  if (width !== null && height !== null && viewBox !== null) return svg

  let size: [number, number]
  let box: [number, number, number, number]
  if (viewBox !== null) {
    box = viewBox
    // Keep the exact proportions and make the size a sensible number of pixels.
    const scale = Math.max(1, Math.ceil(300 / viewBox[3]))
    size = width !== null && height !== null ? [width, height] : [viewBox[2] * scale, viewBox[3] * scale]
  } else if (width !== null && height !== null) {
    size = [width, height]
    box = [0, 0, width, height]
  } else {
    throw new Error('the <svg> tag has neither a viewBox nor a width and height, so its size is unknown')
  }

  return svg.replace(ROOT, (tag) => {
    const bare = ['width', 'height', 'viewBox'].reduce(
      (text, name) => text.replace(new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*')`), ''),
      tag,
    )
    const attributes = ` width="${size[0]}" height="${size[1]}" viewBox="${box.join(' ')}"`
    return bare.replace(/\s*(\/?)>$/, `${attributes}$1>`)
  })
}
