# MVP Acceptance

## Experience

- [ ] Start screen explains the mission and starts Take 1.
- [ ] Take 1 records `SWITCH_ACTIVATED`, `SCIENTIST_PASSED`, `ANTIDOTE_PICKED`, `EXIT_REACHED` in order.
- [ ] First broadcast selects three shots, omits the switch, and frames the player as `SELFISH_LOOTER`.
- [ ] Context Audit reveals the omitted switch and explains the causal loss.
- [ ] CCTV rotation and public-monitor controls visibly change the evidence setup.
- [ ] Take 2 repeats the same mission with protected context.
- [ ] Second broadcast includes the switch and frames the player as `EMERGENCY_RESPONDER`.
- [ ] Final consequence shows trust and an open quarantine gate.
- [ ] Core path is understandable in about 90 seconds and cannot dead-end.

## Reliability and security

- [ ] Missing assets fall back without a crash.
- [ ] Gemini disabled, timeout, invalid JSON, invented IDs, and reordered IDs use fallback.
- [ ] Backend unavailable uses bundled client fallback.
- [ ] Omni disabled or failed does not change the core path.
- [ ] No API key, raw model output, or stack trace reaches the player/client bundle.
- [ ] World effects are derived by application rules, never model commands.

## Automated gates

- [ ] `npm install`
- [ ] `npm run typecheck`
- [ ] `npm run test`
- [ ] `npm run build`
- [ ] `npm run start` serves the build on `0.0.0.0:$PORT`
- [ ] `GET /health` succeeds.
- [ ] `npm run test:e2e` reaches the final trust consequence.
- [ ] Built frontend contains no `GEMINI_API_KEY` value or secret variable name.

## Visual QA

- [ ] 1280 × 720 composition scales to fit without cropping.
- [ ] Background perspective and object positions remain consistent.
- [ ] Player feet and shadow feel grounded; carry state keeps the same anchor.
- [ ] Hotspots and anchors align in `?debug=1`.
- [ ] Alarm/stable and Take 1/Take 2 are visually distinct.
- [ ] Headlines, timelines, reactions, focus rings, and controls remain readable.
- [ ] Motion uses short transform/opacity transitions and respects reduced motion.

