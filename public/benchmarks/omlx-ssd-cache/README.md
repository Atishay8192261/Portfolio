# LLM cache restart benchmark

How much time does a disk-backed prompt cache save after the model server restarts?

On an Apple M5 MacBook Pro with 24 GB of unified memory, oMLX served the first visible text in a median of **359 ms** with its persisted cache, compared with **897 ms** on a cache miss. Both sides returned identical text in all four pairs.

| After restart | Miss | Restore |
| --- | ---: | ---: |
| Median time to first visible text | 897 ms | 359 ms |
| Prompt tokens reused | 0 | 3,328 of 3,409 |
| Files in the saved cache | 0 at startup | 13, totaling 364 MiB |

## How it was measured

- Used Qwen3-0.6B-4bit, oMLX at `1989a5cc`, and macOS 26.6.2.
- Primed a shared prefix once and restarted the server for every measured request. The measured prompt shared the prefix and changed the ending.
- Warmed the model with the same unrelated request before every measurement. Both arms used the same cache settings with the in-memory cache disabled. Their measurement requests skipped new cache writes.
- Alternated which arm ran first. The client timed the first streamed chunk containing visible text and checked the final output for equality.

This pilot measures application latency with macOS file caching in place. It covers one model, one prompt length, and four pairs. [Raw results](results.json)

## What happens if the server dies during a write?

The harness stopped a separate oMLX process just after its cache writer flushed a complete file header and four bytes of tensor data. At restart, oMLX ignored the 7,212-byte fragment. All 13 complete cache files kept the same SHA-256 hashes. The saved prompt reused 3,328 tokens, the interrupted prompt reused zero, and both produced the same text as the uncached controls. A second restart removed the fragment after the test advanced its file age past the cleanup threshold.

This was a process crash on a running Mac. The test covers restart recovery with the operating system and storage still running. [Raw results](crash-results.json)

## Storage reads or macOS file cache?

A separate pilot primed the cache using uncached writes. macOS attributed about 364 MiB of disk reads to the first restore and zero to the repeat after another server restart. Both restored 3,328 tokens and matched the recomputed answer. The three measurements were single runs. [Raw results](disk-io-pilot.json)

## Reproduce

Use an oMLX checkout with an installed environment and a model root containing `Qwen3-0.6B-4bit`.

```sh
python3 benchmark.py /path/to/omlx/.venv/bin/python /path/to/model-root ./run --pairs 4
python3 crash_recovery.py /path/to/omlx/.venv/bin/python /path/to/model-root ./crash-run
```

The harness starts servers on loopback and gives each server a temporary settings directory. It writes the logs and raw results to the requested output directory.
