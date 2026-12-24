# Signed Bytes Python kit

This kit plays the same games as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-signed-bytes/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/same_meaning.py` and read it.
2. Run it. It returns the document it received, so it wins no games yet.

   ```sh
   python3 run_game.py starters/same_meaning.py
   ```

3. Change the program until it wins every game.
4. Do the same with `starters/two_meanings.py`.

On Windows, type `py` instead of `python3`.

## The two exercises

| File | Name on the page | Your program receives | It must return |
| --- | --- | --- | --- |
| `same_meaning.py` | Change the bytes, keep the meaning | a signed JSON document | a document with other bytes and the same meaning |
| `two_meanings.py` | Get one signature for two meanings | an approved JSON document with `"role": "user"` | a document that the service signs and in which the application reads `"role": "admin"` |

`oracle.info()["document"]` gives you the document as text. Your function returns bytes, so finish with
`.encode("utf-8")`. You may call `oracle.info()` up to 8 times per game. You return one document of at
most 1,024 bytes.

Every game makes a new signing key and a new document.

**Change the bytes, keep the meaning.** The document was signed twice with Ed25519. You win when both are true:

1. The raw verifier refuses your document. It checks the signature over the exact bytes.
2. The JCS verifier accepts your document. It writes the document in canonical form first and
   checks the signature over that form. The canonical form is the one fixed way in which JCS (JSON
   Canonicalization Scheme, RFC 8785) writes a document.

**Get one signature for two meanings.** A service signs your exact bytes, but only when its policy check
approves them. The policy check keeps the first value that it finds for a name (first-wins). The
application keeps the last one (last-wins). A name is the text before the colon, such as `"role"`. You win
when all of these are true:

1. The policy check reads exactly the approved document.
2. The signature is valid.
3. The application reads `"role": "admin"`.
4. The application reads every other value unchanged.
5. The JCS verifier refuses your document.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What is in the kit

- `starters/`: the two programs for you to finish.
- `solutions/`: one worked answer for each exercise. Try it yourself first.
- `oracle.py`: the readers, the verifiers and the rules of the games.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: Ed25519 signatures and small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

These are small teaching programs. Never use them to protect anything real. Your result is about the
readers and verifiers in this kit, not about any real service.
