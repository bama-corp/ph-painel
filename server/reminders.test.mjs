import { describe, expect, it } from "vitest";
import { currentReminders, reminderChanges, tomorrowReminders } from "./reminders.mjs";

// Quarta, 28 Out 2026, 09:00 em Luanda (o cron das 07:00 UTC já correu).
const opts = { now: new Date("2026-10-28T08:00:00Z"), offsetMin: 60 };
const rotina = (over = {}) => ({
  id: "r1",
  title: "Leitura",
  weekday: 2,
  active: true,
  startsAt: "20:00",
  dayBlock: "noite",
  timeboxMin: 25,
  doneYmd: "",
  ...over,
});
const evento = (over = {}) => ({
  id: "t1",
  title: "Reunião",
  due: "2026-10-28",
  status: "planejar",
  note: "@hora 15:00\n@local Talatona",
  ...over,
});

describe("lembretes", () => {
  it("mudar a hora substitui o mesmo lembrete", () => {
    const { publish, cancel } = reminderChanges(
      { routines: [rotina()] },
      { routines: [rotina({ startsAt: "21:30" })] },
      opts,
    );
    expect(cancel).toEqual([]);
    expect(publish).toHaveLength(1);
    expect(publish[0].id).toBe("ph-r-2026-10-28-r1");
    expect(publish[0].at).toBe("2026-10-28T20:30:00Z");
  });

  it("feita, pausada, apagada ou já passada: cancela", () => {
    for (const after of [
      [rotina({ doneYmd: "2026-10-28" })],
      [rotina({ active: false })],
      [rotina({ startsAt: "08:00" })],
      [],
    ]) {
      const r = reminderChanges({ routines: [rotina()] }, { routines: after }, opts);
      expect(r).toEqual({ publish: [], cancel: ["ph-r-2026-10-28-r1"] });
    }
  });

  it("sem mudança de hora nem de texto não envia nada", () => {
    const r = reminderChanges({ routines: [rotina()] }, { routines: [rotina({ sortOrder: 4 })] }, opts);
    expect(r).toEqual({ publish: [], cancel: [] });
  });

  it("amanhã só entra depois do cron", () => {
    const amanha = { routines: [rotina({ weekday: 3 })] };
    expect(currentReminders(amanha, opts)).toHaveLength(1);
    const cedo = { ...opts, now: new Date("2026-10-28T05:00:00Z") };
    expect(currentReminders(amanha, cedo)).toHaveLength(0);
    expect(tomorrowReminders(amanha, cedo)).toHaveLength(1);
  });

  it("evento com hora avisa 30 minutos antes; sem hora, não", () => {
    const [m] = currentReminders({ events: [evento()] }, opts);
    expect(m.at).toBe("2026-10-28T13:30:00Z");
    expect(m.text).toContain("15:00 · Talatona");
    expect(currentReminders({ events: [evento({ note: "sem hora" })] }, opts)).toEqual([]);
  });
});
