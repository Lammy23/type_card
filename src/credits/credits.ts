import data from './pictures.json' with { type: 'json' }

/**
 * Who made the pictures of the example sets, and under what licence, read from
 * pictures.json. The sets' own `source` lines, docs/picture-licences.md and the
 * About panel all say it from here, so they cannot disagree.
 */
export interface PictureSource {
  /** The set's folder. */
  set: string
  /** What the publisher calls it. For Wikimedia Commons, the file's name there. */
  title: string
  by: string
  /** A name in `licences`. */
  licence: string
  /** The page that states the licence. */
  page: string
  /** Where to download from, with {name} for the file. Without it, `title` is a file on Wikimedia Commons. */
  download?: string
  note?: string
  /** Each picture in the set's img folder, with a hash of it. */
  files: Record<string, string>
}

export const licences: Record<string, string | null> = data.licences
export const sources = data.sources as unknown as PictureSource[]

/** The licences that ask for the maker's name. The others are thanked too, but in fewer words. */
const asksForCredit = (source: PictureSource) => source.licence.startsWith('CC BY')

export interface Credit {
  /** What was made, such as `Arms of Nova Scotia`. */
  what: string
  by: string
  licence: string
  licenceUrl: string | null
}

const whatOf = (group: PictureSource[]) => {
  const titles = group.map((source) => source.title.replace(/\.svg$/, ''))
  return titles.length > 3 ? `${titles[0]} and ${titles.length - 1} more maps` : titles.join(', ')
}

/** One credit for each maker and licence that has to be named, in the order of pictures.json. */
export function creditsFor(set: string): Credit[] {
  const groups = new Map<string, PictureSource[]>()
  for (const source of sources) {
    if (source.set !== set || !asksForCredit(source)) continue
    const key = `${source.by}\n${source.licence}`
    groups.set(key, [...(groups.get(key) ?? []), source])
  }
  return [...groups.values()].map((group) => ({
    what: whatOf(group),
    by: group[0].by,
    licence: group[0].licence,
    licenceUrl: licences[group[0].licence] ?? null,
  }))
}

/** The credits as the set's `source` line says them. */
export function creditsOf(set: string): string {
  const free = [...new Set(sources.filter((source) => source.set === set && !asksForCredit(source)).map((source) => (source.download ? source.title : 'Wikimedia Commons')))]
  const credited = creditsFor(set).map((credit) => `${credit.what}, by ${credit.by}, ${credit.licence} (${credit.licenceUrl})`)
  return `Pictures from ${free.join(' and ')}, public domain or CC0, except: ${credited.join('; ')}.`
}
