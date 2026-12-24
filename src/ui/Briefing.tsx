import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import type { Brief, BriefItem, BriefTone } from "../domain/briefing";

const MAX_ALSO = 3;

export const BRIEF_TAG: Record<BriefTone, string> = {
  live: "Agora",
  bad: "Pede acção",
  warn: "Atenção",
  info: "Para saber",
  ok: "Em ordem",
};

// Nomes por extenso: o Tailwind apaga do CSS as classes montadas por concatenação.
const BRIEF_CLASS: Record<BriefTone, string> = {
  live: "brief-live",
  bad: "brief-bad",
  warn: "brief-warn",
  info: "brief-info",
  ok: "",
};

const DOT_CLASS: Record<BriefTone, string> = {
  live: "brief-dot-live",
  bad: "brief-dot-bad",
  warn: "brief-dot-warn",
  info: "brief-dot-info",
  ok: "",
};

/** Relógio ao minuto — a rotina «agora» muda sem recarregar a página. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** O router não desce até à âncora; aqui desce, mesmo com o mesmo link duas vezes. */
function useScrollToHash() {
  const { pathname, hash, key } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const f = window.requestAnimationFrame(() =>
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
    return () => window.cancelAnimationFrame(f);
  }, [pathname, hash, key]);
}

/** A voz do painel: uma frase, uma acção e o que mais está à espera. */
export function Briefing({
  brief,
  kicker,
  intro,
}: {
  brief: Brief;
  kicker?: ReactNode;
  /** Frase antes do assunto (ex. saudação no Início). */
  intro?: ReactNode;
}) {
  useScrollToHash();
  const { pathname } = useLocation();
  const { lead, calm, also } = brief;
  const tone: BriefTone = lead?.tone ?? "ok";
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [pathname]);
  const shown = all ? also : also.slice(0, MAX_ALSO);
  const rest = also.length - MAX_ALSO;
  // Sem âncora e já na própria página, o botão não levaria a lado nenhum.
  const goes = (i: BriefItem) => i.to !== pathname;

  return (
    <section className={`brief ${BRIEF_CLASS[tone]}`} aria-label="Ponto de situação">
      <div className="brief-main">
        <p className="brief-kicker">
          <span className="brief-tag">{BRIEF_TAG[tone]}</span>
          {kicker}
        </p>
        {intro ? <p className="brief-intro">{intro}</p> : null}
        <p className="brief-headline">{lead?.headline ?? calm.headline}</p>
        {(lead ? lead.detail : calm.detail) ? (
          <p className="brief-detail">{lead ? lead.detail : calm.detail}</p>
        ) : null}
        {lead && goes(lead) ? (
          <Link to={lead.to} className="brief-cta">
            {lead.cta}
          </Link>
        ) : null}
      </div>

      {shown.length > 0 ? (
        <div className="brief-also">
          <p className="brief-also-title">Também à espera</p>
          <ul>
            {shown.map((i) => (
              <li key={i.id}>
                <AlsoRow item={i} linked={goes(i)} />
              </li>
            ))}
          </ul>
          {rest > 0 ? (
            <button
              type="button"
              className="brief-more"
              aria-expanded={all}
              onClick={() => setAll((v) => !v)}
            >
              {all ? "Mostrar menos" : `Mais ${rest}`}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function AlsoRow({ item, linked }: { item: BriefItem; linked: boolean }) {
  const body = (
    <>
      <span className={`brief-dot ${DOT_CLASS[item.tone]}`} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="sr-only">{BRIEF_TAG[item.tone]}: </span>
        {item.short}
      </span>
    </>
  );
  if (!linked) return <span className="brief-row">{body}</span>;
  return (
    <Link to={item.to} className="brief-row brief-row-link">
      {body}
      <span className="brief-row-cta">{item.cta}</span>
    </Link>
  );
}

/** Ponto num separador: há algo por resolver ali. */
export function NavSignal({ tone }: { tone?: "bad" | "warn" }) {
  if (!tone) return null;
  return (
    <>
      <span className={`nav-signal ${tone === "bad" ? "nav-signal-bad" : "nav-signal-warn"}`} aria-hidden />
      <span className="sr-only"> ({tone === "bad" ? "pede acção" : "atenção"})</span>
    </>
  );
}
