import { Input } from '../lammy-kit/ui/input.tsx'
import { useEffect, useState } from 'react'
import { BusyButton } from '../lammy-kit/BusyButton.tsx'
import { forgetVault, knownVaults, vaultName } from '../vault/index.ts'
import { createVault, defaultVaultParent, pickFolder } from '../vault/tauri.ts'
import { Button } from '../lammy-kit/ui/button.tsx'

interface Props {
  /** Why the last vault could not be opened, if that is how we got here. */
  error: string | null
  onOpen: (path: string) => void
}

/**
 * Shown when no vault is open. A vault is a folder of the person's choosing
 * that holds their sets and, in a hidden folder, their progress. The vaults
 * opened before are listed first, so one is a key press away and need not be
 * found on disk again.
 */
export function VaultScreen({ error, onOpen }: Props) {
  const [name, setName] = useState('Type Card')
  const [parent, setParent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(error)
  const [known, setKnown] = useState(knownVaults)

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
        <h1 translate="no">Type Card</h1>
        <p className="lede">
          Spaced repetition, typed. Your sets and your progress live together in one folder, called a vault. Put it
          wherever you keep things you want to hold on to.
        </p>
      </header>

      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      {known.length > 0 && (
        <section className="group" aria-labelledby="vaults-title">
          <h2 className="eyebrow" id="vaults-title">
            Your vaults
          </h2>
          <ul className="rows">
            {known.map((path, index) => (
              <li key={path}>
                <span className="row-name">
                  <b>{vaultName(path)}</b>
                </span>
                <span className="row-how path" title={path}>
                  {path}
                </span>
                <Button variant={index === 0 ? 'primary' : 'default'} autoFocus={index === 0} disabled={busy} onClick={() => onOpen(path)}>
                  Open
                </Button>
                <Button
                 
                  variant="quiet"
                  title="Takes it off this list. The folder is not touched."
                  onClick={() => {
                    forgetVault(path)
                    setKnown(knownVaults())
                  }}
                >
                  Forget
                </Button>
              </li>
            ))}
          </ul>
        </section>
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
          <p className="note">A new empty folder. You can add the starter example sets once it opens.</p>
          <label className="field">
            <span>Name</span>
            <Input name="vault-name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} spellCheck={false} autoFocus={known.length === 0} />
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
          <BusyButton type="submit" variant={known.length === 0 ? 'primary' : 'default'} busy={busy} busyLabel="Creating…" disabled={!parent || name.trim() === ''} onClick={() => {}}>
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
