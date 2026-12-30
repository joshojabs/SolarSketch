
# SolarSketch

An open-source rooftop solar panel planning application that helps users visualise panel arrangements, assess available roof space and estimate installation capacity and preliminary electricity generation.

## Background

The idea behind SolarSketch came from my family's experience in Nigeria. Due to the unreliable electricity supply, my parents decided to invest in solar energy for our home.

Although the initial installation quotation seemed reasonable, the additional cost of surveying the roof and assessing the available space was unexpectedly high.

My brother, an engineering student, was able to carry out the preliminary assessment himself. At the time, I felt unable to contribute, which made me think about how I could use my software engineering skills to address a similar problem.

I did not develop the application at the time, but that experience eventually inspired SolarSketch. My aim is to create a freely accessible tool that could help people facing similar challenges.

## Features

- Interactive rooftop design and panel placement
- Configurable rectangular roofs and manually drawn or edited polygon roofs, including concave shapes
- Browser-local roof photo detection: seed-based colour segmentation, boundary tracing, measured image-width calibration and editable image overlay
- User-defined polygon obstruction areas with independent clearances
- Configurable solar panel dimensions
- Panel movement and rotation
- Overlap detection and strict physical roof edge/vertex containment with setback checks
- Automatic feasible portrait and landscape grid layouts (not a global packing optimiser)
- Solar capacity and roof coverage calculations (exact usable inset area is withheld for custom setbacks or obstruction areas)
- Preliminary location-specific annual and monthly generation estimates via European Commission JRC PVGIS 5.3; optional source-labelled offline annual specific-yield calculation
- Database-backed design storage
- JSON export

## Technology Stack

- Frontend: React, TypeScript and SVG
- Backend: Node.js and Express
- Calculation engine: Python and FastAPI
- Database: MySQL
- Testing: Vitest and pytest
- Development tools: Docker and GitHub Actions

## Project Structure

- `web/` — Frontend and graphical editor
- `api/` — Backend API and design management
- `engine/` — Geometry and layout calculations
- `db/` — Database schema
- `legacy/` — Original JavaScript prototype

## Development

SolarSketch started as a simple JavaScript and HTML5 Canvas prototype before evolving into a full-stack application.

The project follows a specification-driven, AI-assisted development approach, with an emphasis on readable code, mathematical correctness, testing and maintainability.

## Image, obstruction and energy workflows
1. Open **Detect roof from image**, upload a cropped PNG/JPEG/WebP, click a representative roof pixel and adjust colour tolerance. Enter the measured full width of the rectified image (metres). Apply the validated suggestion; correct roof vertices against the image in **Edit roof outline**. Uploaded image pixels stay in the browser and are not included in exported/saved designs. Contrast, shadows, similar surrounding surfaces and perspective can make detection inaccurate; use manual drawing if necessary. Aerial plan-view images of sloped roofs need appropriate roof-plane rectification or measured dimensions.
2. Open **Obstruction areas** and draw a polygon on the canvas. Name it, set a clearance, and apply. Edit or remove it later. Regions can touch or straddle the roof boundary (within the drawing dimensions) if they can affect the roof. Both manual validation and automatic arrangement reject panel contact, crossings, enclosure and insufficient clearance. Existing invalid drafts remain editable and cannot produce a valid capacity/energy result. Obstructions are stored/exported as optional JSON geometry; existing snapshots remain compatible.
3. Make a valid non-empty layout. In **Preliminary energy estimate**, enter site latitude/longitude, roof inclination, compass bearing and system losses. A request to the backend validates the design in FastAPI, then sends these site values and the validated installed kWp to the [PVGIS 5.3 PVcalc service](https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-5/api-non-interactive-service_en). The result contains annual/monthly generation, specific yield and capacity. The model is fixed-plane, crystalline silicon, building-mounted, and uses terrain horizon. If PVGIS is unavailable, enter a net site-specific annual yield (kWh/kWp/year) from a known source with the same orientation, tilt and loss assumptions. Annual estimate = validated kWp × net yield; no monthly values are fabricated. Site/estimate data is session-only, and changed settings invalidate the displayed result.
4. This is a preliminary estimate, not an assessment of structural suitability, installation clearances, local shading or electrical system design. No solar images or addresses are fetched automatically; users provide the image, measurement and site coordinates.

## Boundary and feature tests

Run the shared frontend boundary tests from the repository root with Node 22.18+: `node --test tests/roof-boundaries.test.mjs tests/solar-features.test.mjs`. In `web/`, run `npm ci && npm test && npm run build`. In `engine/`, install `requirements.txt` and run `python -m pytest -q`.

Optional live browser smoke test (from the repository root, with ports 8000, 3001 and 5173 free): install dependencies in `web/` and `api/` (`npm ci` and `npm install`, respectively), install the engine requirements and `playwright`, run `python -m playwright install chromium`, then run `python tests/browser_boundary_smoke.py`. Alternatively set `CHROMIUM_PATH` to an installed Chromium executable. This tests the editor, live validation and JSON export without a MySQL database; database CRUD is not exercised. For the image, obstruction and energy workflow, install Pillow too and run `python tests/browser_features_smoke.py`. Its image is synthetic and its PVGIS response is explicitly mocked only at the external network boundary; no mocked data is served by the production API. Run both suites sequentially.

## Project Status

In active development. Further testing, code review and improvements are ongoing.

SolarSketch is intended for preliminary planning and does not replace professional roof surveys, structural assessments or qualified solar installation advice.

## Author

Joshua Ojabo
