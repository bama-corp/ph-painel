import { useEffect, useRef } from "react";
import {
  EVENT_LEAD_MIN,
  eventAlertPhase,
  formatEventCountdown,
  openTimedEvents,
  reminderDedupeKey,
} from "../domain/calendarEvents";
import { loadDeviceNotifyPrefs, showDeviceNotification } from "../domain/deviceNotify";
import type { Task } from "../domain/tasks";

const FIRED_KEY = "ph-event-remind-fired-v1";
const TICK_MS = 30_000;

function loadFired(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveFired(set: Set<string>) {
  const arr = [...set].slice(-200);
  localStorage.setItem(FIRED_KEY, JSON.stringify(arr));
}

function markFired(set: Set<string>, key: string) {
  set.add(key);
  saveFired(set);
}

/** Lembretes no browser: 30 min antes e no início (enquanto o painel estiver aberto). */
export function useEventReminders(tasks: Task[]) {
  const firedRef = useRef(loadFired());

  useEffect(() => {
    function tick() {
      if (!loadDeviceNotifyPrefs().enabled) return;
      const now = Date.now();
      const fired = firedRef.current;

      for (const row of openTimedEvents(tasks)) {
        const phase = eventAlertPhase(row.startMs, now);
        const mins = Math.round((row.startMs - now) / 60_000);

        if (phase === "lead") {
          const key = reminderDedupeKey(row.task, "lead");
          if (fired.has(key)) continue;
          const place = row.place ? ` · ${row.place}` : "";
          showDeviceNotification(
            `Evento · ${EVENT_LEAD_MIN} min`,
            `${row.task.title}\n${row.time}${place}`,
            { tag: `ph-event-${row.task.id}-lead` },
          );
          markFired(fired, key);
        }

        if (phase === "now" && mins <= 0 && mins >= -5) {
          const key = reminderDedupeKey(row.task, "start");
          if (fired.has(key)) continue;
          const place = row.place ? ` · ${row.place}` : "";
          showDeviceNotification(`Agora · ${row.time}`, `${row.task.title}${place}`, {
            tag: `ph-event-${row.task.id}-start`,
          });
          markFired(fired, key);
        }
      }
    }

    tick();
    const id = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(id);
  }, [tasks]);
}

/** Texto curto para banners in-app (não precisa de permissão). */
export function eventAlertHeadline(
  title: string,
  time: string,
  startMs: number,
  now = Date.now(),
): string {
  const phase = eventAlertPhase(startMs, now);
  if (phase === "now") return `Agora: ${title} (${time})`;
  if (phase === "lead") return `${formatEventCountdown(Math.round((startMs - now) / 60_000))}: ${title}`;
  if (phase === "soon") return `${formatEventCountdown(Math.round((startMs - now) / 60_000))} · ${title}`;
  return title;
}