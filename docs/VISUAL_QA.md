# Visual QA Checklist

Capture at least the start, alarm room, stable room, first broadcast, audit/setup, second broadcast, and final consequence at 1280 × 720.

## Composition and assets

- [ ] Room geometry, camera angle, door, reactor, switch, monitor, and antidote positions do not jump between states.
- [ ] The player bottom-center anchor and shadow stay aligned in idle/carry states.
- [ ] The scientist silhouette remains readable during the pass event.
- [ ] Taking the antidote removes only the canister; the reactor remains cyan/stable.
- [ ] Hotspot rings align with objects in `?debug=1` and do not appear normally.
- [ ] Foreground does not cover the player or interactive objects.
- [ ] Missing-texture fallback still communicates reactor, monitor, switch, antidote, and door zones.

## Meaning and readability

- [ ] Red alarm and cyan stable states are distinguishable in compressed video.
- [ ] Take number and next required action are always visible.
- [ ] First broadcast reads as accusatory even with audio muted.
- [ ] The removed switch card is the strongest reveal in Context Audit.
- [ ] CCTV and public-monitor controls visually map to room evidence, not abstract settings.
- [ ] Second broadcast clearly includes reactor stabilization.
- [ ] Locked/red distrust and open/cyan trust consequences differ at a glance.
- [ ] Headlines, reactions, timestamps, button labels, and focus indicators fit at 1280 × 720.

## Motion and access

- [ ] Crossfades, camera pans, zooms, freeze frames, and black cuts are brief and do not block Skip.
- [ ] Player movement flips horizontally and bobs only 2–3 px.
- [ ] Keyboard focus is visible on all DOM controls.
- [ ] Reduced-motion mode removes nonessential movement without breaking the sequence.
- [ ] No long glitch, shake, bloom, particles, or flashing treatment obscures content.
