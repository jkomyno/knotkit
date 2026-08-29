# @knotkit/hash

Deterministic non-cryptographic hashes for compatible browser and Node.js data processing.

The first release will provide exact, versioned scalar hashing APIs for sharding, duplicate-detection fingerprints, and sketches. It is not suitable for passwords, signatures, MACs, or hostile-input collision resistance.

## Benchmarks

Run the XXH64 one-shot and incremental byte benchmarks with:

```bash
pnpm --filter @knotkit/hash bench
```

The suite measures representative byte lengths, the allocation-free word-output path, and chunked hashing. It includes exact-pinned `xxhash-wasm` as a WebAssembly performance ceiling; its one-time initialization runs outside the timed bodies. Results vary by machine and runtime.

## License

[MIT](./LICENSE)
