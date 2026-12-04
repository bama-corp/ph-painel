import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CATALOG_KIND_LABEL,
  type CatalogItem,
  type CatalogKind,
} from "../domain/roadmapShCatalog";
import {
  CATALOG_PAGE_SIZE,
  fetchExperienciaCatalog,
  fetchExperienciaRoadmapDetail,
  syncExperienciaCatalog,
} from "../domain/roadmapShCatalogRemote";
import {
  draftSkillFromCatalogItem,
  findActiveSkillByCatalogSlug,
} from "../domain/experiencia";
import {
  buildStarterSkillRoadmap,
  upsertSkillRoadmap,
} from "../domain/experienciaRoadmap";
import { useExperiencia } from "../domain/experienciaStore";
import {
  draftProjectFromCatalogItem,
  findProjectByCatalogSlug,
} from "../domain/projects";
import { useProjects } from "../domain/projectsStore";
import { formatDatePt } from "../domain/money";
import { PageHeader, Section } from "../ui/Page";

type FilterKind = "" | CatalogKind;

const FILTERS: { value: FilterKind; label: string }[] = [
  { value: "", label: "Todos" },
  { value: "roadmap", label: "Roadmaps" },
  { value: "project", label: "Projects" },
  { value: "guide", label: "Guides" },
];

function formatSyncedAt(iso: string | null | undefined) {
  if (!iso) return "ainda sem sync";
  const day = iso.slice(0, 10);
  const time = iso.slice(11, 16);
  return `${formatDatePt(day)}${time ? ` · ${time}` : ""}`;
}

export function ExperienciaBiblioteca() {
  const navigate = useNavigate();
  const { state, add } = useExperiencia();
  const { projects, add: addProject } = useProjects();
  /** Arranca em Roadmaps — página mais leve que «Todos». */
  const [kind, setKind] = useState<FilterKind>("roadmap");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState({ roadmap: 0, project: 0, guide: 0, total: 0 });
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [topics, setTopics] = useState<{ id: string; label: string }[]>([]);
  const [msg, setMsg] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  const existingSlugs = useMemo(() => {
    const set = new Set<string>();
    for (const s of state.skills) {
      if (s.active && s.roadmapSource?.slug) set.add(s.roadmapSource.slug);
    }
    return set;
  }, [state.skills]);

  const existingProjectSlugs = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) {
      if (p.catalogSlug && p.status !== "fechado") set.add(p.catalogSlug);
    }
    return set;
  }, [projects]);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q.trim()), 280);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr("");
      const r = await fetchExperienciaCatalog({
        kind: kind || undefined,
        q: qDebounced || undefined,
        limit: CATALOG_PAGE_SIZE,
        offset: 0,
      });
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setErr(r.reason);
        setItems([]);
        setHasMore(false);
        return;
      }
      setItems(r.items);
      setHasMore(r.hasMore);
      setCounts(r.counts);
      setSyncedAt(r.syncedAt ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, qDebounced, reloadToken]);

  async function onLoadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setErr("");
    const r = await fetchExperienciaCatalog({
      kind: kind || undefined,
      q: qDebounced || undefined,
      limit: CATALOG_PAGE_SIZE,
      offset: items.length,
    });
    setLoadingMore(false);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setItems((prev) => {
      const seen = new Set(prev.map((i) => `${i.kind}:${i.id}`));
      const extra = r.items.filter((i) => !seen.has(`${i.kind}:${i.id}`));
      return [...prev, ...extra];
    });
    setHasMore(r.hasMore);
    setCounts(r.counts);
    setSyncedAt(r.syncedAt ?? null);
  }

  async function onSyncCatalog() {
    setSyncing(true);
    setErr("");
    const r = await syncExperienciaCatalog();
    setSyncing(false);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setCounts(r.counts);
    setSyncedAt(r.syncedAt);
    setReloadToken((n) => n + 1);
  }

  async function toggleRoadmapTopics(item: CatalogItem) {
    if (item.kind !== "roadmap") return;
    if (openId === item.id) {
      setOpenId(null);
      setTopics([]);
      return;
    }
    setOpenId(item.id);
    setTopics([]);
    setTopicsLoading(true);
    const r = await fetchExperienciaRoadmapDetail(item.id);
    setTopicsLoading(false);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setTopics(r.roadmap.topics.slice(0, 40).map((t) => ({ id: t.id, label: t.label })));
  }

  async function useAsSkill(item: CatalogItem) {
    const existing = findActiveSkillByCatalogSlug(state, item.id);
    if (existing) {
      setMsg(`Já tens a skill «${existing.name}». A abrir Skills…`);
      navigate("/experiencia");
      return;
    }

    setCreatingId(`skill-${item.kind}-${item.id}`);
    setMsg("");
    setErr("");

    let topicLabels: { id: string; label: string }[] = [];
    if (item.kind === "roadmap") {
      const detail = await fetchExperienciaRoadmapDetail(item.id);
      if (detail.ok) {
        topicLabels = detail.roadmap.topics.slice(0, 6).map((t) => ({
          id: t.id,
          label: t.label,
        }));
      }
    }

    const draft = draftSkillFromCatalogItem(item);
    const r = add(draft);
    setCreatingId(null);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }

    upsertSkillRoadmap(
      r.id,
      buildStarterSkillRoadmap({
        skillId: r.id,
        title: item.title,
        topics: topicLabels,
        sourceUrl: item.url,
      }),
    );

    setMsg(`Skill «${draft.name}» criada (nível 1 · Iniciante).`);
    navigate("/experiencia");
  }

  async function useAsProject(item: CatalogItem) {
    const existing = findProjectByCatalogSlug(projects, item.id);
    if (existing) {
      setMsg(`Já tens o projecto «${existing.name}».`);
      navigate(`/projectos/${existing.id}`);
      return;
    }

    setCreatingId(`proj-${item.kind}-${item.id}`);
    setMsg("");
    setErr("");

    let skillId = findActiveSkillByCatalogSlug(state, item.id)?.id ?? "";
    if (!skillId) {
      const draft = draftSkillFromCatalogItem(item);
      const skillR = add(draft);
      if (skillR.ok) {
        skillId = skillR.id;
        if (item.kind === "roadmap") {
          const detail = await fetchExperienciaRoadmapDetail(item.id);
          const topicLabels = detail.ok
            ? detail.roadmap.topics.slice(0, 6).map((t) => ({ id: t.id, label: t.label }))
            : [];
          upsertSkillRoadmap(
            skillR.id,
            buildStarterSkillRoadmap({
              skillId: skillR.id,
              title: item.title,
              topics: topicLabels,
              sourceUrl: item.url,
            }),
          );
        }
      }
    }

    const draft = draftProjectFromCatalogItem(item);
    const r = addProject({ ...draft, skillId, status: "activo" });
    setCreatingId(null);
    if (!r.ok) {
      setErr(r.reason);
      return;
    }
    setMsg(`Projecto «${draft.name}» criado no PH.`);
    navigate(`/projectos/${r.id}`);
  }

  return (
    <>
      <PageHeader title="Biblioteca" mark="moss">
        Catálogo PH — escolhe um item e usa essa skill: cria a skill na Experiência com nível 1,
        marco para o 2 e plano inicial.
      </PageHeader>

      <dl className="mt-10 grid gap-6 border-y border-ink/12 py-6 sm:grid-cols-4">
        <div>
          <dt className="eyebrow">Total</dt>
          <dd className="mt-1 font-display text-2xl font-semibold">{counts.total}</dd>
        </div>
        <div>
          <dt className="eyebrow">Roadmaps</dt>
          <dd className="mt-1 font-display text-2xl font-semibold">{counts.roadmap}</dd>
        </div>
        <div>
          <dt className="eyebrow">Projects</dt>
          <dd className="mt-1 font-display text-2xl font-semibold">{counts.project}</dd>
        </div>
        <div>
          <dt className="eyebrow">Guides</dt>
          <dd className="mt-1 font-display text-2xl font-semibold">{counts.guide}</dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.72rem] text-ink/40">
          Fonte PH · última sync {formatSyncedAt(syncedAt)}
        </p>
        <button
          type="button"
          className="btn-ghost text-xs uppercase tracking-[0.12em]"
          disabled={syncing || loading}
          onClick={() => void onSyncCatalog()}
        >
          {syncing ? "A actualizar…" : "Actualizar catálogo"}
        </button>
      </div>

      <Section title="Filtros" mark="moss" className="mt-12" hint="Dados no Neon PH.">
        <div className="flex flex-wrap items-end gap-3">
          <div className="app-seg-row sm:flex sm:flex-wrap sm:gap-2" role="tablist" aria-label="Tipo">
            {FILTERS.map((f) => (
              <button
                key={f.value || "all"}
                type="button"
                role="tab"
                aria-selected={kind === f.value}
                className={`app-seg sm:min-h-9 sm:rounded-none sm:px-3 sm:text-xs ${
                  kind === f.value
                    ? "app-seg-active sm:border sm:border-moss sm:bg-transparent sm:text-moss"
                    : "sm:border sm:border-ink/15 sm:bg-transparent sm:text-ink/45"
                }`}
                onClick={() => setKind(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <label className="field-label min-w-[12rem] flex-1">
            Pesquisa
            <input
              className="field text-sm font-normal normal-case tracking-normal text-ink"
              placeholder="ex. typescript · react · cv"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        {msg ? <p className="mt-2 text-sm text-ink/55">{msg}</p> : null}
        {err ? <p className="mt-2 text-sm text-rust">{err}</p> : null}
      </Section>

      {loading && items.length === 0 ? (
        <p className="mt-10 text-sm text-ink/45">A carregar catálogo…</p>
      ) : items.length === 0 ? (
        <p className="mt-10 text-sm text-ink/45">Nenhum resultado.</p>
      ) : (
        <ul className={`mt-10 space-y-0 ${loading ? "opacity-60" : ""}`}>
          {items.map((item) => {
            const busySkill = creatingId === `skill-${item.kind}-${item.id}`;
            const busyProj = creatingId === `proj-${item.kind}-${item.id}`;
            const busy = busySkill || busyProj;
            const already = existingSlugs.has(item.id);
            const alreadyProj = existingProjectSlugs.has(item.id);
            return (
              <li key={`${item.kind}-${item.id}`} className="border-b border-ink/[0.08] py-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.65rem] uppercase tracking-[0.14em] text-ink/40">
                      {CATALOG_KIND_LABEL[item.kind]}
                      {already ? " · já na Experiência" : ""}
                      {alreadyProj ? " · já em Projectos" : ""}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold text-ink">{item.title}</h3>
                    {item.description ? (
                      <p className="mt-1.5 text-sm text-ink/55 line-clamp-3">{item.description}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs uppercase tracking-[0.12em] text-ink/35 hover:text-ink"
                    >
                      Origem roadmap.sh
                    </a>
                    {item.kind === "roadmap" ? (
                      <button
                        type="button"
                        className="text-xs uppercase tracking-[0.12em] text-ink/40 hover:text-ink"
                        onClick={() => void toggleRoadmapTopics(item)}
                      >
                        {openId === item.id ? "Ocultar tópicos" : "Ver tópicos"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="text-xs uppercase tracking-[0.12em] text-moss hover:text-ink disabled:opacity-40"
                      disabled={busy}
                      onClick={() => void useAsSkill(item)}
                    >
                      {busySkill ? "A criar…" : already ? "Abrir skill" : "Usar essa skill"}
                    </button>
                    <button
                      type="button"
                      className="text-xs uppercase tracking-[0.12em] text-copper hover:text-ink disabled:opacity-40"
                      disabled={busy}
                      onClick={() => void useAsProject(item)}
                    >
                      {busyProj
                        ? "A criar…"
                        : alreadyProj
                          ? "Abrir projecto"
                          : "Criar projecto PH"}
                    </button>
                  </div>
                </div>
                {openId === item.id ? (
                  <div className="mt-4 border border-ink/10 px-3 py-3">
                    {topicsLoading ? (
                      <p className="text-sm text-ink/45">A carregar tópicos…</p>
                    ) : topics.length === 0 ? (
                      <p className="text-sm text-ink/45">Sem tópicos neste roadmap.</p>
                    ) : (
                      <ul className="columns-1 gap-x-8 sm:columns-2">
                        {topics.map((t) => (
                          <li
                            key={t.id}
                            className="mb-1.5 break-inside-avoid text-[0.78rem] text-ink/60"
                          >
                            {t.label}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && items.length > 0 ? (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            className="btn-ghost text-sm uppercase tracking-[0.12em]"
            disabled={loadingMore || loading}
            onClick={() => void onLoadMore()}
          >
            {loadingMore ? "A carregar…" : "Mostrar mais"}
          </button>
        </div>
      ) : null}
    </>
  );
}
