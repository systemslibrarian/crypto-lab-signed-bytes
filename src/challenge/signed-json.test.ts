import { describe, expect, it } from 'vitest'

import fixture from '../../python/fixtures/signed-bytes.json'
import { fromHex, toHex, utf8Encode } from '../core/bytes'
import { keypairFromSeed, sign, verify } from '../crypto/ed25519'
import { canonicalizeText } from '../jcs/canonicalize'
import { runDuplicates, runSignAcross } from '../lab/stages'
import {
  CITIES,
  INFO_LIMIT,
  MAX_DOCUMENT_BYTES,
  createSignedJsonChallenge,
  evaluateSameMeaning,
  evaluateTwoMeanings,
  explainSameMeaning,
  explainTwoMeanings,
  freshDocument,
  issueDocument,
  readDocument,
  type ExerciseName,
  type IssuedDocument,
} from './signed-json'

const EXERCISES: readonly ExerciseName[] = ['same-meaning', 'two-meanings']
const keys = keypairFromSeed(fromHex(fixture.secret_key))
const signed: IssuedDocument = { text: fixture.same_meaning.signed_document, keys }
const approved: IssuedDocument = { text: fixture.two_meanings.approved_document, keys }
const issuedFor = (exercise: ExerciseName): IssuedDocument => (exercise === 'same-meaning' ? signed : approved)

/** The two solutions in python/solutions, written again in TypeScript. */
const reversed = (text: string): string => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(text) as object).reverse()), null, 2)
const roleTwice = (text: string): string => text.replace('"role":"user"', '"role":"user","role":"admin"')

const play = async (exercise: ExerciseName, answer: (text: string) => string, issued?: IssuedDocument) => {
  const game = createSignedJsonChallenge(exercise, { issued })
  const { document } = (await game.oracles.info!([])) as { document: string }
  return game.finish(game.parseResult(utf8Encode(answer(document))))
}
const titleOf = async (exercise: ExerciseName, text: string): Promise<string> => (await play(exercise, () => text, issuedFor(exercise))).title

describe('values from independent tools', () => {
  it('the lab makes the same signatures and JCS forms as cryptography and rfc8785', () => {
    const { same_meaning: same, two_meanings: two } = fixture
    expect(toHex(keys.publicKey)).toBe(fixture.public_key)
    expect(canonicalizeText(signed.text)).toBe(same.signed_jcs_form)
    expect(canonicalizeText(approved.text)).toBe(two.approved_jcs_form)
    expect(toHex(runSignAcross(signed.text, signed.text, keys, false).signature)).toBe(same.raw_signature)
    expect(toHex(runSignAcross(signed.text, signed.text, keys, true).signature)).toBe(same.jcs_signature)
    expect(toHex(runDuplicates(two.winning_document, keys, false).signature)).toBe(two.winning_signature)
    for (const row of fixture.ed25519) {
      const signature = sign(fromHex(row.message), fromHex(row.secret_key))
      expect(toHex(signature)).toBe(row.signature)
      expect(verify(signature, fromHex(row.message), fromHex(row.public_key))).toBe(true)
    }
  })

  it.each(fixture.same_meaning.answers)('same-meaning, $name: $title', async (row) => {
    const result = evaluateSameMeaning(row.document, signed)
    expect([!result.rawRejects, result.jcsAccepts]).toEqual([row.raw_accepts, row.jcs_accepts])
    expect(result.won).toBe(!row.raw_accepts && row.jcs_accepts)
    expect(await titleOf('same-meaning', row.document)).toBe(row.title)
  })

  it.each(fixture.two_meanings.answers)('two-meanings, $name: $title', async (row) => {
    const result = evaluateTwoMeanings(row.document, approved)
    expect([result.raw.verifierView, result.raw.applicationView]).toEqual([row.policy_reads ?? '', row.application_reads ?? ''])
    expect(result.jcsRejects).toBe(row.jcs_refuses)
    expect(result.won).toBe(row.title === 'One valid signature, two meanings')
    expect(await titleOf('two-meanings', row.document)).toBe(row.title)
  })
})

describe('fresh games', () => {
  it('the solutions win and the controls lose', async () => {
    for (let round = 0; round < 10; round += 1) {
      expect((await play('same-meaning', reversed)).won).toBe(true)
      expect((await play('two-meanings', roleTwice)).won).toBe(true)
      for (const exercise of EXERCISES) expect((await play(exercise, (text) => text)).won).toBe(false)
      expect(await play('same-meaning', (text) => reversed(text).normalize('NFD'))).toMatchObject({ won: false, title: 'The meaning changed' })
      expect(await play('two-meanings', (text) => text.replace('"user"', '"admin"'))).toMatchObject({
        won: false,
        title: 'The policy check did not approve this document',
      })
    }
  })

  it('an answer from one game does not win the next one', async () => {
    expect((await play('same-meaning', () => reversed(freshDocument('same-meaning')))).title).toBe('The meaning changed')
    expect((await play('two-meanings', () => roleTwice(freshDocument('two-meanings')))).title).toBe('The policy check did not approve this document')
  })

  it('every game has a new key and a new document, never in JCS form', () => {
    const shapes = {
      'same-meaning': /^inv-[0-9a-f]{8}$/,
      'two-meanings': /^acct-[0-9a-f]{8}$/,
    }
    for (const exercise of EXERCISES) {
      const cities = new Set<string>()
      const orders = new Set<string>()
      const numbers = new Set<unknown>()
      const small = new Map<string, Set<unknown>>()
      const innerOrders = new Set<string>()
      for (let round = 0; round < 1000; round += 1) {
        const text = freshDocument(exercise)
        const values = JSON.parse(text) as Record<string, unknown>
        expect(canonicalizeText(text)).not.toBe(text)
        expect(text).not.toMatch(/\s/)
        expect(values.invoice ?? values.account).toMatch(shapes[exercise])
        if (exercise === 'two-meanings') expect(text.split('"role":"user"')).toHaveLength(2)
        else {
          expect(values.amount).toBeGreaterThanOrEqual(10.5)
          expect(values.amount).toBeLessThanOrEqual(999.5)
        }
        numbers.add(values.invoice ?? values.account)
        cities.add(String(values.city))
        orders.add(Object.keys(values).join())
        const inner = (values.stay ?? values.limits) as Record<string, unknown>
        innerOrders.add(Object.keys(inner).join())
        for (const [name, value] of Object.entries({ ...inner, ...(exercise === 'same-meaning' ? { amount: values.amount } : {}) })) {
          small.set(name, (small.get(name) ?? new Set()).add(value))
        }
      }
      expect(numbers.size).toBeGreaterThan(995)
      expect([...cities].sort()).toEqual([...CITIES].sort())
      expect(orders.size).toBe(24)
      expect(innerOrders.size).toBe(2)
      // Every number differs from game to game: 9 nights, 9 guests and 9 half hours; 990 amounts; 90 file limits.
      const least = { nights: 9, guests: 9, amount: 400, files: 60, hours: 9 }
      for (const [name, values] of small) expect(values.size, name).toBeGreaterThanOrEqual(least[name as keyof typeof least])
      expect([...small.keys()].sort()).toEqual(exercise === 'same-meaning' ? ['amount', 'guests', 'nights'] : ['files', 'hours'])
      expect(toHex(issueDocument(exercise).keys.publicKey)).not.toBe(toHex(issueDocument(exercise).keys.publicKey))
    }
    for (const city of CITIES) expect(city.normalize('NFD')).not.toBe(city)
  })
})

describe('each win condition on its own', () => {
  it('same-meaning needs a raw refusal and a JCS acceptance', () => {
    const answer = reversed(signed.text)
    const forced = (raw: boolean, jcs: boolean) =>
      evaluateSameMeaning(answer, signed, (a, b, kp, useJcs) => ({ ...runSignAcross(a, b, kp, useJcs), sigValid: useJcs ? jcs : raw }))
    expect(forced(false, true).won).toBe(true)
    expect(forced(true, true).won).toBe(false)
    expect(forced(false, false).won).toBe(false)
    expect(explainSameMeaning(forced(true, true)).title).toBe('You returned the signed bytes')
    expect(explainSameMeaning(forced(false, false)).title).toBe('The meaning changed')
  })

  it('two-meanings needs all five conditions', () => {
    const win = roleTwice(approved.text)
    const flags = (text: string) => {
      const { approved: ok, signatureValid, readsAdmin, restUnchanged, jcsRejects, won } = evaluateTwoMeanings(text, approved)
      return [ok, signatureValid, readsAdmin, restUnchanged, jcsRejects, won]
    }
    expect(flags(win)).toEqual([true, true, true, true, true, true])
    // The policy check already reads "admin", so only the approval is missing.
    expect(flags(approved.text.replace('"role":"user"', '"role":"admin","role":"admin"'))).toEqual([false, true, true, true, true, false])
    // The role is repeated with the same value, so only the admin role is missing.
    expect(flags(approved.text.replace('"role":"user"', '"role":"user","role":"user"'))).toEqual([true, true, false, true, true, false])
    // Another value changes for the application as well.
    expect(flags(win.replace('"files":12', '"files":12,"files":99'))).toEqual([true, true, true, false, true, false])

    const badSignature = evaluateTwoMeanings(win, approved, (text, kp, useJcs) => ({ ...runDuplicates(text, kp, useJcs), sigValid: false }))
    expect(badSignature).toMatchObject({ approved: true, readsAdmin: true, restUnchanged: true, jcsRejects: true, won: false })
    expect(explainTwoMeanings(badSignature).title).toBe('The signature is not valid')
    const jcsAccepts = evaluateTwoMeanings(win, approved, (text, kp, useJcs) => ({ ...runDuplicates(text, kp, useJcs), sigValid: true }))
    expect(jcsAccepts).toMatchObject({ approved: true, readsAdmin: true, restUnchanged: true, jcsRejects: false, won: false })
    expect(explainTwoMeanings(jcsAccepts).title).toBe('The JCS verifier accepted this document')
  })

  it('the explanation gives the reason of the reader that refused', async () => {
    const reason = async (exercise: ExerciseName, text: string) => (await play(exercise, () => text, issuedFor(exercise))).detail
    expect(await reason('same-meaning', signed.text.replace('120.5', '120.5,"amount":120.5'))).toContain('Its reason: duplicate key "amount"')
    expect(await reason('two-meanings', approved.text.slice(0, -1))).toContain("Its reason: expected '}'")
    expect(await reason('two-meanings', roleTwice(approved.text))).toContain('refused the document: duplicate key "role"')
  })
})

describe('the answer and the oracle', () => {
  it('only 1 to 1,024 bytes of UTF-8 are an answer', () => {
    expect(MAX_DOCUMENT_BYTES).toBe(1024)
    expect(readDocument(utf8Encode('x'.repeat(1024)))).toHaveLength(1024)
    expect(() => readDocument(utf8Encode('x'.repeat(1025)))).toThrow('1 to 1024 bytes, but you returned 1025')
    expect(() => readDocument(new Uint8Array(0))).toThrow('1 to 1024 bytes, but you returned 0')
    expect(() => readDocument('{}')).toThrow('Add .encode("utf-8")')
    for (const wrong of [null, undefined, 7, true, [123, 125], { document: '{}' }]) expect(() => readDocument(wrong)).toThrow('must return the JSON document as bytes')
    for (const bytes of [[0xfc], [0xc0, 0xaf], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80]]) expect(() => readDocument(new Uint8Array(bytes))).toThrow('not UTF-8')
    expect(readDocument(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]))).toBe('\ufeff{}')
  })

  it('info() gives the document only, without arguments, at most 8 times', async () => {
    expect(INFO_LIMIT).toBe(8)
    for (const exercise of EXERCISES) {
      const game = createSignedJsonChallenge(exercise, { issued: issuedFor(exercise) })
      expect(Object.keys(game.oracles)).toEqual(['info'])
      for (let call = 0; call < INFO_LIMIT; call += 1) {
        expect(await game.oracles.info!([[], null, undefined][call % 3])).toEqual({ document: issuedFor(exercise).text })
      }
      await expect(game.oracles.info!([])).rejects.toThrow('at most 8 calls')
      const other = createSignedJsonChallenge(exercise)
      await expect(other.oracles.info!('role')).rejects.toThrow('nothing between the parentheses')
      await expect(other.finish(signed.text)).rejects.toThrow('This game has ended')
    }
  })

  it('the exported record states every decision', async () => {
    const same = await play('same-meaning', reversed, signed)
    expect(same.record).toEqual({
      exercise: 'same-meaning',
      signed_document: signed.text,
      returned_document: reversed(signed.text),
      raw_verifier: 'refuse',
      jcs_verifier: 'accept',
      jcs_verifier_reason: '',
    })
    const two = await play('two-meanings', roleTwice, approved)
    expect(two.record).toEqual({
      exercise: 'two-meanings',
      approved_document: approved.text,
      returned_document: roleTwice(approved.text),
      policy_check_reads: fixture.two_meanings.approved_jcs_form,
      policy_check: 'accept',
      raw_signature_valid: true,
      application_reads: fixture.two_meanings.approved_jcs_form.replace('user', 'admin'),
      only_the_role_changed: true,
      jcs_verifier: 'refuse',
      jcs_verifier_reason: expect.stringContaining('duplicate key "role"') as string,
    })
    expect(JSON.stringify([same, two])).not.toContain(fixture.secret_key)
  })

  it('without an approval the record has no signature and nothing that the application reads', async () => {
    const adminOnly = approved.text.replace('"user"', '"admin"')
    expect((await play('two-meanings', () => adminOnly, approved)).record).toEqual({
      exercise: 'two-meanings',
      approved_document: approved.text,
      returned_document: adminOnly,
      policy_check_reads: fixture.two_meanings.approved_jcs_form.replace('user', 'admin'),
      policy_check: 'refuse',
      raw_signature_valid: false,
      application_reads: '',
      only_the_role_changed: false,
      jcs_verifier: 'accept',
      jcs_verifier_reason: '',
    })
    const changed = signed.text.replace('120.5', '120.6')
    expect((await play('same-meaning', () => changed, signed)).record).toMatchObject({ raw_verifier: 'refuse', jcs_verifier: 'refuse', jcs_verifier_reason: '' })
    expect((await play('same-meaning', (text) => text, signed)).record).toMatchObject({ raw_verifier: 'accept', jcs_verifier: 'accept' })
    expect((await play('same-meaning', () => '{', signed)).record).toMatchObject({ jcs_verifier: 'refuse', jcs_verifier_reason: expect.stringContaining('expected string key') as string })
  })
})
