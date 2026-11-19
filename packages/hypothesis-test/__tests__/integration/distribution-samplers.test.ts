import { assert } from 'vitest'
import { MAX_CONTROL_P_VALUE, SAMPLER_FIT_SEED, samplerFit } from './helpers/controls'
import { samplerFitCases } from './helpers/presets'

describe('draw', () => {
  it.each(samplerFitCases)('$name fits its law and rejects the shifted control', ({ reference, shifted }) => {
    const { actual, control, controlBound } = samplerFit(reference, shifted)
    assert.isBelow(controlBound, MAX_CONTROL_P_VALUE, `control p-value bound at seed ${SAMPLER_FIT_SEED}`)
    assert.isAbove(actual.pValue, 1e-3, `seed ${SAMPLER_FIT_SEED}, statistic ${actual.statistic}`)
    assert.isBelow(
      control.pValue,
      MAX_CONTROL_P_VALUE,
      `shifted control seed ${SAMPLER_FIT_SEED}, statistic ${control.statistic}`,
    )
  })
})
