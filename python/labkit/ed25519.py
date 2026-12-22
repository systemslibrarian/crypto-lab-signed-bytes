"""Ed25519 signatures in plain Python, written from RFC 8032, section 5.1.

This code is for learning and for this game. It is slow and it does not hide its timing,
so never use it to protect anything real.
"""

import hashlib
import secrets

P = 2**255 - 19
ORDER = 2**252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, -1, P) % P
BASE_Y = 4 * pow(5, -1, P) % P
NEUTRAL = (0, 1, 1, 0)  # a point is (X, Y, Z, T) with x = X/Z, y = Y/Z and x*y = T/Z


def _hash(*parts):
    return int.from_bytes(hashlib.sha512(b"".join(parts)).digest(), "little")


def _add(a, b):
    (x1, y1, z1, t1), (x2, y2, z2, t2) = a, b
    m, n = (y1 - x1) * (y2 - x2) % P, (y1 + x1) * (y2 + x2) % P
    c, d = 2 * D * t1 * t2 % P, 2 * z1 * z2 % P
    e, f, g, h = n - m, d - c, d + c, n + m
    return e * f % P, g * h % P, f * g % P, e * h % P


def _multiply(number, point):
    total = NEUTRAL
    while number:
        if number & 1:
            total = _add(total, point)
        point = _add(point, point)
        number >>= 1
    return total


def _encode(point):
    x, y, z, _ = point
    inverse = pow(z, -1, P)
    return ((y * inverse % P) | ((x * inverse % P & 1) << 255)).to_bytes(32, "little")


def _decode(data):
    number = int.from_bytes(data, "little")
    y, sign = number & (2**255 - 1), number >> 255
    u, v = (y * y - 1) % P, (D * y * y + 1) % P
    x = u * v**3 * pow(u * v**7, (P - 5) // 8, P) % P
    if v * x * x % P != u:
        x = x * pow(2, (P - 1) // 4, P) % P
    if y >= P or v * x * x % P != u or (x == 0 and sign):
        raise ValueError("these 32 bytes are not a point on the curve")
    if x & 1 != sign:
        x = P - x
    return x, y, 1, x * y % P


BASE = _decode(BASE_Y.to_bytes(32, "little"))


def _expand(secret_key):
    digest = hashlib.sha512(secret_key).digest()
    scalar = int.from_bytes(digest[:32], "little")
    return (scalar & (2**254 - 8)) | 2**254, digest[32:]


def public_key(secret_key):
    return _encode(_multiply(_expand(secret_key)[0], BASE))


def generate_key():
    """A new random secret key and its public key."""
    secret_key = secrets.token_bytes(32)
    return secret_key, public_key(secret_key)


def sign(secret_key, message):
    scalar, prefix = _expand(secret_key)
    nonce = _hash(prefix, message) % ORDER
    first = _encode(_multiply(nonce, BASE))
    challenge = _hash(first, public_key(secret_key), message) % ORDER
    return first + ((nonce + challenge * scalar) % ORDER).to_bytes(32, "little")


def verify(public, message, signature):
    """True only when the signature belongs to exactly this message and this public key."""
    if len(signature) != 64 or len(public) != 32:
        return False
    first, second = signature[:32], int.from_bytes(signature[32:], "little")
    if second >= ORDER:
        return False
    try:
        x, y, z, t = _decode(public)
    except ValueError:
        return False
    challenge = _hash(first, public, message) % ORDER
    expected = _add(_multiply(second, BASE), _multiply(challenge, (P - x, y, z, P - t)))
    return _encode(expected) == first
