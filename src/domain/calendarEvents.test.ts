import { describe, expect, it } from "vitest";
import { EVENT_BUNDLE } from "./tasks";
import type { Task } from "./tasks";
import {
  EVENT_LEAD_MIN,
  eventAlertPhase,
  eventStartMs,
  formatEventCountdown,
  upcomingTimedEvents,
} from "./calendarEvents";

function ev(partial: Partial<Task> & Pick<Task, "id" | "due">): Task {
  return {
    id: partial.id,
    title: partial.title ?? "Meet",
    note: partial.note ?? "@hora 10:00\n",
    status: partial.status ?? "planejar",
    due: partial.due,
    entityId: "pessoal",
    bundle: EVENT_BUNDLE,
    quadrant: "agendar",
    focusToday: false,
    createdAt: "2026-01-01",
    updatedAt: partial.updatedAt ?? "2026-01-01T00:00:00Z",
    ...partial,
  } as Task;
}

describe("calendarEvents", () => {
  it("interpreta data e hora no calendário local do dispositivo", () => {
    const ms = eventStartMs("2026-06-15", "10:00");
    expect(ms).toBe(new Date(2026, 5, 15, 10, 0, 0, 0).getTime());
  });

  it("fases de alerta", () => {
    const start = Date.parse("2026-06-15T09:00:00.000Z");
    expect(eventAlertPhase(start, start - (EVENT_LEAD_MIN - 5) * 60_000)).toBe("lead");
    expect(eventAlertPhase(start, start - 2 * 60_000)).toBe("now");
    expect(eventAlertPhase(start, start - 90 * 60_000)).toBe("soon");
    expect(eventAlertPhase(start, start - 3 * 60 * 60_000)).toBe(null);
  });

  it("lista próximos eventos", () => {
    const now = Date.parse("2026-06-14T12:00:00.000Z");
    const tasks = [
      ev({ id: "a", due: "2026-06-14", note: "@hora 15:00\n", updatedAt: "1" }),
      ev({ id: "b", due: "2026-06-28", note: "@hora 09:00\n", updatedAt: "2" }),
      ev({ id: "c", due: "2026-06-14", note: "sem hora\n", updatedAt: "3" }),
    ];
    const up = upcomingTimedEvents(tasks, now, { days: 7, limit: 5 });
    expect(up.map((r) => r.task.id)).toEqual(["a"]);
  });

  it("texto de contagem", () => {
    expect(formatEventCountdown(25)).toBe("daqui a 25 min");
    expect(formatEventCountdown(0)).toBe("agora");
  });
});