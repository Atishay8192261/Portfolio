A 16 MiB tensor asked for space on my M5. PyTorch checked that it fit within 64 MiB of headroom. Metal then reserved a full **1 GiB**. The request passed because the allocator checked the size of the tensor before choosing the size of its heap.

## The size the check missed

A **heap** is a block of memory Metal reserves up front. PyTorch can fit many tensors into one heap, which makes allocation cheaper as buffers come and go. When the pool has no free slot, though, one small request can trigger an entire new heap.

![A hand-drawn 64-square Metal heap. Each square is 16 MiB. The tensor consumes one square, the available budget covers four, and the old allocator reserves all 64.](/diagrams/pytorch-mps/reservation.png)

At the point where PyTorch was about to reserve a heap, it compared the driver’s current allocation plus the requested buffer size against the cap.

```cpp
if (m_max_total_allowed_size != std::numeric_limits<size_t>::max() &&
    current_allocated_size() + params.size() > m_max_total_allowed_size) {
    return false;
}
```

[Original check in MPSAllocator.mm](https://github.com/pytorch/pytorch/blob/232e0ab64fb172ac30687d9bc6f2c1b655fa54f0/aten/src/ATen/mps/MPSAllocator.mm#L405-L412)

## Charge the memory Metal reserves

The patch checks the remaining budget when creating a heap. If the usual heap fits, PyTorch can use it. If only the buffer fits, it reserves a heap sized for that buffer. **Reuse charges zero new bytes** because the driver already reserved the existing heap.

![Two hand-drawn allocation paths. Reusing a free slot adds zero MiB of driver reservation. Opening a right-sized heap for a 16 MiB tensor adds 16 MiB within the 64 MiB budget.](/diagrams/pytorch-mps/allocator-path.png)

## Same source, same M5

I built both versions from PyTorch commit `232e0ab64` and ran each case in three fresh processes. For new allocations I measured the change in **driver-reserved memory**.

```text
Case                         Before       Patched
64 MiB left                  +1,024 MiB   +16 MiB
Reuse inside an active heap  OOM          +0 MiB
8 MiB left, needs 16 MiB     OOM          OOM
Default budget               +1,024 MiB   +1,024 MiB
```

> **Verification.** All seven focused MPS allocator tests passed on the patched build. A small Transformer forward pass on MPS also matched its CPU output.

This is a local patch for the process memory cap, with the numbers scoped to these allocation cases. [Probe and raw results](/benchmarks/pytorch-mps-memory-cap/README.md)
