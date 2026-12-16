# Phase 6 performance and bundle analysis

## Baseline

The production build completed successfully with Next.js 16.5.1 and Turbopack. Before optimization, the six venue JPEGs under `apps/web/public/images` occupied approximately 5.96 MB in total, and the largest generated JavaScript chunk was approximately 553 KB. The repository also contained an identical copy of each venue JPEG under `src/assets/images` even though application URLs resolve from the Next public directory.

## Changes applied

- Deferred Firebase Auth and Firestore runtime imports from the global `AppProvider` initial module. Authentication and preference persistence now load these modules only after mount or when the user invokes an auth/preference operation.
- Recompressed the six public venue JPEGs as progressive JPEGs at quality 82. Dimensions are unchanged at 1200×896, and the public image footprint is now approximately 1.49 MB.
- Removed the six verified-unused duplicate JPEGs from `src/assets/images`; the application references `/images/...` paths served from `apps/web/public`.

## Validation

- `npm run typecheck` — passed.
- `npm run lint` — passed.
- `npm run build` — passed; 30 routes generated.
- The Firebase code remains present in a deferred chunk rather than being removed from the application, so Google sign-in and Firestore preference synchronization remain available.

## Measurement commands

```bash
npm run build
find apps/web/.next/static/chunks -type f -name '*.js' -printf '%s %p\n' | sort -nr | head -15
du -sh apps/web/public apps/web/.next
```

The next performance milestone should use a browser trace or Lighthouse run against the managed Preview to measure initial JavaScript transfer, LCP, image request priority, and route-level navigation cost. Bundle file size alone is not a substitute for those runtime metrics.
