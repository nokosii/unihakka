function taipeiTimestamp(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = type => parts.find(item => item.type === type).value;
  return {
    label: `${part('year')}/${part('month')}/${part('day')} ${part('hour')}:${part('minute')}:${part('second')}（Asia/Taipei）`,
    filename: `${part('year')}${part('month')}${part('day')}_${part('hour')}${part('minute')}${part('second')}`,
  };
}

// Read the complete source records, never the cropped ten-line DOM display.
export function createTranscriptExport(entries, {draft = '', now = new Date()} = {}) {
  const records = entries.filter(entry => entry.text?.trim());
  const counts = {total:records.length,completed:0,pending:0,failed:0};
  const timestamp = taipeiTimestamp(now);
  const comparisons = records.map((entry, index) => {
    let translation;
    if (entry.translation?.trim()) { translation=entry.translation; counts.completed++; }
    else if (entry.translationError) { translation='【翻譯失敗】'; counts.failed++; }
    else { translation='【翻譯中，尚未完成】'; counts.pending++; }
    return [`【${index + 1}】`, `客語：${entry.text}`, `華語：${translation}`, ''].join('\n');
  });
  const lines = [
    '客華字幕書面比對',
    `匯出時間：${timestamp.label}`,
    '範圍：本頁自開始或上次清除後的全部字幕，包含畫面以外的內容。',
    `已定稿：${counts.total} 段；華語完成：${counts.completed} 段；翻譯中：${counts.pending} 段；翻譯失敗：${counts.failed} 段。`,
    '本檔為匯出當下的文字快照；未完成的翻譯可稍後重新匯出。',
    '', ...comparisons,
  ];
  if (draft.trim()) lines.push('【尚未定稿的客語辨識文字】', draft, '此文字可能變動，未列入上方定稿對照。', '');
  return {
    filename: `客華字幕對照_${timestamp.filename}.txt`,
    text: lines.join('\n').replace(/\r\n|\r|\u2028|\u2029/g,'\n').replace(/\n/g,'\r\n') + '\r\n',
    counts,
  };
}
