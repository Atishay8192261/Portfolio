import argparse
import json
import socket
import subprocess
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from statistics import median
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

HTTP = build_opener(ProxyHandler({}))
MODEL = "Qwen3-0.6B-4bit"
PREFIX = "A circuit board holds memory chips and other parts. " * 340
PRIME = PREFIX + "\nOne component in a circuit is"
MEASURE = PREFIX + "\nComplete the sentence: A circuit board holds"
START_SERVER = """\
from functools import partial
from pathlib import Path
import sys
from omlx.cluster import launch, worker_shim
scratch = Path(sys.argv.pop(1))
launch.reap_orphaned_launches = partial(launch.reap_orphaned_launches, scratch / 'runtime')
worker_shim.ensure_cluster_python_shim = partial(worker_shim.ensure_cluster_python_shim, home=scratch)
from omlx.cli import main
main()
"""


@contextmanager
def server(
    python,
    model_dir,
    state,
    cache_dir,
    log_path,
    *,
    startup_code=START_SERVER,
    expected_exit=None,
):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    address = f"http://127.0.0.1:{port}"
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(
            [
                str(python),
                "-c",
                startup_code,
                str(state),
                "serve",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
                "--model-dir",
                str(model_dir),
                "--base-path",
                str(state),
                "--paged-ssd-cache-dir",
                str(cache_dir),
                "--paged-ssd-cache-max-size",
                "1GB",
                "--hot-cache-max-size",
                "0",
                "--headless",
            ],
            stdout=log,
            stderr=subprocess.STDOUT,
        )
        try:
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline and process.poll() is None:
                try:
                    with HTTP.open(address + "/v1/models", timeout=1) as result:
                        ids = {entry["id"] for entry in json.load(result)["data"]}
                    if MODEL not in ids:
                        raise RuntimeError(
                            f"Could not find {MODEL}; see {log_path.name}"
                        )
                    break
                except (URLError, TimeoutError):
                    time.sleep(0.15)
            else:
                raise RuntimeError(f"Server failed to start; see {log_path.name}")
            yield address
            if expected_exit is not None and process.wait(20) != expected_exit:
                raise RuntimeError(f"Unexpected server exit; see {log_path.name}")
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(25)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def completion(address, prompt, store=False, limit=8):
    headers = {"Content-Type": "application/json"}
    if not store:
        headers["X-oMLX-Cache-Store"] = "off"
    payload = {
        "model": MODEL,
        "prompt": prompt,
        "temperature": 0,
        "max_tokens": limit,
        "stream": True,
        "stream_options": {"include_usage": True},
    }
    request = Request(
        address + "/v1/completions", json.dumps(payload).encode(), headers
    )
    start = time.perf_counter()
    first_text = None
    pieces = []
    usage = None
    with HTTP.open(request, timeout=90) as response:
        for line in response:
            if not line.startswith(b"data: "):
                continue
            data = line[6:].strip()
            if data == b"[DONE]":
                break
            event = json.loads(data)
            usage = event.get("usage") or usage
            for choice in event.get("choices", []):
                text = choice.get("text", "")
                if first_text is None and text.strip():
                    first_text = time.perf_counter()
                pieces.append(text)
    if first_text is None or usage is None:
        raise RuntimeError(f"Completion did not produce text and usage: {pieces!r}")
    return {
        "ttft_ms": (first_text - start) * 1000,
        "prompt_tokens": usage["prompt_tokens"],
        "cached_tokens": usage["prompt_tokens_details"]["cached_tokens"],
        "text": "".join(pieces),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("python", type=Path)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--pairs", type=int, default=4)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    python = args.python.absolute()
    model_dir = args.model_dir.resolve()
    trials = []
    with tempfile.TemporaryDirectory(
        prefix="ssd-prefix-", dir=args.output
    ) as directory:
        root = Path(directory).resolve()
        saved = root / "saved"
        with server(
            python, model_dir, root / "prime", saved, args.output / "prime.log"
        ) as address:
            completion(address, PRIME, store=True, limit=1)
        blocks = list(saved.rglob("*.safetensors"))
        if not blocks:
            raise RuntimeError("The priming request left no persisted blocks")
        cache_bytes = sum(block.stat().st_size for block in blocks)
        for trial in range(args.pairs):
            row = {}
            modes = ("miss", "restore") if trial % 2 == 0 else ("restore", "miss")
            for mode in modes:
                label = f"{trial + 1}-{mode}"
                cache = saved if mode == "restore" else root / label / "cache"
                with server(
                    python, model_dir, root / label, cache, args.output / f"{label}.log"
                ) as address:
                    completion(
                        address, "Continue the sequence: one, two, three,", limit=4
                    )
                    row[mode] = completion(address, MEASURE)
            if (
                row["miss"]["cached_tokens"] != 0
                or row["restore"]["cached_tokens"] == 0
            ):
                raise RuntimeError(f"Unexpected cache behavior: {row}")
            if row["miss"]["text"] != row["restore"]["text"]:
                raise RuntimeError(f"Generated text differed between arms: {row}")
            print(json.dumps(row), flush=True)
            trials.append(row)
    report = {
        "model": MODEL,
        "disk_cache_bytes": cache_bytes,
        "disk_cache_files": len(blocks),
        "trials": trials,
        "medians_ms": {
            mode: median(row[mode]["ttft_ms"] for row in trials)
            for mode in ("miss", "restore")
        },
    }
    (args.output / "results.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
