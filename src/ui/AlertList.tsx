import { Link } from "react-router-dom";
import type { buildAlerts } from "../domain/engine";
import { PagedList } from "./Pager";

type AlertItem = ReturnType<typeof buildAlerts>[number];

const RANK: Record<string, number> = { bad: 0, warn: 1 };

/** Alertas por gravidade: acção, atenção, informação. */
export function AlertList({ alerts }: { alerts: AlertItem[] }) {
  const sorted = [...alerts].sort((a, b) => (RANK[a.tone] ?? 2) - (RANK[b.tone] ?? 2));

  if (sorted.length === 0) {
    return <p className="text-sm text-pine">Nada por resolver.</p>;
  }

  return (
    <PagedList className="space-y-3" label="Páginas dos alertas">
      {sorted.map((a) => {
        const bad = a.tone === "bad";
        const warn = a.tone === "warn";
        return (
          <li
            key={a.id}
            className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5 text-sm leading-relaxed ${
              bad ? "rail-bad text-ink" : warn ? "rail-warn text-ink" : "rail-info text-ink/70"
            }`}
          >
            {bad ? <span className="badge-atrasado">Acção</span> : null}
            {warn ? <span className="badge-aviso">Atenção</span> : null}
            <span className="min-w-[14rem] flex-1">{a.text}</span>
            {a.href ? (
              <Link
                to={a.href}
                className="shrink-0 border-b border-ink/30 pb-px text-xs font-medium hover:border-ink"
              >
                {bad || warn ? "Resolver" : "Ver"}
              </Link>
            ) : null}
          </li>
        );
      })}
    </PagedList>
  );
}
