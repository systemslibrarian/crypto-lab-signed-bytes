"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import contextlib
import io
import json
import struct
import subprocess
import sys
import unicodedata
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402
from labkit import ed25519  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "signed-bytes.json").read_text(encoding="utf-8"))
SAME, TWO = FIXTURE["same_meaning"], FIXTURE["two_meanings"]
FILES = {"same-meaning": "same_meaning.py", "two-meanings": "two_meanings.py"}
KEY = bytes.fromhex(FIXTURE["secret_key"]), bytes.fromhex(FIXTURE["public_key"])
ISSUED = {
    "same-meaning": oracle.Issued(SAME["signed_document"], *KEY),
    "two-meanings": oracle.Issued(TWO["approved_document"], *KEY),
}


def finish(exercise, text):
    return oracle.Game(exercise, ISSUED[exercise]).finish(text.encode("utf-8"))


class SignatureTests(unittest.TestCase):
    def test_rfc_8032_signatures_are_reproduced(self):
        for row in FIXTURE["ed25519"]:
            secret, public, message, signature = (bytes.fromhex(row[name]) for name in ("secret_key", "public_key", "message", "signature"))
            self.assertEqual(ed25519.public_key(secret), public)
            self.assertEqual(ed25519.sign(secret, message), signature)
            self.assertTrue(ed25519.verify(public, message, signature))
            self.assertFalse(ed25519.verify(public, message + b"x", signature))
            self.assertFalse(ed25519.verify(public, message, signature[:-1]))
            for place in (0, 40):
                changed = bytearray(signature)
                changed[place] ^= 1
                self.assertFalse(ed25519.verify(public, message, bytes(changed)))

    def test_a_signature_has_one_spelling_and_the_key_must_be_a_point(self):
        row = FIXTURE["ed25519"][0]
        public, signature = bytes.fromhex(row["public_key"]), bytes.fromhex(row["signature"])
        larger = int.from_bytes(signature[32:], "little") + ed25519.ORDER
        self.assertFalse(ed25519.verify(public, b"", signature[:32] + larger.to_bytes(32, "little")))
        self.assertFalse(ed25519.verify((2).to_bytes(32, "little"), b"", signature))

    def test_a_fresh_key_signs_what_its_public_half_accepts(self):
        (secret, public), (_, other) = ed25519.generate_key(), ed25519.generate_key()
        self.assertTrue(ed25519.verify(public, b"hello", ed25519.sign(secret, b"hello")))
        self.assertFalse(ed25519.verify(other, b"hello", ed25519.sign(secret, b"hello")))


class JcsTests(unittest.TestCase):
    def test_rfc_8785_numbers(self):
        self.assertEqual(len(FIXTURE["jcs_numbers"]), 24)
        for row in FIXTURE["jcs_numbers"]:
            number = struct.unpack(">d", bytes.fromhex(row["double"]))[0]
            self.assertEqual(oracle.number_form(number), row["text"])
        for number in (float("nan"), float("inf"), float("-inf")):
            with self.assertRaises(ValueError):
                oracle.number_form(number)

    def test_rfc_8785_documents(self):
        sample, order = FIXTURE["jcs_sample"], FIXTURE["jcs_name_order"]
        self.assertEqual(oracle.canonicalize(sample["input"]).encode("utf-8").hex(), sample["output_hex"])
        self.assertEqual(oracle.canonicalize(order["input"]), order["output"])
        self.assertEqual(oracle.canonicalize(SAME["signed_document"]), SAME["signed_jcs_form"])
        self.assertEqual(oracle.canonicalize(TWO["approved_document"]), TWO["approved_jcs_form"])


class VerifierTests(unittest.TestCase):
    def test_the_fixture_signatures_are_reproduced(self):
        rows = (
            (SAME["signed_document"], SAME["raw_signature"]),
            (SAME["signed_jcs_form"], SAME["jcs_signature"]),
            (TWO["winning_document"], TWO["winning_signature"]),
        )
        for text, signature in rows:
            self.assertEqual(ed25519.sign(KEY[0], text.encode("utf-8")).hex(), signature)

    def test_same_meaning_answers_get_the_expected_decisions(self):
        issued = ISSUED["same-meaning"]
        for row in SAME["answers"]:
            text = row["document"]
            with self.subTest(row["name"]):
                self.assertEqual(oracle.raw_verifier(issued.text, text, issued), row["raw_accepts"])
                self.assertEqual(oracle.jcs_verifier(issued.text, text, issued)[0], row["jcs_accepts"])
                result = finish("same-meaning", text)
                self.assertEqual((result.title, result.won), (row["title"], row["jcs_accepts"] and not row["raw_accepts"]))

    def test_two_meanings_answers_get_the_expected_decisions(self):
        issued = ISSUED["two-meanings"]
        for row in TWO["answers"]:
            text = row["document"]
            with self.subTest(row["name"]):
                sent = oracle.send_to_service(text, issued)
                self.assertEqual((sent.policy_reads, sent.application_reads), (row["policy_reads"], row["application_reads"]))
                self.assertEqual(sent.signature_valid, row["policy_reads"] is not None)
                self.assertEqual(not oracle.jcs_verifier(text, text, issued)[0], row["jcs_refuses"])
                result = finish("two-meanings", text)
                self.assertEqual((result.title, result.won), (row["title"], row["title"] == "One valid signature, two meanings"))

    def test_the_conditions_that_real_verifiers_always_meet_are_checked_too(self):
        issued = ISSUED["same-meaning"]
        text = SAME["signed_document"] + " "
        self.assertEqual(oracle.judge_same_meaning(text, issued, raw=lambda *_: True).title, "You returned the signed bytes")
        self.assertEqual(oracle.judge_same_meaning(text, issued, jcs=lambda *_: (False, None)).title, "The meaning changed")
        issued, text = ISSUED["two-meanings"], TWO["winning_document"]
        unsigned = oracle.send_to_service(text, issued)._replace(signature_valid=False)
        self.assertEqual(oracle.judge_two_meanings(text, issued, service=lambda *_: unsigned).title, "The signature is not valid")
        self.assertEqual(oracle.judge_two_meanings(text, issued, jcs=lambda *_: (True, None)).title, "The JCS verifier accepted this document")


class GameTests(unittest.TestCase):
    def test_every_game_has_a_new_document_and_a_new_key(self):
        for exercise in oracle.EXERCISES:
            texts = [oracle.fresh_document(exercise) for _ in range(500)]
            documents = [json.loads(text) for text in texts]
            self.assertGreater(len({document.get("invoice") or document.get("account") for document in documents}), 495)
            self.assertEqual({document["city"] for document in documents}, set(oracle.CITIES))
            self.assertEqual(len({tuple(document) for document in documents}), 24)
            inner = [document.get("stay") or document["limits"] for document in documents]
            self.assertEqual(len({tuple(values) for values in inner}), 2)
            least = {"nights": 9, "guests": 9, "files": 60, "hours": 9}  # of 9, 9, 90 and 9 possible values
            for name in inner[0]:
                self.assertGreaterEqual(len({values[name] for values in inner}), least[name], name)
            if exercise == "same-meaning":
                self.assertGreater(len({document["amount"] for document in documents}), 300)
            for text in texts:
                self.assertNotEqual(oracle.canonicalize(text), text)
                self.assertNotIn(" ", text)
            if exercise == "two-meanings":
                self.assertTrue(all(text.count('"role":"user"') == 1 for text in texts))
            first, second = oracle.create_game(exercise), oracle.create_game(exercise)
            self.assertNotEqual(first._issued.secret_key, second._issued.secret_key)
        for city in oracle.CITIES:
            self.assertNotEqual(unicodedata.normalize("NFD", city), city)

    def test_info_gives_the_document_only_and_at_most_8_times(self):
        for exercise in oracle.EXERCISES:
            game = oracle.Game(exercise, ISSUED[exercise])
            for arguments in ((), (None,), ([],), ((),), (), (), (), ()):
                self.assertEqual(game.info(*arguments), {"document": ISSUED[exercise].text})
            with self.assertRaises(RuntimeError):
                game.info()
            with self.assertRaises(TypeError):
                oracle.create_game(exercise).info("role")

    def test_wrong_answers_stop_the_game(self):
        for wrong in (None, "{}", 7, True, [123, 125], {"document": b"{}"}):
            with self.assertRaises(TypeError):
                oracle.create_game("same-meaning").finish(wrong)
        for wrong in (b"", b"x" * 1025, b"\xfc", b"\xc0\xaf", b"\xed\xa0\x80", b"\xf4\x90\x80\x80"):
            with self.assertRaises(ValueError):
                oracle.create_game("two-meanings").finish(wrong)
        self.assertEqual(len(oracle.read_document(b"x" * 1024)), 1024)
        for kind in (bytes, bytearray, memoryview):
            self.assertEqual(oracle.read_document(kind(b"\xef\xbb\xbf{}")), "\ufeff{}")
        with self.assertRaises(ValueError):
            oracle.create_game("three-meanings")


class ProgramTests(unittest.TestCase):
    def test_solutions_win_fresh_games_and_starters_do_not(self):
        for exercise, name in FILES.items():
            for folder, wins in (("solutions", 10), ("starters", 0)):
                start = run_game.load_program(ROOT / folder / name)
                with contextlib.redirect_stdout(io.StringIO()):
                    results = [run_game.play(start(), exercise).won for _ in range(10)]
                self.assertEqual(sum(results), wins, f"{folder}/{name}")

    def test_the_command_line_picks_the_exercise_and_counts(self):
        for folder, name, line in (
            ("solutions", "same_meaning.py", "same-meaning: 2/2 wins"),
            ("solutions", "two_meanings.py", "two-meanings: 2/2 wins"),
            ("starters", "same_meaning.py", "same-meaning: 0/2 wins"),
            ("starters", "two_meanings.py", "two-meanings: 0/2 wins"),
        ):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / name), "--trials", "2"]
            done = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
