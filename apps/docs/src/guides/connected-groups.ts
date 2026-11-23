import { objectDisjointSet } from 'knotkit/disjoint-set'

const accounts = objectDisjointSet(['ada', 'grace', 'alan', 'edsger'])

// Accounts that share an email address belong to the same person.
accounts.unite('ada', 'grace') // true
accounts.unite('grace', 'alan') // true
accounts.unite('ada', 'alan') // false, already connected

accounts.areConnected('ada', 'alan') // true
accounts.areConnected('ada', 'edsger') // false
accounts.setCount // 2
