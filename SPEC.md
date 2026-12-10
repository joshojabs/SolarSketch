# Specification
- Use metres for all geometry; watts for module rating; kWp for summed nominal DC rating.
- Draw a configurable rectangular roof with setback, editable panels and 90-degree centre-preserving rotation.
- Detect boundary violations and pairwise panel conflicts, including configured axis-aligned spacing. Touching edges are allowed at zero spacing.
- Compare uniform portrait and landscape grids; choose the larger count, portrait on ties. Limit layouts to 500 panels.
- Withhold capacity and coverage on invalid layouts. Allow saving invalid drafts for later correction.
- Store named snapshots in MySQL through Node.js. Validate payloads through Python before storage. Export JSON locally.
- Acceptance fixture: 6 x 4 m roof, .2 m setback, 1 x 1.7 m 400 W panels, zero gap: 10 portrait versus 9 landscape, 4 kWp, 24 m² roof, 20.16 m² usable area.
- Test geometry, invalid input, spacing and boundary cases. Manually verify dragging, editing, API errors, save/load/delete and browser responsiveness before marking complete.
