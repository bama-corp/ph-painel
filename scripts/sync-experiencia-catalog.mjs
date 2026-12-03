import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  catalogCounts,
  countCatalogItems,
  ensureTasksSchema,
  getTasksSql,
} from "../server/db.mjs";
import { syncCatalogList } from "../server/roadmap-sh-catalog.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function loadEnv() {
  const p = resolve(root, ".env");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = /^([^#=]+)=(.*)$/.exec(line);
    if (!m) continue;
    const k = m[1].trim();
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

loadEnv();
const sql = getTasksSql();
await ensureTasksSchema(sql);
console.log("before", await countCatalogItems(sql), await catalogCounts(sql));
const r = await syncCatalogList(sql);
console.log("sync", r);
console.log("after", await countCatalogItems(sql), await catalogCounts(sql));
