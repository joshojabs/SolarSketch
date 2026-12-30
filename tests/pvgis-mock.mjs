// Browser smoke test only: replace the external provider, not the actual app,
// Express endpoint or FastAPI geometry engine. Never enabled in production.
const original = globalThis.fetch;
globalThis.fetch = async function (input, options) {
  const url = new URL(
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url,
  );
  if (url.origin !== "https://re.jrc.ec.europa.eu")
    return original(input, options);
  const kwp = Number(url.searchParams.get("peakpower"));
  if (
    !(kwp > 0) ||
    url.searchParams.get("lat") !== "9.07" ||
    url.searchParams.get("lon") !== "7.4" ||
    url.searchParams.get("angle") !== "20" ||
    url.searchParams.get("aspect") !== "-90" ||
    url.searchParams.get("loss") !== "14"
  )
    return new Response("Bad test settings", { status: 400 });
  // Clearly synthetic test fixture. The application never ships this response in production.
  const E_y = kwp * 1500;
  return new Response(
    JSON.stringify({
      outputs: {
        totals: { fixed: { E_y } },
        monthly: {
          fixed: Array.from({ length: 12 }, (_, i) => ({
            month: i + 1,
            E_m: E_y / 12,
          })),
        },
      },
    }),
    { headers: { "Content-Type": "application/json" } },
  );
};
