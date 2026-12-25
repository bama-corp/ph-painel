import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[1]!;
    if (token.startsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    last = m.index + token.length;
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

export function CadernoNoteBody({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const heading = /^##\s+(.*)$/.exec(line);
    const bullet = /^(?:·|[-*])(?:\s+(.*))?$/.exec(line);
    const numbered = /^(\d+)[.)](?:\s+(.*))?$/.exec(line);
    const lettered = /^([a-z])[.)](?:\s+(.*))?$/i.exec(line);

    if (line.trim().startsWith("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? "")) {
      const headers = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        rows.push(splitRow(lines[i] ?? ""));
        i += 1;
      }
      nodes.push(
        <table key={`t${i}`} className="caderno-note-table">
          <thead>
            <tr>
              {headers.map((h, hi) => (
                <th key={hi}>{inline(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((c, ci) => (
                  <td key={ci}>{inline(c)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }

    if (heading) {
      nodes.push(
        <p key={i} className="caderno-note-h">
          {inline(heading[1] ?? "")}
        </p>,
      );
      i += 1;
      continue;
    }
    if (bullet) {
      if ((bullet[1] ?? "").trim()) {
        nodes.push(
          <p key={i} className="caderno-note-li">
            <span aria-hidden>·</span>
            <span>{inline(bullet[1] ?? "")}</span>
          </p>,
        );
      }
      i += 1;
      continue;
    }
    if (numbered) {
      if ((numbered[2] ?? "").trim()) {
        nodes.push(
          <p key={i} className="caderno-note-li">
            <span className="num" aria-hidden>
              {numbered[1]}.
            </span>
            <span>{inline(numbered[2] ?? "")}</span>
          </p>,
        );
      }
      i += 1;
      continue;
    }
    if (lettered) {
      if ((lettered[2] ?? "").trim()) {
        nodes.push(
          <p key={i} className="caderno-note-li">
            <span className="num" aria-hidden>
              {lettered[1]!.toLowerCase()}.
            </span>
            <span>{inline(lettered[2] ?? "")}</span>
          </p>,
        );
      }
      i += 1;
      continue;
    }
    if (!line.trim()) {
      nodes.push(<div key={i} className="h-2" />);
      i += 1;
      continue;
    }
    nodes.push(
      <p key={i} className="whitespace-pre-wrap">
        {inline(line)}
      </p>,
    );
    i += 1;
  }
  return <div className={className}>{nodes}</div>;
}