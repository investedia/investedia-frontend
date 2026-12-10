"""Audit and reconstruct the tracked legacy mirror from a pinned Git tree."""

import argparse
import json
from pathlib import Path, PurePosixPath
import subprocess
import tempfile


# Preserve these legacy bytes until their owners approve a disposition.
COMPATIBILITY = {
    "CNAME", "assets/history-app/history.css", "assets/img/auth-globe.jpg",
    "assets/img/auth-globe.png", "assets/runtime-config.js",
    "data/company-intel/release-batch-5-r2b.json",
    "data/facilities/power-plants.json", "data/releases/ledger.json",
}


def tree(ref):
    sha = subprocess.check_output(
        ["git", "rev-parse", "--verify", "--end-of-options", ref + "^{commit}"], text=True
    ).strip()
    entries = {}
    for entry in subprocess.check_output(["git", "ls-tree", "-rlz", sha]).split(b"\0"):
        if entry:
            header, name = entry.split(b"\t", 1)
            mode, kind, oid, size = header.split()
            if kind == b"blob":
                entries[name.decode()] = (mode, oid, int(size))
    return sha, entries


def plan(entries):
    paths = {}
    exceptions = {}
    for tracked_path, legacy in entries.items():
        if not tracked_path.startswith("docs/"):
            continue
        name = tracked_path.removeprefix("docs/")
        relative = PurePosixPath(name)
        if relative.is_absolute() or ".." in relative.parts or "\\" in name:
            raise ValueError(f"Unsupported Git path: {name!r}")
        if legacy[0] not in {b"100644", b"100755"}:
            raise ValueError(f"Expected a regular tracked file: {name!r}")
        canonical = entries.get(name)
        if canonical == legacy:
            paths[name] = canonical
        else:
            paths[name] = legacy
            exceptions[name] = {"bytes": legacy[2],
                                "status": "docs-only" if canonical is None else "divergent"}
    if not paths:
        raise ValueError("The chosen commit has no tracked docs mirror.")
    return paths, exceptions


def stage(paths, output):
    if output.exists() or output.is_symlink():
        raise ValueError(f"Choose a new output directory: {output}")
    with tempfile.TemporaryDirectory(prefix=".docs-stage-", dir=output.parent) as temp:
        dest = Path(temp) / "tree"
        dest.mkdir()
        with subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE) as git:
            try:
                for name, (mode, oid, size) in sorted(paths.items()):
                    git.stdin.write(oid + b"\n")
                    git.stdin.flush()
                    if git.stdout.readline().split() != [oid, b"blob", str(size).encode()]:
                        raise OSError(f"Could not read Git blob for {name!r}")
                    target = dest / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with target.open("wb") as stream:
                        remaining = size
                        while remaining:
                            block = git.stdout.read(min(remaining, 1024 * 1024))
                            if not block:
                                raise OSError(f"Truncated Git blob for {name!r}")
                            stream.write(block)
                            remaining -= len(block)
                    if git.stdout.read(1) != b"\n":
                        raise OSError(f"Invalid Git record for {name!r}")
                    target.chmod(int(mode[-3:], 8))
            finally:
                git.stdin.close()
                git.stdout.close()
            if git.wait():
                raise OSError("Git blob export failed.")
        dest.rename(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", required=True, help="Git revision with a tracked legacy mirror")
    parser.add_argument("--output", type=Path, help="Optional new local directory for the reconstructed mirror")
    args = parser.parse_args()
    revision, entries = tree(args.ref)
    paths, exceptions = plan(entries)
    unexpected = sorted(set(exceptions) - COMPATIBILITY)
    print(json.dumps({
        "revision": revision, "files": len(paths), "root_duplicates": len(paths) - len(exceptions),
        "duplicate_bytes": sum(item[2] for path, item in paths.items() if path not in exceptions),
        "exceptions": exceptions, "unexpected_exceptions": unexpected,
    }, indent=2, sort_keys=True))
    if unexpected:
        parser.error("The mirror has unreviewed differences. Review them before staging.")
    if args.output:
        stage(paths, args.output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
