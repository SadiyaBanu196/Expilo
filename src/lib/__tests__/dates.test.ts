import { describe, expect, it } from "vitest";
import { parseMedicineDates } from "@/lib/dates/parser";

describe("Medicine Date Pattern Recognition & Ambiguity Engine", () => {
  it("parses unambiguous EXP MM/YYYY and normalizes to end of month", () => {
    const res = parseMedicineDates("PARACETAMOL 500MG\nBATCH B12\nEXP: 09/2027");
    expect(res.status).toBe("parsed");
    expect(res.selectedDate).toBe("2027-09-30");
    expect(res.precision).toBe("month");
    expect(res.confidence).toBe("high");
  });

  it("parses MM/YY when year is unambiguous (e.g. 11/28)", () => {
    const res = parseMedicineDates("EXP 11/28");
    expect(res.status).toBe("parsed");
    expect(res.selectedDate).toBe("2028-11-30");
    expect(res.precision).toBe("month");
  });

  it("parses unambiguous DD/MM/YYYY when first part > 12", () => {
    const res = parseMedicineDates("USE BY 25/08/2027");
    expect(res.status).toBe("parsed");
    expect(res.selectedDate).toBe("2027-08-25");
    expect(res.precision).toBe("day");
  });

  it("parses YYYY-MM format", () => {
    const res = parseMedicineDates("EXPIRES 2027-02");
    expect(res.status).toBe("parsed");
    expect(res.selectedDate).toBe("2027-02-28");
    expect(res.precision).toBe("month");
  });

  it("parses month-name formats like DEC 2027", () => {
    const res = parseMedicineDates("EXP DEC 2027");
    expect(res.status).toBe("parsed");
    expect(res.selectedDate).toBe("2027-12-31");
  });

  it("flags ambiguous DD/MM/YYYY vs MM/DD/YYYY dates (04/06/2027)", () => {
    const res = parseMedicineDates("LOT 991 EXP: 04/06/2027");
    expect(res.status).toBe("ambiguous");
    expect(res.selectedDate).toBeNull();
    expect(res.warning).toMatch(/DD\/MM\/YYYY|MM\/DD\/YYYY/);
    expect(res.candidates[0]?.alternatives?.length).toBe(2);
  });

  it("never pre-selects an interpretation for ambiguous short dates (04/06)", () => {
    const res = parseMedicineDates("EXP 04/06");
    expect(res.status).toBe("ambiguous");
    expect(res.selectedDate).toBeNull();
  });

  it("keeps an ambiguous unlabeled date unresolved", () => {
    const res = parseMedicineDates("REF 04/06/2027");
    expect(res.status).toBe("ambiguous");
    expect(res.selectedDate).toBeNull();
  });

  it("flags manufacturing-only dates without guessing an expiry date", () => {
    const res = parseMedicineDates("ANTISEPTIC CREAM\nMFG: 05/2025\nB.NO: 441");
    expect(res.status).toBe("mfg_only");
    expect(res.selectedDate).toBeNull();
    expect(res.warning).toMatch(/manufacturing date/i);
  });

  it("selects EXP over MFG when both are clearly labeled on the same package", () => {
    const res = parseMedicineDates("MFG 04/2025\nEXP 04/2028");
    expect(res.status).toBe("parsed");
    expect(res.selectedDate).toBe("2028-04-30");
  });

  it("flags multiple unlabeled dates as ambiguous", () => {
    const res = parseMedicineDates("03/2025   03/2028");
    expect(res.status).toBe("ambiguous");
    expect(res.selectedDate).toBeNull();
  });

  it("rejects invalid dates and unreadable text without guessing", () => {
    const invalid = parseMedicineDates("EXP: 13/2027");
    expect(invalid.status).toBe("unreadable");
    expect(invalid.selectedDate).toBeNull();

    const empty = parseMedicineDates("blurry smudge ???");
    expect(empty.status).toBe("unreadable");
    expect(empty.selectedDate).toBeNull();
  });
});
