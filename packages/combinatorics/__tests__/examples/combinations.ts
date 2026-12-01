import { combinations } from 'knotkit/combinatorics'

/** Every way to seat two of four guests, each combination its own array. */
export default function example(): string[] {
  const guests = ['Ada', 'Grace', 'Linus', 'Ken']

  return Array.from(combinations(guests.length, 2), (pair) => pair.map((index) => guests[index]).join(' + '))
}
