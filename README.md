# crypto-lab-signed-bytes

## What It Is

**Signed Bytes** is an interactive browser demo of Ed25519 signatures (RFC 8032, via `@noble/ed25519` with strict `zip215: false` verification) over JSON documents, built to teach one idea: **you cannot sign an object — you sign a representation.** Every layer that re-encodes a message between signing and verifying (key reordering, Unicode normalization, number re-serialization, duplicate-key parsing) is an opportunity for the bytes to change while the meaning doesn't, or for the meaning to change while the bytes don't. The demo pairs the signature with the JSON Canonicalization Scheme (JCS, RFC 8785) — implemented by hand so every rule is inspectable — plus a hand-rolled strict RFC 8259 parser with a configurable duplicate-key policy, the browser's real UTS #15 NFC/NFD normalizer, and SHA-256 digests for the byte-diff views.

The UI's core contract is **verdict separation**: the raw cryptographic result ("Signature: valid/invalid") and the security verdict ("OK / FAIL-CLOSED / ALARM") are separate, independently computed indicators. Color tracks system integrity, never the boolean — the centerpiece stage shows a *genuinely valid* signature next to a *red ALARM*, because two conforming parsers recover two different meanings from the same signed bytes.

In the **Challenge**, students write Python programs that build such documents themselves: one with other bytes and the same meaning, and one with a valid signature and two meanings. They measure how often their programs win against fresh keys and documents.

Everything cryptographic is real and runs in the browser; keys are generated per page load and never persisted. **This is a teaching demo, not production crypto.** It does not prove anything about key management, transport security, or the security of Ed25519 itself.

## Exhibits

1. **One document, two byte strings** — a button-driven step-through of the headline mechanism: a producer signs an invoice's exact UTF-8 bytes, a well-meaning gateway re-serializes it in transit, and the real verifier rejects it. Hex diff and diverging SHA-256 digests are computed live at each step.
2. **Byte-diff sandbox** — two editable JSON documents; see parsed-meaning equality, an alignment-aware UTF-8 hex diff (an inserted byte highlights itself, not everything after it), SHA-256 divergence, and a sign-left/verify-right run against the real primitive.
3. **Stage 1: key order** — sign `{"a":1,"b":2}`, verify `{"b":2,"a":1}`; watch it fail closed, then watch JCS repair it.
4. **Stage 2: Unicode** — precomposed é (U+00E9) vs e + combining acute (U+0301): identical rendering, different bytes, code-point strips, three modes (no normalization / NFC before signing repairs it / normalization *after* signing breaks a genuine signature). JCS explicitly does **not** fix this — RFC 8785 never alters code points.
5. **Stage 3: duplicate keys (the centerpiece)** — craft `{"role":"user","role":"admin"}`; the signature over the exact bytes stays valid throughout, the verifier's first-wins parser authorizes `"user"`, the application's last-wins parser acts on `"admin"`: valid signature, red ALARM. With JCS the document is *rejected at parse time* (I-JSON) — canonicalization refuses the ambiguity rather than resolving it.
6. **Stage 4: number spellings** — `1`, `1.0`, `1e0`, `1.0000000000000001` (plus your own): the four supplied spellings are distinct byte strings for the same binary64 value, and only the original spelling `1` survives the default byte round trip. Custom rows have their own parsed value and verdict. Expert notes cover what JCS numbers do and don't preserve.
7. **Stage 5: the signature boundary** — a drawn receive pipeline (wire bytes → parse → NFC normalize → JCS serialize) with a draggable slider that moves the signature tap between its four stages. Flip on in-transit re-encodings and watch the real verifier's tolerance grow monotonically as the boundary moves — then read the full 4×4 tolerance matrix, every cell of which is a live sign/verify run. What the signature no longer notices is attacker-writable without detection; what it still notices breaks for every honest middlebox too.
8. **The tally** — a scoreboard computed by actually re-running every stage with JCS on: it fixes key order and number form; it does not fix Unicode composition; it refuses duplicate keys instead of canonicalizing them.
9. **Challenge: build the documents in Python** — two exercises at intermediate level, described [below](#challenge-build-the-documents-in-python).

The **JCS toggle** applies RFC 8785 before signing and verifying in the sandbox and Stages 1–4. The Stage 5 slider chooses its boundary independently. The tally runs both settings for the supplied Stages 1–4 examples.

## Challenge: Build the Documents in Python

The [Challenge panel](https://systemslibrarian.github.io/crypto-lab-signed-bytes/#challenge) lets
students write and run Python in the page. It has two exercises, both at intermediate level.

| Exercise | What the program receives | What it must return |
| --- | --- | --- |
| Change the bytes, keep the meaning | a signed JSON document | a document that the raw verifier refuses and the JCS verifier accepts |
| Get one signature for two meanings | an approved document with `"role": "user"` | a document that the service signs and in which the application reads `"role": "admin"` |

Every game makes a new Ed25519 key pair and a new document, with random numbers, a city whose name has
an accented letter, a nested object and a random order of the names. A stored answer therefore does not work.

The first exercise is won only when both are true:

1. The raw verifier refuses the returned bytes.
2. The JCS verifier accepts the returned document.

The second exercise is won only when all of these are true:

1. The policy check, which keeps the first value of a repeated name, reads exactly the approved document.
2. The signature over the exact bytes is valid.
3. The application, which keeps the last value, reads `"role": "admin"`.
4. The application reads every other value unchanged.
5. The JCS verifier refuses the document.

The page counts wins over 10 to 20 fresh games and shows the success rate with a 95% interval. The two
worked solutions win every game and the starters win none. Two controls win none either: a rewritten
document in which the accented letter is split into a letter and a separate accent, and a document that
says `"role": "admin"` only once. An exception, a wrong return type or a timeout stops the run as an error and is
never counted as a win. The result is about the readers and verifiers in this lab, not about a real service.

The answers are judged by the same functions as Stages 1 and 3, in `src/lab/stages.ts`. The rules of the
games are in `src/challenge/signed-json.ts`. Python runs in the browser with Pyodide, which is served
from this site and is loaded only after the first run.

**Python kit.** The panel links to `signed-bytes-python-kit.zip`, which plays the same games on your own
computer. It needs Python 3.10 or newer and nothing else. Its source is in [`python/`](python/), with its
own [README](python/README.md).

## When to Use It

- **Teaching signing pipelines** — why "sign the JSON" is underspecified until you say *which bytes*.
- **Motivating canonicalization** — JCS/RFC 8785 (or deterministic CBOR, RFC 8949 §4.2) as the fix for serializer-side divergence, with honest limits.
- **Explaining parser-differential attacks** — the duplicate-key stage is a minimal, real reproduction of the validate-with-one-parser/consume-with-another bug class.
- **Arguing for I-JSON (RFC 7493)** — reject duplicate keys everywhere, parse once, pass parsed values.
- **Do NOT use this to sign anything real** — keys are throwaway, there is no key management, and the code is optimized for inspectability, not for constant-time or side-channel hardening beyond what `@noble/ed25519` provides.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-signed-bytes](https://systemslibrarian.github.io/crypto-lab-signed-bytes/)**

Step through the mechanism, break each stage yourself against the real verifier, craft a duplicate-key document and watch a valid signature coexist with a red ALARM, then flip the JCS toggle and see exactly which failures canonicalization repairs.

## What Can Go Wrong

- **Fail-closed friction (Stages 1, 2, 4)** — any re-encoding between signing and verifying breaks verification: not an integrity failure, but an availability/interop failure that pushes teams toward dangerous "fixes."
- **Normalization after signing (Stage 2)** — a transport layer that "cleans up" Unicode is indistinguishable from tampering to the verifier. Normalization is only safe as an explicit contract applied on both sides *before* the signature.
- **Parser differentials (Stage 3)** — the signature can be perfectly valid while the verifier and the application recover different meanings. No cryptographic check catches this; only a parser policy (reject duplicates, parse once) does.
- **Semantic loss in numbers (Stage 4)** — `1.0000000000000001` and `1` are different JSON texts but the *same* float64; distinctions your protocol cares about can be destroyed before any signature is involved. JCS gives each distinct finite binary64 value its own canonical spelling, with one exception: both negative and positive zero serialize to `0` (RFC 8785 Appendix B).
- **Boundary complacency (Stage 5)** — signing a canonical form means whitespace, key order, and number spelling become unauthenticated byte surfaces. Harmless to a JSON application, but any consumer that assigns meaning to raw bytes (content hashes, audit logs, dedup) now disagrees with your verifier.

## Real-World Usage

- **W3C [Data Integrity EdDSA Cryptosuites v1.0 §3.3.3](https://www.w3.org/TR/vc-di-eddsa/#transformation-eddsa-jcs-2022)** specifies `eddsa-jcs-2022`, which canonicalizes the unsecured document with JCS (RFC 8785) before hashing the proof inputs. The lab shows the byte transformation separately from the credential proof protocol.
- **JWS (RFC 7515)** sidesteps canonicalization by signing base64url-encoded bytes — the payload never gets re-encoded; that design choice is exactly this lab's lesson applied. See the sibling [JWT Forge](https://systemslibrarian.github.io/crypto-lab-jwt-forge/) demo.
- **Deterministic CBOR (RFC 8949 §4.2) / COSE** is the binary-format answer used in WebAuthn attestation and ISO mDL — named here as the alternative, deliberately not implemented.
- **Duplicate-key parser differentials** recur in real advisories wherever one component validates raw bytes and another re-parses them (OAuth/OIDC payload handling, policy documents, package manifests).

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-signed-bytes.git
cd crypto-lab-signed-bytes
npm install
npm run dev        # Vite dev server
npm test           # Python kit tests, then the Vitest unit + KAT suite
npm run build      # typecheck + production build
npm run test:challenge-mutations  # proves that the Challenge tests notice a broken rule
npm run test:a11y  # axe-core WCAG 2.1 AA gate (both themes), needs the build
```

## Build & Verify

`npm run ci` runs the entire local quality bar in one command: typecheck → unit tests → production build → browser suite.

- **Vitest unit tests**, all executed in CI before deploy, including:
  - **RFC 8032 §7.1 known-answer tests** — 4 vectors (TEST 1, 2, 3, SHA(abc)): seed → public key, deterministic signature bytes, and verification (12 test cases).
  - **RFC 8785 known-answer tests** — all 24 Appendix B number-serialization samples (IEEE-754 bits → canonical text) plus NaN/Infinity and lone-surrogate rejection (values and property names); the §3.2.2 sample document canonicalized byte-for-byte; the §3.2.3 Unicode key-sorting example (UTF-16 code-unit order, emoji-before-U+FB33 included).
  - Hand-rolled parser: strict-grammar rejection suite and all three duplicate-key policies.
  - Stage logic: every verdict in the UI (fail-closed, repaired-by-JCS, the valid-signature ALARM) is asserted against the real primitives, and the entire Stage 5 tolerance matrix — all 16 boundary×mutation cells plus its monotonicity — is tested.
  - **Property tests** (seeded, reproducible): canonicalization is a fixed point and parse-stable over 600 generated documents; `serializeNumber` recovers the exact double from 2,000 random bit patterns (the shortest-round-trip property behind RFC 8785 Appendix B); random canonical documents sign/verify and any single flipped byte fails.
- **Challenge tests** (`src/challenge/signed-json.test.ts`, 83 of the unit tests): 72 documents with expected decisions that were computed with the Python packages `cryptography` and `rfc8785`, every win condition on its own, and fresh games. The 21 tests of the Python kit in `python/tests/` check its separate reader, JCS writer and Ed25519 against the same documents, RFC 8032 §7.1 and RFC 8785 Appendix B. The values are in `python/fixtures/signed-bytes.json`.
- **48 deliberate mistakes** in the rules of the Challenge, applied one at a time. Each one must make its named test fail. The result is recorded in `mutation-evidence-challenge.json`.
- **Challenge browser tests** (`e2e/challenge.spec.ts`) run the starters, the solutions, the controls and programs that break a rule in the built page.
- **Browser behavior tests** (`e2e/behavior.spec.ts`) drive the built page the way a learner does — clicks and keyboard — and assert the headline teaching outcomes in the rendered UI: the walkthrough's fail-closed ending, what the JCS toggle does and does not repair, the valid-signature ALARM with both parser views, the keyboard-dragged boundary flip, the complete 16-cell matrix, and the measured scoreboard.
- **Accessibility gate**: `@axe-core/playwright` scans the production build in **both** themes for WCAG 2.1 A/AA; violations block the GitHub Pages deploy (`.github/workflows/deploy.yml`).
- Hand-rolled teaching parts: `src/jcs/canonicalize.ts` (RFC 8785) and `src/json/parse.ts` (RFC 8259 + duplicate policies). Library crypto: `@noble/ed25519` + `@noble/hashes` — the signature scheme is not the lesson here, the bytes it binds are.

The JCS path rejects lone Unicode surrogates and Unicode noncharacters before signing, including
nested string values and object property names (RFC 8785 §3.1 and RFC 7493 §2.1). Valid surrogate pairs and the
intended NFC/NFD distinction are preserved. The JSON parser and NFC pipeline
also preserve `__proto__`, `constructor`, and `toString` as ordinary own data
members, with the same first/last/reject duplicate policies; none silently
disappears before canonicalization. If two distinct object keys collide after
NFC normalization, the pipeline rejects the document rather than choosing a
value. These are serialization/correctness guards, not evidence of an Ed25519
forgery. Noble Ed25519 v3 uses the synchronous SHA-512 provider and strict
`zip215: false` verification; RFC 8032 signature bytes remain pinned.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **JSON canonicalization.** A. Rundgren, B. Jordan, S. Erdtman. JSON Canonicalization Scheme (JCS). RFC 8785, 2020. [doi:10.17487/RFC8785](https://doi.org/10.17487/RFC8785). The JCS specification for turning JSON values into a canonical byte representation.
- **Original Ed25519 paper.** D. J. Bernstein, N. Duif, T. Lange, P. Schwabe, B.-Y. Yang. High-speed high-security signatures. Journal of Cryptographic Engineering 2(2), pp. 77–89, 2012. [doi:10.1007/s13389-012-0027-1](https://doi.org/10.1007/s13389-012-0027-1). Introduces Ed25519, the signature system this lab runs: 32-byte public keys, 64-byte signatures, and fast signing and verification with defences against software side channels. The lab uses it unchanged; its lesson is which bytes the signature covers.
- **Ed25519 signatures.** S. Josefsson, I. Liusvaara. Edwards-Curve Digital Signature Algorithm (EdDSA). RFC 8032, RFC Editor, 2017. [doi:10.17487/RFC8032](https://doi.org/10.17487/RFC8032). The EdDSA function and encoding reference for the lab’s signatures.
- **Parsing-ambiguity attacks.** L. Chen, C. J. Mitchell. Parsing ambiguities in authentication and key establishment protocols. International Journal of Electronic Security and Digital Forensics 3(1), 2010. [doi:10.1504/IJESDF.2010.032333](https://doi.org/10.1504/IJESDF.2010.032333). Describes parsing ambiguity attacks on authentication and key establishment protocols, including protocols in international standards, with countermeasures; Stage 3 and the second Challenge exercise build a JSON case of the same kind, one signed byte string that two parsers read differently.
- **Spoofing the content of signed PDFs.** V. Mladenov, C. Mainka, K. Meyer zu Selhausen, M. Grothe, J. Schwenk. 1 Trillion Dollar Refund: How To Spoof PDF Signatures. ACM CCS 2019, pp. 1–14, 2019. [doi:10.1145/3319535.3339812](https://doi.org/10.1145/3319535.3339812). Presents three attack classes that spoof the content of a signed PDF in 21 of 22 tested viewers and names a likely cause, that with no standard verification algorithm each viewer checks signatures in its own way; a document-format case of the gap Stage 3 shows between a signature check and the meaning a reader recovers.
- **Canonicalization as attack surface.** N. Fujie, S. Suzuki. A Security Analysis of Verifiable Credential Verification Pipelines: Attack Surface Arising from JSON-LD/RDFC Canonicalization Compared with SD-JWT VC and mdoc. arXiv preprint 2611.04461, 2026. [doi:10.48550/arXiv.2611.04461](https://doi.org/10.48550/arXiv.2611.04461). Tests W3C credential verifiers that canonicalize JSON-LD with RDFC-1.0, a different scheme from the JCS used here, and finds at default settings denial of service through the canonicalization and context injection and server-side request forgery through remote context loading, while SD-JWT VC and mdoc, which need neither canonicalization nor external references, resisted every vector tested; the cost side of the canonicalize-before-signing choice in Stage 5.
- **SHA-256 function specification.** National Institute of Standards and Technology (US). Secure Hash Standard (SHS). FIPS 180-4, NIST, 2015. [doi:10.6028/NIST.FIPS.180-4](https://doi.org/10.6028/NIST.FIPS.180-4). The SHA-256 specification for the actual byte-diff digest displays. Equal JSON meaning does not imply equal serialized bytes, and a digest by itself does not identify the signer.
- **EdDSA in the digital signature standard.** National Institute of Standards and Technology (US). Digital Signature Standard (DSS). FIPS 186-5, NIST, 2023. [doi:10.6028/NIST.FIPS.186-5](https://doi.org/10.6028/NIST.FIPS.186-5). Section 7 specifies EdDSA within NIST’s digital-signature standard. Read it with RFC 8032 for the Ed25519 details used here and with RFC 8785 for the separate JSON representation rules. Neither standard makes arbitrary JSON re-serialization preserve signed bytes.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Ed25519 Forge](https://systemslibrarian.github.io/crypto-lab-ed25519-forge/)
- [JWT Forge](https://systemslibrarian.github.io/crypto-lab-jwt-forge/)
- [SAML Binding](https://systemslibrarian.github.io/crypto-lab-saml-binding/)
- [Hash Zoo](https://systemslibrarian.github.io/crypto-lab-hash-zoo/)

<!-- END GENERATED RELATED DEMOS -->

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
