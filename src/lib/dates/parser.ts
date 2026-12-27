import { ExpiryPrecision } from "@/types/expilo";

export interface DateCandidate {
  rawText: string;
  isoDate: string; // YYYY-MM-DD
  precision: ExpiryPrecision;
  labelType: "expiry" | "manufacturing" | "unlabeled";
  formatPattern: string;
  ambiguous: boolean;
  ambiguityReason?: string;
  alternatives?: Array<{
    isoDate: string;
    precision: ExpiryPrecision;
    description: string;
  }>;
}

export interface DateParseResult {
  status: "parsed" | "ambiguous" | "mfg_only" | "unreadable";
  selectedDate: string | null;
  precision: ExpiryPrecision;
  rawMatchedText: string;
  confidence: "high" | "medium" | "low";
  warning: string | null;
  candidates: DateCandidate[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const EXPIRY_KEYWORDS = /\b(exp|exp\.|expiry|expires|use\s*by|best\s*before|bb|ed|valid\s*thru|valid\s*until)\b/i;
const MFG_KEYWORDS = /\b(mfg|mfd|mfg\.|mfd\.|dom|prod|manufactured|pkd|packed)\b/i;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2099 || month < 1 || month > 12) return false;
  const maxDay = daysInMonth(year, month);
  return day >= 1 && day <= maxDay;
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function resolveTwoDigitYear(yy: number): number {
  // Medicine packaging 2-digit years in 2000-2099
  return 2000 + yy;
}

function classifyContextLabel(text: string, matchIndex: number): "expiry" | "manufacturing" | "unlabeled" {
  const windowStart = Math.max(0, matchIndex - 28);
  const prefix = text.slice(windowStart, matchIndex);
  const expMatch = prefix.match(EXPIRY_KEYWORDS);
  const mfgMatch = prefix.match(MFG_KEYWORDS);

  if (expMatch && mfgMatch) {
    // Whichever keyword appears closer to the date wins
    const expPos = prefix.lastIndexOf(expMatch[0]);
    const mfgPos = prefix.lastIndexOf(mfgMatch[0]);
    return expPos > mfgPos ? "expiry" : "manufacturing";
  }
  if (expMatch) return "expiry";
  if (mfgMatch) return "manufacturing";
  return "unlabeled";
}

export function parseMedicineDates(inputText: string): DateParseResult {
  const text = inputText.replace(/\s+/g, " ").trim();
  if (!text) {
    return {
      status: "unreadable",
      selectedDate: null,
      precision: "unknown",
      rawMatchedText: "",
      confidence: "low",
      warning: "No readable text found. Enter the expiry date manually.",
      candidates: [],
    };
  }

  const candidates: DateCandidate[] = [];
  const consumedSpans: Array<[number, number]> = [];

  const overlaps = (start: number, end: number) =>
    consumedSpans.some(([s, e]) => start < e && end > s);

  const addCandidate = (start: number, end: number, cand: DateCandidate) => {
    consumedSpans.push([start, end]);
    candidates.push(cand);
  };

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const ymdDayRegex = /\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/g;
  for (const m of text.matchAll(ymdDayRegex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!isValidCalendarDate(year, month, day)) continue;
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(year, month, day),
      precision: "day",
      labelType: classifyContextLabel(text, start),
      formatPattern: "YYYY-MM-DD",
      ambiguous: false,
    });
  }

  // 2. DD/MM/YYYY or MM/DD/YYYY (4-digit year)
  const dmyOrMdyRegex = /\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|[12]\d|3[01])[-/.](20\d{2})\b/g;
  for (const m of text.matchAll(dmyOrMdyRegex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    const year = Number(m[3]);

    const dmyValid = isValidCalendarDate(year, p2, p1);
    const mdyValid = isValidCalendarDate(year, p1, p2);

    if (!dmyValid && !mdyValid) continue;

    if (dmyValid && mdyValid && p1 !== p2) {
      addCandidate(start, end, {
        rawText: m[0],
        isoDate: formatIsoDate(year, p2, p1),
        precision: "day",
        labelType: classifyContextLabel(text, start),
        formatPattern: "DD/MM/YYYY or MM/DD/YYYY",
        ambiguous: true,
        ambiguityReason: `Date "${m[0]}" could mean ${pad2(p1)}/${pad2(p2)}/${year} (DD/MM/YYYY) or ${pad2(p2)}/${pad2(p1)}/${year} (MM/DD/YYYY). Confirm exact date.`,
        alternatives: [
          {
            isoDate: formatIsoDate(year, p2, p1),
            precision: "day",
            description: `DD/MM/YYYY -> ${formatIsoDate(year, p2, p1)}`,
          },
          {
            isoDate: formatIsoDate(year, p1, p2),
            precision: "day",
            description: `MM/DD/YYYY -> ${formatIsoDate(year, p1, p2)}`,
          },
        ],
      });
    } else if (dmyValid) {
      addCandidate(start, end, {
        rawText: m[0],
        isoDate: formatIsoDate(year, p2, p1),
        precision: "day",
        labelType: classifyContextLabel(text, start),
        formatPattern: "DD/MM/YYYY",
        ambiguous: false,
      });
    } else {
      addCandidate(start, end, {
        rawText: m[0],
        isoDate: formatIsoDate(year, p1, p2),
        precision: "day",
        labelType: classifyContextLabel(text, start),
        formatPattern: "MM/DD/YYYY",
        ambiguous: false,
      });
    }
  }

  // 3. DD MON YYYY or MON YYYY / MON-YY (avoid false positives like "MAY 10 tablets")
  const monthNamesRegex =
    /\b(?:(0?[1-9]|[12]\d|3[01])[\s/-]+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s/.-]+(20\d{2}|\d{2})(?!\s*(?:mg|mcg|ml|g|iu|%|tablets?|tabs?|caps?|capsules?|hours?|hrs?|days?|yrs?))\b/gi;
  for (const m of text.matchAll(monthNamesRegex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const dayRaw = m[1] ? Number(m[1]) : null;
    const month = MONTH_MAP[m[2].toLowerCase()];
    const yearNum = m[3].length === 4 ? Number(m[3]) : resolveTwoDigitYear(Number(m[3]));
    if (!month) continue;
    // Skip implausible 2-digit years like "MAY 10" -> 2010 unless explicitly 2015+
    if (m[3].length === 2 && yearNum < 2015) continue;
    const day = dayRaw ?? daysInMonth(yearNum, month);
    if (!isValidCalendarDate(yearNum, month, day)) continue;
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(yearNum, month, day),
      precision: dayRaw ? "day" : "month",
      labelType: classifyContextLabel(text, start),
      formatPattern: dayRaw ? "DD MON YYYY" : "MON YYYY",
      ambiguous: false,
    });
  }

  // 3b. YYYY MON (e.g. 2027 DEC or 2027-DEC-15)
  const yearMonthNameRegex =
    /\b(20\d{2})[\s/.-]+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:[\s/.-]+(0?[1-9]|[12]\d|3[01]))?\b/gi;
  for (const m of text.matchAll(yearMonthNameRegex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const yearNum = Number(m[1]);
    const month = MONTH_MAP[m[2].toLowerCase()];
    const dayRaw = m[3] ? Number(m[3]) : null;
    if (!month) continue;
    const day = dayRaw ?? daysInMonth(yearNum, month);
    if (!isValidCalendarDate(yearNum, month, day)) continue;
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(yearNum, month, day),
      precision: dayRaw ? "day" : "month",
      labelType: classifyContextLabel(text, start),
      formatPattern: dayRaw ? "YYYY MON DD" : "YYYY MON",
      ambiguous: false,
    });
  }

  // 4. YYYY-MM or YYYY/MM
  const ymRegex = /\b(20\d{2})[-/.](0?[1-9]|1[0-2])\b/g;
  for (const m of text.matchAll(ymRegex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = daysInMonth(year, month);
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(year, month, day),
      precision: "month",
      labelType: classifyContextLabel(text, start),
      formatPattern: "YYYY-MM",
      ambiguous: false,
    });
  }

  // 5. MM/YYYY or MM-YYYY or MM.YYYY (or space-separated when preceded by EXP/MFG)
  const my4Regex = /\b(0?[1-9]|1[0-2])[-/.](20\d{2})\b/g;
  for (const m of text.matchAll(my4Regex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const month = Number(m[1]);
    const year = Number(m[2]);
    const day = daysInMonth(year, month);
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(year, month, day),
      precision: "month",
      labelType: classifyContextLabel(text, start),
      formatPattern: "MM/YYYY",
      ambiguous: false,
    });
  }

  const labeledSpaceMy4Regex =
    /\b(?:exp|exp\.|expiry|expires|use\s*by|best\s*before|mfg|mfd|mfg\.|mfd\.)[:\s]+(0?[1-9]|1[0-2])\s+(20\d{2})\b/gi;
  for (const m of text.matchAll(labeledSpaceMy4Regex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const month = Number(m[1]);
    const year = Number(m[2]);
    const day = daysInMonth(year, month);
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(year, month, day),
      precision: "month",
      labelType: classifyContextLabel(text, start + m[0].length - m[2].length - m[1].length - 1),
      formatPattern: "MM YYYY",
      ambiguous: false,
    });
  }

  // 6. MM/YY or MM-YY
  const my2Regex = /\b(0?[1-9]|1[0-2])[-/.](\d{2})\b/g;
  for (const m of text.matchAll(my2Regex)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const month = Number(m[1]);
    const yy = Number(m[2]);
    const year = resolveTwoDigitYear(yy);
    const day = daysInMonth(year, month);

    // If second number is 1..12, e.g. 04/06, it could be DD/MM or MM/DD without year or ambiguous MM/YY
    const couldBeDayMonth = yy >= 1 && yy <= 12;
    addCandidate(start, end, {
      rawText: m[0],
      isoDate: formatIsoDate(year, month, day),
      precision: "month",
      labelType: classifyContextLabel(text, start),
      formatPattern: "MM/YY",
      ambiguous: couldBeDayMonth,
      ambiguityReason: couldBeDayMonth
        ? `Short numeric date "${m[0]}" is ambiguous (two digits "${pad2(yy)}" could be a year or day/month). Confirm full expiry date.`
        : undefined,
    });
  }

  if (candidates.length === 0) {
    return {
      status: "unreadable",
      selectedDate: null,
      precision: "unknown",
      rawMatchedText: "",
      confidence: "low",
      warning: "No valid expiry date pattern detected. Never guess — please inspect the package and enter the printed date.",
      candidates: [],
    };
  }

  const expiryLabeled = candidates.filter((c) => c.labelType === "expiry");
  const mfgLabeled = candidates.filter((c) => c.labelType === "manufacturing");
  const unlabeled = candidates.filter((c) => c.labelType === "unlabeled");

  // Only manufacturing dates found, no expiry date
  if (expiryLabeled.length === 0 && unlabeled.length === 0 && mfgLabeled.length > 0) {
    return {
      status: "mfg_only",
      selectedDate: null,
      precision: "unknown",
      rawMatchedText: mfgLabeled.map((c) => c.rawText).join(", "),
      confidence: "low",
      warning: `Only a manufacturing date (${mfgLabeled[0].rawText}) was detected without a clear expiry date. Please enter the printed expiry date manually.`,
      candidates,
    };
  }

  // Prefer explicit expiry-labeled candidates
  if (expiryLabeled.length === 1) {
    const chosen = expiryLabeled[0];
    if (chosen.ambiguous) {
      return {
        status: "ambiguous",
        // Never pre-select one interpretation of an ambiguous stamp: the user must choose.
        selectedDate: null,
        precision: chosen.precision,
        rawMatchedText: chosen.rawText,
        confidence: "low",
        warning: chosen.ambiguityReason ?? "Detected expiry date format is ambiguous. Confirm before saving.",
        candidates,
      };
    }
    return {
      status: "parsed",
      selectedDate: chosen.isoDate,
      precision: chosen.precision,
      rawMatchedText: chosen.rawText,
      confidence: "high",
      warning: null,
      candidates,
    };
  }

  // Multiple explicit expiry dates found -> ambiguous unless identical ISO dates
  if (expiryLabeled.length > 1) {
    const uniqueIsos = new Set(expiryLabeled.map((c) => c.isoDate));
    if (uniqueIsos.size === 1 && !expiryLabeled.some((c) => c.ambiguous)) {
      const chosen = expiryLabeled[0];
      return {
        status: "parsed",
        selectedDate: chosen.isoDate,
        precision: chosen.precision,
        rawMatchedText: chosen.rawText,
        confidence: "high",
        warning: null,
        candidates,
      };
    }
    return {
      status: "ambiguous",
      selectedDate: null,
      precision: "unknown",
      rawMatchedText: expiryLabeled.map((c) => c.rawText).join(" | "),
      confidence: "low",
      warning: `Multiple expiry date candidates detected (${expiryLabeled.map((c) => c.rawText).join(", ")}). Confirm which date is the true expiry date.`,
      candidates,
    };
  }

  // Unlabeled candidates only
  if (unlabeled.length === 1 && mfgLabeled.length === 0) {
    const chosen = unlabeled[0];
    if (chosen.ambiguous) {
      return {
        status: "ambiguous",
        selectedDate: null,
        precision: chosen.precision,
        rawMatchedText: chosen.rawText,
        confidence: "low",
        warning: chosen.ambiguityReason ?? "Date format is ambiguous. Confirm before saving.",
        candidates,
      };
    }
    return {
      status: "parsed",
      selectedDate: chosen.isoDate,
      precision: chosen.precision,
      rawMatchedText: chosen.rawText,
      confidence: "medium",
      warning: "Date had no EXP label nearby; please verify this is the expiry date and not the manufacturing date.",
      candidates,
    };
  }

  // Multiple unlabeled dates (e.g., two dates without EXP/MFG labels) -> ambiguous!
  return {
    status: "ambiguous",
    selectedDate: null,
    precision: "unknown",
    rawMatchedText: candidates.map((c) => c.rawText).join(" | "),
    confidence: "low",
    warning: `Multiple dates found on package (${candidates.map((c) => c.rawText).join(", ")}) without a clear EXP label. Please select or enter the expiry date.`,
    candidates,
  };
}

export function formatExpiryDisplay(
  expiryDate: string | null,
  precision: ExpiryPrecision
): string {
  if (!expiryDate) return "Unverified / Missing";
  if (precision === "month") {
    const [y, m] = expiryDate.split("-");
    return `${m}/${y} (end of month)`;
  }
  return expiryDate;
}
