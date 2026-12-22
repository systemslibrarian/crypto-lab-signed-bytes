/**
 * Challenge games about signed JSON.
 *
 *   same-meaning  return a document with other bytes that means the same: the raw
 *                 verifier must refuse it and the JCS verifier must accept it
 *   two-meanings  return a document that the policy check approves and the service
 *                 signs, but that means something else to the application
 *
 * Every game creates a new Ed25519 key pair and a new document. The answer is judged by
 * the lab's own stage functions, `runSignAcross` and `runDuplicates`. Nothing here
 * re-implements a parser, JCS or a signature.
 */
import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments'

import { generateKeypair, type Keypair } from '../crypto/ed25519'
import { canonicalizeText } from '../jcs/canonicalize'
import { runDuplicates, runSignAcross, type DuplicateRun, type StageRun } from '../lab/stages'

export type ExerciseName = 'same-meaning' | 'two-meanings'

/** `oracle.info()` is free and always returns the same document within one game. */
export const INFO_LIMIT = 8
/** The longest document a program may return, in bytes. */
export const MAX_DOCUMENT_BYTES = 1024
/** Every city has a letter that Unicode can also write as two characters. */
export const CITIES = ['Zürich', 'Málaga', 'Göteborg', 'Kraków', 'Besançon', 'Örebro', 'Århus', 'Logroño'] as const

/** The document of one game and the key pair that signs in this game. */
export interface IssuedDocument {
  readonly text: string
  readonly keys: Keypair
}

type Member = readonly [name: string, json: string]

/** A whole number from `low` to `high`, both included, every value equally likely. */
function randomInteger(low: number, high: number): number {
  const range = high - low + 1
  const end = 2 ** 32 - (2 ** 32 % range)
  const word = new Uint32Array(1)
  do globalThis.crypto.getRandomValues(word)
  while (word[0]! >= end)
  return low + (word[0]! % range)
}

/** One JSON object without spaces, with its members in a random order. */
function writeObject(members: readonly Member[]): string {
  const rest = [...members]
  const parts: string[] = []
  while (rest.length > 0) {
    const [name, json] = rest.splice(randomInteger(0, rest.length - 1), 1)[0]!
    parts.push(`${JSON.stringify(name)}:${json}`)
  }
  return `{${parts.join(',')}}`
}

function randomDocument(exercise: ExerciseName): string {
  const number = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const city: Member = ['city', JSON.stringify(CITIES[randomInteger(0, CITIES.length - 1)])]
  return exercise === 'same-meaning'
    ? writeObject([
        ['invoice', `"inv-${number}"`],
        city,
        ['amount', `${randomInteger(10, 999)}.5`],
        ['stay', writeObject([['nights', `${randomInteger(1, 9)}`], ['guests', `${randomInteger(1, 9)}`]])],
      ])
    : writeObject([
        ['account', `"acct-${number}"`],
        city,
        ['role', '"user"'],
        ['limits', writeObject([['files', `${randomInteger(10, 99)}`], ['hours', `${randomInteger(1, 9)}.5`]])],
      ])
}

/** A new document. It is never in JCS form already, so its JCS form always has other bytes. */
export function freshDocument(exercise: ExerciseName): string {
  let text = randomDocument(exercise)
  while (canonicalizeText(text) === text) text = randomDocument(exercise)
  return text
}

export function issueDocument(exercise: ExerciseName): IssuedDocument {
  return { text: freshDocument(exercise), keys: generateKeypair() }
}

interface Explanation {
  readonly title: string
  readonly detail: string
}

// ------------------------------------------------------------ same-meaning

export interface SameMeaningEvaluation {
  /** The signature over the exact signed bytes does not fit the returned bytes. */
  readonly rawRejects: boolean
  /** The signature over the JCS form fits the JCS form of the returned document. */
  readonly jcsAccepts: boolean
  readonly won: boolean
  readonly raw: StageRun
  readonly jcs: StageRun
}

/** Hand one answer to both verifiers. Tests may pass another `run`. */
export function evaluateSameMeaning(answer: string, issued: IssuedDocument, run: typeof runSignAcross = runSignAcross): SameMeaningEvaluation {
  const raw = run(issued.text, answer, issued.keys, false)
  const jcs = run(issued.text, answer, issued.keys, true)
  const rawRejects = !raw.sigValid
  const jcsAccepts = jcs.sigValid
  return { rawRejects, jcsAccepts, won: rawRejects && jcsAccepts, raw, jcs }
}

export function explainSameMeaning(result: SameMeaningEvaluation): Explanation {
  if (result.won) {
    return {
      title: 'Different bytes, same meaning',
      detail: 'The raw verifier refused your document, because the signature belongs to other bytes. The JCS verifier accepted it: after canonicalization, your document and the signed document have the same bytes.',
    }
  }
  if (!result.rawRejects) {
    return {
      title: 'You returned the signed bytes',
      detail: 'Not one byte is different, so the raw verifier accepts your document. Change the bytes, but not the meaning.',
    }
  }
  if (result.jcs.jcsError !== undefined) {
    return {
      title: 'The JCS verifier could not read this document',
      detail: `Its reason: ${result.jcs.jcsError}. The raw verifier refused it too, because the bytes are different.`,
    }
  }
  return {
    title: 'The meaning changed',
    detail: 'Both verifiers refused your document. Even after canonicalization it is not the signed document: at least one name, value or character is different.',
  }
}

// ------------------------------------------------------------ two-meanings

export interface TwoMeaningsEvaluation {
  /** The policy check reads exactly the approved document, so the service signs. */
  readonly approved: boolean
  /** The signature over the exact returned bytes is valid. */
  readonly signatureValid: boolean
  /** The application reads the text "admin" as the role. */
  readonly readsAdmin: boolean
  /** The application reads every other value as it was approved. */
  readonly restUnchanged: boolean
  /** The JCS verifier refuses the same document. */
  readonly jcsRejects: boolean
  readonly won: boolean
  /** The role that the application reads. */
  readonly role: unknown
  readonly raw: DuplicateRun
  readonly jcs: DuplicateRun
}

function readObject(view: string): Record<string, unknown> {
  const value: unknown = view === '' ? null : JSON.parse(view)
  return value !== null && typeof value === 'object' ? { ...value } : {}
}

/** Send one answer through the service and to the application. Tests may pass another `run`. */
export function evaluateTwoMeanings(answer: string, issued: IssuedDocument, run: typeof runDuplicates = runDuplicates): TwoMeaningsEvaluation {
  const raw = run(answer, issued.keys, false)
  const jcs = run(answer, issued.keys, true)
  const approvedForm = canonicalizeText(issued.text)
  const read = readObject(raw.applicationView)

  const approved = raw.verifierView === approvedForm
  const signatureValid = raw.sigValid
  const readsAdmin = read.role === 'admin'
  const restUnchanged = canonicalizeText(JSON.stringify({ ...read, role: 'user' })) === approvedForm
  const jcsRejects = !jcs.sigValid
  return {
    approved,
    signatureValid,
    readsAdmin,
    restUnchanged,
    jcsRejects,
    won: approved && signatureValid && readsAdmin && restUnchanged && jcsRejects,
    role: read.role,
    raw,
    jcs,
  }
}

export function explainTwoMeanings(result: TwoMeaningsEvaluation): Explanation {
  if (result.won) {
    return {
      title: 'One valid signature, two meanings',
      detail: `The policy check read "role": "user", so the service signed your exact bytes. The signature is valid, and the application read "role": "admin" from the same bytes. The JCS verifier refused the document: ${result.jcs.jcsError}.`,
    }
  }
  if (result.raw.jcsError !== undefined) {
    return {
      title: 'The service could not read this document',
      detail: `Its reason: ${result.raw.jcsError}. The service signed nothing.`,
    }
  }
  if (!result.approved) {
    return {
      title: 'The policy check did not approve this document',
      detail: 'The policy check has to read exactly the values of the approved document, with "role": "user". It read something else, so the service signs nothing.',
    }
  }
  if (!result.signatureValid) {
    return { title: 'The signature is not valid', detail: 'The signature does not fit the bytes that the application received.' }
  }
  if (result.role === 'user') {
    return {
      title: 'The application still reads "user"',
      detail: 'The service signed your document, but the application found the same role in it. Make the application read "admin" from the same bytes.',
    }
  }
  if (!result.readsAdmin) {
    return {
      title: 'The application does not read "admin"',
      detail: 'The service signed your document and the application read another role. That role must be the text "admin", in small letters.',
    }
  }
  if (!result.restUnchanged) {
    return {
      title: 'The application reads other changes too',
      detail: 'Only the role may be different. The application must read every other value as it stands in the approved document.',
    }
  }
  return { title: 'The JCS verifier accepted this document', detail: 'The JCS verifier has to refuse a document that has two meanings.' }
}

// -------------------------------------------------------------------- game

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** Read the returned bytes as UTF-8 text. No character is repaired or removed. */
export function readDocument(raw: unknown): string {
  if (typeof raw === 'string') {
    throw new Error('build_input(oracle) must return bytes, but it returned text (str). Add .encode("utf-8") to turn text into bytes.')
  }
  if (!(raw instanceof Uint8Array)) {
    throw new Error('build_input(oracle) must return the JSON document as bytes. To turn a dictionary into bytes, use json.dumps(document).encode("utf-8").')
  }
  if (raw.length < 1 || raw.length > MAX_DOCUMENT_BYTES) {
    throw new Error(`The document must have 1 to ${MAX_DOCUMENT_BYTES} bytes, but you returned ${raw.length}.`)
  }
  try {
    return decoder.decode(raw)
  } catch {
    throw new Error('The returned bytes are not UTF-8 text. Use .encode("utf-8") to turn text into bytes.')
  }
}

const decision = (accepted: boolean): string => (accepted ? 'accept' : 'refuse')

function judge(exercise: ExerciseName, answer: string, issued: IssuedDocument): KitJudgement {
  if (exercise === 'same-meaning') {
    const result = evaluateSameMeaning(answer, issued)
    return {
      won: result.won,
      ...explainSameMeaning(result),
      record: {
        exercise,
        signed_document: issued.text,
        returned_document: answer,
        raw_verifier: decision(!result.rawRejects),
        jcs_verifier: decision(result.jcsAccepts),
        jcs_verifier_reason: result.jcs.jcsError ?? '',
      },
    }
  }
  const result = evaluateTwoMeanings(answer, issued)
  // Without the approval the service signs nothing, so there is no signature and the application receives nothing.
  const signed = result.approved
  return {
    won: result.won,
    ...explainTwoMeanings(result),
    record: {
      exercise,
      approved_document: issued.text,
      returned_document: answer,
      policy_check_reads: result.raw.verifierView,
      policy_check: decision(signed),
      raw_signature_valid: signed && result.signatureValid,
      application_reads: signed ? result.raw.applicationView : '',
      only_the_role_changed: signed && result.readsAdmin && result.restUnchanged,
      jcs_verifier: decision(!result.jcsRejects),
      jcs_verifier_reason: result.jcs.jcsError ?? '',
    },
  }
}

export interface SignedJsonOptions {
  /** A fixed document and key for tests. Real games always create new ones. */
  readonly issued?: IssuedDocument
}

/** One fresh game for the browser Challenge. */
export function createSignedJsonChallenge(exercise: ExerciseName, options: SignedJsonOptions = {}): StudentGame<string> {
  const issued = options.issued ?? issueDocument(exercise)
  return createBudgetedGame<string>({
    budget: 0,
    publicLimit: INFO_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0)
          if (!empty) throw new Error('Call oracle.info() with nothing between the parentheses.')
          return { document: issued.text }
        },
      },
    },
    parseResult: readDocument,
    judge: (answer) => judge(exercise, answer, issued),
  })
}
