def build_input(oracle) -> bytes:
    """Write the role twice: the approved value first, the wanted value last."""
    document = oracle.info()["document"]
    # The policy check keeps the first role and the application keeps the last one. A Python dictionary
    # can hold a name only once, so the program changes the text itself.
    changed = document.replace('"role":"user"', '"role":"user","role":"admin"')
    return changed.encode("utf-8")
