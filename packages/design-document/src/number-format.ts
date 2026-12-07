/**
 * How a text writes its number (ADR 0012), so a count is written as the text writes it: the
 * first number, its group separator, its decimals and their mark.
 */
const GROUP_RE = /^-?\d{1,3}(?:([,.\u00a0\u202f' ])\d{3})(?:\1\d{3})*/;
const NUMBER_RE = /-?\d[\d,.\u00a0\u202f' ]*\d|-?\d/;
const WHOLE_RE = /^-?\d+/;
const FRACTION_RE = /^([.,])(\d+)/;
const THOUSANDS_RE = /\B(?=(\d{3})+(?!\d))/g;

/** How a text writes its number: where it is, its group separator, its decimals and their mark. */
export interface NumberFormat {
  readonly decimal: string;
  readonly decimals: number;
  readonly group: string;
  /** The text before the number and after it. */
  readonly prefix: string;
  readonly suffix: string;
  readonly value: number;
}

/**
 * The first number in a text and how it is written (`1,280.50`, `1.280,5`, `12 345`), or none. A
 * lone separator followed by three digits groups thousands; any other ends the whole part.
 */
export const numberFormatOf = (text: string): NumberFormat | undefined => {
  const match: RegExpExecArray | null = NUMBER_RE.exec(text);
  if (!match) {
    return;
  }
  const [raw] = match;
  const prefix = text.slice(0, match.index);
  const suffix = text.slice(match.index + raw.length);
  const grouped: RegExpExecArray | null = GROUP_RE.exec(raw);
  const plain: RegExpExecArray | null = WHOLE_RE.exec(raw);
  const group = grouped?.[1] ?? "";
  const whole = grouped ? grouped[0] : (plain?.[0] ?? raw);
  const rest = raw.slice(whole.length);
  const fraction: RegExpExecArray | null = FRACTION_RE.exec(rest);
  const decimal = fraction?.[1] ?? (group === "." ? "," : ".");
  const digits = fraction?.[2] ?? "";
  const used = whole + (fraction?.[0] ?? "");
  const digitsOfWhole = group ? whole.split(group).join("") : whole;
  const value = Number(`${digitsOfWhole}${digits ? `.${digits}` : ""}`);
  return {
    decimal,
    decimals: digits.length,
    group,
    prefix,
    suffix: raw.slice(used.length) + suffix,
    value,
  };
};

/** A number written as a text's own number is: its decimals, its separators. */
export const formatCount = (value: number, format: NumberFormat) => {
  const fixed = Math.abs(value).toFixed(format.decimals);
  const [whole = "0", fraction] = fixed.split(".");
  const grouped = format.group
    ? whole.replace(THOUSANDS_RE, format.group)
    : whole;
  const sign = value < 0 && Number(fixed) !== 0 ? "-" : "";
  return `${format.prefix}${sign}${grouped}${fraction ? format.decimal + fraction : ""}${format.suffix}`;
};
