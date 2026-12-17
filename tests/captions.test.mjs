import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleLines, appendFinal, pairedLines } from '../src/captions.mjs';
const measure = text => Array.from(text).length * 10;
test('bilingual columns flow across utterances without forced breaks', () => {
  const rows = pairedLines([{ text:'𠊎好', translation:'我今天很好' },{text:'你好',translation:'你好'}], '', [20,20], measure);
  assert.deepEqual(rows.map(row => row.left.text), ['','','𠊎好','你好']);
  assert.deepEqual(rows.map(row => row.right.text), ['我今','天很','好你','好']);
  assert.ok(pairedLines(Array.from({length:20},(_,i)=>({text:String(i),translation:String(i)})), '', [40,40], measure).length <= 10);
});
test('long text counts rendered rows; only latest ten survive', () => {
  const rows = visibleLines([{text:'客語'.repeat(30)}], '', 40, measure); assert.equal(rows.length,10); assert.ok(rows.every(row => row.text === '客語客語'));
});
test('rare Hakka characters stay intact and draft shares the line budget', () => {
  const rows = visibleLines([{text:'𠊎想講客話'}], '你好', 20, measure, 3); assert.deepEqual(rows.map(row => row.text), ['講客','話你','好']); assert.equal(rows[2].partial,true);
});
test('source newlines and segment boundaries do not force line breaks', () => {
  assert.deepEqual(visibleLines([{text:'𠊎\n好'},{text:'，你\r\n好。'}], '',1000,measure).map(row=>row.text),['𠊎好，你好。']);
});
test('duplicate IDs do not repeat; repeated words with different IDs remain', () => {
  const first = appendFinal([], 'one', '你好'); assert.equal(appendFinal(first,'one','你好').length,1); assert.equal(appendFinal(first,'two','你好').length,2);
});
test('session history preserves earlier segments beyond the live ten-line window', () => {
  let entries = [];
  for (let i = 0; i < 150; i++) entries = appendFinal(entries, String(i), `第${i}段`);
  assert.equal(entries.length, 150);
  assert.equal(entries[0].text, '第0段');
  assert.equal(visibleLines(entries, '', 100, measure).length, 10);
});
