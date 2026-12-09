// Export a receipt as Markdown with footnotes, one per receipt marker.
import { BUCKET_LABEL, SECTIONS } from '../../shared/domain.ts';
import type { Person, ReceiptView } from '../../shared/views.ts';

export function toMarkdown(r: ReceiptView, person: Person): string {
  const out: string[] = [`# ${person.name ?? person.login} — ${r.year} in review`, ''];
  const notes: string[] = [];
  let n = 0;
  const cite = (ids: string[]) => {
    n++;
    const parts = ids.map((id) => {
      const f = r.facts.find((x) => x.id === id);
      if (f) return `${f.label}: ${f.value}`;
      const i = r.items.find((x) => x.id === id);
      if (!i) return id;
      const where = i.repo ? ` (${i.repo}, ${i.date})` : ` (${i.date})`;
      return i.url ? `[${i.title}](${i.url})${where}` : `${i.title}${where}`;
    });
    notes.push(`[^${n}]: ${parts.join('; ')}`);
    return `[^${n}]`;
  };
  for (const sec of SECTIONS) {
    const lines = r.draft[sec];
    if (!lines.length) continue;
    if (sec !== 'opening' && sec !== 'closing') out.push(`## ${BUCKET_LABEL[sec]}`, '');
    out.push(lines.map((l) => `${l.text}${cite(l.evidenceIds)}`).join(' '), '');
  }
  out.push(
    `**${r.totals.contributions} contributions · ${r.totals.reviews} reviews · ${r.totals.people} people helped**`,
    '',
  );
  out.push('---', '', ...notes, '', `_Every line above was checked against my GitHub activity by Receipts._`);
  return out.join('\n');
}

export function plainText(r: ReceiptView): string {
  return SECTIONS.flatMap((sec) => {
    const t = r.draft[sec].map((l) => l.text).join(' ');
    if (!t) return [];
    return sec === 'opening' || sec === 'closing' ? [t] : [`${BUCKET_LABEL[sec]}\n${t}`];
  }).join('\n\n');
}
