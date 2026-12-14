import { describe, expect, test } from "bun:test";
import {
  HOLIDAY_ALERT_WINDOW_DAYS,
  HOLIDAYS_MX,
  holidayCountdownText,
  holidayDaysUntil,
  holidayShortLabel,
  pickHolidayAlert,
} from "../src/web/facil_logic.js";

const d = (iso: string) => new Date(`${iso}T12:00:00`);

describe("holidayDaysUntil: próxima ocurrencia y repetición anual", () => {
  test("misma fecha = hoy (0)", () => {
    expect(holidayDaysUntil(12, 25, d("2026-12-25"))).toBe(0);
  });
  test("dentro del mismo año", () => {
    expect(holidayDaysUntil(12, 25, d("2026-12-14"))).toBe(11);
  });
  test("ya pasó este año → cuenta el año siguiente (Año Nuevo)", () => {
    expect(holidayDaysUntil(1, 1, d("2026-12-30"))).toBe(2);
    expect(holidayDaysUntil(1, 1, d("2026-01-02"))).toBe(364);
  });
  test("cruza fin de año sin límites raros", () => {
    expect(holidayDaysUntil(12, 31, d("2026-12-24"))).toBe(7);
  });
  test("fecha inválida → null", () => {
    expect(holidayDaysUntil(13, 1, d("2026-12-01"))).toBeNull();
    expect(holidayDaysUntil(2, 30, d("2026-12-01"))).toBeNull();
  });
});

describe("pickHolidayAlert: ventana de 7 días", () => {
  test("fuera de la ventana no alerta", () => {
    // 14 dic: Nochebuena a 10 días, Navidad a 11, Fin de año a 17.
    expect(pickHolidayAlert({ special: [], answeredNormal: [], reminderDone: [], today: d("2026-12-14") })).toBeNull();
  });
  test("elige el festivo más cercano dentro de la ventana", () => {
    // 21 dic: Nochebuena a 3 días, Navidad a 4.
    const a = pickHolidayAlert({ special: [], today: d("2026-12-21") });
    expect(a).not.toBeNull();
    expect(a!.month).toBe(12);
    expect(a!.day).toBe(24);
    expect(a!.daysUntil).toBe(3);
    expect(a!.isReminder).toBe(false);
    expect(a!.iso).toBe("2026-12-24");
  });
  test("exactamente 7 días sí alerta; 8 ya no", () => {
    expect(pickHolidayAlert({ today: d("2026-12-17") })!.day).toBe(24);
    expect(pickHolidayAlert({ today: d("2026-12-16") })).toBeNull();
  });
  test("el día anterior es recordatorio; el mismo día también", () => {
    const v = pickHolidayAlert({ today: d("2026-12-23") });
    expect(v!.day).toBe(24);
    expect(v!.isReminder).toBe(true);
    expect(pickHolidayAlert({ today: d("2026-12-24") })!.isReminder).toBe(true);
  });
});

describe("pickHolidayAlert: cambios y silencios", () => {
  test("con fecha especial registrada no vuelve a preguntar ese festivo", () => {
    const a = pickHolidayAlert({
      special: [{ month: 12, day: 24, status: "closed" }],
      today: d("2026-12-21"),
    });
    expect(a).not.toBeNull();
    expect(a!.day).toBe(25); // salta a Navidad, Nochebuena ya está resuelta
  });
  test("«servicio normal» silencia la alerta de ventana", () => {
    // 24 abr: solo Día del Trabajo (7 días) está en ventana. Contestarlo lo
    // silencia.
    expect(pickHolidayAlert({ today: d("2026-04-24"), answeredNormal: ["2026-05-01"] })).toBeNull();
  });
  test("...pero el recordatorio del día previo sigue apareciendo", () => {
    // 23 dic: Navidad (2 días) ya contestada «normal»; Nochebuena (mañana)
    // no: su recordatorio aparece.
    const a = pickHolidayAlert({ today: d("2026-12-23"), answeredNormal: ["2026-12-25"] });
    expect(a).not.toBeNull();
    expect(a!.day).toBe(24);
    expect(a!.isReminder).toBe(true);
  });
  test("recordatorio cerrado ya no vuelve a molestar ese día", () => {
    // 30 abr: solo Día del Trabajo (mañana, recordatorio) está en ventana.
    expect(pickHolidayAlert({ today: d("2026-04-30"), reminderDone: ["2026-05-01"] })).toBeNull();
  });
  test("registro tardío: alerta aunque el negocio aparezca a 1 día", () => {
    const a = pickHolidayAlert({ today: d("2026-12-24"), answeredNormal: [], reminderDone: [] });
    expect(a).not.toBeNull();
    expect(a!.month).toBe(12);
    expect(a!.isReminder).toBe(true);
  });
  test("respuestas de otros años no silencian (excepto remisión previa el mismo día)", () => {
    expect(pickHolidayAlert({ today: d("2026-12-21"), answeredNormal: ["2025-12-24"] })).not.toBeNull();
  });
});

describe("etiquetas de la alerta", () => {
  test("festivos fijos del calendario mexicano", () => {
    expect(HOLIDAYS_MX.map((x) => `${x.day}/${x.month}`)).toEqual(["1/1", "1/5", "16/9", "2/11", "24/12", "25/12", "31/12"]);
    expect(HOLIDAY_ALERT_WINDOW_DAYS).toBe(7);
  });
  test("holidayShortLabel y holidayCountdownText", () => {
    const a = pickHolidayAlert({ today: d("2026-12-21") })!;
    expect(holidayShortLabel(a)).toBe("24 dic");
    expect(holidayShortLabel(null)).toBe("");
    expect(holidayCountdownText(0)).toBe("hoy");
    expect(holidayCountdownText(1)).toBe("mañana");
    expect(holidayCountdownText(3)).toBe("en 3 días");
  });
});
