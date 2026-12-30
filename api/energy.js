// JRC PVGIS 5.3 grid-connected, fixed-plane estimate:
// https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-5/api-non-interactive-service_en
const endpoint = "https://re.jrc.ec.europa.eu/api/v5_3/PVcalc";
const error = (message, status = 400) =>
  Object.assign(new Error(message), { status });
function range(n, min, max) {
  return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
}
export function energyRequest(capacity, site) {
  if (!range(capacity, 0.001, 1000))
    throw error("A non-empty valid layout is required");
  if (
    !site ||
    !range(site.latitude, -90, 90) ||
    !range(site.longitude, -180, 180) ||
    !range(site.tilt, 0, 90) ||
    !range(site.azimuth, 0, 360) ||
    !range(site.loss, 0, 99)
  )
    throw error("Invalid site coordinates, tilt, bearing or system losses");
  // Compass bearing: 0=N, 90=E, 180=S, 270=W. PVGIS: 0=S, -90=E, 90=W.
  const aspect = (site.azimuth % 360) - 180;
  const params = new URLSearchParams({
    lat: String(site.latitude),
    lon: String(site.longitude),
    peakpower: String(capacity),
    angle: String(site.tilt),
    aspect: String(aspect),
    loss: String(site.loss),
    pvtechchoice: "crystSi",
    mountingplace: "building",
    usehorizon: "1",
    outputformat: "json",
  });
  return endpoint + "?" + params.toString();
}
export function parseEnergy(data, capacity) {
  const annual = data?.outputs?.totals?.fixed?.E_y;
  const entries = data?.outputs?.monthly?.fixed;
  if (
    !range(annual, 0, 1e9) ||
    !Array.isArray(entries) ||
    entries.length !== 12
  )
    throw error("Unexpected PVGIS response; no estimate available", 502);
  const months = entries
    .map((m) => {
      if (
        !Number.isInteger(m.month) ||
        !range(m.month, 1, 12) ||
        !range(m.E_m, 0, 1e9)
      )
        throw error("Invalid PVGIS monthly result", 502);
      return { month: m.month, kwh: m.E_m };
    })
    .sort((a, b) => a.month - b.month);
  if (months.some((m, i) => m.month !== i + 1))
    throw error("Missing PVGIS month", 502);
  // The API supplies rounded monthly/yearly values; don't fabricate missing values.
  return {
    source: "European Commission JRC PVGIS 5.3",
    capacityKwp: capacity,
    annualKwh: annual,
    monthly: months,
    specificYield: annual / capacity,
  };
}
export async function estimateEnergy(design, site, validate, fetcher = fetch) {
  const summary = await validate(design);
  if (summary.invalid?.length || !range(summary.capacity, 0.001, 1000))
    throw error(
      "Correct invalid placements and add at least one panel before estimating energy",
      422,
    );
  const url = energyRequest(summary.capacity, site);
  let response;
  try {
    response = await fetcher(url, {
      signal: AbortSignal.timeout(20000),
      headers: { Accept: "application/json" },
    });
  } catch {
    throw error("PVGIS is unavailable or timed out. Please retry later.", 502);
  }
  if (!response.ok)
    throw error(
      response.status === 400
        ? "PVGIS could not estimate this location; check supported coordinates."
        : "PVGIS service unavailable; please retry later.",
      response.status === 400 ? 422 : 502,
    );
  let json;
  try {
    json = await response.json();
  } catch {
    throw error("PVGIS returned an unreadable response", 502);
  }
  return parseEnergy(json, summary.capacity);
}

/**
 * Offline alternative for an independently sourced site-specific annual yield.
 * Require the same roof-plane orientation/loss assumptions. Do not invent
 * monthly generation or apply losses again (yield is already net).
 */
export async function estimateManualYield(design, site, manual, validate) {
  const summary = await validate(design);
  if (summary.invalid?.length || !range(summary.capacity, 0.001, 1000))
    throw error(
      "Correct invalid placements and add at least one panel before estimating energy",
      422,
    );
  energyRequest(summary.capacity, site); // Validate the same location/plane parameters; no HTTP call.
  if (
    !manual ||
    !range(manual.yield, 0, 8760) ||
    typeof manual.source !== "string" ||
    !manual.source.trim() ||
    manual.source.length > 160
  )
    throw error(
      "Enter a non-negative annual specific yield (kWh/kWp/year) and its source",
    );
  const capacity = summary.capacity;
  return {
    source: "User-provided site-specific yield: " + manual.source.trim(),
    capacityKwp: capacity,
    annualKwh: capacity * manual.yield,
    specificYield: manual.yield,
    monthly: [],
    manual: true,
  };
}
