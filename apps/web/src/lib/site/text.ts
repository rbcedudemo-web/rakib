/** Splits the admin's plain text into blocks: "# " lines are headings, blank lines end a paragraph. */
export type TextBlock = { kind: "h"; text: string } | { kind: "p"; text: string };

export function textBlocks(text: string): TextBlock[] {
  const out: TextBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join("\n") });
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (/^#{1,3}\s+/.test(line)) {
      flush();
      out.push({ kind: "h", text: line.replace(/^#{1,3}\s+/, "") });
    } else if (!line.trim()) flush();
    else para.push(line);
  }
  flush();
  return out;
}

/** Keeps only the characters that are safe inside a PostgREST filter, for search. */
export function searchTerm(q: string): string {
  return q.replace(/[%_,()*\\:."']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

/** A link the admin saved, only if it is an https Facebook / WhatsApp / Telegram link. */
export function safeGroupLink(url: string | undefined): string | null {
  if (!url) return null;
  return /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me|whatsapp\.com|t\.me)\//i.test(url) ? url : null;
}
