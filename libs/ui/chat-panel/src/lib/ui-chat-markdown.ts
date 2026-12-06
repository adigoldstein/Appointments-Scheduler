/**
 * The assistant's replies as HTML: a small subset of Markdown, paragraphs, "- " and "1. " lists,
 * and **bold**. The whole text is escaped first, so nothing from the model can add a tag or a
 * script; the only tags in the output are the ones this function writes.
 */
export function markdownToHtml(source: string): string {
  const out: string[] = [];
  let paragraph: string[] = [];
  let listTag: 'ul' | 'ol' | null = null;

  const flushParagraph = (): void => {
    if (paragraph.length > 0) {
      out.push(`<p>${paragraph.map(inline).join('<br>')}</p>`);
      paragraph = [];
    }
  };

  const closeList = (): void => {
    if (listTag) {
      out.push(`</${listTag}>`);
      listTag = null;
    }
  };

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^\d+\.\s+(.*)$/.exec(line);

    if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol';
      const item = bullet ? bullet[1] : numbered?.[1] ?? '';
      flushParagraph();

      if (listTag !== tag) {
        closeList();
        out.push(`<${tag}>`);
        listTag = tag;
      }

      out.push(`<li>${inline(item)}</li>`);
    } else if (line === '') {
      flushParagraph();
      closeList();
    } else {
      closeList();
      paragraph.push(line);
    }
  }

  flushParagraph();
  closeList();
  return out.join('');
}

/** Escapes first, then turns **bold** into <strong>: the asterisks are not escaped, so the pattern still matches. */
function inline(text: string): string {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
