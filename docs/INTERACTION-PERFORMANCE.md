# 互动与个人中心性能优化（体验服）

- Article GET: authenticated identity and lightweight avatar metadata in one read; comment/avatar join, like and favorite counts/own state in three independent reads. Both article islands share the in-flight GET, with no duplicate `/api/me` or follow-up comment request. Private responses remain `no-store`.
- Article reactions: render desired state immediately, one pending write, reconcile the server's authoritative count, roll back and refresh a failed/uncertain write; account mismatch rejects changes. D1 mutation and count are an atomic batch. Older toggle callers remain supported.
- Comments: optimistic pending row with clear status; committed ID and server timestamp replace the placeholder; failure restores the draft and refreshes, no automatic resubmission. Delete rolls back on failure. User/account guard prevents submitting as a changed account.
- Personal center: server-rendered skeleton, shared identity read and activity read start concurrently; show confirmed identity before activity when possible; quote text loads only if the quote tab needs it, never blocks profile. Article lists fetched as one D1 batch; quote failure stays isolated. No private data persisted in browser storage or CDN caches.
- Index migration `0006_interaction_indexes.sql` is additive; preview only applied with Cloudflare D1 console and verified all three indexes. Apply when promoting to production; not a prerequisite for correctness.
- Regression: 95 automated tests, including actual SQLite count and query-roundtrip assertions, identity mismatch, idempotent state and comment timestamp. Build and Pagefind validated.
- Browser timing from the cloud browser includes automation overhead and is not a guarantee for client devices. Baseline profile wait 837/555/484 ms; baseline like visual state changed after ~538 ms.

## Second pass: reduce first-load latency
- Personal activity and article interaction reads now use one authenticated D1 batch per normal request, including identity, comment/reaction metadata, quote IDs and private mail summary where applicable. Each private subquery uses the hashed, unexpired session; fallback for old schemas preserves isolated optional failures. No data changes or new migration.
- Navigation starts the real personal activity request at profile-link pointerdown/click; only overlapping requests share a promise, never a settled personal snapshot. Auth/profile changes and backgrounding invalidate the pending map.
- Profile editor opens from a verified, same-account server snapshot and falls back to its own endpoint if verification or profile metadata is unavailable. Save authorization remains server-side.
- Static article action/comment controls render before hydration, but remain disabled or in loading state until real data arrives. Quote curation bundle is dynamically imported only when a saved-quote list needs it. Existing subtle page transitions shortened.
- 96 tests, including cross-account isolation and expired-session checks; verified build and Pagefind.
