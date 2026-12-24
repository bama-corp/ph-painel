/** Faixa de métricas no topo das páginas da Experiência. */
export function ExperienciaMetrics({
  items,
}: {
  items: { label: string; value: string | number; hot?: boolean }[];
}) {
  return (
    <dl className="xp-metrics" aria-label="Resumo">
      {items.map((m) => (
        <div key={m.label} className="xp-metric">
          <dt className="eyebrow">{m.label}</dt>
          <dd className={`xp-metric-val ${m.hot ? "text-live" : ""}`}>{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}