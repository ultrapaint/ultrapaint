import { existsSync } from "node:fs";

/** The Chrome a bench drives: the one given, `CHROME_PATH`'s, or the one installed. */
export const chromePath = (given?: string) => {
  const found = [
    given,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find((c) => c && existsSync(c));
  if (!found) {
    throw new Error("No Chrome found: pass --chrome or set CHROME_PATH.");
  }
  return found;
};
