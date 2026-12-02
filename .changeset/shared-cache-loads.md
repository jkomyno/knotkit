---
'knotkit': minor
---

`knotkit/cache` adds `asyncCache`. Concurrent `getOrCompute` calls for the same key share one load, and the loader
starts on a miss before the call returns. Successful results use the backing cache's eviction and expiry policies.
Oversized results are returned uncached. Deleting a key or clearing the cache prevents pending results from repopulating
it.
