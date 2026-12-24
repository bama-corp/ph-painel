/** Markdown leve do Caderno — o editor mostra o resultado, não as marcas. */

export type CadernoFormatKind = "bold" | "italic" | "list" | "olist" | "alist" | "heading" | "table";

function letterAt(i: number) {
  return String.fromCharCode(97 + (i % 26));
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function inlineHtml(text: string) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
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

export function markdownToHtml(raw: string): string {
  const lines = raw.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const heading = /^##\s+(.*)$/.exec(line);
    const bullet = /^(?:·|[-*])\s+(.*)$/.exec(line);
    const numbered = /^(\d+)[.)]\s+(.*)$/.exec(line);
    const lettered = /^([a-z])[.)]\s+(.*)$/i.exec(line);

    if (line.trim().startsWith("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? "")) {
      const headers = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        rows.push(splitRow(lines[i] ?? ""));
        i += 1;
      }
      const th = headers.map((h) => `<th>${inlineHtml(h)}</th>`).join("");
      const tr = rows
        .map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c)}</td>`).join("")}</tr>`)
        .join("");
      out.push(`<table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`);
      continue;
    }

    if (heading) {
      out.push(`<h2>${inlineHtml(heading[1] ?? "")}</h2>`);
      i += 1;
      continue;
    }
    if (bullet) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^(?:·|[-*])\s+(.*)$/.exec(lines[i] ?? "");
        if (!m) break;
        items.push(`<li>${inlineHtml(m[1] ?? "")}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (numbered) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^(\d+)[.)]\s+(.*)$/.exec(lines[i] ?? "");
        if (!m) break;
        items.push(`<li>${inlineHtml(m[2] ?? "")}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    if (lettered) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^([a-z])[.)]\s+(.*)$/i.exec(lines[i] ?? "");
        if (!m) break;
        items.push(`<li>${inlineHtml(m[2] ?? "")}</li>`);
        i += 1;
      }
      out.push(`<ol type="a">${items.join("")}</ol>`);
      continue;
    }
    if (!line.trim()) {
      out.push("<p><br></p>");
      i += 1;
      continue;
    }
    out.push(`<p>${inlineHtml(line)}</p>`);
    i += 1;
  }
  return out.join("") || "<p><br></p>";
}

function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripTags(html: string) {
  return decodeEntities(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

function inlineFromHtml(html: string) {
  return decodeEntities(
    html
      .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, inner) => `**${stripTags(inner)}**`)
      .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, inner) => `*${stripTags(inner)}*`)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function htmlToMarkdown(html: string): string {
  let s = html.replace(/\r/g, "");
  s = s.replace(/<table[\s\S]*?<\/table>/gi, (table) => {
    const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) =>
      [...m[0].matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => inlineFromHtml(c[2] ?? "")),
    );
    if (!rows.length) return "";
    const width = Math.max(...rows.map((r) => r.length), 1);
    const pad = (r: string[]) => {
      const copy = [...r];
      while (copy.length < width) copy.push("");
      return `| ${copy.join(" | ")} |`;
    };
    return `\n${pad(rows[0]!)}\n| ${Array.from({ length: width }, () => "---").join(" | ")} |\n${rows
      .slice(1)
      .map(pad)
      .join("\n")}\n`;
  });
  s = s.replace(/<ol([^>]*)>[\s\S]*?<\/ol>/gi, (list, attrs: string) => {
    const items = [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
    const alpha = /\btype\s*=\s*["']?a["']?/i.test(attrs) || /lower-alpha|caderno-ol-alpha/i.test(attrs);
    return `\n${items
      .map((m, i) => `${alpha ? `${letterAt(i)}.` : `${i + 1}.`} ${inlineFromHtml(m[1] ?? "")}`)
      .join("\n")}\n`;
  });
  s = s.replace(/<ul[\s\S]*?<\/ul>/gi, (list) => {
    const items = [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
    return `\n${items.map((m) => `· ${inlineFromHtml(m[1] ?? "")}`).join("\n")}\n`;
  });
  s = s.replace(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi, (_, inner) => `\n## ${inlineFromHtml(inner)}\n`);
  s = s.replace(/<\/p>/gi, "\n");
  s = s.replace(/<p[^>]*>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = inlineFromHtml(s);
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

export function stripRefLine(body: string, label: string): string {
  const needle = label.trim();
  if (!needle) return body;
  return body
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      return t !== `↗ ${needle}` && t !== needle && !t.endsWith(`↗ ${needle}`);
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const EMPTY_TABLE_MD = `| Coluna A | Coluna B |\n| --- | --- |\n|  |  |`;