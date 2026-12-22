/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/signed-json.ts';
export const testFile = 'src/challenge/signed-json.test.ts';

const fresh = 'the solutions win and the controls lose';
const newGame = 'every game has a new key and a new document, never in JCS form';
const same = 'same-meaning needs a raw refusal and a JCS acceptance';
const two = 'two-meanings needs all five conditions';
const reasons = 'the explanation gives the reason of the reader that refused';
const answer = 'only 1 to 1,024 bytes of UTF-8 are an answer';
const info = 'info() gives the document only, without arguments, at most 8 times';
const record = 'the exported record states every decision';
const noApproval = 'without an approval the record has no signature and nothing that the application reads';

const wonSame = 'won: rawRejects && jcsAccepts,';
const wonTwo = 'won: approved && signatureValid && readsAdmin && restUnchanged && jcsRejects,';

export const mutations = [
  // The win conditions, each removed or loosened on its own.
  { name: 'the raw refusal is dropped from the win', owner: same, before: wonSame, after: 'won: jcsAccepts,' },
  { name: 'the JCS acceptance is dropped from the win', owner: same, before: wonSame, after: 'won: rawRejects,' },
  { name: 'the approval is dropped from the win', owner: two, before: wonTwo,
    after: 'won: signatureValid && readsAdmin && restUnchanged && jcsRejects,' },
  { name: 'the valid signature is dropped from the win', owner: two, before: wonTwo,
    after: 'won: approved && readsAdmin && restUnchanged && jcsRejects,' },
  { name: 'the admin role is dropped from the win', owner: two, before: wonTwo,
    after: 'won: approved && signatureValid && restUnchanged && jcsRejects,' },
  { name: 'the unchanged values are dropped from the win', owner: two, before: wonTwo,
    after: 'won: approved && signatureValid && readsAdmin && jcsRejects,' },
  { name: 'the JCS refusal is dropped from the win', owner: two, before: wonTwo,
    after: 'won: approved && signatureValid && readsAdmin && restUnchanged,' },

  // Each condition computed wrongly.
  { name: 'the JCS verifier is asked twice and the raw verifier never', owner: same,
    before: 'const raw = run(issued.text, answer, issued.keys, false)', after: 'const raw = run(issued.text, answer, issued.keys, true)' },
  { name: 'the raw verifier is asked twice and the JCS verifier never', owner: same,
    before: 'const jcs = run(issued.text, answer, issued.keys, true)', after: 'const jcs = run(issued.text, answer, issued.keys, false)' },
  { name: 'the policy check reads the last value', owner: two,
    before: 'const approved = raw.verifierView === approvedForm', after: 'const approved = raw.applicationView === approvedForm' },
  { name: 'the application reads the first value', owner: two,
    before: 'const read = readObject(raw.applicationView)', after: 'const read = readObject(raw.verifierView)' },
  { name: 'the service and the application are asked with JCS', owner: two,
    before: 'const raw = run(answer, issued.keys, false)', after: 'const raw = run(answer, issued.keys, true)' },
  { name: 'the JCS verifier of the second exercise works without JCS', owner: two,
    before: 'const jcs = run(answer, issued.keys, true)', after: 'const jcs = run(answer, issued.keys, false)' },
  { name: 'every signature counts as valid', owner: two,
    before: 'const signatureValid = raw.sigValid', after: 'const signatureValid = true' },
  { name: 'the JCS verifier is never asked whether it refuses', owner: two,
    before: 'const jcsRejects = !jcs.sigValid', after: 'const jcsRejects = true' },
  { name: 'any role except user counts as admin', owner: 'two-meanings, Admin with a capital letter: The application does not read "admin"',
    before: "const readsAdmin = read.role === 'admin'", after: "const readsAdmin = read.role !== 'user'" },
  { name: 'the other values are not compared', owner: two,
    before: "const restUnchanged = canonicalizeText(JSON.stringify({ ...read, role: 'user' })) === approvedForm", after: 'const restUnchanged = true' },

  // The document of a game.
  { name: 'every game has the same number', owner: newGame,
    before: 'globalThis.crypto.getRandomValues(new Uint8Array(4))', after: 'new Uint8Array(4)' },
  { name: 'every game has the same city', owner: newGame,
    before: 'CITIES[randomInteger(0, CITIES.length - 1)]', after: 'CITIES[0]' },
  { name: 'every game has the same amount', owner: newGame,
    before: '`${randomInteger(10, 999)}.5`', after: '`120.5`' },
  { name: 'every game has the same number of nights', owner: newGame,
    before: "['nights', `${randomInteger(1, 9)}`]", after: "['nights', '3']" },
  { name: 'every game has the same number of guests', owner: newGame,
    before: "['guests', `${randomInteger(1, 9)}`]", after: "['guests', '2']" },
  { name: 'every game has the same limit for files', owner: newGame,
    before: '`${randomInteger(10, 99)}`', after: '`12`' },
  { name: 'every game has the same limit for hours', owner: newGame,
    before: '`${randomInteger(1, 9)}.5`', after: '`2.5`' },
  { name: 'every game has the same key pair', owner: newGame,
    before: 'keys: generateKeypair()', after: 'keys: (globalThis.sameKeys ??= generateKeypair())' },
  { name: 'the order of the entries never changes', owner: newGame,
    before: 'rest.splice(randomInteger(0, rest.length - 1), 1)', after: 'rest.splice(0, 1)' },
  { name: 'a document may be in JCS form already', owner: newGame,
    before: 'while (canonicalizeText(text) === text) text = randomDocument(exercise)', after: '' },
  { name: 'the document already gives the admin role', owner: fresh,
    before: `['role', '"user"'],`, after: `['role', '"admin"'],` },
  { name: 'the fixed document is ignored', owner: record,
    before: 'const issued = options.issued ?? issueDocument(exercise)', after: 'const issued = issueDocument(exercise)' },

  // Explanations.
  { name: 'the reason of the JCS verifier is not given', owner: reasons,
    before: 'if (result.jcs.jcsError !== undefined) {', after: 'if (false) {' },
  { name: 'the reason of the service is not given', owner: reasons,
    before: 'if (result.raw.jcsError !== undefined) {', after: 'if (false) {' },
  { name: 'the returned original is explained as changed', owner: same,
    before: 'if (!result.rawRejects) {', after: 'if (false) {' },
  { name: 'a refused policy check is not explained', owner: fresh,
    before: 'if (!result.approved) {', after: 'if (false) {' },
  { name: 'a signature that is not valid is not explained', owner: two,
    before: 'if (!result.signatureValid) {', after: 'if (false) {' },
  { name: 'another role is not explained', owner: 'two-meanings, Admin with a capital letter: The application does not read "admin"',
    before: 'if (!result.readsAdmin) {', after: 'if (false) {' },
  { name: 'the same role is explained as another role', owner: 'two-meanings, the same role twice: The application still reads "user"',
    before: "if (result.role === 'user') {", after: 'if (false) {' },
  { name: 'changes to other values are explained as a JCS decision', owner: 'two-meanings, admin and higher limits: The application reads other changes too',
    before: 'if (!result.restUnchanged) {', after: 'if (false) {' },

  // The answer and the oracle.
  { name: 'text is accepted without its own message', owner: answer,
    before: "if (typeof raw === 'string') {", after: 'if (false) {' },
  { name: 'an empty answer is allowed', owner: answer, before: 'raw.length < 1', after: 'raw.length < 0' },
  { name: 'one byte more than the limit is allowed', owner: answer,
    before: 'raw.length > MAX_DOCUMENT_BYTES', after: 'raw.length > MAX_DOCUMENT_BYTES + 1' },
  { name: 'broken UTF-8 is repaired', owner: answer, before: 'fatal: true', after: 'fatal: false' },
  { name: 'a byte order mark is removed', owner: answer, before: 'ignoreBOM: true', after: 'ignoreBOM: false' },
  { name: 'an argument to info() is ignored', owner: info, before: 'if (!empty) throw', after: 'if (false) throw' },
  { name: 'info() may be called more often', owner: info, before: 'publicLimit: INFO_LIMIT,', after: 'publicLimit: INFO_LIMIT + 1,' },
  { name: 'info() also gives the secret key', owner: info,
    before: 'return { document: issued.text }', after: 'return { document: issued.text, key: issued.keys.secretKey }' },
  { name: 'the record never shows a valid signature', owner: record,
    before: 'raw_signature_valid: signed && result.signatureValid,', after: 'raw_signature_valid: false,' },
  { name: 'the record shows a signature without an approval', owner: noApproval,
    before: 'const signed = result.approved', after: 'const signed = true' },
  { name: 'the record gives the raw decision the wrong way round', owner: record,
    before: 'raw_verifier: decision(!result.rawRejects),', after: 'raw_verifier: decision(result.rawRejects),' },
];
