import { describe, it } from 'bun:test'
import assert from 'node:assert/strict'
import { ACCEPT_P_VALUE, REJECT_P_VALUE } from '../support/p-value-thresholds'
import { SAMPLER_FIT_SEED, samplerFit } from './helpers/controls'
import { samplerFitCases } from './helpers/presets'

describe('draw', () => {
  it.each(samplerFitCases)('$name fits its distribution and rejects the shifted control', ({ reference, shifted }) => {
    const { actual, control, controlBound } = samplerFit(reference, shifted)

    assert.ok(controlBound < REJECT_P_VALUE, `control p-value bound at seed ${SAMPLER_FIT_SEED}`)
    assert.ok(actual.pValue > ACCEPT_P_VALUE, `seed ${SAMPLER_FIT_SEED}, statistic ${actual.statistic}`)
    assert.ok(
      control.pValue < REJECT_P_VALUE,
      `shifted control seed ${SAMPLER_FIT_SEED}, statistic ${control.statistic}`,
    )
  })
})
