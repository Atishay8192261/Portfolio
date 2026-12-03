import argparse
import hashlib
import json
import os
import tempfile
import time
from http.client import HTTPException
from pathlib import Path

from benchmark import MEASURE, MODEL, PRIME, START_SERVER, completion, server

INTERRUPTED = "Every storage system must handle sudden interruptions. " * 340
CRASH_EXIT = 87
FAULT = f"""\
import os
from contextlib import contextmanager
from omlx.cache import paged_ssd_cache

cache_root = Path(sys.argv[sys.argv.index('--paged-ssd-cache-dir') + 1])

class PartialWriter:
    def __init__(self, file):
        self.file = file
        self.writes = 0

    def write(self, data):
        self.writes += 1
        if self.writes <= 2:
            return self.file.write(data)
        self.file.write(data[:4])
        self.file.flush()
        os._exit({CRASH_EXIT})

@contextmanager
def interrupt_block(path, mode):
    with open(path, mode) as file:
        if mode == 'wb' and Path(path).is_relative_to(cache_root) and '_tmp_' in Path(path).name:
            yield PartialWriter(file)
        else:
            yield file

paged_ssd_cache.open = interrupt_block
"""


def published_blocks(cache):
    checksums = {}
    for path in sorted(cache.rglob("*.safetensors")):
        if "_tmp_" not in path.name:
            with path.open("rb") as block:
                checksums[path.relative_to(cache)] = hashlib.file_digest(
                    block, "sha256"
                ).hexdigest()
    return checksums


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("python", type=Path)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    python = args.python.absolute()
    model_dir = args.model_dir.resolve()
    with tempfile.TemporaryDirectory(prefix="ssd-crash-", dir=args.output) as directory:
        root = Path(directory).resolve()
        saved = root / "saved"
        with server(
            python, model_dir, root / "control", saved, args.output / "control.log"
        ) as address:
            control = {
                name: completion(address, prompt)
                for name, prompt in (
                    ("saved", MEASURE),
                    ("interrupted", INTERRUPTED),
                )
            }
            completion(address, PRIME, store=True, limit=1)
        before = published_blocks(saved)
        if not before or any(result["cached_tokens"] for result in control.values()):
            raise RuntimeError(
                "Expected an initially empty cache and a persisted prefix"
            )

        startup = START_SERVER.replace(
            "from omlx.cli import main", FAULT + "\nfrom omlx.cli import main"
        )
        with server(
            python,
            model_dir,
            root / "crash",
            saved,
            args.output / "crash.log",
            startup_code=startup,
            expected_exit=CRASH_EXIT,
        ) as address:
            try:
                completion(address, INTERRUPTED, store=True, limit=1)
            except (OSError, HTTPException, RuntimeError):
                pass  # The server harness verifies that the writer triggered the crash.

        fragments = list(saved.rglob("*_tmp_*.safetensors"))
        if len(fragments) != 1 or published_blocks(saved) != before:
            raise RuntimeError(
                "Expected one partial file and unchanged published blocks"
            )
        fragment = fragments[0]
        with fragment.open("rb") as block:
            header_bytes = int.from_bytes(block.read(8), "little")
            header = json.loads(block.read(header_bytes))
        fragment_bytes = fragment.stat().st_size
        if header_bytes + 12 != fragment_bytes or not header.get("__metadata__"):
            raise RuntimeError("Expected a complete header and four tensor bytes")

        with server(
            python, model_dir, root / "recover", saved, args.output / "recover.log"
        ) as address:
            recovered = {
                name: completion(address, prompt)
                for name, prompt in (
                    ("saved", MEASURE),
                    ("interrupted", INTERRUPTED),
                )
            }
        if any(
            control[name]["text"] != result["text"]
            for name, result in recovered.items()
        ):
            raise RuntimeError(f"Output changed after restart: {recovered}")
        if (
            recovered["saved"]["cached_tokens"] == 0
            or recovered["interrupted"]["cached_tokens"]
        ):
            raise RuntimeError(f"Wrong prefixes reused after restart: {recovered}")
        if published_blocks(saved) != before:
            raise RuntimeError("A published block changed during recovery")
        fragment_retained = fragment.exists()
        removed_after_aging = None
        if fragment_retained:
            old = time.time() - 3600
            os.utime(fragment, (old, old))
            with server(
                python, model_dir, root / "cleanup", saved, args.output / "cleanup.log"
            ) as address:
                completion(address, MEASURE)
            removed_after_aging = not fragment.exists()
            if published_blocks(saved) != before:
                raise RuntimeError("Cleanup changed a published block")

    report = {
        "model": MODEL,
        "process_exit": CRASH_EXIT,
        "partial_block_bytes": fragment_bytes,
        "unchanged_published_blocks": len(before),
        "fragment_retained_after_immediate_restart": fragment_retained,
        "fragment_removed_after_aging_and_restart": removed_after_aging,
        "control": control,
        "recovered": recovered,
    }
    result = json.dumps(report, indent=2) + "\n"
    (args.output / "crash-results.json").write_text(result, encoding="utf-8")
    print(result, end="")


if __name__ == "__main__":
    main()
