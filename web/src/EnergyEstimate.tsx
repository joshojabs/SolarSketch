import { useState, useRef } from "react";
import type { Design } from "./geometry";
type Result = {
  source: string;
  capacityKwp: number;
  annualKwh: number;
  monthly: { month: number; kwh: number }[];
  specificYield: number;
  manual?: boolean;
};
const names = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
type Site = {
  latitude: string;
  longitude: string;
  tilt: string;
  azimuth: string;
  loss: string;
};
export default function EnergyEstimate({
  design,
  capacity,
  disabled,
}: {
  design: Design;
  capacity: number | null;
  disabled: boolean;
}) {
  const [site, setSite] = useState<Site>({
    latitude: "",
    longitude: "",
    tilt: "30",
    azimuth: "180",
    loss: "14",
  });
  const [record, setRecord] = useState<{ key: string; result: Result } | null>(
      null,
    ),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const request = useRef(0);
  const [manualYield, setManualYield] = useState(""),
    [manualSource, setManualSource] = useState("");
  const key = JSON.stringify({ design, site, manualYield, manualSource });
  const result = record?.key === key ? record.result : null;
  const complete = Object.values(site).every(
    (v) => v.trim() !== "" && Number.isFinite(+v),
  );
  const fields: [keyof Site, string, number, number, number][] = [
    ["latitude", "Site latitude (°)", -90, 90, 0.0001],
    ["longitude", "Site longitude (°)", -180, 180, 0.0001],
    ["tilt", "Roof inclination (°)", 0, 90, 1],
    ["azimuth", "Compass bearing (°)", 0, 360, 1],
    ["loss", "System losses (%)", 0, 99, 1],
  ];
  const valid =
    complete &&
    fields.every(([id, , min, max]) => +site[id] >= min && +site[id] <= max);
  async function calculate(manual = false) {
    const id = ++request.current;
    setBusy(true);
    setRecord(null);
    setStatus(
      manual
        ? "Calculating from supplied site-specific yield…"
        : "Requesting location-specific PVGIS data…",
    );
    try {
      const response = await fetch("/api/energy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          design,
          site: Object.fromEntries(
            Object.entries(site).map(([k, v]) => [k, Number(v)]),
          ),
          ...(manual
            ? { manual: { yield: Number(manualYield), source: manualSource } }
            : {}),
        }),
        signal: AbortSignal.timeout(35000),
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || "Energy estimate unavailable");
      if (request.current === id) {
        setRecord({ key, result: data });
        setStatus(
          manual
            ? "Manual yield estimate calculated."
            : "PVGIS estimate received.",
        );
      }
    } catch (e) {
      if (request.current === id)
        setStatus(
          e instanceof Error ? e.message : "Energy estimate unavailable",
        );
    } finally {
      if (request.current === id) setBusy(false);
    }
  }
  return (
    <div className="energy-tool feature-block">
      <h2>Preliminary energy estimate</h2>
      <p className="muted">
        One fixed roof plane; based on the current valid panel layout. Enter the
        site coordinates and roof inclination. Bearing: north 0°, east 90°,
        south 180°, west 270°.
      </p>
      <div className="energy-fields">
        {fields.map(([id, label, min, max, step]) => (
          <label key={id}>
            {label}
            <input
              type="number"
              min={min}
              max={max}
              step={step}
              value={site[id]}
              onChange={(e) => {
                setSite((s) => ({ ...s, [id]: e.target.value }));
                setStatus("");
              }}
            />
          </label>
        ))}
      </div>
      <button
        disabled={
          busy || disabled || !valid || capacity === null || capacity <= 0
        }
        className="primary"
        onClick={() => void calculate()}
      >
        Estimate electricity generation
      </button>
      <details className="feature-block">
        <summary>Use independently sourced annual yield (offline)</summary>
        <p className="muted">
          If PVGIS is unavailable, enter a verified annual specific yield for
          this exact site, inclination, bearing and loss assumptions. Losses are
          already included in the supplied yield; no monthly values are
          invented.
        </p>
        <div className="energy-fields">
          <label>
            Annual specific yield (kWh/kWp/year)
            <input
              type="number"
              min={0}
              max={8760}
              step=".1"
              value={manualYield}
              onChange={(e) => setManualYield(e.target.value)}
            />
          </label>
          <label>
            Yield data source
            <input
              value={manualSource}
              maxLength={160}
              onChange={(e) => setManualSource(e.target.value)}
              placeholder="Source or site assessment"
            />
          </label>
        </div>
        <button
          disabled={
            busy ||
            disabled ||
            !valid ||
            capacity === null ||
            capacity <= 0 ||
            manualYield.trim() === "" ||
            !Number.isFinite(+manualYield) ||
            +manualYield < 0 ||
            +manualYield > 8760 ||
            !manualSource.trim()
          }
          onClick={() => void calculate(true)}
        >
          Calculate from supplied yield
        </button>
      </details>
      <p className="muted">
        Coordinates, installed capacity and settings are sent to the European
        Commission PVGIS service only when you click Estimate. Site settings and
        results are session-only.
      </p>
      {capacity === null || capacity === 0 ? (
        <p className="muted">A non-empty valid layout is required.</p>
      ) : null}
      {status && (
        <p className="muted" role="status" aria-label="Energy estimate status">
          {status}
        </p>
      )}
      {record && !result && (
        <p className="muted">
          Layout or site settings changed; request a new estimate.
        </p>
      )}
      {result && (
        <div className="energy-results">
          <div className="energy-summary">
            <div>
              <small>Annual generation</small>
              <strong>
                {result.annualKwh.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}{" "}
                kWh
              </strong>
            </div>
            <div>
              <small>Installed DC capacity</small>
              <strong>{result.capacityKwp.toFixed(2)} kWp</strong>
            </div>
            <div>
              <small>Specific yield</small>
              <strong>{Math.round(result.specificYield)} kWh/kWp/year</strong>
            </div>
          </div>
          <div
            className="monthly-estimates"
            aria-label="Monthly estimated generation"
          >
            {result.monthly.map((m) => (
              <div key={m.month} className="energy-month">
                <span>{names[m.month - 1]}</span>
                <div className="month-track">
                  <div
                    style={{
                      width:
                        (100 * m.kwh) /
                          Math.max(1, ...result.monthly.map((x) => x.kwh)) +
                        "%",
                    }}
                  />
                </div>
                <span>{Math.round(m.kwh)} kWh</span>
              </div>
            ))}
          </div>
          <p className="muted">
            {result.manual ? (
              <>
                Source: {result.source}. Annual estimate = installed kWp ×
                supplied net specific yield. Source assumptions have not been
                independently verified.
              </>
            ) : (
              <>
                Source:{" "}
                <a
                  href="https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-5/pvgis-5-tools/grid-connected-pv_en"
                  target="_blank"
                  rel="noreferrer"
                >
                  {result.source}
                </a>
                . Long-term average, crystalline silicon, building-mounted,
                terrain horizon enabled.
              </>
            )}{" "}
            Local shadows, electrical constraints, batteries and structural
            suitability are not modelled.
          </p>
        </div>
      )}
    </div>
  );
}
