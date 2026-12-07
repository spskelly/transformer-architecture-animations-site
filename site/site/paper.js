// The 2017 transformer paper metadata, shared by site/index.html (without loading the full field guide)
// and site/field-guide-data.js.
export const PAPER = Object.freeze({
  title: 'Attention Is All You Need',
  authors: 8,
  when: '2017-06',
  arxiv: '1706.03762',
  facts: 'O0.1',
});

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatPaperLine(p = PAPER) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(p.when || ''));
  const whenText = m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${MONTHS_LONG[Number(m[2]) - 1]} ${m[1]}` : 'no checked date';
  return {
    title: p.title,
    authorsText: `${p.authors} author${p.authors === 1 ? '' : 's'}`,
    whenText,
    arxiv: p.arxiv,
    facts: p.facts,
  };
}
