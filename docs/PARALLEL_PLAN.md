# OUT OF CONTEXT — Parallel Delivery Plan

## Repository state

- Initial branch: `main`, no commits yet.
- Existing source code: none.
- Existing inputs: five user-provided 1672 × 941 laboratory PNG state images.
- Local runtime: Node.js 22.15.0, npm 11.4.2, Apple Silicon.
- The PNG inputs stay untouched at repository root. Runtime copies are normalized to the asset contract.

## Chosen versions

Versions were checked against the npm registry on 2026-07-16 and are pinned in `package-lock.json`.

| Package | Version | Purpose |
| --- | ---: | --- |
| Phaser | 4.2.1 | Fixed-resolution game and tweened presentation |
| TypeScript | 7.0.2 | Shared client/server types |
| Vite | 8.1.4 | Frontend dev server and production build |
| Express | 5.2.1 | API and production static server |
| `@google/genai` | 2.12.0 | Official server-side Gemini SDK |
| Zod | 4.4.3 | Trust-boundary runtime validation |
| Vitest | 4.1.10 | Unit and backend tests |
| Playwright | 1.61.1 | Deterministic browser smoke test |

No UI framework, physics engine, database, authentication library, or video pipeline is added.

## Ownership

| Workstream | Owned paths | Completion gate |
| --- | --- | --- |
| Coordinator | package/config files, `src/shared/*`, bootstraps, integration | contracts compile and every merge passes checks |
| A — Game core | `src/game/*`, `src/scenes/LabScene.ts` | both takes record four ordered events and cannot dead-end |
| B — Broadcast/audit | broadcast, audit, consequence scenes and `src/styles.css` | omitted context, evidence setup, and changed consequence are obvious |
| C — Backend | `server/*`, backend tests | `/api/edit-plan` always returns a validated plan or controlled 400 |
| D — Assets | `public/assets/*`, manifest, debug overlay notes | exact dimensions, safe placeholders, `?debug=1` alignment aid |
| E — QA/deploy | tests, Dockerfile, README, demo docs | typecheck, tests, build, server, health, and E2E pass |
| F — Optional reconstruction | reconstruction adapter only | disabled/failure has zero effect on core flow |

Workers do not edit coordinator-owned package/config/contracts. Shared changes are reported for integration.

## Dependency graph and merge order

```text
contracts + scaffold
  ├─> game core ───────┐
  ├─> assets ──────────┤
  └─> backend ─────────┼─> broadcast/audit ─> QA/deploy ─> optional reconstruction
                       └─> full integration
```

Integration order follows the contract: foundation, game core, assets, broadcast/audit, QA baseline, backend, full integration, optional reconstruction, polish. After integration, run `npm run typecheck`, `npm test`, and `npm run build`; after the final integration also run `npm run test:e2e` and production health checks.

## Risks and controls

- Phaser 4 is a new major: use only installed Phaser 4 declarations and basic stable scene/image/tween APIs.
- Gemini latency or malformed JSON: abort after `GEMINI_TIMEOUT_MS`, validate with Zod, then return deterministic fallback.
- Backend unavailable in-browser: client request has a short timeout and bundled fallback.
- Generated-room continuity: normalize the provided single-composition variants; do not regenerate room geometry.
- Missing player/overlay art: commit deterministic placeholders at the exact final filenames.
- Demo timing drift: `DEMO_MODE=true`, guided hotspots, skippable broadcasts, deterministic selectors.
- Optional Omni scope: start only after all core gates pass; local Phaser broadcast remains authoritative.

