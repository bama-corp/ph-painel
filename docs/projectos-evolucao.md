# Evolução do módulo Projectos (PH)

## Schema v2 (Fase 1)

| Campo | Onde | Notas |
|---|---|---|
| `version` | JSON | Sempre `2` após migração |
| `category`, `priority`, `startsAt` | JSON + Neon | Prioridade 1–5 ou `null` |
| `plan` | JSON + Neon (`JSONB`) | Objectivos, KPIs, riscos, finança planeada, etc. |
| `phases[]` | JSON + Neon | `state`, `weight`, entregáveis; `done` mantém a UI actual |

Chave local inalterada: `ph-projectos-v1`. API: `/api/projects` (Neon `TASKS_DATABASE_URL`).

## Progresso (`src/domain/projectProgress.ts`)

1. **Tarefas** — mesmo critério que `projectStats` (subtasks sem dupla contagem).
2. **Fases** — % concluídas; com `weight`, média ponderada.
3. **Global** — se há fases → fases; senão se há tarefas → tarefas; senão `null`.

## Gerar estrutura

- `POST /api/projects/estrutura` — corpo `{ id, hint?, project? }`; devolve `options[]` (5 propostas) + `structure` (primeira, compat.).
- No cliente, `structureToPlan` reparte prazos: `startsAt` (ou hoje) → `due` do projecto nas fases; tarefas dentro de cada fase.
- Em produção (Vercel), `POST /api/projects/:id/estrutura` é reescrito para `estrutura?id=` (`vercel.json`), para bundles antigos e limite de routing.
- O cliente grava fases no projecto e cria tarefas com `projectId` + `phaseId`.

## Próximas fases

- Fase 2: UI de planeamento completa, histórico.
- Fase 3: `projectFinance` completo, alertas `projectAttention`.
- Fase 4: dashboard, separadores na ficha, calendário/Gantt.
- Fase 5: assistente determinístico + LLM opcional.

`server/projectSchema.mjs` deve manter-se alinhado com `src/domain/projectPlan.ts`.