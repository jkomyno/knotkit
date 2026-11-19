import { splitmix32 } from '@knotkit/prng'
import { weightedChoice } from '@knotkit/sampling'

/** Parameters of a simulated transcriptome sequencing run. */
export interface CorpusSpec {
  readonly seed: number
  readonly readCount: number
  readonly geneCount: number
  readonly paralogFraction: number
  readonly paralogDivergence: number
  readonly exonCount: { readonly min: number; readonly max: number }
  readonly exonLength: { readonly min: number; readonly max: number }
  readonly maxIsoforms: number
  readonly exonRetention: number
  readonly abundanceExponent: number
  readonly truncationProbability: number
  readonly maxTruncation: number
  readonly errorRate: { readonly min: number; readonly max: number }
  readonly substitutionShare: number
  readonly insertionShare: number
}

const BASES = 'ACGT'

function phred(value: number): string {
  return String.fromCharCode(33 + Math.min(40, Math.max(2, Math.round(value))))
}

/**
 * Simulate long reads from a seeded transcriptome, as FASTQ text whose record names carry the true gene.
 *
 * Genes are exon lists; a quarter are paralogs copied from an earlier gene with point substitutions, so some genes
 * share k-mers. Isoforms skip internal exons. Gene abundance falls off as a power of its rank, so a few clusters are
 * large and most are small. Each read copies one isoform, may lose part of its 5' end, and suffers substitutions,
 * insertions, and deletions at a per-read error rate that its Phred qualities report, with erroneous bases scored
 * lower.
 */
export function simulateCorpus(spec: CorpusSpec): string {
  const random = splitmix32(spec.seed)
  const integer = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
  const base = (): string => BASES[Math.floor(random() * 4)]
  const otherBase = (current: string): string => BASES[(BASES.indexOf(current) + 1 + Math.floor(random() * 3)) % 4]

  const genes: string[][] = []
  for (let gene = 0; gene < spec.geneCount; gene += 1) {
    if (gene > 0 && random() < spec.paralogFraction) {
      const source = genes[Math.floor(random() * gene)]
      genes.push(
        source.map((exon) =>
          Array.from(exon, (letter) => (random() < spec.paralogDivergence ? otherBase(letter) : letter)).join(''),
        ),
      )
    } else {
      genes.push(
        Array.from({ length: integer(spec.exonCount.min, spec.exonCount.max) }, () =>
          Array.from({ length: integer(spec.exonLength.min, spec.exonLength.max) }, base).join(''),
        ),
      )
    }
  }

  const isoforms = genes.map((exons) => {
    const transcripts = [exons.join('')]
    const extra = Math.floor(random() * spec.maxIsoforms)
    for (let i = 0; i < extra; i += 1) {
      transcripts.push(
        exons.filter((_, e) => e === 0 || e === exons.length - 1 || random() < spec.exonRetention).join(''),
      )
    }
    return transcripts
  })

  const weights = genes.map((_, gene) => 1 / (gene + 1) ** spec.abundanceExponent)
  const records: string[] = []
  for (let read = 0; read < spec.readCount; read += 1) {
    const gene = weightedChoice(random, weights)
    const isoform = Math.floor(random() * isoforms[gene].length)
    let template = isoforms[gene][isoform]
    if (random() < spec.truncationProbability) {
      template = template.slice(Math.floor(random() * spec.maxTruncation * template.length))
    }
    const errorRate = spec.errorRate.min + random() * (spec.errorRate.max - spec.errorRate.min)
    const nominal = -10 * Math.log10(errorRate)
    const substitution = errorRate * spec.substitutionShare
    const insertion = substitution + errorRate * spec.insertionShare
    let sequence = ''
    let quality = ''
    for (const letter of template) {
      const draw = random()
      if (draw < substitution) {
        sequence += otherBase(letter)
        quality += phred(nominal - 6 + (random() - 0.5) * 6)
      } else if (draw < insertion) {
        sequence += base() + letter
        quality += phred(nominal - 6 + (random() - 0.5) * 6) + phred(nominal + (random() - 0.5) * 8)
      } else if (draw >= errorRate) {
        sequence += letter
        quality += phred(nominal + (random() - 0.5) * 8)
      }
    }
    records.push(`@read_${read}_from_gene${gene}_isoform${isoform}\n${sequence}\n+\n${quality}\n`)
  }
  return records.join('')
}

/** The true gene of a read named by {@link simulateCorpus}. */
export function geneOf(name: string): number {
  const match = /_from_gene(\d+)_/.exec(name)
  return match === null ? -1 : Number(match[1])
}
