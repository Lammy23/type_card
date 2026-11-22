/**
 * The optional starter set package. A vault made from the vault screen starts
 * empty and is offered the app's example sets as one package. Accepting puts
 * every one of them in the sidebar folder called `starter sets`; dismissing
 * leaves the vault empty. Either way the offer is made once.
 */

/** The sidebar folder the package is installed under. */
export const STARTER_FOLDER = 'starter sets'

/** Where the vaults still waiting on the offer are remembered: a record of vault path to true. */
export interface PendingStore {
  read: () => Record<string, boolean>
  write: (all: Record<string, boolean>) => void
}

export function offerPending(store: PendingStore, vault: string): boolean {
  return store.read()[vault] === true
}

export function setOfferPending(store: PendingStore, vault: string, pending: boolean): void {
  const all = { ...store.read() }
  if (pending) all[vault] = true
  else delete all[vault]
  store.write(all)
}

/**
 * What accepting the package has to do: copy the sets the vault lacks, and
 * put every starter set it holds in the folder. Sets already there are not
 * copied again, so a retry or a second acceptance adds nothing twice.
 */
export function starterPlan(
  starterFolders: readonly string[],
  presentFolders: readonly string[],
): { copy: string[] } {
  const present = new Set(presentFolders)
  return { copy: starterFolders.filter((folder) => !present.has(folder)) }
}
