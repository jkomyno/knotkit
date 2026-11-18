export interface ClusterPostings {
  readonly postings: (cluster: number) => Iterable<number>
}
