export type NoteInline = {
  kind: 'text' | 'bold' | 'italic' | 'code';
  text: string;
};

export type NoteBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'checklist'; items: { checked: boolean; text: string }[] }
  | { kind: 'rule' };

export function parseInline(text: string): NoteInline[] {
  const parts: NoteInline[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) parts.push({ kind: 'text', text: text.slice(lastIndex, match.index) });
    const token = match[0];
    if (token.startsWith('**') || token.startsWith('__')) parts.push({ kind: 'bold', text: token.slice(2, -2) });
    else if (token.startsWith('`')) parts.push({ kind: 'code', text: token.slice(1, -1) });
    else parts.push({ kind: 'italic', text: token.slice(1, -1) });
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) parts.push({ kind: 'text', text: text.slice(lastIndex) });
  return parts;
}

function isBlockStart(line: string): boolean {
  return /^(-{3,}|#{1,3}\s+|>\s?|[-*]\s+|\d+[.)]\s+)/.test(line);
}

export function parseNoteBody(body: string): NoteBlock[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const blocks: NoteBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }
    if (/^-{3,}$/.test(line)) { blocks.push({ kind: 'rule' }); index += 1; continue; }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      index += 1;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quote.push(lines[index].trim().replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push({ kind: 'quote', text: quote.join('\n') });
      continue;
    }
    if (/^[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: { checked: boolean; text: string }[] = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (!match) break;
        items.push({ checked: match[1].toLowerCase() === 'x', text: match[2] });
        index += 1;
      }
      blocks.push({ kind: 'checklist', items });
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length) {
        const trimmed = lines[index].trim();
        if (/^[-*]\s+\[[ xX]\]\s+/.test(trimmed)) break;
        const match = trimmed.match(/^[-*]\s+(.*)$/);
        if (!match) break;
        items.push(match[1]);
        index += 1;
      }
      blocks.push({ kind: 'list', ordered: false, items });
      continue;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(/^\d+[.)]\s+(.*)$/);
        if (!match) break;
        items.push(match[1]);
        index += 1;
      }
      blocks.push({ kind: 'list', ordered: true, items });
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length) {
      const trimmed = lines[index].trim();
      if (!trimmed) break;
      if (paragraph.length > 0 && isBlockStart(trimmed)) break;
      paragraph.push(trimmed);
      index += 1;
    }
    blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
  }
  return blocks;
}

export function notePreviewText(body: string): string {
  return body
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^[-*]\s+/gm, '')
    .replace(/^\d+[.)]\s+/gm, '')
    .replace(/[*_`]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}
