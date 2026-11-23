import { splitmix32 } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'

const players = ['ada', 'grace', 'alan', 'edsger', 'barbara']

const first = shuffled(splitmix32(2026), players)
const again = shuffled(splitmix32(2026), players)

first // ['ada', 'grace', 'edsger', 'barbara', 'alan']
first.join() === again.join() // true
players // ['ada', 'grace', 'alan', 'edsger', 'barbara'], the input is untouched
