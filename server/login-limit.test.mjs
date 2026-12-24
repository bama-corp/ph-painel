import { beforeEach, describe, expect, it, vi } from "vitest";

// O scrypt é lento de propósito.
vi.setConfig({ testTimeout: 60_000 });
import { attemptLogin, MAX_ATTEMPTS, memoryStore } from "./login-limit.mjs";

const req = (ip) => ({ headers: { "x-real-ip": ip } });
const certo = { login: "eu@teste.ao", password: "certa" };
const errado = { login: "eu@teste.ao", password: "errada" };

beforeEach(() => {
  vi.stubEnv("AUTH_EMAIL", "eu@teste.ao");
  vi.stubEnv("AUTH_PASSWORD", "certa");
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste");
  return () => vi.unstubAllEnvs();
});

describe("limite de tentativas", () => {
  it("fecha depois do limite, mesmo com a palavra-passe certa, e só para essa ligação", async () => {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      expect((await attemptLogin(req("1.1.1.1"), errado, memoryStore)).status).toBe(401);
    }
    const r = await attemptLogin(req("1.1.1.1"), certo, memoryStore);
    expect(r.status).toBe(429);
    expect(r.headers["Retry-After"]).toBe("900");
    expect((await attemptLogin(req("2.2.2.2"), certo, memoryStore)).status).toBe(200);
  });

  it("entrar bem limpa a contagem", async () => {
    for (let n = 0; n < 3; n++) {
      for (let i = 0; i < MAX_ATTEMPTS - 1; i++) await attemptLogin(req("3.3.3.3"), errado, memoryStore);
      const ok = await attemptLogin(req("3.3.3.3"), certo, memoryStore);
      expect(ok.status).toBe(200);
      expect(ok.headers["Set-Cookie"]).toContain("ph_session=");
    }
  });

  it("sem BD continua a deixar entrar", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const partido = { hit: () => Promise.reject(new Error("x")), clear: () => Promise.reject(new Error("x")) };
    expect((await attemptLogin(req("4.4.4.4"), certo, partido)).status).toBe(200);
    quiet.mockRestore();
  });
});
