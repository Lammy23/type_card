import { useEffect, useState } from 'react'
import { BusyButton } from './BusyButton.tsx'
import { createVault, defaultVaultParent, pickFolder } from '../vault/tauri.ts'

interface Props {
  /** Why the last vault could not be opened, if that is how we got here. */
  error: string | null
  onOpen: (path: string) => void
}

/**
 * Shown when no vault is open. A vault is a folder of the person's choosing
 * that holds their sets and, in a hidden folder, their progress.
 */
export function VaultScreen({ error, onOpen }: Props) {
  const [name, setName] = useState('Type Card')
  const [parent, setParent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(error)

  useEffect(() => {
    void defaultVaultParent().then((path) => setParent((current) => current ?? path))
  }, [])

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    setProblem(null)
    try {
      await work()
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  const create = () =>
    attempt(async () => {
      if (!parent) throw new Error('Choose where to put the vault first.')
      onOpen(await createVault(parent, name))
    })
  const chooseParent = () =>
    attempt(async () => {
      const picked = await pickFolder('Where should the vault go?', parent ?? undefined)
      if (picked) setParent(picked)
    })
  const openExisting = () =>
    attempt(async () => {
      const picked = await pickFolder('Open a vault', parent ?? undefined)
      if (picked) onOpen(picked)
    })

  return (
    <main className="screen vault" data-arrow-nav>
      <header className="masthead">
        <p className="eyebrow">Spaced repetition, typed</p>
        <h1>Type Card</h1>
        <p className="lede">
          Your sets and your progress live together in one folder, called a vault. Put it wherever you keep things you
          want to hold on to.
        </p>
      </header>

      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      <div className="vault-choices">
        <form
          className="panel"
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <h2>Create a vault</h2>
          <p className="note">A new folder with the example sets in it: flags of the world, times tables and element symbols.</p>
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} spellCheck={false} autoFocus />
          </label>
          <div className="field">
            <span>Location</span>
            <div className="field-row">
              <code className="path">{parent ?? '…'}</code>
              <BusyButton onClick={chooseParent} disabled={busy}>
                Change
              </BusyButton>
            </div>
          </div>
          <BusyButton type="submit" className="btn btn-primary" busy={busy} busyLabel="Creating…" disabled={!parent || name.trim() === ''} onClick={() => {}}>
            Create vault
          </BusyButton>
        </form>

        <div className="panel">
          <h2>Open a vault</h2>
          <p className="note">Choose a folder you already use as a vault, or any folder that holds sets.</p>
          <BusyButton onClick={openExisting} busyLabel="Opening…" disabled={busy}>
            Open folder
          </BusyButton>
        </div>
      </div>
    </main>
  )
}
