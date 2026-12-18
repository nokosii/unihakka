import { createCaptionGateway } from './v2-client.mjs';
import { pairedLines, visibleLines, appendFinal } from './captions.mjs';
import { createTranscriptExport } from './transcript-export.mjs';
const $ = id => document.getElementById(id);
const stage = document.querySelector('.stage');
const canvas = document.createElement('canvas').getContext('2d');
let translationVersion = 0, translationActive = 0;
const translationQueue = [], translating = new Set(), translationControllers = new Set();
const gateway = createCaptionGateway();
let voice, entries = [], draft = '', generation = 0, busy = false, wake, fontSize = 28, displayMode = 'both';
function state(text, listening = false) { $('status').textContent = text; document.body.classList.toggle('listening', listening); }
function render() {
  const style = getComputedStyle($('lines')); canvas.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  const column = $('lines').parentElement;
  const padding = getComputedStyle(column);
  const height = column.clientHeight - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom) - column.querySelector('h2').offsetHeight - 18;
  const limit = Math.max(1, Math.min(10, Math.floor(height / (fontSize * 1.65))));
  const measure = text => canvas.measureText(text).width;
  let pairs;
  if (displayMode === 'both') pairs = pairedLines(entries, draft, [$('lines').clientWidth, $('mandarin').clientWidth], measure, limit);
  else {
    const single = displayMode === 'hakka'
      ? visibleLines(entries, draft, $('lines').clientWidth, measure, limit)
      : visibleLines(entries.map(entry => ({ text: entry.translation || (entry.translationError ? '翻譯暫時無法使用' : '翻譯中…'), partial: !entry.translation })), draft ? '辨識中…' : '', $('lines').clientWidth, measure, limit);
    pairs = single.map(line => ({ left: line, right: {text:''} }));
  }
  for (const [id, side] of [['lines', 'left'], ['mandarin', 'right']]) {
    $(id).replaceChildren(...pairs.map(pair => { const line = pair[side]; const el = document.createElement('div'); el.className = 'line' + (line.partial ? ' partial' : ''); el.textContent = line.text || '\u00a0'; return el; }));
  }
  $('empty').hidden = pairs.length > 0; $('count').textContent = `${displayMode === 'both' ? '每側' : ''}最新 ${pairs.length} / 10 行`;
  $('export').disabled = !entries.length && !draft.trim();
  $('export').title = $('export').disabled ? '尚無字幕可匯出' : '匯出本次全部客語與華語文字對照（TXT）';
}
function queueTranslation(id, text) {
  if (translating.has(id)) return;
  translating.add(id); translationQueue.push({ id, text, version: translationVersion }); void drainTranslations();
}
async function drainTranslations() {
  while (translationActive < 2 && translationQueue.length) {
    const task = translationQueue.shift();
    if (task.version !== translationVersion || !entries.some(entry => entry.id === task.id)) { translating.delete(task.id); continue; }
    translationActive++;
    const controller = new AbortController(); translationControllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 45000);
    void gateway.translate(task.text, controller.signal).then(result => {
      if (task.version === translationVersion) entries = entries.map(entry => entry.id === task.id ? { ...entry, translation: result.text } : entry);
    }).catch(() => {
      if (task.version === translationVersion) entries = entries.map(entry => entry.id === task.id ? { ...entry, translationError: true } : entry);
    }).finally(() => { clearTimeout(timeout); translationControllers.delete(controller); translationActive--; if (task.version === translationVersion) render(); void drainTranslations(); });
  }
}
async function releaseWake() { try { await wake?.release(); } catch {} wake = null; }
async function requestWake() { if (voice && document.visibilityState === 'visible') try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
async function stop() {
  generation++; const old = voice; voice = null;
  await old?.controller.stop(); old?.dispose(); await releaseWake();
  draft = ''; render(); state('已暫停'); $('start').textContent = '繼續收音';
}
const phaseLabels = {connecting:'正在連線…', waiting:'辨識服務準備中…', listening:'正在聆聽', hearing:'正在聆聽', recognizing:'正在辨識…', thinking:'正在聆聽', speaking:'正在聆聽', reconnecting:'正在重新連線…', muted:'已暫停收音', ended:'連線已結束', off:'尚未開始'};
function voiceErrorText(kind) { return ({stt_warming:'辨識服務啟動中，請稍候再說。',stt_unavailable:'這段語音未能辨識，請再說一次。',microphone_unavailable:'麥克風無法使用，請確認權限與裝置。',voice_unavailable:'平台語音服務尚未開啟。',connect_failed:'語音連線失敗，請重新開始。'})[kind] || '語音服務暫時無法使用，請稍後重試。'; }
async function start() {
  if (busy) return; busy = true; $('start').disabled = true; $('error').textContent = '';
  try {
    if (voice && !['off','ended'].includes(voice.controller.getState().phase)) { await stop(); return; }
    if (voice) { voice.dispose(); voice = null; }
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('請以 HTTPS 或 localhost，使用支援麥克風的瀏覽器開啟。');
    const permission = await navigator.mediaDevices.getUserMedia({audio:true}); permission.getTracks().forEach(track=>track.stop());
    const epoch = ++generation; state('正在連線…');
    const sid = (await gateway.api.createSession()).session_id;
    if (epoch !== generation) return;
    let handle;
    const heardIds = new Set();
    const current = () => voice === handle && generation === epoch;
    handle = gateway.createVoice(view => {
      if (!current()) return;
      state(phaseLabels[view.phase] || '正在聆聽', view.micOn);
      $('start').textContent = ['off','ended'].includes(view.phase) ? '重新開始' : '暫停收音';
      if (view.error) $('error').textContent = voiceErrorText(view.error.kind);
      if (view.phase === 'ended') { draft=''; render(); void releaseWake(); }
      const heard = view.heard;
      if (!heard?.text || heardIds.has(heard.requestId)) return;
      heardIds.add(heard.requestId);
      const next = appendFinal(entries, heard.requestId, heard.text);
      if (next === entries) return;
      entries=next; draft=''; render();
      if (!view.error) $('error').textContent='';
      queueTranslation(heard.requestId,heard.text);
      void gateway.cancelReply(sid,heard.requestId).catch(()=>{if(current())$('error').textContent='字幕可繼續使用；平台未能取消這次後續回覆。';});
    }, text => { if(current()){draft=text;render();} });
    voice=handle;
    if (!await handle.controller.start(sid)) throw new Error(voiceErrorText(handle.controller.getState().error?.kind));
    if (!current()) { await handle.controller.stop(); handle.dispose(); return; }
    await requestWake();
  } catch (error) { await stop(); state('無法開始'); $('error').textContent = error.name === 'NotAllowedError' ? '尚未允許麥克風。請在瀏覽器開啟麥克風權限後重試。' : error.message || '連線失敗，請重新開始。'; }
  finally { busy=false; $('start').disabled=false; }
}
$('start').addEventListener('click', start);
$('export').addEventListener('click', () => {
  if (!entries.length && !draft.trim()) return;
  let url;
  try {
    const result = createTranscriptExport(entries, {draft});
    // UTF-8 BOM keeps rare Hakka characters readable in Windows text editors.
    const blob = new Blob(['\uFEFF', result.text], {type:'text/plain;charset=utf-8'});
    url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href=url; link.download=result.filename; document.body.appendChild(link);
    try { link.click(); } finally { link.remove(); }
    const unfinished = result.counts.pending ? `尚有 ${result.counts.pending} 段翻譯中，可稍後重新匯出。` : '';
    $('export-notice').textContent = `已產生文字檔，包含 ${result.counts.total} 段客華對照。${unfinished}`;
  } catch {
    $('export-notice').textContent = '匯出文字失敗，請稍後再試。';
  } finally { if(url)setTimeout(()=>URL.revokeObjectURL(url),30000); }
});
for (const button of document.querySelectorAll('.mode-switch [data-mode]')) button.addEventListener('click', () => {
  displayMode = button.dataset.mode;
  stage.dataset.mode = displayMode;
  $('mandarin').parentElement.hidden = displayMode !== 'both';
  $('live-title').textContent = displayMode === 'mandarin' ? '華語即時字幕' : '客語漢字';
  $('lines').setAttribute('aria-label', displayMode === 'mandarin' ? '最新十行華語字幕' : '最新十行客語字幕');
  for (const option of document.querySelectorAll('.mode-switch [data-mode]')) option.setAttribute('aria-pressed', String(option === button));
  $('empty-hint').textContent = displayMode === 'both' ? '左側顯示客語，右側顯示華語譯文。' : '字幕會接續顯示在這裡。';
  render();
});
$('clear').addEventListener('click', () => { translationVersion++; translationQueue.length = 0; translating.clear(); for (const controller of translationControllers) controller.abort(); entries = []; draft = ''; $('export-notice').textContent = ''; render(); });
$('size').addEventListener('input', () => { fontSize = Number($('size').value); for (const id of ['lines','mandarin']) $(id).style.fontSize = fontSize + 'px'; $('size-value').value = String(fontSize); render(); });
$('fullscreen').addEventListener('click', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { $('error').textContent = '此瀏覽器無法開啟全螢幕，可改用瀏覽器的全螢幕功能。'; } });
document.addEventListener('fullscreenchange', () => { $('fullscreen').textContent = document.fullscreenElement ? '離開全螢幕' : '全螢幕'; render(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void requestWake(); });
window.addEventListener('pagehide', () => { generation++; voice?.dispose(); });
new ResizeObserver(render).observe(stage); render();
