const LOCAL_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;

const MAX_AVAILABILITY_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export type InspectionWindowValidation =
  | { ok: true; availableFromIso: string; availableUntilIso: string }
  | { ok: false; message: string };

export type InspectionProposalValidation =
  | { ok: true; proposedAtIso: string }
  | { ok: false; message: string };

/**
 * Parse a browser `datetime-local` value as local wall-clock time without
 * relying on the engine's implicit date-string parsing. Returns null for
 * impossible calendar dates such as 2026-02-30.
 */
export function parseLocalDateTimeInput(value: string): Date | null {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, millisecond] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second ?? 0),
    Number((millisecond ?? "0").padEnd(3, "0")),
  );
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day) ||
    date.getHours() !== Number(hour) ||
    date.getMinutes() !== Number(minute) ||
    date.getSeconds() !== Number(second ?? 0)
  ) {
    return null;
  }
  return date;
}

/** Convert a `datetime-local` input value to an unambiguous ISO timestamp. */
export function localDateTimeInputToIso(value: string): string | null {
  return parseLocalDateTimeInput(value)?.toISOString() ?? null;
}

/**
 * Accept either a `datetime-local` wall-clock value or an ISO timestamp that
 * already includes a timezone offset and return an ISO timestamp.
 */
export function inspectionDateTimeToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const local = parseLocalDateTimeInput(trimmed);
  if (local) return local.toISOString();
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Format a Date for an HTML `datetime-local` min/value attribute in local time. */
export function formatLocalDateTimeInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function validateTenantInspectionWindow(input: {
  availableFrom: string;
  availableUntil: string;
  now?: number;
}): InspectionWindowValidation {
  const now = input.now ?? Date.now();
  const availableFromIso = inspectionDateTimeToIso(input.availableFrom);
  if (!availableFromIso) {
    return {
      ok: false,
      message: "Choose a valid date and time when your availability starts.",
    };
  }
  const availableUntilIso = inspectionDateTimeToIso(input.availableUntil);
  if (!availableUntilIso) {
    return {
      ok: false,
      message: "Choose a valid date and time when your availability ends.",
    };
  }
  const fromMs = Date.parse(availableFromIso);
  const untilMs = Date.parse(availableUntilIso);
  if (fromMs <= now) {
    return {
      ok: false,
      message:
        "Your availability start time must be in the future. Choose a later date and time.",
    };
  }
  if (untilMs <= fromMs) {
    return {
      ok: false,
      message: "Choose an availability end time after the start time.",
    };
  }
  if (untilMs > now + MAX_AVAILABILITY_WINDOW_MS) {
    return {
      ok: false,
      message: "Choose an inspection availability window within the next 90 days.",
    };
  }
  return { ok: true, availableFromIso, availableUntilIso };
}

export function validateInspectionProposal(
  value: string,
  now = Date.now(),
): InspectionProposalValidation {
  const proposedAtIso = inspectionDateTimeToIso(value);
  if (!proposedAtIso) {
    return {
      ok: false,
      message: "Choose a valid date and time for the alternative inspection.",
    };
  }
  const proposedMs = Date.parse(proposedAtIso);
  if (proposedMs <= now) {
    return {
      ok: false,
      message: "Choose a future time for the alternative inspection.",
    };
  }
  if (proposedMs > now + MAX_AVAILABILITY_WINDOW_MS) {
    return {
      ok: false,
      message: "Choose an alternative inspection time within the next 90 days.",
    };
  }
  return { ok: true, proposedAtIso };
}
