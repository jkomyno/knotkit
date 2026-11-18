import type { WordDictionary } from './dictionary'
import type { WordGraph } from './word-graph'

/**
 * Constructor-shaped dependency on how a word graph is represented: anything
 * that answers the rows of the graph whose vertex `i` is `dictionary.words[i]`.
 *
 * A factory rather than a graph, because building is the cost one of the three
 * measurements is about: the caller decides when to pay it, and a benchmark can
 * time one build against the queries that follow.
 *
 * This module declares the contract only and imports nothing concrete, so a
 * workload can depend on the shape without depending on any representation.
 */
export type WordGraphFactory = (dictionary: WordDictionary) => WordGraph
