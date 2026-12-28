/// <reference types="vite/client" />
import 'crypto-lab-hidden-bit/experiments/style.css'
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments'

import sameMeaningSolution from '../python/solutions/same_meaning.py?raw'
import twoMeaningsSolution from '../python/solutions/two_meanings.py?raw'
import sameMeaningStarter from '../python/starters/same_meaning.py?raw'
import twoMeaningsStarter from '../python/starters/two_meanings.py?raw'
import { INFO_LIMIT, MAX_DOCUMENT_BYTES, createSignedJsonChallenge } from './challenge/signed-json'

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return new Uint8Array(); }'

const RETURN_BYTES = 'Return one JSON document as bytes. Turn text into bytes with .encode("utf-8").'
const BUDGET = `Reading the document is free, and you may do it up to ${INFO_LIMIT} times. You get one answer per game, with at most ${MAX_DOCUMENT_BYTES.toLocaleString('en-US')} bytes.`

const SAME_API = 'def build_input(oracle) -> bytes. Call oracle.info() with nothing between the parentheses. It returns a dictionary with "document", the signed JSON document as text.'
const TWO_API = 'def build_input(oracle) -> bytes. Call oracle.info() with nothing between the parentheses. It returns a dictionary with "document", the approved JSON document as text.'

export const sameMeaning: StudentExercise<string> = {
  id: 'signed-bytes-same-meaning',
  label: 'Change the bytes, keep the meaning',
  description: 'Two JSON documents can say the same thing in different bytes. One verifier cares about that difference and the other one does not.',
  inputHint: RETURN_BYTES,
  apiHint: SAME_API,
  metric: {
    kind: 'build',
    explanation: 'Success is the share of fresh games you won. A game counts as won only when the raw verifier refuses your document and the JCS verifier accepts it. The result is about the two verifiers of this lab. It says nothing about a real service.',
  },
  card: {
    construction:
      'A producer signs one JSON document twice with Ed25519. The first signature covers the exact bytes of the document. The raw verifier checks it against your bytes as they are. The second signature covers the canonical form: the one fixed way in which JCS (RFC 8785) writes a document. The JCS verifier writes your document in canonical form first, and then checks the second signature.',
    game:
      'You receive the signed document. Return a document that the raw verifier refuses and the JCS verifier accepts.',
    budget: BUDGET,
    predict:
      'Before every run, write down for each verifier whether it will accept or refuse your document.',
    notes: [
      'The signed bytes are the text from oracle.info() in UTF-8, with nothing added.',
      'A name is the text before the colon, such as "city". The stages above call it a key.',
    ],
    links: [{ href: 'https://doi.org/10.17487/RFC8785', label: 'RFC 8785, section 3.2: how JCS writes a document' }],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: sameMeaningStarter, apiHint: SAME_API },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: sameMeaningSolution,
    title: 'Write the same values in another order',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      'The program reads the document, reverses the order of its four entries and writes them again with line breaks. The bytes are different, so the raw verifier refuses them. JCS sorts the names and removes the spaces, so your document and the signed document get the same canonical form. Python also writes the accented letter as a \\u escape, and JCS turns that back into the letter. One space at the end of the document would be enough to win as well.',
  },
  createGame: () => createSignedJsonChallenge('same-meaning'),
}

export const twoMeanings: StudentExercise<string> = {
  id: 'signed-bytes-two-meanings',
  label: 'Get one signature for two meanings',
  description: 'A valid signature says that the bytes did not change. It does not say what a program reads in those bytes.',
  inputHint: RETURN_BYTES,
  apiHint: TWO_API,
  metric: {
    kind: 'build',
    explanation: 'Success is the share of fresh games you won. A game counts as won only when the service signs your document, the application reads the role "admin" and no other change, and the JCS verifier refuses the document. The result is about the readers and verifiers of this lab. It says nothing about a real service.',
  },
  card: {
    construction:
      'A service signs a document only when its policy check approves it. It signs the exact bytes, and the application receives the same bytes with that signature. The policy check and the application use two different JSON readers. The policy check keeps the first value that it finds for a name (first-wins). The application keeps the last one (last-wins).',
    game:
      'You receive the approved document, which says "role": "user". Return the document that goes to the service. The policy check must read exactly the approved values, and the application must read "role": "admin" and every other value unchanged. The JCS verifier must refuse the document.',
    budget: BUDGET,
    predict:
      'Before you run anything, decide whether the application can read another role while the signature stays valid.',
    notes: [
      'A name is the text before the colon, such as "role". The stages above call it a key.',
      'You do not break or copy a signature here. The service itself signs your exact bytes.',
    ],
    links: [{ href: 'https://doi.org/10.17487/RFC8785', label: 'RFC 8785, section 3.1: which documents JCS accepts' }],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: twoMeaningsStarter, apiHint: TWO_API },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: twoMeaningsSolution,
    title: 'Write the role twice',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      'The program puts a second role behind the first one. The policy check keeps "user" and approves the document, so the service signs it. The application keeps "admin". The signature is valid all the time, because the bytes never change. JCS refuses a document in which a name is repeated. The program changes the text itself, because a Python dictionary can hold every name only once.',
  },
  createGame: () => createSignedJsonChallenge('two-meanings'),
}

export function mountSignedBytesChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace')
  return mountStudentWorkspace(panel, {
    exercises: [sameMeaning, twoMeanings],
    kind: 'Build',
    level: 'Intermediate',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Build JSON documents that show the gap between the bytes that were signed and the meaning that a program reads.',
    intro:
      'In the stages above, you changed documents by hand. Now you write a Python program that does it for a new document in every game, and you measure how often it works. In the first exercise the bytes change and the meaning stays. In the second one the signature is valid, but two programs read different meanings in the same bytes.',
    rules:
      'Every game creates a new key pair and a new document. The verifiers of this lab judge your answer, and the exercise says when you win. An exception, a wrong return type, an empty answer or a timeout stops the run as an error. It is never counted as a win.',
    runtimeHint:
      'Every game starts your program again from the beginning, with a new key and a new document. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      'This shows what your program received and what the verifiers decided about your document. The private key is never shown to your program.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Write down how often you think each exercise can be won.',
        'Run the first starter without changing it. Both verifiers accept the document, but you do not win. Explain why.',
        'In the same exercise, change only the spaces, then only the order of the names, then only the way a number is written. Predict both verifiers each time, and then run your program.',
        'Still in the first exercise, add the line "import unicodedata" at the top and return unicodedata.normalize("NFD", document).encode("utf-8"). This splits the accented letter into a plain letter and a separate accent. The text looks the same. Explain why both verifiers refuse it.',
        'Solve the second exercise. Then name one rule that the policy check and the application should share, so that your document no longer works.',
      ],
      handIn: 'Hand in your two programs, the exported results and your predictions for step 3.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'signed-bytes-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'signed-bytes-challenge.json',
  })
}
