"""Local content checks for dataset outputs owned by one build step."""

import hashlib
import json
import os
import sys
import tempfile


def fingerprints(root, paths):
    result = {}
    for path in sorted(set(paths)):
        relative = path.relative_to(root).as_posix()
        try:
            with path.open("rb") as stream:
                digest = hashlib.sha256()
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(block)
                result[relative] = digest.hexdigest()
        except FileNotFoundError:
            result[relative] = None
    return result


def staging_directory(root):
    staging = root / ".local" / "dataset-build" / "staging"
    staging.mkdir(parents=True, exist_ok=True)
    return staging


def write_if_changed(path, data, *, staging=None):
    try:
        if path.read_bytes() == data:
            return
    except FileNotFoundError:
        pass
    with tempfile.NamedTemporaryFile(dir=staging or path.parent, delete=False) as handle:
        temp = handle.name
        try:
            handle.write(data)
            handle.close()
            os.chmod(temp, 0o644)
            os.replace(temp, path)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)


def run(root, name, inputs, outputs, generate, *, runtime=None):
    state = root / ".local" / "dataset-build" / (name + ".json")
    state.parent.mkdir(parents=True, exist_ok=True)
    identity = {"python": sys.version, "runtime": runtime,
                "inputs": fingerprints(root, [*inputs(), root / "tools/dataset_build.py"])}
    try:
        saved = json.loads(state.read_bytes())
    except (OSError, ValueError):
        saved = None
    if isinstance(saved, dict) and saved.get("identity") == identity:
        current = fingerprints(root, outputs())
        if current and saved.get("outputs") == current:
            print(f"{name}: verified cached outputs")
            return
    generate()
    if fingerprints(root, [*inputs(), root / "tools/dataset_build.py"]) == identity["inputs"]:
        write_if_changed(state, json.dumps({
            "identity": identity, "outputs": fingerprints(root, outputs()),
        }, sort_keys=True).encode())
