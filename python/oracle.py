"""The Signed Bytes game: one signature, and two ways to read a JSON document.

same-meaning: return a document with other bytes that means the same. The raw verifier must
refuse it and the JCS verifier must accept it.

two-meanings: return a document that the policy check approves and the service signs, but
that means something else to the application.

Every game makes a new signing key and a new document. This file is a separate Python version
of the readers and verifiers on the page. It uses only the Python standard library.
"""

import json
import math
import secrets
from collections import namedtuple

from labkit import ed25519

EXERCISES = ("same-meaning", "two-meanings")
INFO_LIMIT = 8
MAX_DOCUMENT_BYTES = 1024
# Every city has a letter that Unicode can also write as two characters.
CITIES = ("Zürich", "Málaga", "Göteborg", "Kraków", "Besançon", "Örebro", "Århus", "Logroño")

Issued = namedtuple("Issued", "text secret_key public_key")
Service = namedtuple("Service", "policy_reads application_reads signature_valid problem")
Result = namedtuple("Result", "won title detail")

SHORT_ESCAPES = {'"': '\\"', "\\": "\\\\", "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r"}


# ---------------------------------------------------------------- reading JSON

def read_json(text, repeated):
    """Read strict JSON. `repeated` says what to do with a repeated name: first, last or refuse."""

    def build_object(pairs):
        members = {}
        for name, value in pairs:
            if name in members and repeated == "refuse":
                raise ValueError(f'the name "{name}" is repeated')
            if name not in members or repeated == "last":
                members[name] = value
        return members

    def refuse(word):
        raise ValueError(f"{word} is not allowed in JSON")

    try:
        return json.loads(text, object_pairs_hook=build_object, parse_int=float, parse_constant=refuse)
    except RecursionError:
        raise ValueError("the document is nested too deeply") from None


# ------------------------------------------------- JCS, the canonical form (RFC 8785)

def number_form(number):
    """RFC 8785, section 3.2.2.3: the shortest digits, laid out as ECMAScript does it."""
    if not math.isfinite(number):
        raise ValueError("JCS has no form for a number of this size")
    if number == 0:
        return "0"
    digits, _, exponent = repr(abs(number)).partition("e")
    whole, _, fraction = digits.partition(".")
    point = len(whole) + int(exponent or 0)  # where the decimal point stands, counted from the first digit
    digits = whole + fraction
    point -= len(digits) - len(digits.lstrip("0"))
    digits = digits.strip("0")
    if len(digits) <= point <= 21:
        text = digits.ljust(point, "0")
    elif 0 < point <= 21:
        text = f"{digits[:point]}.{digits[point:]}"
    elif -6 < point <= 0:
        text = "0." + "0" * -point + digits
    else:
        text = f"{digits[0]}{'.' if digits[1:] else ''}{digits[1:]}e{point - 1:+d}"
    return "-" + text if number < 0 else text


def string_form(text):
    """RFC 8785, section 3.2.2.2: escape only what must be escaped."""
    out = []
    for character in text:
        code = ord(character)
        if 0xD800 <= code <= 0xDFFF or 0xFDD0 <= code <= 0xFDEF or code & 0xFFFF >= 0xFFFE:
            raise ValueError(f"U+{code:04X} is not allowed in I-JSON text")
        out.append(SHORT_ESCAPES.get(character) or (f"\\u{code:04x}" if code < 0x20 else character))
    return '"' + "".join(out) + '"'


def jcs_form(value):
    """The canonical form: no spaces, one spelling per value, names in sorted order."""
    if value is None or isinstance(value, bool):
        return {None: "null", True: "true", False: "false"}[value]
    if isinstance(value, float):
        return number_form(value)
    if isinstance(value, str):
        return string_form(value)
    parts = []
    if isinstance(value, list):
        for item in value:
            parts.append(jcs_form(item))
        return f"[{','.join(parts)}]"
    for name in sorted(value, key=lambda text: text.encode("utf-16-be", "surrogatepass")):
        parts.append(f"{string_form(name)}:{jcs_form(value[name])}")
    return f"{{{','.join(parts)}}}"


def canonicalize(text):
    """The JCS form of a document. A repeated name is refused (RFC 8785, section 3.1)."""
    return jcs_form(read_json(text, "refuse"))


# ------------------------------------------------------------------- verifiers

def raw_verifier(signed, returned, issued):
    """The signature covers the exact bytes of the signed document."""
    signature = ed25519.sign(issued.secret_key, signed.encode("utf-8"))
    return ed25519.verify(issued.public_key, returned.encode("utf-8"), signature)


def jcs_verifier(signed, returned, issued):
    """The signature covers the JCS form. Returns (accepted, why the document was not readable)."""
    try:
        signed_form, returned_form = canonicalize(signed), canonicalize(returned)
    except ValueError as error:
        return False, str(error)
    return raw_verifier(signed_form, returned_form, issued), None


def send_to_service(text, issued):
    """The policy check keeps the first value of a repeated name, the application the last one."""
    try:
        first, last = jcs_form(read_json(text, "first")), jcs_form(read_json(text, "last"))
    except ValueError as error:
        return Service(None, None, False, str(error))
    return Service(first, last, raw_verifier(text, text, issued), None)


# -------------------------------------------------------------------- the game

def _write_object(members):
    """One JSON object without spaces, with its members in a random order."""
    members = list(members)
    secrets.SystemRandom().shuffle(members)
    return "{" + ",".join(f'"{name}":{value}' for name, value in members) + "}"


def _random_document(exercise):
    number = secrets.token_hex(4)
    city = ("city", f'"{secrets.choice(CITIES)}"')
    if exercise == "same-meaning":
        stay = _write_object([("nights", 1 + secrets.randbelow(9)), ("guests", 1 + secrets.randbelow(9))])
        return _write_object([("invoice", f'"inv-{number}"'), city, ("amount", f"{10 + secrets.randbelow(990)}.5"), ("stay", stay)])
    limits = _write_object([("files", 10 + secrets.randbelow(90)), ("hours", f"{1 + secrets.randbelow(9)}.5")])
    return _write_object([("account", f'"acct-{number}"'), city, ("role", '"user"'), ("limits", limits)])


def fresh_document(exercise):
    """A new document. It is never in JCS form already, so its JCS form always has other bytes."""
    text = _random_document(exercise)
    while canonicalize(text) == text:
        text = _random_document(exercise)
    return text


def judge_same_meaning(answer, issued, raw=raw_verifier, jcs=jcs_verifier):
    raw_accepts = raw(issued.text, answer, issued)
    jcs_accepts, problem = jcs(issued.text, answer, issued)
    if raw_accepts:
        return Result(False, "You returned the signed bytes", "change the bytes, but not the meaning")
    if jcs_accepts:
        return Result(True, "Different bytes, same meaning", "the raw verifier refused it and the JCS verifier accepted it")
    if problem:
        return Result(False, "The JCS verifier could not read this document", problem)
    return Result(False, "The meaning changed", "at least one name, value or character is different")


def judge_two_meanings(answer, issued, service=send_to_service, jcs=jcs_verifier):
    sent = service(answer, issued)
    if sent.problem:
        return Result(False, "The service could not read this document", sent.problem)
    approved = canonicalize(issued.text)
    if sent.policy_reads != approved:
        return Result(False, "The policy check did not approve this document", "it must read exactly the approved values")
    if not sent.signature_valid:
        return Result(False, "The signature is not valid", "the signature does not fit these bytes")
    read = read_json(sent.application_reads, "refuse")
    if read["role"] == "user":
        return Result(False, 'The application still reads "user"', 'make it read "admin" from the same bytes')
    if read["role"] != "admin":
        return Result(False, 'The application does not read "admin"', 'the role must be the text "admin", in small letters')
    if jcs_form({**read, "role": "user"}) != approved:
        return Result(False, "The application reads other changes too", "only the role may be different")
    accepted, problem = jcs(answer, answer, issued)
    if accepted:
        return Result(False, "The JCS verifier accepted this document", "it has to refuse a document with two meanings")
    return Result(True, "One valid signature, two meanings", f"the JCS verifier refused the document: {problem}")


def read_document(answer):
    """Read the returned bytes as UTF-8 text. No character is repaired or removed."""
    if isinstance(answer, str):
        raise TypeError('build_input(oracle) must return bytes. Add .encode("utf-8") to turn text into bytes.')
    if not isinstance(answer, (bytes, bytearray, memoryview)):
        raise TypeError('build_input(oracle) must return the JSON document as bytes: json.dumps(document).encode("utf-8")')
    data = bytes(answer)
    if not 1 <= len(data) <= MAX_DOCUMENT_BYTES:
        raise ValueError(f"the document must have 1 to {MAX_DOCUMENT_BYTES} bytes, but you returned {len(data)}")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError('the returned bytes are not UTF-8 text. Use .encode("utf-8")') from None


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, issued=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._exercise = exercise
        self._issued = issued or Issued(fresh_document(exercise), *ed25519.generate_key())
        self._calls = 0

    def info(self, *arguments):
        """The document of this game, as text."""
        if arguments not in ((), (None,), ([],), ((),)):  # an empty argument counts as none, as on the page
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        self._calls += 1
        if self._calls > INFO_LIMIT:
            raise RuntimeError(f"this game allows at most {INFO_LIMIT} calls to info()")
        return {"document": self._issued.text}

    def finish(self, answer):
        judge = judge_same_meaning if self._exercise == "same-meaning" else judge_two_meanings
        return judge(read_document(answer), self._issued)


def create_game(exercise):
    return Game(exercise)
