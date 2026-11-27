// From the Lammy 10K kit. Change it there, not here.
/** One setting as the search reads it. */
export interface Findable {
  id: string
  /** Its name, as the panel shows it. */
  label: string
  /** The line under its name. */
  about: string
  /** Words someone might look for it by that neither of those says, such as "color" for colour. */
  words?: string
}

/** A section of Settings as the search reads it. */
export interface FindableSection<E extends Findable = Findable> {
  id: string
  title: string
  entries: readonly E[]
}

/** The words of a search, in lower case. */
function wordsOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

/**
 * The settings that hold every word typed, in any order, in their name, the
 * line under it, their other words or the name of their section. They come
 * back in the panel's order, section by section, leaving out the sections
 * with none. Nothing is found for a search with no words in it.
 */
export function searchSettings<E extends Findable, S extends FindableSection<E>>(sections: readonly S[], query: string): { section: S; entries: E[] }[] {
  const words = wordsOf(query)
  if (words.length === 0) return []
  return sections
    .map((section) => ({
      section,
      entries: section.entries.filter((entry) => {
        const text = `${section.title} ${entry.label} ${entry.about} ${entry.words ?? ''}`.toLowerCase()
        return words.every((word) => text.includes(word))
      }),
    }))
    .filter((found) => found.entries.length > 0)
}
