/** One term of a sum: the operator before it, its number and its unit. */
const TERM_RE =
  /^\s*(?<operator>[+\-*/×÷])?\s*(?<number>[+-]?(?:\d+\.?\d*|\.\d+))\s*(?<unit>[a-z]+|%)?\s*/i;
/** What a sum keeps after the point: 100 / 3 is 33.33. */
const DECIMALS = 2;

interface Term {
  number: number;
  operator: string | undefined;
  unit: string | undefined;
}

/** The terms of a sum in order; null for text that is no sum. */
const termsOf = (text: string): Term[] | null => {
  const terms: Term[] = [];
  let rest = text;
  while (rest !== "") {
    const match: RegExpExecArray | null = TERM_RE.exec(rest);
    const { number: digits, operator, unit } = match?.groups ?? {};
    // A sum starts with a number, with or without its sign; every other term with an operator.
    const starts = operator === undefined || "+-".includes(operator);
    if (!match || (terms.length > 0 ? !operator : !starts)) {
      return null;
    }
    terms.push({ number: Number(digits), operator, unit: unit?.toLowerCase() });
    rest = rest.slice(match[0].length);
  }
  return terms;
};

/**
 * What a sum typed in a field comes to, `125 * 2` or `100% / 3`, in the one unit it names; null for
 * text that is no sum, two units, and a division by nothing.
 */
export const sumOf = (text: string): string | null => {
  const terms = termsOf(text);
  const units = new Set(terms?.flatMap(({ unit }) => unit ?? []));
  if (!terms || terms.length < 2 || units.size > 1) {
    return null;
  }
  // Times and divided by come first: each is worked into the number before it.
  const parts: number[] = [];
  for (const { number, operator } of terms) {
    if (operator === "*" || operator === "×") {
      parts.push((parts.pop() ?? 0) * number);
    } else if (operator === "/" || operator === "÷") {
      parts.push((parts.pop() ?? 0) / number);
    } else {
      parts.push(operator === "-" ? -number : number);
    }
  }
  const total = parts.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(total)) {
    return null;
  }
  const [named = ""] = units;
  return `${Number(total.toFixed(DECIMALS))}${named}`;
};
