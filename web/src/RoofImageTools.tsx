import { useState, useRef } from "react";
import type { MouseEvent } from "react";
import { detectRoof, calibrateOutline } from "./roofDetection";
import type { Point } from "./polygon";
import type { Roof } from "./geometry";

type Preview = { pixels: ImageData; src: string };
export default function RoofImageTools({
  disabled,
  setback,
  onApply,
}: {
  disabled: boolean;
  setback: number;
  onApply: (roof: Roof, image: string) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null),
    [seed, setSeed] = useState<Point | null>(null),
    [vertices, setVertices] = useState<Point[] | null>(null),
    [width, setWidth] = useState(""),
    [tol, setTol] = useState(52),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(false);
  const version = useRef(0);
  async function load(file?: File) {
    if (!file) return;
    const v = ++version.current;
    setPreview(null);
    setSeed(null);
    setVertices(null);
    setWidth("");
    setMessage("");
    setLoading(true);
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 12 * 1024 * 1024
      )
        throw Error("Select a PNG, JPEG or WebP image under 12 MB");
      const bitmap = await createImageBitmap(file);
      try {
        if (
          bitmap.width < 8 ||
          bitmap.height < 8 ||
          bitmap.width * bitmap.height > 40_000_000
        )
          throw Error(
            "Choose an image between 8 pixels per side and 40 megapixels",
          );
        const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height)),
          canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        if (Math.min(canvas.width, canvas.height) < 8)
          throw Error("Image is too narrow; use a less elongated crop");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw Error("Image processing is unavailable");
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        if (version.current === v) {
          setPreview({
            pixels: ctx.getImageData(0, 0, canvas.width, canvas.height),
            src: canvas.toDataURL("image/png"),
          });
          setMessage(
            "Click a representative roof pixel to suggest the outline.",
          );
        }
      } finally {
        bitmap.close();
      }
    } catch (e) {
      if (version.current === v)
        setMessage(e instanceof Error ? e.message : "Unable to read image");
    } finally {
      if (version.current === v) setLoading(false);
    }
  }
  function analyse(p: Point, tolerance = tol) {
    if (!preview) return;
    setSeed(p);
    setVertices(null);
    try {
      const outline = detectRoof(preview.pixels, p, tolerance);
      setVertices(outline);
      setMessage(
        "Suggested " +
          outline.length +
          " vertices. Inspect the boundary and enter the measured image width.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Detection failed");
    }
  }
  function select(e: MouseEvent<SVGSVGElement>) {
    const el = e.currentTarget,
      p = el.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const matrix = el.getScreenCTM();
    if (matrix) analyse(p.matrixTransform(matrix.inverse()));
  }
  return (
    <details className="feature-block">
      <summary>Detect roof from image</summary>
      <p className="muted">
        Use a cropped top-down roof-plane image with margin around a single
        roof. Images stay in this browser. A suggestion must be checked and
        corrected manually.
      </p>
      <label>
        Roof image
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={disabled || loading}
          onChange={(e) => void load(e.target.files?.[0])}
        />
      </label>
      {preview && (
        <>
          <svg
            className="roof-preview"
            viewBox={
              "0 0 " + preview.pixels.width + " " + preview.pixels.height
            }
            onClick={disabled ? undefined : select}
            role="img"
            aria-label="Roof preview; select a roof pixel"
          >
            <image
              href={preview.src}
              width={preview.pixels.width}
              height={preview.pixels.height}
            />
            {vertices && (
              <polygon
                points={vertices.map((p) => p.x + "," + p.y).join(" ")}
                fill="#27a66a"
                fillOpacity=".18"
                stroke="#54f0a6"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {seed && (
              <circle
                cx={seed.x}
                cy={seed.y}
                r={3}
                fill="#ffda51"
                stroke="#222"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          <label>
            Colour tolerance{" "}
            <input
              type="range"
              min={8}
              max={160}
              value={tol}
              disabled={disabled}
              onChange={(e) => {
                setTol(+e.target.value);
                if (seed) analyse(seed, +e.target.value);
              }}
            />
            {tol}
          </label>
          <button
            disabled={!seed || disabled}
            onClick={() => seed && analyse(seed)}
          >
            Detect outline again
          </button>
          <label>
            Measured full image width (m)
            <input
              type="number"
              min={1}
              max={100}
              step="0.01"
              value={width}
              placeholder="Known real width"
              onChange={(e) => setWidth(e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={!vertices || !width || disabled}
            onClick={() => {
              try {
                if (!vertices) return;
                const roof = calibrateOutline(
                  vertices,
                  preview.pixels.width,
                  preview.pixels.height,
                  Number(width),
                );
                onApply({ ...roof, setback }, preview.src);
                setMessage(
                  "Outline applied. Use Edit roof outline to correct vertices against the photo.",
                );
              } catch (e) {
                setMessage(
                  e instanceof Error ? e.message : "Cannot apply outline",
                );
              }
            }}
          >
            Apply calibrated outline
          </button>
        </>
      )}
      <p className="muted" role="status" aria-label="Image detection status">
        {loading ? "Reading image…" : message}
      </p>
      <p className="muted">
        Image scale assumes a flat or rectified roof plane. Perspective and
        sloping-roof projection can distort measurements. Keep skylights and
        other roof features as obstruction areas.
      </p>
    </details>
  );
}
