---
'knotkit': minor
---

`knotkit/heap` adds `delete(value)` to all indexed priority queues. Cancel a queued value by identity and receive `true`
if it was removed or `false` if it was absent. The value can be queued again after deletion.
