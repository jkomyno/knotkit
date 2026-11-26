import { uint32CountMinSketch } from 'knotkit/scalar-sketch'

/** Per-port request counts; sketches with the same options add together with `merge`. */
export default function example(): number[] {
  const first = uint32CountMinSketch({ seed: 7n })
  const second = uint32CountMinSketch({ seed: 7n })

  first.update(443, 10)
  second.update(443, 5)
  second.update(80, 2)
  first.merge(second)
  return [first.estimate(443), first.estimate(80)]
}
