# SolarSketch

A prototype for preliminary rooftop solar panel layout planning.

## Background
The idea came from my family's experience in Nigeria. After deciding to invest in solar power because of unreliable electricity, my parents received an unexpectedly high quote for the preliminary roof survey and space assessment. My brother, an engineering student, could perform a preliminary assessment himself, while I felt unable to contribute. I began thinking about how software could make that initial planning more accessible. The application was developed later; it was not used for that installation. The aim is to share a useful tool openly with others facing similar barriers.

## Architecture
React/TypeScript with native SVG renders the editor and performs immediate geometry checks. The Node.js/Express API forwards calculations to the Python/FastAPI service and stores design snapshots in MySQL using parameterised queries. Python compares two grid orientations and validates boundaries, spacing and input ranges. The original vanilla JavaScript prototype is preserved under `legacy/SolarSketch/`.

## Run locally (Windows PowerShell)
Prerequisites: Node.js 22+, Python 3.11+, Docker Desktop with Compose (or a locally configured MySQL 8 database). Run commands from the extracted project root unless indicated.

1. Copy `.env.example` to `.env`, replace both passwords with your own local values, then run `docker compose up -d db`. Wait for MySQL to initialise. If using existing MySQL, create the solarsketch database and a restricted user, then apply `db/schema.sql`.
2. Terminal A:
   ```powershell
   cd engine
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```
3. Terminal B (from root):
   ```powershell
   cd api
   npm install
   node --env-file=../.env server.js
   ```
4. Terminal C (from root):
   ```powershell
   cd web
   npm install
   npm run dev
   ```
   Open http://localhost:5173. The Vite proxy forwards /api requests. Check http://localhost:3001/api/health to verify database and Python connectivity.

## Tests
From engine: `python -m pytest -q` (use the virtual environment interpreter if needed). From web: `npm test` and `npm run build`. From api: `node --check server.js`. CI is configured but has not been run remotely. Python unit tests passed locally during source preparation; browser, npm dependency installation and MySQL integration require verification on your machine.

## Scope and limitations
Rectangular roofs, rectangular panels, 90-degree rotation, configurable setbacks and spacing, drag/edit, automatic layout, server validation, JSON export and database-backed save/list/load/delete. Invalid layouts are highlighted and capacity/coverage withheld; draft designs may still be saved. The layout algorithm compares two uniform orientations; it is not a global packing optimiser. No polygon roofs, obstacle modelling, 3D, JSON import, user authentication or production hosting yet. This is a local single-user demonstration, not a public multi-user service. Do not expose the API publicly without access control and deployment hardening. No structural, electrical, shading or professional installation advice is provided. Capacity is nominal DC rating, not generation or savings. Choose a licence before claiming the repository is open-source.
