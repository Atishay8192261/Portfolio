import argparse
import json
import os
import platform
import subprocess
import sys


def measure(scenario):
    import torch

    mib = 1024 * 1024
    request = 16 * mib
    torch.mps.empty_cache()
    if scenario == "reuse":
        anchor = torch.empty(request, dtype=torch.uint8, device="mps")
    before = torch.mps.driver_allocated_memory()
    headroom = {"capped": 64 * mib, "reuse": 8 * mib, "too_small": 8 * mib}.get(scenario)
    if headroom is not None:
        fraction = (before + headroom) / torch.mps.recommended_max_memory()
        torch.mps.set_per_process_memory_fraction(fraction)

    try:
        tensor = torch.empty(request, dtype=torch.uint8, device="mps")
        torch.mps.synchronize()
        result = "ok"
    except RuntimeError as exc:
        if "MPS backend out of memory" not in str(exc):
            raise
        result = "oom"

    return {
        "architecture": platform.machine(),
        "torch_commit": torch.version.git_version,
        "scenario": scenario,
        "headroom_bytes": headroom,
        "request_bytes": request,
        "driver_growth_bytes": torch.mps.driver_allocated_memory() - before,
        "result": result,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--scenario", choices=("capped", "reuse", "too_small", "default"))
    parser.add_argument("--repeats", type=int, default=3)
    args = parser.parse_args()
    if args.scenario:
        print(json.dumps(measure(args.scenario)))
        return

    env = os.environ.copy()
    for key in (
        "PYTORCH_CUDA_ALLOC_CONF",
        "PYTORCH_MPS_HIGH_WATERMARK_RATIO",
        "PYTORCH_MPS_LOW_WATERMARK_RATIO",
    ):
        env.pop(key, None)
    env["PYTORCH_ALLOC_CONF"] = "mps_large_alloc_threshold_mb:0"
    for scenario in ("capped", "reuse", "too_small", "default"):
        for _ in range(args.repeats):
            subprocess.run([sys.executable, __file__, "--scenario", scenario], env=env, check=True)


if __name__ == "__main__":
    main()
