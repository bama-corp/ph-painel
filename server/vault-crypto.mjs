/**
 * Cofre bancário cifrado na base de dados (AES-256-GCM).
 * A chave vem de VAULT_SECRET (ou AUTH_SECRET) e nunca é guardada junto dos dados.
 *
 * Só cifra em produção, ou com VAULT_ENCRYPT=1: uma API antiga ligada à mesma BD não
 * saberia ler o cofre cifrado. Ler funciona sempre.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

function vaultKey() {
  const secret = (process.env.VAULT_SECRET || process.env.AUTH_SECRET || "").trim();
  return secret ? createHmac("sha256", secret).update("ph-cofre-v1").digest() : null;
}

function shouldEncrypt() {
  return process.env.VERCEL_ENV === "production" || process.env.VAULT_ENCRYPT === "1";
}

export function isSealed(vault) {
  return Boolean(vault && !Array.isArray(vault) && vault.sealed === 1 && vault.data);
}

export function sealVault(vault) {
  const key = vaultKey();
  if (!Array.isArray(vault) || !key || !shouldEncrypt()) return vault;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(vault), "utf8"), cipher.final()]);
  return {
    sealed: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

/** Devolve o cofre em claro, ou `null` se esta chave não o abre. */
export function openVault(vault) {
  if (!isSealed(vault)) return vault;
  const key = vaultKey();
  if (!key) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(vault.iv, "base64"));
    d.setAuthTag(Buffer.from(vault.tag, "base64"));
    const text = Buffer.concat([d.update(Buffer.from(vault.data, "base64")), d.final()]);
    return JSON.parse(text.toString("utf8"));
  } catch {
    return null;
  }
}
