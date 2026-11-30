/// <reference lib="webworker" />
import { Tokenizer } from '@huggingface/tokenizers'
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import wasmModule from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import wasmBinary from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { model, queryPrefix, revision } from '../guides/hybrid-search-fixture.json'

export interface QueryRequest {
  readonly id: number
  readonly text: string
}

export type QueryResponse =
  | { readonly id: number; readonly kind: 'result'; readonly embedding: Float32Array }
  | { readonly id: number; readonly kind: 'error' }

const modelUrl = `https://huggingface.co/${model}/resolve/${revision}`
let encoder: ReturnType<typeof loadEncoder> | undefined

async function fetchModelFile(file: string): Promise<Response> {
  const response = await fetch(`${modelUrl}/${file}`, { cache: 'force-cache', signal: AbortSignal.timeout(90_000) })

  if (!response.ok) {
    throw new Error(`Model download failed for ${file} (HTTP ${response.status})`)
  }

  return response
}

async function loadEncoder() {
  env.wasm.numThreads = 1
  env.wasm.wasmPaths = { mjs: wasmModule, wasm: wasmBinary }

  const [tokenizer, weights] = await Promise.all([
    fetchModelFile('tokenizer.json').then((response) => response.json()),
    fetchModelFile('onnx/model_quantized.onnx').then((response) => response.arrayBuffer()),
  ])
  const session = await InferenceSession.create(weights, { executionProviders: ['wasm'] })

  return { tokenizer: new Tokenizer(tokenizer, {}), session }
}

async function embed(text: string): Promise<Float32Array> {
  encoder ??= loadEncoder().catch((error: unknown) => {
    encoder = undefined
    throw error
  })
  const { tokenizer, session } = await encoder
  const { ids } = tokenizer.encode(queryPrefix + text, { add_special_tokens: true })
  const tokens = ids.length > 512 ? [...ids.slice(0, 511), ids[ids.length - 1]] : ids
  const shape = [1, tokens.length]
  const output = await session.run({
    input_ids: new Tensor('int64', BigInt64Array.from(tokens, BigInt), shape),
    attention_mask: new Tensor('int64', new BigInt64Array(tokens.length).fill(1n), shape),
    token_type_ids: new Tensor('int64', new BigInt64Array(tokens.length), shape),
  })
  const { data, dims } = output['last_hidden_state']

  if (!(data instanceof Float32Array)) {
    throw new Error('Expected float32 embedding data')
  }

  const cls = data.subarray(0, dims[2])
  const norm = Math.hypot(...cls)

  return Float32Array.from(cls, (value) => value / norm)
}

let latestId = 0
let processing = Promise.resolve()

function reply(response: QueryResponse): void {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
  self.postMessage(response)
}

self.addEventListener('message', ({ data }: MessageEvent<QueryRequest>) => {
  latestId = data.id
  processing = processing.then(async () => {
    if (data.id !== latestId) {
      return
    }

    try {
      const embedding = await embed(data.text)

      reply({ id: data.id, kind: 'result', embedding })
    } catch (error) {
      console.error('Local search encoder failed', error)
      reply({ id: data.id, kind: 'error' })
    }
  })
})
