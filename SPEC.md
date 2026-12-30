# Specification
- Use metres for all geometry; watts for module rating; kWp for summed nominal DC rating.
- Draw a configurable rectangular or manually editable simple polygon roof (3–64 vertices within drawing dimensions), with setback, editable panels and 90-degree centre-preserving rotation.
- Reject physical roof-edge/vertex contact and crossings, including concave notches, with a 1e-8 m distance tolerance. Enforce setback from each edge. Detect pairwise panel conflicts including configured axis-aligned spacing; panel-to-panel touching is allowed at zero spacing. Invalid placements can remain visible as red editable drafts, not accepted layouts.
- Compare uniform portrait and landscape grids over roof bounds; filter candidates using strict containment. Choose the larger feasible count, portrait on ties. Limit layouts to 500 panels and 100,000 candidate positions per orientation.
- Withhold capacity and coverage on invalid layouts. Calculate exact polygon area; do not report exact usable area for a custom roof with nonzero setback until inward-offset area is implemented. Allow saving invalid drafts for later correction.
- Store named snapshots in MySQL through Node.js. Validate payloads through Python before storage. Export JSON locally.
- Acceptance fixture: 6 x 4 m roof, .2 m setback, 1 x 1.7 m 400 W panels, zero gap: 10 portrait versus 9 landscape, 4 kWp, 24 m² roof, 20.16 m² usable area.
- Test geometry, invalid input, spacing and boundary cases. Manually verify dragging, editing, API errors, save/load/delete and browser responsiveness before marking complete.
- Boundary acceptance cases and additional geometric regressions are shared in tests/roof-boundary-cases.json.
