"""Check Git blob growth between two commits without scanning the worktree."""

import argparse
import os
import subprocess
from dataclasses import dataclass

MIB = 1024 * 1024
MAX_BLOB = 25 * MIB
MAX_REVIEW_GROWTH = 10 * MIB
REVIEW_PREFIX = ".github/review/"
# Both deployment workflows drop this compatibility catalog when its parts exist.
CATALOG_COPIES = {
    "assets/globe/library-index/all.json",
    "docs/assets/globe/library-index/all.json",
}


@dataclass(frozen=True)
class Change:
    path: str
    old: bytes | None
    new: bytes | None


def git(*args, data=None, env=None):
    return subprocess.check_output(["git", *args], input=data, env=env)


def changes_between(base, head):
    revisions = [
        git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").strip().decode()
        for ref in (base, head)
    ]
    rows = git("diff-tree", "-r", "--raw", "--no-commit-id", "--no-renames", "-z", *revisions)
    fields = rows.split(b"\0")
    for metadata, path in zip(fields[0:-1:2], fields[1:-1:2]):
        old_mode, new_mode, old, new, _ = metadata[1:].split()
        # Gitlinks refer to commits in another repository and add no blob here.
        old = old if old_mode not in (b"000000", b"160000") else None
        new = new if new_mode not in (b"000000", b"160000") else None
        if old != new:
            yield Change(path.decode("utf-8", errors="backslashreplace"), old, new)


def blob_sizes(changes, remote=None):
    objects = sorted({oid for change in changes for oid in (change.old, change.new) if oid})
    if not objects:
        return {}
    queries = b"\n".join(objects) + b"\n"
    env = dict(os.environ, GIT_NO_LAZY_FETCH="1")
    command = ("cat-file", "--batch-check=%(objectname) %(objectsize)")
    sizes = dict(line.split() for line in git(*command, data=queries, env=env).splitlines())
    missing = [oid for oid in objects if sizes[oid] == b"missing"]
    if missing and remote:
        # Fetch all needed blobs in one round trip from a partial clone.
        git("-c", "fetch.negotiationAlgorithm=noop", "fetch", remote, "--no-tags",
            "--no-write-fetch-head", "--recurse-submodules=no", "--filter=blob:none",
            "--stdin", data=b"\n".join(missing) + b"\n")
        sizes.update(line.split() for line in git(
            *command, data=b"\n".join(missing) + b"\n", env=env
        ).splitlines())
    if any(size == b"missing" for size in sizes.values()):
        raise ValueError("Missing Git blobs. Hydrate the checkout or pass --fetch-from origin.")
    return {oid: int(size) for oid, size in sizes.items()}


def check(changes, sizes):
    errors = []
    warnings = []
    net_growth = 0
    review_growth = 0
    for change in changes:
        old_size = sizes.get(change.old, 0)
        new_size = sizes.get(change.new, 0)
        growth = new_size - old_size
        net_growth += growth
        if change.path.startswith(REVIEW_PREFIX):
            review_growth += growth
        if new_size <= MAX_BLOB or growth <= 0:
            continue
        message = f"{change.path!r} grows to {new_size / MIB:.2f} MiB (budget {MAX_BLOB / MIB:g} MiB)"
        (warnings if change.path in CATALOG_COPIES else errors).append(message)
    if review_growth > MAX_REVIEW_GROWTH:
        errors.append(f"{REVIEW_PREFIX} grows by {review_growth / MIB:.2f} MiB "
                      f"(budget {MAX_REVIEW_GROWTH / MIB:g} MiB)")
    print(f"{len(changes)} changed blob paths, {net_growth / MIB:+.2f} MiB net, "
          f"{review_growth / MIB:+.2f} MiB of review files")
    for warning in warnings:
        print(f"Warning: {warning}. Verify the catalog parts and release file-limit check.")
    for error in errors:
        print(f"Error: {error}")
    return bool(errors)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", help="Base commit")
    parser.add_argument("head", help="Candidate commit or synthetic PR merge")
    parser.add_argument("--fetch-from", choices=["origin"], help="Batch-fetch missing blobs in a partial clone")
    args = parser.parse_args()
    changes = list(changes_between(args.base, args.head))
    return check(changes, blob_sizes(changes, args.fetch_from))


if __name__ == "__main__":
    raise SystemExit(main())
