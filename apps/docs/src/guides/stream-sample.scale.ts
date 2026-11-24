import { splitmix32 } from 'knotkit/prng'
import { reservoirSampler } from 'knotkit/sampling'

const sampler = reservoirSampler<number>(splitmix32(7), 5)

// 50,000 requests, and no count kept anywhere else.
for (let index = 0; index < 50_000; index += 1) {
  sampler.add(index)
}

const sample = sampler.snapshot()

sample // [9113, 47886, 47206, 27133, 11142], five of the 50,000, however long the stream ran
new Set(sample).size // 5, no item appears twice
