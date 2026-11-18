/** The membership information an inverted-file scan needs from an inverted index. */
export interface ClusterPostings {
  readonly postings: (cluster: number) => Iterable<number>
}
