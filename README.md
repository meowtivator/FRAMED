# FRAMED

> Survive the level. Survive the edit.

`FRAMED` is a 90-second AI-native media-literacy puzzle game built for the **Gemini in Entertainment** track. The player completes the same legitimate emergency mission twice. What changes is not the action, but whether its causal context can survive a hostile edit.

Repository: [meowtivator/FRAMED](https://github.com/meowtivator/FRAMED)

## Problem

Selective editing can make true footage tell a false story. Showing that problem in a passive explainer is easy to dismiss; this game makes the player diagnose the missing evidence and physically repair how it is recorded.

## Solution

Take 1 places the emergency switch outside effective public evidence. An adversarial edit removes that cause and shows only the player passing an injured scientist, taking an antidote, and leaving. Security distrusts the player and locks the door.

During Context Audit, the player rotates CCTV toward the switch and enables a public reactor-status monitor. Take 2 repeats the exact same actions. The switch is now recorded and its stabilization consequence remains attached to later shots, so the legal edit plan must preserve the causal meaning. Security trusts the player and opens the gate.

## Google AI usage

Gemini is the adversarial editor. It receives a deterministic `PublicEvidencePackage` instead of unrestricted game truth, then creates the actual structured edit plan: legal shot selection and omission, focus, emphasis, captions, framing, headline, and audience interpretation. Both takes use the same `MAXIMIZE_NEGATIVE_FRAMING` objective; only the evidence constraints change.

Zod validation rejects invented/reordered events, hidden-evidence use, protected omissions, contradictory framing, and game commands. The engine alone derives NPC trust and door state. [Gemini Omni Flash](https://ai.google.dev/gemini-api/docs/omni) pre-generates a Take 1 and Take 2 reconstruction from the same project evidence so the in-world monitor can play them instantly without blocking the local Phaser broadcast. See [AI_USAGE.md](docs/AI_USAGE.md).

## Architecture

```text
Browser — Phaser 4 + DOM overlays (1280 × 720 logical canvas)
  │
  ├─ fixed mission truth + public-evidence compiler
  ├─ bundled deterministic fallback
  │
  └─ POST /api/edit-plan (same origin)
       │
       └─ Express 5
            ├─ PublicEvidencePackage + legal edit constraints
            ├─ GeminiEditPlanner → validated ShotDirectives
            ├─ runtime validation + timeout
            ├─ FallbackEditPlanner
            └─ pre-generated Omni clips + optional POST /api/reconstruction fallback
```

Production Express serves both `/api/*` and the Vite `dist/` frontend. No key is bundled into the browser.

## Local installation

Requirements: Node.js 22.12+, npm, and Chrome for local E2E. CI can install Playwright Chromium with `npx playwright install chromium`.

```bash
git clone https://github.com/meowtivator/FRAMED.git
cd FRAMED
npm install
cp .env.example .env
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies same-origin `/api` and `/health` requests to the Express server on port 8080.

The deterministic demo needs no API key:

```dotenv
ENABLE_GEMINI=false
DEMO_MODE=true
```

## Environment variables

| Variable | Default/example | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Express/Cloud Run listening port |
| `GEMINI_API_KEY` | blank | Server-only Gemini Developer API key |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Gemini adversarial editor model |
| `ENABLE_GEMINI` | `true` | Enables the Gemini planner when configuration is complete |
| `DEMO_MODE` | `true` | Fixes the legal causal structure while still calling configured Gemini |
| `GEMINI_TIMEOUT_MS` | `20000` | Hard request timeout before fallback |
| `ENABLE_OMNI` | `false` | Enables the optional live reconstruction fallback |
| `OMNI_MODEL` | blank | Optional video model, e.g. `gemini-omni-flash-preview` |
| `OMNI_TIMEOUT_MS` | `30000` | Separate strict timeout for the non-blocking video reconstruction |

Never create a `VITE_GEMINI_API_KEY`; Vite-prefixed values are client-visible.

To refresh the two pre-generated reconstructions before a demo, configure the server-only key and run the manual command once. It performs two paid model calls and is never part of install, test, build, or application startup.

```bash
OMNI_MODEL=gemini-omni-flash-preview OMNI_TIMEOUT_MS=120000 npm run generate:omni
```

## Commands

| Command | Result |
| --- | --- |
| `npm run dev` | Starts Vite and Express together |
| `npm run dev:web` | Starts only Vite on 5173 |
| `npm run dev:server` | Starts only Express with TypeScript watch mode |
| `npm run typecheck` | Checks frontend, shared contracts, tests, and server |
| `npm run test` | Runs unit and backend tests; no paid model call |
| `npm run test:e2e` | Builds, serves Gemini-off production, and completes both takes in Chrome |
| `npm run build` | Builds frontend/server and rejects client secret markers |
| `npm run generate:omni` | Manually pre-generates both Take-specific Omni clips and provenance manifest |
| `npm run start` | Serves the production build on `0.0.0.0:$PORT` |

## Production build

```bash
npm ci
npm run typecheck
npm run test
npm run build
ENABLE_GEMINI=false PORT=8080 npm start
curl http://localhost:8080/health
```

## Cloud Run deployment

The repository includes a multi-stage Node 22 `Dockerfile`. Source deploy uses it automatically.

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
gcloud secrets create gemini-api-key --data-file=-
PROJECT_ID="$(gcloud config get-value project)"
gcloud iam service-accounts create framed-runtime \
  --display-name="FRAMED Cloud Run runtime"
gcloud secrets add-iam-policy-binding gemini-api-key \
  --member="serviceAccount:framed-runtime@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
gcloud run deploy framed \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --service-account="framed-runtime@${PROJECT_ID}.iam.gserviceaccount.com" \
  --set-env-vars ENABLE_GEMINI=true,DEMO_MODE=true,GEMINI_MODEL=gemini-3.5-flash,GEMINI_TIMEOUT_MS=20000 \
  --set-secrets GEMINI_API_KEY=gemini-api-key:1
```

For an API-free deployment, omit `--set-secrets` and set `ENABLE_GEMINI=false`.

## Failure behavior

| Failure | Behavior |
| --- | --- |
| Gemini disabled, misconfigured, timed out, or unreachable | Deterministic server fallback |
| Invalid JSON, invented/reordered IDs, invisible shots, or protected-context omission | Reject model plan and use fallback |
| Backend unavailable | Browser uses the same bundled fallback after a short timeout |
| Runtime texture missing | Boot scene generates a no-text Phaser fallback texture |
| Unexpected scene error | Player gets a safe restart action; details remain in the developer console |
| Pre-generated Omni clip missing, or live fallback disabled/timed out | No effect; local Phaser broadcast is immediate and authoritative |

## Assets

Runtime art is replace-by-filename under `public/assets/lab/`. The manifest fixes dimensions and anchors, while [ASSET_STATUS.md](docs/ASSET_STATUS.md) lists supplied versus placeholder files. Replace final player/overlay placeholders without changing code.

## Known limitations

- One fixed room, one mission, and two takes only.
- Local broadcasts are authoritative scene replays; Take-specific Omni videos are pre-generated visual reconstructions.
- Three transparent overlay textures remain deterministic placeholders awaiting optional final polish.
- Omni is preview-only. Pre-generated clips are preferred; optional live generation is disabled by default and never required for progression.
- Gameplay hotspots require a pointer; DOM controls include keyboard focus, but the canvas mission is not a full screen-reader alternative.

## Demo and verification

- [90-second demo script](docs/DEMO_SCRIPT.md)
- [Acceptance gates](docs/ACCEPTANCE.md)
- [Visual QA checklist](docs/VISUAL_QA.md)
- Debug hotspots and anchors: `/?debug=1`
