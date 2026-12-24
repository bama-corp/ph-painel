/**
 * Lembretes à hora certa no ntfy (rotinas e eventos do calendário).
 *
 * Cada lembrete tem um identificador fixo por dia: voltar a publicar com o mesmo substitui o que
 * estava agendado, e apagar cancela-o. Assim, mudar uma hora no painel acerta logo o lembrete.
 * O cron diário continua a tratar do dia seguinte.
 */
import { listEvents, listRoutines } from "./db.mjs";
import {
  addDaysYmd,
  cancelReminder,
  isoWeekdayFromYmd,
  notifyOffsetMin,
  routineReminderFor,
  sendRoutineReminder,
  zonedStamp,
  zonedYmd,
} from "./notify.mjs";

/** Hora UTC do cron em vercel.json: antes dela, o dia seguinte ainda não foi agendado. */
const CRON_HOUR_UTC = 7;
export const EVENT_LEAD_MIN = 30;

const HHMM = /^\d{2}:\d{2}$/;

/** O ntfy só aceita letras, números, «-» e «_», até 64 caracteres. */
function sequenceId(kind, ymd, id) {
  const clean = String(id).replace(/[^A-Za-z0-9_-]/g, "_");
  return `ph-${kind}-${ymd}-${clean}`.slice(0, 64);
}

function eventTime(note) {
  return /^@hora\s+(\d{2}:\d{2})\s*$/m.exec(String(note || ""))?.[1] ?? "";
}

function eventPlace(note) {
  return /^@local\s+(.*)$/m.exec(String(note || ""))?.[1]?.trim() ?? "";
}

function plannedFor(ymd, { routines = [], events = [] }, nowMs, offsetMin) {
  const wd = isoWeekdayFromYmd(ymd);
  const click = (process.env.NOTIFY_CLICK_URL || "").trim() || undefined;
  const out = [];
  for (const r of routines) {
    if (!r || r.active === false || Number(r.weekday) !== wd) continue;
    if (!HHMM.test(String(r.startsAt || "")) || r.doneYmd === ymd) continue;
    out.push({
      ...routineReminderFor(r, ymd, offsetMin),
      id: sequenceId("r", ymd, r.id ?? r.title),
    });
  }
  for (const e of events) {
    const time = eventTime(e?.note);
    if (!e || e.due !== ymd || e.status === "feita" || !HHMM.test(time)) continue;
    const at = zonedStamp(ymd, time, offsetMin) - EVENT_LEAD_MIN * 60_000;
    const place = eventPlace(e.note);
    out.push({
      id: sequenceId("e", ymd, e.id),
      text: [String(e.title || "").trim(), [time, place].filter(Boolean).join(" · ")].join("\n"),
      title: `Evento daqui a ${EVENT_LEAD_MIN} min · ${time}`,
      priority: "high",
      tags: "calendar",
      at: new Date(at).toISOString().replace(/\.\d{3}Z$/, "Z"),
      click,
    });
  }
  return out.filter((m) => Date.parse(m.at) > nowMs + 60_000);
}

function clock(opts) {
  const now = opts.now instanceof Date ? opts.now : new Date(opts.now ?? Date.now());
  const offsetMin = Number.isFinite(opts.offsetMin) ? opts.offsetMin : notifyOffsetMin();
  return { now, offsetMin, today: zonedYmd(now, offsetMin) };
}

/** Tudo o que o cron agenda: o dia de amanhã. */
export function tomorrowReminders(data, opts = {}) {
  const { now, offsetMin, today } = clock(opts);
  return plannedFor(addDaysYmd(today, 1), data, now.getTime(), offsetMin);
}

/** O que já devia estar agendado neste momento: o resto de hoje e, depois do cron, amanhã. */
export function currentReminders(data, opts = {}) {
  const { now, offsetMin, today } = clock(opts);
  const list = plannedFor(today, data, now.getTime(), offsetMin);
  if (now.getUTCHours() >= CRON_HOUR_UTC) list.push(...tomorrowReminders(data, opts));
  return list;
}

/** Só o que mudou: `publish` cria ou substitui, `cancel` retira. */
export function reminderChanges(before, after, opts = {}) {
  const old = new Map(currentReminders(before, opts).map((m) => [m.id, m]));
  const next = currentReminders(after, opts);
  const keep = new Set(next.map((m) => m.id));
  return {
    publish: next.filter((m) => {
      const o = old.get(m.id);
      return !o || o.at !== m.at || o.text !== m.text;
    }),
    cancel: [...old.keys()].filter((id) => !keep.has(id)),
  };
}

export async function deliverReminders(list) {
  const results = await Promise.all(list.map((m) => sendRoutineReminder(m)));
  return {
    planned: list.length,
    sent: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
  };
}

/**
 * Corre `save` e acerta os lembretes com a diferença entre antes e depois.
 * Uma falha no ntfy nunca impede a gravação.
 */
async function saving(load, save, relevant = () => true) {
  if (!(process.env.NTFY_TOPIC || "").trim()) return save();
  const before = await load().catch(() => null);
  const result = await save();
  try {
    if (before && relevant(before)) {
      const { publish, cancel } = reminderChanges(before, await load());
      await Promise.all([deliverReminders(publish), ...cancel.map((id) => cancelReminder(id))]);
    }
  } catch (e) {
    console.error("lembretes:", e.message || e);
  }
  return result;
}

export function savingRoutines(sql, save) {
  return saving(async () => ({ routines: await listRoutines(sql) }), save);
}

/** `tasks` = o que vai ser gravado ou apagado; só os eventos têm lembrete. */
export function savingTasks(sql, tasks, save) {
  const ids = new Set(tasks.map((t) => String(t?.id ?? "")));
  return saving(
    async () => ({ events: await listEvents(sql) }),
    save,
    (before) =>
      tasks.some((t) => t?.bundle === "eventos") || before.events.some((e) => ids.has(e.id)),
  );
}
