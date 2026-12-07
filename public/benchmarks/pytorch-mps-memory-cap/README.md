# PyTorch MPS allocator measurements

Both native arm64 builds used PyTorch commit `232e0ab64fb172ac30687d9bc6f2c1b655fa54f0` on the same Apple M5. The patched build includes [this allocator change](fix.patch).

Run `python measure_mps_cap.py --repeats 3` with each MPS-enabled build. The [probe](measure_mps_cap.py) starts a fresh process for every case and sets the large-allocation threshold to zero to exercise the large-heap path. The reuse case first allocates a buffer to keep the existing heap active.

The records report the tensor request, headroom, and change in driver-reserved memory in bytes. Each record also reports whether the request succeeded.

- [Baseline results](baseline.jsonl)
- [Patched results](patched.jsonl)
