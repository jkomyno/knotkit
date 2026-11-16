// Violates `knotkit/package-error-name`: wrong package name and wrong class prefix.
import { InvalidInputError } from '@knotkit/errors'

export class OtherInvalidInputError extends InvalidInputError<'CODE'> {
  readonly packageName = '@knotkit/elsewhere' as const
}
