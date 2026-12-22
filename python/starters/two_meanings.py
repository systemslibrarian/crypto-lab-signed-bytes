import json


def build_input(oracle) -> bytes:
    """Return a document that the service signs and the application reads differently."""
    document = oracle.info()["document"]  # the approved JSON document, as text
    print(document)
    print(json.loads(document)["role"])   # Python's reader finds "user"

    # TODO: change the text, so that the policy check still reads "role": "user"
    # and the application reads "role": "admin". Leave every other value as it is.
    return document.encode("utf-8")
