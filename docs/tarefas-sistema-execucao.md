# Evolução do módulo Tarefas — sistema de execução

Documento técnico para implementação. Português de Portugal. Não substitui o código: descreve o alvo, o que já existe, e o que falta.

**Filosofia:** Auto · Execução (JARVIS de tarefas). Não dá mais trabalho — diz o que fazer agora, porquê (urgência ≠ importância), e só grava com confirmação. O financeiro já é JARVIS de caixa; este é o de execução.

**Invariantes (não negociáveis):**

1. Nunca gravar sem confirmação do utilizador (assistente e planeadores).
2. Um único estado de aplicação: `useTasks()` / Neon `ph_tasks` (`TASKS_DATABASE_URL`). Sem silo paralelo.
3. Operações básicas determinísticas no motor local. LLM só na camada opcional (fase 8), e **reutiliza** `POST /api/assist/interpret` — não criar função Vercel extra (limite Hobby).
4. `entity_id` permanece a fronteira de responsabilidade. Visão consolidada PH é **leitura cruzada**, não mistura de dono nem de permissões.
5. Eventos (`bundle === "eventos"`) não entram em planeamento, KPIs de execução nem listas do assistente de trabalho.

---

## 1. Estado actual (inventário)

### 1.1 Modelo `Task` (`src/domain/tasks.ts`)

| Campo | Existe | Notas |
|---|---|---|
| `title`, `note`, `status`, `due`, `focusToday`, `subtasks` | sim | Kanban + inbox GTD |
| `quadrant` (Eisenhower) | sim | fazer / agendar / delegar / eliminar |
| `timeboxMin` | sim | tempo **estimado**; 0 = sem limite |
| `dayBlock` | sim | manhã / tarde / noite |
| `area` | sim | tecnologia, negocios, financas, projeto, revisao |
| `projectId` | sim | liga a `ph_projects` |
| `routineId` | sim | origem da rotina semanal |
| `skillId` | sim | Experiência |
| `entityId` | sim | pessoal, cw (PDS), rove (Plural), picasso, ph |
| `impactScore` | derivado | Eisenhower + prazo + foco; **não** distingue urgência vs importância |
| prioridade explícita (baixa/média/alta/crítica) | **não** | |
| impacto / importância / esforço (4 dimensões) | **não** | esforço ≈ `timeboxMin` se preenchido |
| tempo realizado | **não** | |
| data de início (`startOn`) | **não** | `at` é captura, não início planeado |
| bloqueio | **não** | |
| responsável | **não** | painel é de um operador — **não implementar** até haver multi-user |

### 1.2 Rotina

`WEEKDAY_AREA_FOCUS` em `tasks.ts` **já é** a grelha proposta (seg/ter/qui tech 2h, qua negócios 2h, sex projecto 2h, sáb projecto+negócio 3–4h, dom revisão 30–60 min).

`ph_routines` + página `/tarefas/rotina` spawnam ocorrências. O assistente **não lê** rotina nem capacidade do dia.

### 1.3 Assistente de Tarefas

- UI: `TarefasAssistenteFab` em `TasksShell` (todas as rotas `/tarefas/*`).
- Motor: `interpretTasksChat` (`src/domain/tasksAssist.ts`) — regex + match de título.
- Capacidades hoje: consultar (hoje / atrasadas / inbox / abertas) e executar com confirmação (criar, concluir, foco, prazo, subtarefa).
- **Não faz:** organizar o dia/semana, explicar o *porquê*, cruzar rotina, alterar prioridade/quadrante, adiar em lote, visão PH.

### 1.4 UI actual

Rotas: lista por âmbito, calendário, rotina, alertas, sistema (manual). Projectos são **área separada** (`/projectos`) — correcto: projecto ≠ tarefa.

Revisão do dia (`tasksReview.ts`): inbox, 2 min, até 3 «Hoje», overdue, due na semana. É o embrião de «Meu dia», ainda por entidade isolada e sem proposta estruturada de blocos.

---

## 2. Arquitectura do assistente (alvo)

```
frase PT
  → classificar intenção (local, regras)
       consulta | criar | editar | planear | analisar | confirmar | skip
  → motor local (sempre)
       se confiança baixa ou intenção = planear_complexo / analisar_objectivos
         → opcional LLM via /api/assist/interpret (fase 8)
  → TasksAssistProposal | info | clarify
  → UI: Confirmar / Ignorar
  → applyOne() → add / update / setStatus / toggleFocusToday
  → sync Neon existente
```

**Classificador (fase 2, local):** função pura `classifyTasksIntent(text): Intent` testável, chamada **antes** dos handlers actuais. Não substituir `interpretTasksChat`; extraí-lo em ramos.

**Proposta estruturada (obrigatório em planear):** não devolver só uma lista. Forma canónica:

```
Título (1 linha)
Porquê (1–3 frases: urgência ≠ importância)
Blocos ou ranking
Patches (lista de { id, due?, focusToday?, dayBlock?, quadrant? })
Capacidade (minutos rotina vs timebox)
```

Confirmar aplica **todos** os patches numa transacção lógica no cliente (vários `update`); se um falhar, marcar failed e não fingir sucesso parcial sem o dizer.

---

## 3. Modelo de dados — o que acrescentar (fase 1)

Reutilizar o que já existe. Colunas novas só com `ALTER TABLE … ADD COLUMN IF NOT EXISTS` em `ensureTasksSchema` (`server/db.mjs`), `validateTaskInput` / `rowToTask` / `upsertTask`, `coerceTask` no cliente.

### 3.1 Campos novos (mínimos)

| Campo TS | Coluna | Tipo | Default | Para quê |
|---|---|---|---|---|
| `priority` | `priority` | `'baixa' \| 'media' \| 'alta' \| 'critica' \| ''` | `''` | declaração humana; vazia = derivar |
| `impact` | `impact` | `'baixo' \| 'medio' \| 'alto' \| ''` | `''` | contribuição para objectivos |
| `importance` | `importance` | `'baixa' \| 'media' \| 'alta' \| ''` | `''` | custo de **não** fazer |
| `actualMin` | `actual_min` | int ≥ 0 | `0` | tempo realizado (fase 6; pode ir na mesma migração, UI depois) |
| `startOn` | `start_on` | YYYY-MM-DD ou `''` | `''` | quando deve **começar** (fase 4) |
| `blockedBy` | `blocked_by` | text ≤ 240 | `''` | bloqueio (fase 7; coluna cedo, UI tarde) |

**Não criar** `estimatedMin`: usar `timeboxMin`.

**Urgência:** continuar **derivada** de `due` (`dueUrgency` já existe: overdue / today / soon / later / none). Não persistir.

### 3.2 Score de execução (substituir o uso cego de `impactScore` no assistente)

Novo módulo `src/domain/tasksPriority.ts` (puro, testável):

```
urgencyScore    ← dueUrgency (0–40)
importanceScore ← importance explícita, senão quadrant Eisenhower
impactScoreDim  ← impact explícito, senão proxy projecto/empresa
effortScore     ← timeboxMin (penaliza só como desempate, nunca como “mais importante”)
execScore       ← 0.35*urgência + 0.30*importância + 0.30*impacto − 0.05*esforço
```

Regra: **urgência alta + impacto baixo ≠ “fazer primeiro”**. O texto do *porquê* deve nomear as duas dimensões.

Tiers: `critica | alta | media | baixa` a partir de `execScore` **ou** `priority` se preenchida (priority ganha na etiqueta, o *porquê* ainda mostra as 4 dimensões).

`impactScore` actual mantém-se na Revisão/UI até a fase 2 migrar as ordenações do assistente; não apagar de uma vez.

### 3.3 Projecto vs tarefa

- **Projecto** = `ph_projects` (já existe). Progresso = `projectStats` (já existe).
- **Tarefa** = unidade executável com `projectId`.
- Não promover automaticamente um conjunto de subtarefas a projecto. O assistente pode **propor** «criar projecto e ligar estas N tarefas» (fase 5), sempre com confirmação.
- Subtarefas continuam checklist de 1 nível (`TaskSubtask`). «Divide esta tarefa» = gerar 3–7 subtarefas propostas, não um projecto.

---

## 4. Motor local — novos comandos

Ficheiro principal: `src/domain/tasksAssist.ts`. Testes: `src/domain/tasksAssist.test.ts` (criar). Cada intenção: 1–N testes de frase.

Pista de entidade: rota actual (`entityHint`) + palavras PDS/Plural/Picasso/PH/Minhas, igual ao actual.

### 4.1 Consultar (já há; alargar)

| Frase (exemplos) | Comportamento |
|---|---|
| «O que tenho hoje?» | manter `infoToday` + passar a incluir *porquê* das 3 de foco (fase 2) |
| «Mostra-me as minhas tarefas pessoais e empresariais.» | duas secções; **não** misturar IDs; totais por `entityId` |
| «O que está pendente na Plural?» | `infoOpen` scoped `rove` |
| «Como está a situação geral da PH?» | consolidado leitura: contagens por entidade + top 5 `execScore` + atrasadas (fase 5) |

### 4.2 Organizar / planear — proposta com patches

| Frase | Output | Patches ao confirmar |
|---|---|---|
| «Organiza o meu dia.» / «Distribui as minhas tarefas de hoje.» | blocos manhã/tarde/noite alinhados à rotina do weekday; ≤ capacidade `WEEKDAY_AREA_FOCUS.hours`; máx. 3 foco | `focusToday`, `dayBlock`; **não** mudar `due` salvo o utilizador pedir |
| «O que devo fazer primeiro?» | 1 tarefa + *porquê* (urgência vs importância vs impacto vs esforço) | nenhum, ou «marcar Hoje» se pedir |
| «Tenho tempo para mais tarefas hoje?» | capacidade restante = horas rotina − soma `timeboxMin` das de hoje; se timebox=0, contar 30 min proxy e **dizer** que é proxy | nenhum |
| «Planeia a minha semana.» | 5 respostas da secção 5 + grelha seg–dom | `due` e `dayBlock` **só** nas tarefas sem prazo **ou** atrasadas se a frase for reorganizar; nunca silencioso |
| «Reorganiza as tarefas atrasadas.» | lista atrasadas + sugestão de dia da rotina (área ∩ weekday) | `due` novos, confirmar em lote |
| «Move esta tarefa para sexta-feira.» | resolve tarefa (clarify se N) | `due` = próxima sexta |
| «Adia esta tarefa para a próxima semana.» | | `due` = +7 dias (se vazio, hoje+7) |

Algoritmo de dia sugerido (`suggestDayForTask`):

1. Área da tarefa (`task.area`); se vazia, inferir da entidade (pessoal+tech default tecnologia; rove → negocios; cw → financas/negocios).
2. Dias da semana cujo `WEEKDAY_AREA_FOCUS.areas` contém essa área.
3. Entre esses, o dia com menor soma de `timeboxMin` já atribuída (due nesse ymd).
4. Respeitar eventos do calendário nesse dia (somar como ocupação se tiverem `timeboxMin`).
5. Se nenhum dia couber na capacidade, propor domingo revisão **ou** «esta tarefa não cabe esta semana» — não esmagar a rotina.

### 4.3 Analisar

| Frase | Métrica |
|---|---|
| «Em que estou mais atrasado?» | entidade + área com mais overdue |
| «Quais são as tarefas que estão paradas?» | abertas com `due` vazio **e** `updatedAt` > 7 dias **ou** status `planejar`/`executar` sem avanço |
| «Que empresa tem mais tarefas pendentes?» | `openCount` por entity ≠ pessoal |
| «Estou a conseguir cumprir a minha rotina?» | rotinas activas do weekday vs tarefas `routineId` feitas hoje / área do dia vs tempo (fase 3) |
| «Quais são as minhas prioridades da semana?» | top 3 `execScore` com due na semana ∪ atrasadas ∪ focusToday |

### 4.4 Executar / gerir (além do que já há)

| Frase | Acção |
|---|---|
| «Altera a prioridade da tarefa TCC.» | se não disser o nível → clarify baixa/média/alta/crítica; `update.priority` |
| «Divide esta tarefa em subtarefas.» | se o título não sugere passos, propor 3 subtarefas genéricas a partir do título **ou** clarify «diz os passos»; `addSubtask` em lote |
| criar / concluir / foco / prazo / subtarefa | manter handlers actuais |

Confirmações em linguagem: `sim|ok|confirma|…` / `não|cancela|…` — já existem; aplicar também a propostas de **lote**.

---

## 5. Planeamento semanal (fase 4)

Não é uma tabela nova. É uma **proposta** gerada por `buildWeeklyPlan(tasks, routines, today)` em `src/domain/tasksPlan.ts`.

Cinco perguntas (sempre nesta ordem no texto da proposta):

1. O que preciso concluir esta semana? (due na semana + atrasadas)
2. Quais são as três maiores prioridades? (`execScore`, max 3, entidades misturadas **só** na leitura, etiquetadas)
3. Quanto trabalho tenho previsto? (soma `timeboxMin`; flag se 0)
4. Quais são os dias mais sobrecarregados? (due agrupado vs capacidade da rotina)
5. O que ficou pendente da semana anterior? (due < weekStart, ainda abertas)

UI: nova vista ou rota `/tarefas/planeamento` (ou vista `planeamento` em `Tarefas.tsx`). O assistente e a página **partilham** `buildWeeklyPlan`.

Aprovar = aplicar patches de `due`/`dayBlock`/`focusToday`. Recusar = zero writes.

---

## 6. UI — organização alvo (não rebentar o que existe)

Evoluir `TasksShell` / rotas; não duplicar Projectos dentro de Tarefas.

| Destino | Como chegar | Fase |
|---|---|---|
| Inbox | já existe (status inbox + revisão) | — |
| Meu dia | reforçar vista `dia` + proposta do assistente | 2 |
| Planeamento | nova rota ou vista | 4 |
| Projectos | manter `/projectos`; deep-link `?project=` já existe | 5 só leitura cruzada |
| Empresas | nav por `entityId` já existe; **hub consolidado** `/tarefas/ph` ou secção no assistente | 5 |
| Desempenho | `/tarefas/desempenho` | 6 |
| Assistente | FAB actual em todas as páginas de tarefas | contínuo |

Picasso’s e PH continuam entidades próprias. «Visão PH» = agregação opcional no assistente + página resumo, **não** fundir `entity_id`.

---

## 7. Desempenho (fase 6)

Página de leitura. Sem writes. Derivado do ledger de tarefas (status + `updatedAt` + `due` + `timeboxMin`/`actualMin`).

| Indicador | Definição v1 |
|---|---|
| Taxa de conclusão | feitas com `updatedAt` no período / (feitas no período + ainda abertas que tinham `due` no período) |
| Atrasadas | `tasksOverdue` |
| Consistência | dias do período com ≥1 feita **ou** rotina `doneYmd` |
| Tempo de execução | soma `actualMin` se >0 senão `timeboxMin` das feitas (legendas: «estimado» vs «registado») |
| Projectos activos | `ph_projects` não feitos + tarefas abertas |
| Taxa de abandono | passaram por `executar` e voltaram a `para_fazer`/`inbox` — **adiar** até haver histórico de status; v1: abertas em `executar` com `updatedAt` > 14 dias |

Filtros: dia / semana / mês / entidade / área. Sem cron novo.

---

## 8. Fases de implementação

Cada fase: código + testes unitários do motor + verificação manual na UI. Não avançar fase se a anterior não cumprir os critérios.

### Fase 1 — Prioridades e tempo estimado (muito alta)

- Colunas `priority`, `impact`, `importance` (+ `actual_min`, `start_on`, `blocked_by` vazios).
- UI na ficha da tarefa: prioridade, impacto, importância; `timeboxMin` já está — tornar visível no cartão se >0.
- `tasksPriority.ts` + testes (urgência ≠ importância).
- Assistente: «altera a prioridade de X»; «o que devo fazer primeiro?» usa `execScore` e explica.
- **Não** obrigar preenchimento: vazio = derivar.

### Fase 2 — Planeamento diário inteligente (muito alta)

- `classifyTasksIntent` + `buildDailyPlan`.
- Comandos: organiza o dia, distribui hoje, tenho tempo para mais.
- Proposta estruturada + patches `focusToday`/`dayBlock`.
- Capacidade do dia via `WEEKDAY_AREA_FOCUS` (ainda sem cruzar `ph_routines` além da grelha).
- Testes de frases e de capacidade (ex. 2h rotina, 3×60 min → recusar a 3.ª ou marcar overflow).

### Fase 3 — Integração com rotina (muito alta)

- `buildDailyPlan` / `suggestDayForTask` lêem rotinas activas (`useRoutines`) além da grelha.
- «Estou a cumprir a rotina?»
- JS/tech → seg/ter/qui; comercial Plural (`area=negocios` ou entity rove) → qua/sáb.
- Não spawnar rotinas novas a partir do assistente nesta fase.

### Fase 4 — Planeamento semanal (alta)

- `buildWeeklyPlan` + UI Planeamento + comandos de semana / reorganizar atrasadas / mover para sexta / adiar semana.
- Confirmação em lote. `due` original intacto até confirmar.
- `startOn` opcional na UI.

### Fase 5 — Visão consolidada PH (alta)

- Intent «situação geral PH / pendente Plural / prioridades PDS / qual empresa mais atrasada».
- Página ou painel resumo: 4 colunas (Pessoal, PDS, Plural, Picasso’s/PH) com open / overdue / top 3 — **sem** juntar numa única lista editável.
- Ligação a projectos: progresso já em `projectStats`.

### Fase 6 — Dashboard desempenho (alta)

- Rota `/tarefas/desempenho`.
- `actualMin`: incrementar quando o timer de foco termina (se o utilizador confirmar «registar X min») — ainda confirmação.
- Relatórios por período/entidade/área.

### Fase 7 — Bloqueios e dependências (média)

- UI `blockedBy`.
- Assistente: «está bloqueada porque…»; filtrar «paradas».
- Dependências entre tarefas: **não** nesta fase (grafo). Só texto de bloqueio.

### Fase 8 — LLM opcional (média)

- Se `classify` = planear_complexo / objectivos e `/api/assist/interpret` configured: o LLM devolve **JSON de proposta** no mesmo tipo `TasksAssistProposal`, validado pelo motor local (ids têm de existir, entity_id não muda sem pedido explícito, sem deletes).
- Fallback: motor local.
- Sem função Vercel nova.

---

## 9. Ficheiros a tocar (orientação)

| Área | Ficheiros |
|---|---|
| Schema / API | `server/db.mjs`, `api/tasks/[[...slug]].mjs` (já genérico se o payload crescer) |
| Domínio | `src/domain/tasks.ts`, `tasksAssist.ts`, **novo** `tasksPriority.ts`, **novo** `tasksPlan.ts` |
| Store | `src/domain/tasksStore.tsx` (`update` já aceita patch parcial — alargar Pick) |
| UI assistente | `src/pages/TarefasAssistente.tsx` (render de proposta estruturada / lote) |
| UI tarefa | `src/pages/Tarefas.tsx` ficha |
| Rotas | `src/App.tsx`, `src/ui/TasksShell.tsx` |
| Testes | `tasksPriority.test.ts`, `tasksPlan.test.ts`, `tasksAssist.test.ts` |

Não: cron novo, tabela de snapshots de tarefas, misturar `DATABASE_URL` financeiro com `TASKS_DATABASE_URL`.

---

## 10. Critérios de aceite globais

- Frases de consulta **não** chamam LLM.
- Qualquer alteração a `due` / `focusToday` / `priority` / subtarefas pelo assistente exige Confirmar.
- Teste: tarefa urgente de baixo impacto **não** fica acima de tarefa importante com prazo esta semana, salvo `priority: critica` explícita.
- Teste: «organiza o meu dia» em quarta só empurra `area=negocios` (e afins) para o bloco do dia, e explica se uma tarefa de tecnologia ficou para outro dia.
- Pessoal e empresas nunca partilham o mesmo `entity_id`; o consolidado é só agregação.
- Hobby: zero endpoints novos até fase 8 (e aí reutilizar interpret).

---

## 11. Fora de âmbito (v1–v6)

- Multi-user / responsável.
- Grafo de dependências.
- Substituição do Kanban/GTD.
- Auto-reschedule sem confirmação.
- Fundir Projectos dentro de Tarefas.
- Notificações novas além das de `/tarefas/alertas`.

---

## 12. Ordem de execução para o agente de código

Começar **só fase 1**, com testes verdes, depois parar para revisão humana. Não implementar fases 2–8 no mesmo PR.
