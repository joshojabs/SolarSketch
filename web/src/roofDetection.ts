import { roofPolygon, type Point } from "./polygon.ts";

type Pixels = { width: number; height: number; data: Uint8ClampedArray };
const signedArea = (p: Point[]) =>
  p.reduce((n, a, i) => {
    const b = p[(i + 1) % p.length];
    return n + a.x * b.y - b.x * a.y;
  }, 0) / 2;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
function lineDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    den = dx * dx + dy * dy;
  const t = den
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / den))
    : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
// Ramer-Douglas-Peucker removes staircase pixels while preserving important corners.
function simplifyOpen(p: Point[], eps: number): Point[] {
  if (p.length <= 2) return p;
  let best = 0,
    split = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = lineDistance(p[i], p[0], p[p.length - 1]);
    if (d > best) {
      best = d;
      split = i;
    }
  }
  if (best <= eps) return [p[0], p[p.length - 1]];
  return [
    ...simplifyOpen(p.slice(0, split + 1), eps).slice(0, -1),
    ...simplifyOpen(p.slice(split), eps),
  ];
}
function simplifyClosed(p: Point[], eps: number) {
  // Two paths between distant vertices avoid using a zero-length closing line.
  let split = 1;
  for (let i = 2; i < p.length; i++)
    if (
      Math.hypot(p[i].x - p[0].x, p[i].y - p[0].y) >
      Math.hypot(p[split].x - p[0].x, p[split].y - p[0].y)
    )
      split = i;
  return [
    ...simplifyOpen(p.slice(0, split + 1), eps).slice(0, -1),
    ...simplifyOpen([...p.slice(split), p[0]], eps).slice(0, -1),
  ];
}

/**
 * Seeded colour segmentation of a cropped, unobstructed roof-plane image.
 * Flood only connected similar pixels, trace the outside pixel edges, then
 * simplify to a validated polygon. This is a suggestion, not a roof survey.
 */
export function detectRoof(
  image: Pixels,
  seed: Point,
  tolerance = 52,
): Point[] {
  const { width: w, height: h, data } = image;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 8 ||
    h < 8 ||
    w * h > 512 * 512 ||
    data.length !== w * h * 4
  )
    throw Error("Unsupported image dimensions");
  if (!Number.isFinite(tolerance) || tolerance < 8 || tolerance > 160)
    throw Error("Colour tolerance must be 8–160");
  const sx = Math.floor(seed.x),
    sy = Math.floor(seed.y);
  if (
    !Number.isFinite(sx) ||
    !Number.isFinite(sy) ||
    sx <= 0 ||
    sy <= 0 ||
    sx >= w - 1 ||
    sy >= h - 1
  )
    throw Error("Choose a point well inside the roof");
  const target = (sy * w + sx) * 4;
  if (data[target + 3] < 200) throw Error("Choose an opaque roof pixel");
  const mask = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  let start = 0,
    end = 1;
  queue[0] = sy * w + sx;
  mask[queue[0]] = 1;
  let touchesBorder = false;
  const matches = (i: number) => {
    const u = i * 4;
    return (
      data[u + 3] >= 200 &&
      Math.hypot(
        data[u] - data[target],
        data[u + 1] - data[target + 1],
        data[u + 2] - data[target + 2],
      ) <= tolerance
    );
  };
  // Four-neighbour growth avoids connecting two regions through a diagonal.
  function add(i: number) {
    if (!mask[i] && matches(i)) {
      mask[i] = 1;
      queue[end++] = i;
    }
  }
  while (start < end) {
    const i = queue[start++],
      x = i % w,
      y = Math.floor(i / w);
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;
    if (x > 0) add(i - 1);
    if (x < w - 1) add(i + 1);
    if (y > 0) add(i - w);
    if (y < h - 1) add(i + w);
  }
  if (touchesBorder)
    throw Error(
      "Region reaches the image edge. Crop with more margin, reduce tolerance or choose another seed.",
    );
  if (end < Math.max(20, w * h * 0.003))
    throw Error(
      "Detected region is too small; try another roof pixel or increase tolerance.",
    );
  // Trace oriented unit edges separating selected from unselected pixels.
  type Edge = { a: Point; b: Point; dir: number; used: boolean };
  const outgoing = new Map<string, Edge[]>(),
    all: Edge[] = [];
  const key = (p: Point) => p.x + "," + p.y;
  const edge = (a: Point, b: Point, dir: number) => {
    const e = { a, b, dir, used: false };
    all.push(e);
    const k = key(a);
    outgoing.set(k, [...(outgoing.get(k) ?? []), e]);
  };
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      const x = i % w,
        y = Math.floor(i / w);
      if (y === 0 || !mask[i - w]) edge({ x, y }, { x: x + 1, y }, 0);
      if (x === w - 1 || !mask[i + 1])
        edge({ x: x + 1, y }, { x: x + 1, y: y + 1 }, 1);
      if (y === h - 1 || !mask[i + w])
        edge({ x: x + 1, y: y + 1 }, { x, y: y + 1 }, 2);
      if (x === 0 || !mask[i - 1]) edge({ x, y: y + 1 }, { x, y }, 3);
    }
  let largest: Point[] = [];
  for (const first of all) {
    if (first.used) continue;
    let e: Edge | undefined = first;
    const loop: Point[] = [];
    while (e && !e.used) {
      e.used = true;
      loop.push(e.a);
      if (same(e.b, first.a)) {
        if (Math.abs(signedArea(loop)) > Math.abs(signedArea(largest)))
          largest = loop;
        break;
      }
      const dir: number = e.dir;
      const choices: Edge[] = outgoing.get(key(e.b)) ?? [];
      // Rightmost continuation keeps the filled region on the right.
      e = [1, 0, 3, 2]
        .map((turn): Edge | undefined =>
          choices.find((q) => !q.used && q.dir === (dir + turn) % 4),
        )
        .find(Boolean);
    }
  }
  if (largest.length < 4)
    throw Error("No complete exterior boundary was detected");
  // Internal holes (e.g. skylights) are not roof edges. Mark them as obstructions manually.
  for (const eps of [0.75, 1.25, 2, 3, 4, 6]) {
    const poly = simplifyClosed(largest, eps);
    if (poly.length < 3 || poly.length > 64) continue;
    try {
      roofPolygon({ width: w, height: h, vertices: poly });
      return poly;
    } catch {
      /* Try a slightly simpler polygon. */
    }
  }
  throw Error(
    "Outline is too complex or self-intersecting; adjust the image or draw manually.",
  );
}
export function calibrateOutline(
  pixels: Point[],
  w: number,
  h: number,
  realWidth: number,
) {
  if (
    ![w, h, realWidth].every(Number.isFinite) ||
    w <= 0 ||
    h <= 0 ||
    realWidth < 1 ||
    realWidth > 100
  )
    throw Error("Enter a measured full-image width of 1–100 m");
  const scale = realWidth / w,
    height = h * scale;
  if (height < 1 || height > 100)
    throw Error("Calibrated image height must be 1–100 m");
  const vertices = pixels.map((p) => ({ x: p.x * scale, y: p.y * scale }));
  roofPolygon({ width: realWidth, height, vertices });
  return { width: realWidth, height, vertices };
}
