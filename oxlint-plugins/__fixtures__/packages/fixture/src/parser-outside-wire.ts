import { type } from 'arktype'
import * as z from 'zod/mini'

export const name = type('string')
export const label = z.string()
