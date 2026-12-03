/**
 * Render leve de respostas do Assistente: negrito, títulos, tabelas e barras.
 * Sem dependência markdown externa.
 */
import type { ReactNode } from "react";

type Block =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "para"; text: string }
  | { type: "bullet"; text: string }
  | { type: "step"; n: string; text: string }
  | { type: "spacer" }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "bars"; items: { label: string; value: number }[] };

function parseInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <strong key={`b${key++}`} className="font-semibold text-ink">
        {m[1]}
      </strong>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length ? parts : [text];
}

function isTableSep(line: string) {
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(line.trim());
}

function splitRow(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function parseBarsBody(body: string): { label: string; value: number }[] {
  return body
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.lastIndexOf("|");
      if (i < 0) return null;
      const label = l.slice(0, i).trim();
      const value = Number(String(l.slice(i + 1).trim()).replace(/\s/g, "").replace(",", "."));
      if (!label || !Number.isFinite(value)) return null;
      return { label, value };
    })
    .filter((x): x is { label: string; value: number } => Boolean(x));
}

export function parseAssistBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (line.trim() === "```bars") {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && lines[i]?.trim() !== "```") {
        body.push(lines[i] ?? "");
        i += 1;
      }
      i += 1;
      const items = parseBarsBody(body.join("\n"));
      if (items.length) blocks.push({ type: "bars", items });
      continue;
    }

    if (line.trim().startsWith("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? "")) {
      const headers = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        rows.push(splitRow(lines[i] ?? ""));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (!line.trim()) {
      blocks.push({ type: "spacer" });
      i += 1;
      continue;
    }

    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      blocks.push({ type: "heading", level: 2, text: h2[1]! });
      i += 1;
      continue;
    }
    const h3 = /^###\s+(.+)$/.exec(line);
    if (h3) {
      blocks.push({ type: "heading", level: 3, text: h3[1]! });
      i += 1;
      continue;
    }

    // Secções legadas "Situação" / "Evidências" sem ##
    if (
      /^(Situação|Evidências|Causas prováveis|Impacto financeiro|Risco ou oportunidade|Ações recomendadas.*|Próximos passos.*|Lacunas de dados)\s*$/i.test(
        line.trim(),
      )
    ) {
      blocks.push({ type: "heading", level: 2, text: line.trim() });
      i += 1;
      continue;
    }

    const step = /^(\d+)[.)]\s+(.*)$/.exec(line);
    if (step) {
      blocks.push({ type: "step", n: step[1]!, text: step[2]! });
      i += 1;
      continue;
    }
    const bullet = /^[·•\-]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({ type: "bullet", text: bullet[1]! });
      i += 1;
      continue;
    }

    blocks.push({ type: "para", text: line });
    i += 1;
  }

  return blocks;
}

function BarsChart({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(...items.map((x) => Math.abs(x.value)), 1);
  return (
    <ul className="my-2 space-y-2" aria-label="Gráfico de barras">
      {items.map((item) => {
        const pct = Math.min(100, Math.round((Math.abs(item.value) / max) * 100));
        return (
          <li key={item.label} className="text-[0.75rem]">
            <div className="mb-0.5 flex justify-between gap-2 text-ink/55">
              <span className="min-w-0 truncate">{item.label}</span>
              <span className="shrink-0 tabular-nums text-ink/70">
                {item.value.toLocaleString("pt-PT", { maximumFractionDigits: 0 })}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden bg-ink/[0.07]">
              <div
                className="h-full bg-pine/70 transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function AssistRichText({ text }: { text: string }) {
  const blocks = parseAssistBlocks(text);
  return (
    <div className="space-y-1.5">
      {blocks.map((b, i) => {
        if (b.type === "spacer") return <div key={i} className="h-1.5" />;
        if (b.type === "heading") {
          return (
            <p
              key={i}
              className={
                b.level === 2
                  ? "mt-3 first:mt-0 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink/45"
                  : "mt-2 first:mt-0 text-[0.78rem] font-semibold text-ink/70"
              }
            >
              {parseInline(b.text)}
            </p>
          );
        }
        if (b.type === "bullet") {
          return (
            <p key={i} className="flex gap-2.5 text-[0.8rem] leading-relaxed text-ink/70">
              <span className="shrink-0 text-ink/35">·</span>
              <span className="min-w-0 flex-1">{parseInline(b.text)}</span>
            </p>
          );
        }
        if (b.type === "step") {
          return (
            <p key={i} className="chat-step flex gap-2.5 text-[0.8rem] leading-relaxed text-ink/70">
              <span className="num shrink-0 w-5 text-ink/40">{b.n}.</span>
              <span className="min-w-0 flex-1">{parseInline(b.text)}</span>
            </p>
          );
        }
        if (b.type === "table") {
          return (
            <div key={i} className="my-2 overflow-x-auto border border-ink/10">
              <table className="w-full min-w-[16rem] border-collapse text-left text-[0.72rem]">
                <thead>
                  <tr className="border-b border-ink/10 bg-wash/60">
                    {b.headers.map((h) => (
                      <th key={h} className="px-2 py-1.5 font-medium text-ink/55">
                        {parseInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, ri) => (
                    <tr key={ri} className="border-b border-ink/[0.06] last:border-0">
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-2 py-1.5 tabular-nums text-ink/75">
                          {parseInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.type === "bars") {
          return <BarsChart key={i} items={b.items} />;
        }
        return (
          <p key={i} className="text-[0.8rem] leading-relaxed text-ink/70">
            {parseInline(b.text)}
          </p>
        );
      })}
    </div>
  );
}
