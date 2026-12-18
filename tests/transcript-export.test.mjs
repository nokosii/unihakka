import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTranscriptExport} from '../src/transcript-export.mjs';

test('export contains every source record and matching translation beyond ten visible lines',()=>{
  const entries=Array.from({length:150},(_,i)=>({id:String(i),text:`𠊎講第${i+1}句。`,translation:`我說第${i+1}句。`}));
  const result=createTranscriptExport(entries,{now:new Date('2026-12-18T00:01:02Z')});
  assert.equal(result.counts.total,150);
  assert.equal(result.counts.completed,150);
  assert.ok(result.text.includes('【1】\r\n客語：𠊎講第1句。\r\n華語：我說第1句。'));
  assert.ok(result.text.includes('【150】\r\n客語：𠊎講第150句。\r\n華語：我說第150句。'));
  assert.equal(result.filename,'客華字幕對照_20261218_080102.txt');
  assert.ok(result.text.includes('2026/12/18 08:01:02（Asia/Taipei）'));
});

test('pending, failed translations and draft are distinct from completed comparisons',()=>{
  const result=createTranscriptExport([
    {text:'完成',translation:'已完成'},
    {text:'等翻譯'},
    {text:'翻譯錯誤',translationError:true},
  ],{draft:'𠊎還在講'});
  assert.deepEqual(result.counts,{total:3,completed:1,pending:1,failed:1});
  assert.match(result.text,/華語：【翻譯中，尚未完成】/);
  assert.match(result.text,/華語：【翻譯失敗】/);
  assert.match(result.text,/【尚未定稿的客語辨識文字】\r\n𠊎還在講/);
});

test('export preserves source punctuation and line breaks without treating them as display wrapping',()=>{
  const result=createTranscriptExport([{text:'𠊎：第一句。\n第二句！',translation:'我：第一句。\n第二句！'}]);
  assert.ok(result.text.includes('客語：𠊎：第一句。\r\n第二句！'));
  assert.equal(result.counts.total,1);
});
