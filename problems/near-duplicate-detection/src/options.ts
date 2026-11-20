/** How to form sets of word windows and which exact Jaccard similarities qualify. */
export interface DetectionOptions {
  /** Consecutive words per window, a positive safe integer. */
  readonly wordWindowLength: number
  /** Inclusive Jaccard threshold in [0, 1]. */
  readonly similarityThreshold: number
}

/** The MinHash geometry and unsigned 64-bit seed, with bounds defined by uint32MinHash. */
export interface SignatureOptions {
  readonly signatureSize: number
  readonly seed: bigint
}

/** The number of bands and coordinates per band, both positive safe integers. */
export interface BandingOptions {
  readonly bandCount: number
  readonly rowsPerBand: number
}

export interface ExhaustiveOptions extends DetectionOptions {
  readonly kind: 'exhaustive'
}

export interface LocalitySensitiveHashingOptions extends DetectionOptions, SignatureOptions, BandingOptions {
  readonly kind: 'locality-sensitive-hashing'
}

export type NearDuplicateDetectionOptions = ExhaustiveOptions | LocalitySensitiveHashingOptions
