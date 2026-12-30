import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initial, inspect, rotate } from "../web/src/geometry.ts";
import {
  roofPolygon,
  polygonArea,
  strictlyInside,
} from "../web/src/polygon.ts";
import { detectRoof, calibrateOutline } from "../web/src/roofDetection.ts";
import { energyRequest, parseEnergy, estimateEnergy } from "../api/energy.js";
const fixtures = JSON.parse(
  readFileSync(new URL("./obstruction-cases.json", import.meta.url), "utf8"),
);
const { roof, obstruction } = fixtures;
for (const c of fixtures.cases)
  test(c.description, () => {
    const d = {
      ...initial,
      roof,
      obstructions: [{ ...obstruction, clearance: c.clearance ?? 0 }],
      panels: [{ id: "p", watts: 400, rotation: 0, ...c.panel }],
    };
    const s = inspect(d);
    assert.equal(!s.invalid.size, c.accepted);
    assert.equal(s.capacity, c.accepted ? 0.4 : null);
    assert.equal(s.usable, null);
  });
test("Real rotation changes valid footprint to obstruction collision", () => {
  const p = {
    id: "p",
    x: 2.8,
    y: 3.5,
    width: 1,
    height: 2,
    watts: 400,
    rotation: 0,
  };
  const d = { ...initial, roof, obstructions: [obstruction], panels: [p] };
  assert.equal(inspect(d).invalid.size, 0);
  assert.equal(inspect({ ...d, panels: [rotate(p)] }).invalid.size, 1);
});
test("Invalid/duplicate obstruction definitions fail closed", () => {
  for (const obstructions of [
    [{ ...obstruction, clearance: -1 }],
    [obstruction, obstruction],
    [
      {
        ...obstruction,
        vertices: [
          { x: -1, y: 0 },
          { x: 2, y: 1 },
          { x: 1, y: 2 },
        ],
      },
    ],
    [
      {
        ...obstruction,
        vertices: [
          { x: 4, y: 3 },
          { x: 6, y: 5 },
          { x: 4, y: 5 },
          { x: 6, y: 3 },
        ],
      },
    ],
  ]) {
    const result = inspect({ ...initial, roof, obstructions, panels: [] });
    assert.ok(result.roofError);
    assert.equal(result.capacity, null);
  }
});
test("Roof-edge obstruction is valid and still rejects a crossing panel", () => {
  const ob = {
    ...obstruction,
    vertices: [
      { x: 0, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 4 },
      { x: 0, y: 4 },
    ],
  };
  const d = {
    ...initial,
    roof,
    obstructions: [ob],
    panels: [
      { id: "p", x: 1, y: 2.5, width: 1, height: 1, watts: 400, rotation: 0 },
    ],
  };
  const result = inspect(d);
  assert.equal(result.roofError, null);
  assert.equal(result.invalid.size, 1);
});
test("Existing panel overlap still invalid with obstruction present", () => {
  const a = {
      id: "a",
      x: 1,
      y: 1,
      width: 1,
      height: 1,
      watts: 400,
      rotation: 0,
    },
    b = { ...a, id: "b", x: 1.5 };
  assert.equal(
    inspect({ ...initial, roof, obstructions: [obstruction], panels: [a, b] })
      .invalid.size,
    2,
  );
});
function image(w, h, fill) {
  let data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = fill(x, y),
        i = (y * w + x) * 4;
      data.set([c, c, c, 255], i);
    }
  return { width: w, height: h, data };
}
test("Roof image rectangle: detect, simplify and calibrate", () => {
  const img = image(100, 80, (x, y) =>
    x >= 20 && x < 80 && y >= 20 && y < 60 ? 150 : 30,
  );
  const p = detectRoof(img, { x: 30, y: 30 });
  assert.equal(p.length, 4);
  assert.equal(polygonArea(p), 2400);
  const r = calibrateOutline(p, 100, 80, 10);
  assert.equal(r.height, 8);
  assert.ok(Math.abs(polygonArea(roofPolygon(r)) - 24) < 1e-8);
});
test("Irregular L-shaped roof preserves inward notch under image noise", () => {
  const img = image(100, 100, (x, y) =>
    x >= 20 && x < 80 && y >= 20 && y < 80 && (x < 40 || y < 45)
      ? 150 + ((x * 3 + y * 5) % 9)
      : 20,
  );
  const p = detectRoof(img, { x: 30, y: 30 });
  assert.ok(p.length >= 6);
  assert.equal(strictlyInside({ x: 60, y: 60 }, p), false);
  assert.equal(strictlyInside({ x: 30, y: 70 }, p), true);
  assert.ok(Math.abs(polygonArea(p) - 2200) < 1);
});
test("Internal hole does not become outer roof boundary", () => {
  const img = image(100, 80, (x, y) =>
    x >= 20 &&
    x < 80 &&
    y >= 20 &&
    y < 60 &&
    !(x >= 35 && x < 45 && y >= 30 && y < 40)
      ? 150
      : 20,
  );
  const p = detectRoof(img, { x: 30, y: 30 });
  assert.equal(polygonArea(p), 2400);
});
test("Uniform/background region, invalid seed and tiny segment reject detection", () => {
  assert.throws(
    () =>
      detectRoof(
        image(100, 80, () => 150),
        { x: 30, y: 30 },
      ),
    /image edge/,
  );
  assert.throws(
    () =>
      detectRoof(
        image(100, 80, () => 150),
        { x: 0, y: 30 },
      ),
    /inside/,
  );
  assert.throws(
    () =>
      detectRoof(
        image(100, 80, (x, y) => (x === 20 && y === 20 ? 150 : 20)),
        { x: 20, y: 20 },
      ),
    /too small/,
  );
});
test("Invalid image calibration is rejected", () => {
  assert.throws(() =>
    calibrateOutline(
      [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
      ],
      100,
      80,
      0,
    ),
  );
});
const site = {
  latitude: 9.07,
  longitude: 7.4,
  tilt: 20,
  azimuth: 180,
  loss: 14,
};
const pv = {
  outputs: {
    totals: { fixed: { E_y: 6000 } },
    monthly: {
      fixed: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, E_m: 500 })),
    },
  },
};
test("PVGIS uses validated capacity and converts compass azimuth", () => {
  for (const [bearing, aspect] of [
    [0, -180],
    [90, -90],
    [180, 0],
    [270, 90],
    [360, -180],
  ]) {
    const url = new URL(energyRequest(4, { ...site, azimuth: bearing }));
    assert.equal(url.origin, "https://re.jrc.ec.europa.eu");
    assert.equal(url.searchParams.get("aspect"), String(aspect));
    assert.equal(url.searchParams.get("peakpower"), "4");
    assert.equal(url.searchParams.get("lat"), "9.07");
    assert.equal(url.searchParams.get("angle"), "20");
    assert.equal(url.searchParams.get("loss"), "14");
  }
});
test("PVGIS monthly and annual result parsing", () => {
  const r = parseEnergy(pv, 4);
  assert.equal(r.annualKwh, 6000);
  assert.equal(r.specificYield, 1500);
  assert.equal(r.monthly.length, 12);
  assert.throws(() => parseEnergy({ outputs: {} }, 4));
  assert.throws(() =>
    parseEnergy(
      {
        ...pv,
        outputs: {
          ...pv.outputs,
          monthly: { fixed: pv.outputs.monthly.fixed.slice(1) },
        },
      },
      4,
    ),
  );
});
test("Energy integration derives capacity from server validation and fetches provider", async () => {
  let called = false;
  const result = await estimateEnergy(
    { design: "dummy" },
    site,
    async () => ({ invalid: [], capacity: 4 }),
    async (url) => {
      called = true;
      assert.equal(new URL(url).searchParams.get("peakpower"), "4");
      return new Response(JSON.stringify(pv));
    },
  );
  assert.ok(called);
  assert.equal(result.annualKwh, 6000);
});
test("Invalid and empty layouts never contact PVGIS", async () => {
  for (const summary of [
    { invalid: ["p"], capacity: null },
    { invalid: [], capacity: 0 },
  ]) {
    let called = false;
    await assert.rejects(
      estimateEnergy(
        {},
        site,
        async () => summary,
        async () => {
          called = true;
        },
      ),
      /valid|invalid/,
    );
    assert.equal(called, false);
  }
});
test("PVGIS provider failure and malformed site values are surfaced", async () => {
  assert.throws(() => energyRequest(4, { ...site, latitude: 91 }));
  assert.throws(() => energyRequest(4, { ...site, tilt: "20" }));
  await assert.rejects(
    estimateEnergy(
      {},
      site,
      async () => ({ invalid: [], capacity: 4 }),
      async () => new Response("", { status: 503 }),
    ),
    /unavailable/,
  );
  await assert.rejects(
    estimateEnergy(
      {},
      site,
      async () => ({ invalid: [], capacity: 4 }),
      async () => {
        throw new Error("timeout");
      },
    ),
    /timed out/,
  );
});
test("Manual site-specific net yield works without external request and never invents months", async () => {
  const { estimateManualYield } = await import("../api/energy.js");
  const validate = async () => ({ invalid: [], capacity: 4 });
  const result = await estimateManualYield(
    {},
    site,
    { yield: 1300, source: "Test source" },
    validate,
  );
  assert.equal(result.annualKwh, 5200);
  assert.equal(result.monthly.length, 0);
  assert.equal(result.manual, true);
  await assert.rejects(
    estimateManualYield({}, site, { yield: 1300, source: "" }, validate),
    /source/,
  );
  await assert.rejects(
    estimateManualYield(
      {},
      site,
      { yield: 1300, source: "Test" },
      async () => ({ invalid: ["p"], capacity: null }),
    ),
    /invalid/,
  );
});
