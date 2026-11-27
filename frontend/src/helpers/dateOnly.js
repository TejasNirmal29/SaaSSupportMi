import dayjs from "dayjs";

/** Parse database/API date-only values without applying the browser timezone. */
export function toDatePickerValue(value) {
  if (!value) return undefined;
  if (dayjs.isDayjs(value)) return value;
  const raw = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  const parsed = dayjs(raw);
  return parsed.isValid() ? parsed : undefined;
}

/** Serialize a date-picker choice as a date, never as a timezone-bearing instant. */
export function toDateOnlyString(value) {
  if (!value) return undefined;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD") : undefined;
}
