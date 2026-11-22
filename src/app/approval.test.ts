import { describe, expect, it } from 'vitest'
import { deck, item } from '../core/study/testing.ts'
import type { Attempt, Deck } from '../core/sets/types.ts'
import { MemoryStore } from '../storage/memory.ts'
import type { Vault } from '../vault/index.ts'
import { approveDeck, changeOptions, checkingFor, openStudy } from './study/study.ts'

/** A vault of these sets, kept in memory. `trusted` names the ones that are the app's own examples. */
function vaultOf(decks: Deck[], store = new MemoryStore(), trusted: string[] = [], examples: string[] = trusted): Vault {
  return { name: 'Test', path: null, decks, problems: [], store, folders: {}, trusted: new Set(trusted), examples: new Set(examples) }
}

const gases = () => deck([item('He', 'helium'), item('Ne', 'neon')], { id: 'gases', name: 'Gases' })
const noError = (message: string) => {
  throw new Error(message)
}

const attempt = (deckId: string, itemId: string): Attempt => ({
  deckId,
  itemId,
  ts: 1_000_000,
  day: 10,
  mode: 'lesson',
  stage: 'recall',
  outcome: 'clean',
  rating: 'good',
  typed: 'x',
  confusedWith: null,
  firstKeyMs: 100,
  totalMs: 900,
  keystrokes: 1,
  backspaces: 0,
})

describe('a set the app has not seen before', () => {
  it('waits to be checked, every item of it', async () => {
    const set = gases()
    const study = await openStudy(vaultOf([set]), noError)
    const checking = checkingFor(study, set)
    expect(checking.state).toBe('unseen')
    expect([...checking.waiting.keys()]).toEqual(['He', 'Ne'])
  })

  it('stops waiting once approved, and stays approved when the vault is opened again', async () => {
    const store = new MemoryStore()
    const set = gases()
    const study = await openStudy(vaultOf([set], store), noError)
    approveDeck(study, set, noError)
    expect(checkingFor(study, set).state).toBe('approved')

    const again = gases()
    expect(checkingFor(await openStudy(vaultOf([again], store), noError), again).state).toBe('approved')
  })

  it('has only its new and changed items waiting when its files change after that', async () => {
    const store = new MemoryStore()
    const set = gases()
    approveDeck(await openStudy(vaultOf([set], store), noError), set, noError)

    const later = deck([item('He', 'helium'), { ...item('Ne', 'neon'), clue: 'new' }, item('Ar', 'argon')], { id: 'gases', name: 'Gases' })
    const checking = checkingFor(await openStudy(vaultOf([later], store), noError), later)
    expect(checking.state).toBe('changed')
    expect([...checking.waiting]).toEqual([['Ne', 'changed'], ['Ar', 'new']])
  })

  it('is not made to wait by an edit made in the app, which is the person\'s own', async () => {
    const store = new MemoryStore()
    const set = gases()
    const study = await openStudy(vaultOf([set], store), noError)
    approveDeck(study, set, noError)
    changeOptions(study, set, { edits: { He: { clue: 'the sun' } }, lessonSize: 4 }, noError)
    expect(set.items[0].clue).toBe('the sun')
    expect(checkingFor(study, set).state).toBe('approved')

    const again = gases()
    const reopened = await openStudy(vaultOf([again], store), noError)
    expect(again.items[0].clue).toBe('the sun')
    expect(checkingFor(reopened, again).state).toBe('approved')
    // The approval is kept beside the other choices made for the set, not in place of them.
    expect(reopened.options.gases).toMatchObject({ lessonSize: 4, edits: { He: { clue: 'the sun' } } })
  })
})

describe('sets that need no checking', () => {
  it('approves the app\'s own example sets without asking, however their files are updated', async () => {
    const store = new MemoryStore()
    const set = gases()
    expect(checkingFor(await openStudy(vaultOf([set], store, ['gases']), noError), set).state).toBe('approved')

    // A newer version of the app ships the set with one more item.
    const newer = deck([item('He', 'helium'), item('Ne', 'neon'), item('Ar', 'argon')], { id: 'gases', name: 'Gases' })
    expect(checkingFor(await openStudy(vaultOf([newer], store, ['gases']), noError), newer).state).toBe('approved')
  })

  it('asks about an example set once someone has changed its files', async () => {
    const store = new MemoryStore()
    const set = gases()
    await openStudy(vaultOf([set], store, ['gases']), noError)

    const edited = deck([item('He', 'helium'), item('Ne', 'neon', 'neo')], { id: 'gases', name: 'Gases' })
    const checking = checkingFor(await openStudy(vaultOf([edited], store), noError), edited)
    expect(checking.state).toBe('changed')
    expect([...checking.waiting]).toEqual([['Ne', 'changed']])
  })

  it('takes an older copy of an example set as approved the first time, and asks about later changes', async () => {
    const store = new MemoryStore()
    const older = gases()
    // Not the app's copy file for file, so not trusted, but an example all the same.
    expect(checkingFor(await openStudy(vaultOf([older], store, [], ['gases']), noError), older).state).toBe('approved')

    const edited = deck([item('He', 'helium'), item('Ne', 'neon', 'neo')], { id: 'gases', name: 'Gases' })
    expect(checkingFor(await openStudy(vaultOf([edited], store, [], ['gases']), noError), edited).state).toBe('changed')
  })

  it('takes a set that was already being studied as approved, the first time it is seen', async () => {
    const store = new MemoryStore()
    await store.append(attempt('gases', 'He'))
    const set = gases()
    const study = await openStudy(vaultOf([set, deck([item('a')], { id: 'other', name: 'Other' })], store), noError)
    expect(checkingFor(study, set).state).toBe('approved')
    expect(checkingFor(study, study.vault.decks[1]).state).toBe('unseen')
    // That is settled once. Later changes to its files wait like any other set's.
    const later = deck([item('He', 'helium'), item('Ne', 'neon'), item('Ar', 'argon')], { id: 'gases', name: 'Gases' })
    expect(checkingFor(await openStudy(vaultOf([later], store), noError), later).state).toBe('changed')
  })
})
