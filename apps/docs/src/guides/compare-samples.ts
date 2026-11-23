import { mannWhitneyUTest } from 'knotkit/hypothesis-test'

// Page load times in milliseconds, before and after a change.
const before = [412, 398, 455, 430, 441, 420, 409, 437]
const after = [380, 372, 401, 366, 390, 384, 377, 395]

const result = mannWhitneyUTest(before, after)

result.pValue < 0.05 // true
result.pValue.toFixed(4) // '0.0003'
