import { splitmix32 } from 'knotkit/prng'
import { reservoirSampler } from 'knotkit/sampling'

const sampler = reservoirSampler<string>(splitmix32(7), 3)

for (const request of ['GET /', 'GET /a', 'POST /b', 'GET /c', 'GET /d', 'PUT /e']) {
  sampler.add(request)
}

sampler.snapshot() // ['PUT /e', 'GET /c', 'POST /b']
