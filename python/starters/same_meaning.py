import json


def build_input(oracle) -> bytes:
    """Return other bytes with the same meaning."""
    document = oracle.info()["document"]  # the signed JSON document, as text
    values = json.loads(document)         # the same document, as a Python dictionary
    print(document)
    print(values)

    # TODO: return a document that means the same but has different bytes.
    # Right now this returns the signed bytes, so both verifiers accept them.
    return document.encode("utf-8")
