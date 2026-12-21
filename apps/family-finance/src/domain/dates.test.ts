import { describe, expect, it } from "vitest";
import { formatDate, parseDate, formatDateTime, todayInSP } from "./dates";

describe("datas pt-BR", () => {
  it("formatDate sem deslocamento de fuso", () => expect(formatDate("2026-12-21")).toBe("21/12/2026"));
  it("parseDate válida e inválida", () => {
    expect(parseDate("29/02/2028")).toBe("2028-02-29");
    expect(parseDate("29/02/2027")).toBeNull();
    expect(parseDate("31/04/2026")).toBeNull();
    expect(parseDate("2026-12-21")).toBeNull();
  });
  it("formatDateTime em São Paulo, 24 h", () => {
    expect(formatDateTime("2026-12-21T02:30:00Z")).toBe("20/12/2026 23:30");
    expect(formatDateTime("2026-12-21T15:05:00Z")).toBe("21/12/2026 12:05");
    expect(formatDateTime("2026-12-21T03:00:00Z")).toBe("21/12/2026 00:00");
  });
  it("todayInSP vira o dia às 03:00 UTC", () => {
    expect(todayInSP(new Date("2026-12-21T02:59:00Z"))).toBe("2026-12-20");
    expect(todayInSP(new Date("2026-12-21T03:00:00Z"))).toBe("2026-12-21");
  });
});
