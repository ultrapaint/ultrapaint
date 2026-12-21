/**
 * The typefaces a design system names, loaded into the editor's page (ADR 0013): frames draw in
 * its shadow roots, and a face loaded in the document draws there too. Each font's `source` says
 * where its face is had: a Google Fonts stylesheet is linked as it is; a package installed in the
 * project, or a stylesheet of the repository, is linked from the editor's server, which answers
 * with its `@font-face` rules; a face's file of the repository is declared under the family the
 * font names first. A face that cannot be loaded is the Design system page's to say.
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import {
  faceOf,
  fontAddress,
  fontSourceOf,
} from "@ultrapaint/contracts/font-source";
import { serverAddress } from "../platform.ts";

/** Whether the page has this face's element already: each is added once. */
const has = (key: string) =>
  [...document.head.querySelectorAll("[data-font]")].some(
    (node) => (node as HTMLElement).dataset.font === key
  );

const linkStylesheet = (href: string) => {
  if (has(href)) {
    return;
  }
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.font = href;
  // The server's answer is read as the editor's own: its faces are drawn into pictures too.
  link.crossOrigin = "anonymous";
  document.head.append(link);
};

const declareFace = (face: string, src: string) => {
  const key = `${face}\n${src}`;
  if (has(key)) {
    return;
  }
  const style = document.createElement("style");
  style.dataset.font = key;
  style.dataset.face = face;
  // One file for every weight and style: what it does not have is the browser's to draw from it.
  style.textContent = `@font-face{font-family:${JSON.stringify(face)};src:url(${JSON.stringify(src)});font-weight:1 1000}`;
  document.head.append(style);
};

export const loadFonts = (ds: DesignSystem | null) => {
  for (const { source, value } of ds?.typography.fonts ?? []) {
    const kind = source ? fontSourceOf(source.trim()) : null;
    if (kind === null) {
      continue;
    }
    if (kind.kind === "google") {
      linkStylesheet(kind.url);
      continue;
    }
    const face = faceOf(value);
    if (kind.kind === "file" && !kind.path.toLowerCase().endsWith(".css")) {
      if (face !== null) {
        declareFace(face, serverAddress(fontAddress(kind.path)));
      }
      continue;
    }
    linkStylesheet(
      serverAddress(
        fontAddress(kind.kind === "file" ? kind.path : (source?.trim() ?? ""))
      )
    );
  }
};
