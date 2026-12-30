import { useState, useRef, useMemo } from "react";
import type { PointerEvent } from "react";
import {
  initial,
  inspect,
  rotate,
  type Design,
  type Panel,
  type Roof,
} from "./geometry";
import { roofPolygon, MAX_VERTICES, type Point } from "./polygon";
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch("/api" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw Error(j.error || `Request failed (${r.status})`);
  }
  return r.status === 204 ? null : r.json();
}
function Field({
  label,
  value,
  min,
  max,
  step = 0.1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        key={value}
        type="number"
        defaultValue={value}
        min={min}
        max={max}
        step={step}
        onBlur={(e) => {
          const n = e.target.valueAsNumber;
          const v = Number.isFinite(n)
            ? Math.min(max, Math.max(min, n))
            : value;
          e.target.value = String(v);
          onChange(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
export default function App() {
  const [d, setD] = useState<Design>(initial),
    [selected, setSelected] = useState<string | null>(null),
    [snap, setSnap] = useState(true),
    [status, setStatus] = useState("Ready"),
    [busy, setBusy] = useState(false),
    [name, setName] = useState("My roof"),
    [saved, setSaved] = useState<{ id: string; name: string }[]>([]);
  const svg = useRef<SVGSVGElement>(null),
    drag = useRef<{
      id: string;
      dx: number;
      dy: number;
      pointer: number;
    } | null>(null); // The draft outline is separate from the saved roof until it validates.
  const [outline, setOutline] = useState<Point[] | null>(null);
  const summary = useMemo(() => inspect(d), [d]);
  const { roof: r, spec: s, panels } = d;
  const roofPoints = roofPolygon(r);
  const pointString = (points: Point[]) =>
    points.map((p) => `${p.x},${p.y}`).join(" ");
  function resizeRoof(width: number, height: number) {
    // Scale existing custom vertices with the drawing dimensions, preserving
    // relative shape. Rectangular legacy roofs remain rectangular.
    const roof: Roof = { ...r, width, height };
    if (r.vertices)
      roof.vertices = r.vertices.map((p) => ({
        x: (p.x / r.width) * width,
        y: (p.y / r.height) * height,
      }));
    // A very small feature could become degenerate after resizing. Do not
    // commit a geometry state that would make the editor invalid.
    try {
      roofPolygon(roof);
      patch({ roof });
      setOutline(null);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Invalid resized roof");
    }
  }
  function applyOutline() {
    if (!outline) return;
    try {
      const roof: Roof = { ...r, vertices: outline };
      roofPolygon(roof); // Reject degenerate or self-intersecting shapes.
      patch({ roof });
      setOutline(null);
      setStatus("Custom roof outline applied");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Invalid roof outline");
    }
  }
  function drawPoint(e: PointerEvent<SVGSVGElement>) {
    setSelected(null);
    if (outline === null || e.button !== 0 || !e.isPrimary) return;
    const q = point(e);
    if (q.x < 0 || q.y < 0 || q.x > r.width || q.y > r.height) {
      setStatus("Choose a point inside the drawing dimensions");
      return;
    }
    if (outline.length >= MAX_VERTICES) {
      setStatus("Maximum 64 roof vertices");
      return;
    }
    // SVG coordinates are in metres. Snap only when the existing snap option is on.
    const round = (n: number, limit: number) =>
      Math.min(limit, Math.max(0, snap ? Math.round(n * 10) / 10 : n));
    setOutline((old) =>
      old === null
        ? null
        : [...old, { x: round(q.x, r.width), y: round(q.y, r.height) }],
    );
  }

  function patch(p: Partial<Design>) {
    setD((old) => ({ ...old, ...p }));
  }
  function update(id: string, fn: (p: Panel) => Panel) {
    setD((old) => ({
      ...old,
      panels: old.panels.map((p) => (p.id === id ? fn(p) : p)),
    }));
  }
  function point(e: PointerEvent) {
    const el = svg.current!,
      p = el.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(el.getScreenCTM()!.inverse());
  }
  function start(e: PointerEvent, p: Panel) {
    if (outline !== null || e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    const q = point(e);
    setSelected(p.id);
    drag.current = {
      id: p.id,
      dx: q.x - p.x,
      dy: q.y - p.y,
      pointer: e.pointerId,
    };
    svg.current!.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    const a = drag.current;
    if (!a || a.pointer !== e.pointerId) return;
    const q = point(e);
    const round = (n: number) => (snap ? Math.round(n * 10) / 10 : n);
    update(a.id, (p) => ({ ...p, x: round(q.x - a.dx), y: round(q.y - a.dy) }));
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  }
  function add() {
    if (panels.length >= 500) return setStatus("Panel limit reached");
    const p: Panel = {
      ...s,
      id: crypto.randomUUID(),
      x: Math.max(r.setback, 0.001),
      y: Math.max(r.setback, 0.001),
      rotation: 0,
    };
    patch({ panels: [...panels, p] });
    setSelected(p.id);
  }
  return (
    <div className="app">
      <header>
        <div>
          <small>RENEWABLE ENERGY / DESIGN LAB</small>
          <h1>
            Solar<span>Sketch</span>
          </h1>
          <p>Plan rooftop photovoltaic layouts.</p>
        </div>
        <div className="actions">
          <button
            disabled={busy || outline !== null}
            onClick={() =>
              run(async () => {
                const x = await api("/validate", "POST", d);
                setStatus(
                  x.invalid.length
                    ? `${x.invalid.length} invalid panels (server)`
                    : "Server validation passed",
                );
              })
            }
          >
            Validate design
          </button>
          <button
            onClick={() => {
              const u = URL.createObjectURL(
                new Blob([JSON.stringify(d, null, 2)], {
                  type: "application/json",
                }),
              );
              const a = document.createElement("a");
              a.href = u;
              a.download = "solarsketch.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(u), 1000);
            }}
          >
            Export JSON
          </button>
        </div>
      </header>
      <main>
        <aside>
          <h2>01 / Roof</h2>
          <Field
            label="Width (m)"
            value={r.width}
            min={1}
            max={100}
            onChange={(width) => resizeRoof(width, r.height)}
          />
          <Field
            label="Height (m)"
            value={r.height}
            min={1}
            max={100}
            onChange={(height) => resizeRoof(r.width, height)}
          />
          <Field
            label="Setback (m)"
            value={r.setback}
            min={0}
            max={10}
            onChange={(setback) => patch({ roof: { ...r, setback } })}
          />
          <div className="roof-tools">
            <p className="muted">
              {r.vertices ? "Custom polygon roof" : "Rectangular roof"}
            </p>
            {outline === null ? (
              <>
                <button
                  disabled={busy}
                  onClick={() => {
                    setOutline([]);
                    setSelected(null);
                    setStatus("Click the canvas to add roof vertices in order");
                  }}
                >
                  Draw custom roof
                </button>
                {r.vertices && (
                  <>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setOutline(r.vertices!.map((p) => ({ ...p })));
                        setSelected(null);
                        setStatus(
                          "Edit vertex coordinates, add or remove vertices, then apply",
                        );
                      }}
                    >
                      Edit roof outline
                    </button>
                    <button
                      onClick={() => {
                        const { vertices, ...rectangle } = r;
                        patch({ roof: rectangle });
                        setStatus("Rectangular roof restored");
                      }}
                    >
                      Use rectangular roof
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <p className="muted">
                  Click the canvas in boundary order, or edit the coordinates.
                  The outline is applied only when it is valid.
                </p>
                <div className="vertex-list">
                  {outline.map((p, i) => (
                    <div className="vertex-row" key={i}>
                      <span>Vertex {i + 1}</span>
                      <Field
                        label={`X (m)`}
                        value={p.x}
                        min={0}
                        max={r.width}
                        step={0.01}
                        onChange={(x) =>
                          setOutline(
                            (old) =>
                              old?.map((v, j) => (j === i ? { ...v, x } : v)) ??
                              null,
                          )
                        }
                      />
                      <Field
                        label={`Y (m)`}
                        value={p.y}
                        min={0}
                        max={r.height}
                        step={0.01}
                        onChange={(y) =>
                          setOutline(
                            (old) =>
                              old?.map((v, j) => (j === i ? { ...v, y } : v)) ??
                              null,
                          )
                        }
                      />
                      <button
                        aria-label={`Remove roof vertex ${i + 1}`}
                        onClick={() =>
                          setOutline(
                            (old) => old?.filter((_, j) => j !== i) ?? null,
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  disabled={!outline.length}
                  onClick={() => setOutline((old) => old?.slice(0, -1) ?? null)}
                >
                  Undo last vertex
                </button>
                <button
                  className="primary"
                  disabled={outline.length < 3}
                  onClick={applyOutline}
                >
                  Apply roof outline
                </button>
                <button
                  onClick={() => {
                    setOutline(null);
                    setStatus("Outline editing cancelled");
                  }}
                >
                  Cancel edit
                </button>
              </>
            )}
          </div>
          <h2>02 / Panels</h2>
          <Field
            label="Width (m)"
            value={s.width}
            min={0.1}
            max={5}
            onChange={(width) => patch({ spec: { ...s, width } })}
          />
          <Field
            label="Height (m)"
            value={s.height}
            min={0.1}
            max={5}
            onChange={(height) => patch({ spec: { ...s, height } })}
          />
          <Field
            label="Rated power (W)"
            value={s.watts}
            min={1}
            max={2000}
            step={1}
            onChange={(watts) => patch({ spec: { ...s, watts } })}
          />
          <Field
            label="Panel spacing (m)"
            value={d.gap}
            min={0}
            max={1}
            step={0.01}
            onChange={(gap) => patch({ gap })}
          />
          <button
            className="primary"
            disabled={busy || outline !== null}
            onClick={() =>
              run(async () => {
                const x = await api("/optimise", "POST", d);
                patch({ panels: x.panels });
                setSelected(null);
                setStatus(
                  `Grid comparison: ${x.alternatives.join(" vs ")} panels`,
                );
              })
            }
          >
            Generate layout
          </button>
          <button disabled={outline !== null} onClick={add}>
            Add panel
          </button>
          <p className="muted">
            Panel specifications apply to new panels. Invalid placements are
            rejected by validation, highlighted in red and retained only as
            editable drafts.
          </p>
        </aside>
        <section>
          <div className="toolbar">
            <button
              disabled={!selected}
              onClick={() => selected && update(selected, rotate)}
            >
              Rotate 90°
            </button>
            <button
              disabled={!selected}
              onClick={() => {
                patch({ panels: panels.filter((p) => p.id !== selected) });
                setSelected(null);
              }}
            >
              Delete
            </button>
            <button
              onClick={() => {
                patch({ panels: [] });
                setSelected(null);
              }}
            >
              Clear
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={snap}
                onChange={(e) => setSnap(e.target.checked)}
              />{" "}
              Snap 0.1 m
            </label>
          </div>
          <div className="canvas">
            <svg
              ref={svg}
              viewBox={`${-r.width * 0.1} ${-r.height * 0.1} ${r.width * 1.2} ${r.height * 1.2}`}
              onPointerDown={drawPoint}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              onLostPointerCapture={() => (drag.current = null)}
            >
              <defs>
                <pattern
                  id="cells"
                  width=".17"
                  height=".17"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width=".17" height=".17" fill="#164674" />
                  <path
                    d="M .17 0 H 0 V .17"
                    stroke="#86a9ce"
                    strokeWidth=".008"
                    fill="none"
                  />
                </pattern>
              </defs>
              <polygon
                points={pointString(roofPoints)}
                fill="#dce5e9"
                stroke="#74889a"
                strokeWidth=".025"
              />
              {r.vertices === undefined && (
                <rect
                  x={r.setback}
                  y={r.setback}
                  width={Math.max(0, r.width - 2 * r.setback)}
                  height={Math.max(0, r.height - 2 * r.setback)}
                  fill="none"
                  stroke="#c78728"
                  strokeDasharray=".06 .04"
                  strokeWidth=".02"
                />
              )}
              {panels.map((p) => (
                <rect
                  key={p.id}
                  x={p.x}
                  y={p.y}
                  width={p.width}
                  height={p.height}
                  rx=".025"
                  fill={summary.invalid.has(p.id) ? "#b94e50" : "url(#cells)"}
                  stroke={
                    selected === p.id
                      ? "#f5b82e"
                      : summary.invalid.has(p.id)
                        ? "#a52228"
                        : "#102d4b"
                  }
                  strokeWidth=".035"
                  onPointerDown={(e) => start(e, p)}
                  className="panel"
                  pointerEvents={outline === null ? "auto" : "none"}
                  opacity={outline === null ? 1 : 0.35}
                />
              ))}
              {outline !== null && (
                <g pointerEvents="none">
                  <polyline
                    points={pointString(outline)}
                    fill="none"
                    stroke="#2a795d"
                    strokeWidth=".045"
                    strokeDasharray=".08 .04"
                  />
                  {outline.length >= 3 && (
                    <line
                      x1={outline[outline.length - 1].x}
                      y1={outline[outline.length - 1].y}
                      x2={outline[0].x}
                      y2={outline[0].y}
                      stroke="#2a795d"
                      strokeWidth=".025"
                      strokeDasharray=".04 .04"
                    />
                  )}
                  {outline.map((p, i) => (
                    <g key={i}>
                      <circle cx={p.x} cy={p.y} r={0.055} fill="#2a795d" />
                      <text
                        x={p.x + 0.075}
                        y={p.y - 0.075}
                        fontSize=".12"
                        fill="#102d4b"
                      >
                        {i + 1}
                      </text>
                    </g>
                  ))}
                </g>
              )}
            </svg>
          </div>
          <div className="status">
            <span>
              {r.vertices
                ? `Custom roof · ${r.vertices.length} vertices`
                : `${r.width} × ${r.height} m roof`}
            </span>
            <span
              className={
                summary.invalid.size || summary.roofError ? "bad" : "good"
              }
            >
              {summary.roofError ??
                (summary.invalid.size
                  ? `${summary.invalid.size} invalid panels`
                  : "Layout valid")}
            </span>
          </div>
          <div className="stats">
            {[
              ["Panels", panels.length],
              [
                "DC capacity",
                summary.capacity === null
                  ? "Invalid"
                  : summary.capacity.toFixed(2) + " kWp",
              ],
              ["Roof area", summary.area.toFixed(2) + " m²"],
              [
                "Usable area",
                summary.usable === null
                  ? "Not calculated"
                  : summary.usable.toFixed(2) + " m²",
              ],
              [
                "Coverage",
                summary.coverage === null
                  ? "Invalid"
                  : summary.coverage.toFixed(1) + "%",
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          {r.vertices && r.setback > 0 && (
            <p className="muted">
              Setback is enforced against each roof edge. Exact inset area is
              not calculated for custom polygons.
            </p>
          )}
          <p role="status" className="message">
            {status}
          </p>
          <div className="storage">
            <h2>03 / Saved designs</h2>
            <input
              aria-label="Design name"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              disabled={busy || outline !== null}
              onClick={() =>
                run(async () => {
                  await api("/designs", "POST", { name, design: d });
                  setSaved(await api("/designs"));
                  setStatus("Saved to MySQL");
                })
              }
            >
              Save copy
            </button>
            <button
              disabled={busy}
              onClick={() => run(async () => setSaved(await api("/designs")))}
            >
              Refresh list
            </button>
            {saved.map((x) => (
              <div className="saved" key={x.id}>
                <span>{x.name}</span>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const result = await api("/designs/" + x.id);
                      await api("/validate", "POST", result.design);
                      setD(result.design);
                      setOutline(null);
                      setSelected(null);
                      setStatus("Design loaded");
                    })
                  }
                >
                  Load
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Delete this saved design?"))
                      void run(async () => {
                        await api("/designs/" + x.id, "DELETE");
                        setSaved(await api("/designs"));
                      });
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer>
        Illustrative planning only. Not a structural survey, electrical design
        or installation recommendation. Physical roof-edge contact is invalid.
        Grid layout compares two uniform orientations, not all possible
        arrangements.
      </footer>
    </div>
  );
}
