/** Writes `src/theme.css`, the editor's colours, from its colour system (lib/editor-theme.ts). */
import { writeFileSync } from "node:fs";
import { editorThemeCss } from "../src/lib/editor-theme.ts";

writeFileSync(new URL("../src/theme.css", import.meta.url), editorThemeCss());
