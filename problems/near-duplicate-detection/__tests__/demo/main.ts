/// <reference lib="dom" />

import { NearDuplicateDetectionInvalidInputError } from '../../src/errors'
import type { BandingOptions } from '../../src/options'
import {
  type BandMeasurement,
  PINNED_OPTIONS,
  candidateProbability,
  measureBanding,
  prepareEvaluation,
} from '../support/curve'
import { type Corpus, loadFixtures } from '../support/fixtures'

const bands = document.querySelector<HTMLInputElement>('#band-count')!
const rows = document.querySelector<HTMLInputElement>('#rows-per-band')!
const groupSelect = document.querySelector<HTMLSelectElement>('#group-select')!
const groupDocuments = document.querySelector('#group-documents')!
const bins = document.querySelector('#bins')!
const canvas = document.querySelector<HTMLCanvasElement>('#curve')!
const computing = document.querySelector<HTMLElement>('#computing')!
const errorPanel = document.querySelector<HTMLElement>('#demo-error')!
const integer = new Intl.NumberFormat('en')

function show(id: string, text: string | number): void {
  document.getElementById(id)!.textContent = String(text)
}

function percent(rate: number): string {
  return `${(100 * rate).toFixed(2)}%`
}

function drawCurve(options: BandingOptions, measured: BandMeasurement['bins']): void {
  const context = canvas.getContext('2d')
  if (context === null) {
    return
  }

  const left = 48
  const top = 16
  const width = canvas.width - left - 20
  const height = canvas.height - top - 40
  const x = (similarity: number): number => left + similarity * width
  const y = (rate: number): number => top + (1 - rate) * height
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.font = '13px system-ui'
  context.fillStyle = '#4c6055'
  context.strokeStyle = '#d5d9cd'
  context.lineWidth = 1
  for (let step = 0; step <= 4; step += 1) {
    const tick = step / 4
    context.beginPath()
    context.moveTo(left, y(tick))
    context.lineTo(x(1), y(tick))
    context.stroke()
    context.textAlign = 'right'
    context.fillText(`${tick * 100}%`, left - 7, y(tick) + 4)
    context.textAlign = 'center'
    context.fillText(String(tick), x(tick), y(0) + 19)
  }

  context.strokeStyle = '#216455'
  context.lineWidth = 2.5
  context.beginPath()
  context.moveTo(left, y(candidateProbability(0, options)))
  for (let step = 1; step <= 100; step += 1) {
    const similarity = step / 100
    context.lineTo(x(similarity), y(candidateProbability(similarity, options)))
  }
  context.stroke()

  context.fillStyle = '#9a3819'
  for (const bin of measured) {
    if (bin.total > 0) {
      context.beginPath()
      context.arc(x(bin.meanSimilarity), y(bin.candidates / bin.total), 4, 0, 2 * Math.PI)
      context.fill()
    }
  }
}

function showBins(measured: BandMeasurement['bins']): void {
  bins.replaceChildren(
    ...measured.map(({ minimum, maximum, total, candidates, expectedRate }) => {
      const row = document.createElement('tr')
      const values = [
        `[${minimum.toFixed(1)}, ${maximum.toFixed(1)}${maximum === 1 ? ']' : ')'}`,
        integer.format(total),
        total === 0 ? '—' : percent(candidates / total),
        total === 0 ? '—' : percent(expectedRate),
      ]
      for (const value of values) {
        row.insertCell().textContent = value
      }
      return row
    }),
  )
}

function showGroups(groups: BandMeasurement['groups']): void {
  const selected = groupSelect.value
  groupSelect.replaceChildren(
    ...groups.map((group, index) => new Option(`Group ${index + 1} (${group.length} documents)`, String(group[0]))),
  )
  if (groups.some((group) => String(group[0]) === selected)) {
    groupSelect.value = selected
  }
  groupSelect.disabled = groups.length === 0
  if (groupSelect.disabled) {
    groupSelect.add(new Option('No groups found'))
  }
}

function showDocuments(corpus: Corpus, group: readonly number[]): void {
  groupDocuments.replaceChildren(
    ...group.map((id) => {
      const name = document.createElement('summary')
      name.textContent = corpus.names[id]
      const text = document.createElement('p')
      text.textContent = corpus.documents[id]
      const details = document.createElement('details')
      details.append(name, text)
      const item = document.createElement('li')
      item.append(details)
      return item
    }),
  )
}

function configureSliders(options: BandingOptions): void {
  const { bandCount, rowsPerBand } = options
  bands.max = String(Math.floor(PINNED_OPTIONS.signatureSize / rowsPerBand))
  rows.max = String(Math.floor(PINNED_OPTIONS.signatureSize / bandCount))
  bands.value = String(bandCount)
  rows.value = String(rowsPerBand)
  show('band-count-value', bandCount)
  show('rows-per-band-value', rowsPerBand)
  show('used-rows', bandCount * rowsPerBand)
}

function showError(error: unknown): void {
  errorPanel.textContent =
    error instanceof NearDuplicateDetectionInvalidInputError ? `${error.code} — ${error.message}` : String(error)
  errorPanel.hidden = false
}

function start(): void {
  try {
    const corpus = loadFixtures()[0].load()
    const evaluation = prepareEvaluation(corpus.documents)
    show('pair-count', integer.format(evaluation.baseline.candidateCount))

    let groups: BandMeasurement['groups'] = []
    const inspectGroup = (): void => showDocuments(corpus, groups[groupSelect.selectedIndex] ?? [])
    groupSelect.addEventListener('change', inspectGroup)

    const render = (): void => {
      const options = { bandCount: bands.valueAsNumber, rowsPerBand: rows.valueAsNumber }
      try {
        const measured = measureBanding(evaluation, options)
        configureSliders(options)
        show('verified-count', integer.format(measured.pairs.length))
        show('recall', percent(measured.recall))
        drawCurve(options, measured.bins)
        showBins(measured.bins)
        groups = measured.groups
        showGroups(groups)
        inspectGroup()
        errorPanel.hidden = true
        show('candidate-count', measured.candidateCount)
      } catch (error) {
        showError(error)
      }
    }

    render()
    bands.addEventListener('input', render)
    rows.addEventListener('input', render)
    document.querySelector<HTMLFieldSetElement>('#controls')!.disabled = false
  } catch (error) {
    showError(error)
  } finally {
    computing.hidden = true
  }
}

show('signature-size', PINNED_OPTIONS.signatureSize)
show('threshold', PINNED_OPTIONS.similarityThreshold)
show('shingle-length', PINNED_OPTIONS.shingleLength)
configureSliders(PINNED_OPTIONS)
// Leave one paint for the computing state before generating the corpus and signing it.
requestAnimationFrame(() => {
  requestAnimationFrame(start)
})
