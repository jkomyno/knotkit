import { splitmix32 } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'

// 10,000 players, each with an id.
const players = Array.from({ length: 10_000 }, (_, index) => `player-${index}`)

const first = shuffled(splitmix32(2026), players)
const again = shuffled(splitmix32(2026), players)

first.length // 10000
first.join() === again.join() // true, the seed replays the same order
players[0] // 'player-0', the input is untouched
