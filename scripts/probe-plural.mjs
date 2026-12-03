/**
 * Probe live: PH → Plural /api/ph/summary
 * Usage: node scripts/probe-plural.mjs
 */
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
for (const line of readFileSync(resolve(root, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    v = v.slice(1, -1);
  }
  if (!(m[1] in process.env)) process.env[m[1]] = v;
}

const { pluralLinked, fetchFromPlural } = await import("../server/plural-bridge.mjs");

console.log("linked=", pluralLinked());
console.log(
  "upstream=",
  (process.env.PLURAL_API_URL || process.env.VITE_PLURAL_API_URL || "").replace(
    /^https?:\/\//,
    "",
  ),
);

const r = await fetchFromPlural("/api/ph/summary");
console.log("ok=", r.ok, "status=", r.status);
if (!r.ok) {
  console.log("error=", r.error || "(sem body)");
  process.exit(1);
}

const b = r.body || {};
const clients = Array.isArray(b.clients) ? b.clients : [];
console.log("asOf=", b.asOf);
console.log("mrr=", b.mrr, "mrrPainel=", b.mrrPainel, "lucro=", b.lucroEstimado);
console.log("clients=", clients.length);
console.log("counts=", JSON.stringify(b.counts || null));
if (clients[0]) {
  console.log(
    "sample=",
    clients[0].nome,
    clients[0].valor,
    clients[0].status,
    clients[0].servico,
  );
}
