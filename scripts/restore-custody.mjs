/**
 * Restaura Lenu (+ Eduardo se faltar) no snapshot Neon e tira-os de removedPartyIds.
 *
 * Uso (com API local a correr):
 *   node --env-file=.env scripts/restore-custody.mjs
 */
const BASE = process.env.PH_API_BASE || "http://127.0.0.1:8788";
const LOGIN = process.env.AUTH_EMAIL || process.env.AUTH_LOGIN || "";
const PASSWORD = process.env.AUTH_PASSWORD || "";

const SEED_CUSTODY = [
  {
    id: "lenu",
    entityId: "pessoal",
    name: "Lenu (terceiros)",
    side: "pagar",
    opening: 437600,
    ownership: "custody",
    heldInAccountId: "atlantico",
  },
  {
    id: "eduardo-gta",
    entityId: "pessoal",
    name: "Eduardo — GTA 6 (terceiros)",
    side: "pagar",
    opening: 43316,
    ownership: "custody",
    heldInAccountId: "atlantico",
  },
];

function cookieFromResponse(res) {
  const multi = res.headers.getSetCookie?.() ?? [];
  if (multi.length) return multi.map((c) => c.split(";")[0]).join("; ");
  const single = res.headers.get("set-cookie");
  return single ? single.split(";")[0] : "";
}

async function main() {
  if (!LOGIN || !PASSWORD) {
    throw new Error("Define AUTH_EMAIL e AUTH_PASSWORD (ex. node --env-file=.env …).");
  }

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: LOGIN, password: PASSWORD }),
  });
  if (!loginRes.ok) {
    throw new Error(`Login falhou ${loginRes.status}: ${await loginRes.text()}`);
  }
  const cookie = cookieFromResponse(loginRes);
  if (!cookie) throw new Error("Sem cookie de sessão.");

  const getRes = await fetch(`${BASE}/api/state`, { headers: { Cookie: cookie } });
  if (!getRes.ok) throw new Error(`GET state ${getRes.status}: ${await getRes.text()}`);
  const payload = await getRes.json();
  const state = payload.state;
  if (!state?.parties) throw new Error("State sem parties.");

  const beforeCustody = state.parties.filter((p) => p.ownership === "custody");
  console.log(
    "Custódia actual:",
    beforeCustody.map((p) => `${p.id}=${p.opening}`).join(", ") || "(vazia)",
  );

  const ids = new Set(state.parties.map((p) => p.id));
  let changed = false;
  const restored = [];

  for (const party of SEED_CUSTODY) {
    if (!ids.has(party.id)) {
      state.parties.push({ ...party });
      restored.push(party.id);
      changed = true;
    }
  }

  const removeSet = new Set(state.removedPartyIds ?? []);
  for (const id of SEED_CUSTODY.map((p) => p.id)) {
    if (removeSet.delete(id)) changed = true;
  }
  state.removedPartyIds = [...removeSet];

  if (!changed) {
    console.log("Nada a restaurar — custódia seed já presente.");
    return;
  }

  const putRes = await fetch(`${BASE}/api/state`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ state }),
  });
  if (!putRes.ok) throw new Error(`PUT state ${putRes.status}: ${await putRes.text()}`);

  console.log("Restaurado:", restored.join(", ") || "(só limpei removedPartyIds)");
  console.log(
    "Custódia agora:",
    state.parties
      .filter((p) => p.ownership === "custody")
      .map((p) => `${p.id}=${p.opening}`)
      .join(", "),
  );
  console.log("Recarrega Contas no browser (F5) para apanhar o Neon.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
