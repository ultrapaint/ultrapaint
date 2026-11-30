/**
 * Hands a file to the browser's own download (ADR 0169): the desktop app shows the system's save
 * dialog for it, which also grants the folder chosen.
 */
export const download = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Let go once the download surely has the file: a browser may read it after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
