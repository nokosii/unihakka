export function visibleLines(entries, draft, width, measure, limit = 10) {
  const rows = [];
  let line = '', partial = false;
  for (const entry of [...entries, ...(draft ? [{ text: draft, partial: true }] : [])]) {
    for (const char of Array.from(entry.text.replace(/[\r\n\u2028\u2029]+/gu, ''))) {
      if (line && measure(line + char) > Math.max(1, width)) { rows.push({ text: line, partial }); line = ''; partial = false; }
      line += char; partial ||= !!entry.partial;
    }
  }
  if (line) rows.push({ text: line, partial });
  return rows.slice(-Math.max(1, Math.min(10, limit)));
}
export function appendFinal(entries, id, text) {
  if (!text?.trim() || entries.some(entry => entry.id === id)) return entries;
  return [...entries, { id, text: text.trim() }];
}
// Continuous text in each column; no segment boundaries or forced paragraph breaks.
export function pairedLines(entries, draft, widths, measure, limit = 10) {
  const left = visibleLines(entries, draft, widths[0], measure, limit);
  const right = visibleLines(entries.map(entry => ({text:entry.translation || (entry.translationError ? '翻譯暫時無法使用' : '翻譯中…'),partial:!entry.translation})), draft ? '辨識中…' : '', widths[1], measure, limit);
  const height = Math.max(left.length, right.length);
  return Array.from({length:height}, (_, row) => ({
    left: left[row - (height - left.length)] || {text:'',partial:false},
    right: right[row - (height - right.length)] || {text:'',partial:false},
  }));
}
