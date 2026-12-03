A cache write can finish successfully and still leave the wrong version on disk. In oMLX, an older write could finish after its replacement and undo it. The fix checks that the writer still owns the block at the moment it becomes visible.

## How the older write won

oMLX saves pieces of a model’s prompt state to SSD so it can reuse them after a restart. When the background queue filled, a new save could **take a direct path to disk** and pass an older write for the same block. The older write could then replace the newer file or delete it during error cleanup. [Original bug report](https://github.com/jundot/omlx/issues/5543)

![Time-order diagram. The background writer starts first. Once the queue fills, an inline writer saves and renames the replacement. A late old write used to overwrite it. The pending-entry check now discards the old temporary file.](/diagrams/omlx/cache.png)

## The check that stops it

While holding `_write_commit_lock`, the writer checks whether its entry is still pending for that block. **Only the current entry may call `os.rename()`.** A stale writer unlinks its own temporary file. The same ownership check guards failure cleanup. [Merged pull request](https://github.com/jundot/omlx/pull/5588)

```python
with self._write_commit_lock:
    if self._pending_write_buffer_get(block_hash) is not entry:
        temp_path.unlink(missing_ok=True)
        return True
    os.rename(str(temp_path), str(file_path))
```

[Code excerpt from `paged_ssd_cache.py`](https://github.com/jundot/omlx/blob/10143699490a5d2e4198bb577535d9fa610dfcb8/omlx/cache/paged_ssd_cache.py#L3401-L3405)

> **How I verified it.** I paused the old write, saved a replacement, then let the old write finish or fail. I reopened the cache and checked the values loaded from disk. All six cases in the merged regression passed on my M5. [Regression test](https://github.com/jundot/omlx/blob/10143699490a5d2e4198bb577535d9fa610dfcb8/tests/test_paged_ssd_cache.py#L65-L125)

## Why keep the cache on disk?

A separate restart benchmark reused 3,328 of 3,409 prompt tokens and returned the same text as recomputing. The chart shows medians from four matched pairs on the 24 GB M5, with macOS file caching active. [Benchmark, data, and crash test](/benchmarks/omlx-ssd-cache/README.md)

![M5 benchmark, median time to first visible text. Restoring the saved cache took 359 milliseconds. Recomputing the prompt took 897 milliseconds. Four matched pairs.](/diagrams/omlx/timing.png)

The same storage trade-off comes up at larger scales. [Micron’s guide to KV cache tiers](https://www.micron.com/about/blog/memory/dram/unlocking-the-token-economy-micron-powers-ais-kv-cache)
