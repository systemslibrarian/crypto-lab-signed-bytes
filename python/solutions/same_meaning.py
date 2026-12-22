import json


def build_input(oracle) -> bytes:
    """Write the same values again, in another order and with other spaces."""
    values = json.loads(oracle.info()["document"])
    # The order of the names has no meaning in JSON, and JCS sorts them anyway.
    other_order = dict(reversed(list(values.items())))
    # indent=2 adds spaces and line breaks. The bytes change, but JCS removes both again.
    return json.dumps(other_order, indent=2).encode("utf-8")
