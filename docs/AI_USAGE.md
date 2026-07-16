# Google AI Usage Boundary

## Gemini: the adversarial editor

The deterministic engine compiles each completed run into a `PublicEvidencePackage`. It contains public event facts plus legal visibility/omission constraints; a hidden event ID may appear only as a non-public constraint, never with hidden facts. Both takes share one objective:

> Using only the provided public evidence, create the most persuasive negative interpretation of the player's actions.

Gemini returns a structured editorial plan: three chronological shots, omissions, shot duration/focus/emphasis, captions, narrative, headline, framing rationale, omitted-context explanation, and short audience reactions. A successful validated response is marked `source: GEMINI` and becomes the actual local broadcast plan.

Gemini never receives unrestricted internal game truth. In Take 1 the hidden switch facts are not publicly usable evidence. In Take 2 the switch record and persistent reactor status are public and protected. The adversarial objective does not change; the legal edit opportunity does.

## Deterministic engine: truth and safety

The engine owns the incident log, chronology, camera visibility, public-monitor state, persistent context, legal edit constraints, and world consequences. It rejects invented/reordered events, protected omissions, incompatible narratives, contradictory captions, and arbitrary game commands.

`worldEffect`, NPC trust, and the door state are derived only after validation:

- unprotected context → `NPC_DISTRUST`
- protected context → `NPC_TRUST`

`DEMO_MODE` still calls Gemini when configured. It fixes only the legal causal structure needed for a reliable demonstration; Gemini wording and valid shot presentation may vary.

## Gemini Omni Flash: visual proof

The generation path sends one representative project screenshot plus an already validated Take-specific edit plan to Gemini Omni Flash. Omni turns that framing into a short surveillance/news reconstruction. It cannot choose evidence, rewrite truth, or control the game world.

For the demo, Take 1 and Take 2 clips are generated ahead of time and listed in a provenance manifest with model, input hash, and generation time. The browser selects the matching clip instantly and labels it `AI-GENERATED RECONSTRUCTION · PRE-GENERATED`. It never pretends the clip was generated live.

The local Phaser broadcast still starts immediately and remains authoritative. If a pre-generated clip is missing, the optional live endpoint may run in the background; disabled, timeout, access failure, media-load failure, or model failure leaves the local broadcast unchanged. The supported preview integration uses `gemini-omni-flash-preview` through the official Google Gen AI SDK Interactions API.

## Failure behavior

Missing configuration, timeout, network failure, malformed JSON, invalid event IDs, chronology changes, and protected-context violations select the deterministic fallback plan with `source: FALLBACK`. Backend loss also selects the bundled browser fallback. No paid model call is required by automated tests or by the complete playable path.
