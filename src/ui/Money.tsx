import { useState } from "react";
import { formatMoney, kz, parseKzInput } from "../domain/money";

export function Money({
  n,
  tone,
  large,
  medium,
  currency,
}: {
  n: number;
  tone?: "in" | "out" | "mute" | "plain";
  large?: boolean;
  /** Número de cartão / KPI. */
  medium?: boolean;
  /** Em falta = Kz. */
  currency?: string;
}) {
  // Zero não é ganho nem perda: fica neutro para a cor só marcar o que mexeu.
  const zero = Math.abs(n) < 0.005 && (tone === "in" || tone === "out");
  const color =
    tone === "in" && !zero
      ? "text-pine"
      : tone === "out" && !zero
        ? "text-rust"
        : tone === "mute" || zero
          ? "text-ink/65"
          : "text-ink";

  return (
    <span
      className={`num font-semibold ${
        large
          ? "text-[2.15rem] leading-none tracking-[-0.04em] sm:text-[3.35rem]"
          : medium
            ? "whitespace-nowrap text-[1.3rem] leading-tight sm:text-[1.5rem]"
            : ""
      } ${color}`}
    >
      {currency ? formatMoney(n, currency) : kz(n)}
    </span>
  );
}

/** Campo de Kz. Mantém o que está a ser escrito (`1.500.`) e grava quando o número fecha. */
export function KzInput({
  value,
  onValue,
  className,
  placeholder,
}: {
  value: number;
  onValue: (n: number) => void;
  className?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className={className}
      inputMode="decimal"
      placeholder={placeholder}
      value={draft ?? String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const n = parseKzInput(raw);
        if (n != null) onValue(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
