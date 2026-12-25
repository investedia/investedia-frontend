"""Print a stable SHA-256 manifest for a prepared release directory."""

import argparse
import hashlib
import json
from pathlib import Path


def manifest(root):
    for path in sorted(root.rglob("*"), key=lambda entry: entry.relative_to(root).as_posix()):
        relative = path.relative_to(root).as_posix()
        if path.is_symlink():
            raise ValueError(f"Unexpected symlink in release: {relative}")
        if path.is_dir():
            continue
        if not path.is_file():
            raise ValueError(f"Unexpected file type in release: {relative}")
        digest = hashlib.sha256()
        size = 0
        with path.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
                size += len(chunk)
        yield {"path": relative, "bytes": size, "sha256": digest.hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    if not args.directory.is_dir() or args.directory.is_symlink():
        parser.error("Provide a release directory.")
    for record in manifest(args.directory):
        print(json.dumps(record, separators=(",", ":"), ensure_ascii=True))


if __name__ == "__main__":
    main()
