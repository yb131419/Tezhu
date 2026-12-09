/* ============ 貼 YouTube 連結 → 繁體中文逐字稿（去贅字分段）＋重點摘要 ============
   用 Gemini API 直接讀 YouTube 網址（不用下載影片、不用抓字幕）。只支援公開影片。
   LINE／Telegram：貼連結 → 先回「整理中」→ 整理好用推播分則送出（太長會切成好幾則）。
   網頁對話頁：貼連結 → 直接在對話裡回傳結果。
   金鑰設定（只做一次）：看 setGeminiApiKey 上方的步驟。 */

// 依序嘗試，第一個可用的就用（型號以 Google AI Studio 上實際可用的為準）
const GEMINI_MODELS_ = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-2.5-flash'];
const YTSUM_LINE_MAX_ = 4500;     // LINE 單則上限 5000 字，留一點餘裕
const YTSUM_TG_MAX_ = 3500;       // Telegram 這裡送出上限 4000 字，留一點餘裕
const YTSUM_MAX_PARTS_ = 12;      // 最多分幾則，太長的影片後面會省略

const YTSUM_PROMPT_ = [
  '請把這支 YouTube 影片的口說內容整理成繁體中文（台灣用語）。',
  '1. 逐字稿：去除贅字（嗯、啊、那個、就是說等口頭禪）與重複，保留原意，依話題分段，每段開頭加一個小標題。',
  '2. 最後附上「重點摘要」：5 點，每點一句話。',
  '3. 如果影片超過 60 分鐘，不要寫逐字稿，只給「重點摘要」（可以寫到 10 點，並依時間順序排列）。',
  '4. 只輸出整理後的內容，不要前言或結語。影片不是中文時，也一律用繁體中文寫。'
].join('\n');

// 從一段文字裡找出 YouTube 連結（支援 watch、youtu.be、shorts、live），統一成 https://www.youtube.com/watch?v=ID
function ytsumUrl_(s) {
  const m = /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/.exec(String(s || ''));
  return m ? 'https://www.youtube.com/watch?v=' + m[1] : '';
}

// 金鑰不寫進倉庫：這一行的引號保持原樣就好（GitHub 上是空的）。
const GEMINI_KEY_ONCE_ = '貼在這裡';

/* 設定 Gemini 金鑰（只要做一次）
   1. 打開 https://aistudio.google.com/apikey ，登入自己的 Google 帳號，按「Create API key」，複製金鑰。
   2. 在 Apps Script 編輯器左側打開 YtSummary.gs，找到上面的 GEMINI_KEY_ONCE_ 這一行，
      把引號裡的「貼在這裡」換成剛複製的金鑰（只在編輯器改這一行，不要存到 GitHub）。
   3. 編輯器上方的函式選單選 setGeminiApiKey，按「執行」。
   4. 第一次執行會跳出授權，按「審查權限」→ 選自己的帳號 →「允許」。
   5. 看到「Gemini 金鑰已儲存」就完成，之後不用再做。
   金鑰會存進指令碼屬性 GEMINI_API_KEY。 */
function setGeminiApiKey() {
  const k = String(GEMINI_KEY_ONCE_ || '').trim();
  if (!k || k === '貼在這裡') throw new Error('金鑰還沒貼上：請照 YtSummary.gs 上方的步驟，把金鑰貼進 GEMINI_KEY_ONCE_ 的引號裡，再執行一次。');
  setProp_('GEMINI_API_KEY', k);
  Logger.log('Gemini 金鑰已儲存');
}

// 呼叫 Gemini，直接吃 YouTube 網址，回傳整理好的文字
function ytsumCall_(url) {
  const key = prop_('GEMINI_API_KEY');
  if (!key) throw new Error('還沒設定 Gemini 金鑰（請彥彬在編輯器執行一次 setGeminiApiKey）。');
  let lastErr = '';
  for (const model of GEMINI_MODELS_) {
    const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({
        contents: [{ parts: [{ fileData: { fileUri: url } }, { text: YTSUM_PROMPT_ }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 16384 },
      }),
    });
    const code = res.getResponseCode(), body = res.getContentText();
    if (code === 200) {
      const j = JSON.parse(body);
      const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      const out = parts.map(p => p.text || '').join('').trim();
      if (out) return out;
      lastErr = model + ' 沒有回傳內容';
      continue;
    }
    lastErr = model + ' ' + code + '：' + body.slice(0, 300);
    if (code === 404) continue;   // 型號不存在，換下一個
    break;                        // 金鑰、配額、影片問題換型號也沒用，直接停
  }
  throw new Error(lastErr);
}

// 依換行切成不超過 max 字的段落
function ytsumSplit_(text, max) {
  const all = [];
  let rest = String(text || '').trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = max;
    all.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) all.push(rest);
  if (all.length > YTSUM_MAX_PARTS_) {
    all.length = YTSUM_MAX_PARTS_;
    all.push('（影片內容太長，後面的先省略。可以改貼較短的影片，或只問重點。）');
  }
  return all;
}

function ytsumLabel_(parts) {
  return parts.length > 1 ? parts.map((t, i) => '（' + (i + 1) + '/' + parts.length + '）\n' + t) : parts;
}

function ytsumFail_(err) {
  console.error(err);
  return '整理失敗：' + err.message + '\n（影片要是公開的才能整理，私人或未公開的影片不行。）';
}

// LINE：先回「整理中」，好了用推播分則送出
function ytsumLine_(replyToken, uid, url) {
  reply_(replyToken, '🎬 收到影片連結，整理中（長影片可能要幾分鐘），好了我會再傳給你。', null, true);
  let parts;
  try { parts = ytsumLabel_(ytsumSplit_(ytsumCall_(url), YTSUM_LINE_MAX_)); }
  catch (err) { parts = [ytsumFail_(err)]; }
  for (let i = 0; i < parts.length; i += 5) {   // LINE 推播一次最多 5 則
    lineApi_('push', { to: uid, messages: withQuick_(parts.slice(i, i + 5).map(t => ({ type: 'text', text: t }))) });
  }
}

// Telegram：先回「整理中」，好了分則送出
function ytsumTg_(chatId, url) {
  tgSend_(chatId, '🎬 收到影片連結，整理中（長影片可能要幾分鐘），好了我會再傳給你。');
  let parts;
  try { parts = ytsumLabel_(ytsumSplit_(ytsumCall_(url), YTSUM_TG_MAX_)); }
  catch (err) { parts = [ytsumFail_(err)]; }
  parts.forEach(t => tgSend_(chatId, t));
}

// 網頁對話頁：直接回傳整段文字
function ytsumWeb_(url) {
  try { return ytsumCall_(url); }
  catch (err) { return ytsumFail_(err); }
}

/* ===== 網頁版：非同步處理（網頁連線等久會斷，所以先排進佇列，由一次性排程在背景跑，網頁再來取結果）===== */
const YTSUM_CHUNK_ = 20000;   // CacheService 每筆上限，分段存

function ytsumApiStart_(url) {
  const yu = ytsumUrl_(url);
  if (!yu) return { text: '這不是 YouTube 連結，請貼上 youtube.com 或 youtu.be 的網址。' };
  const cache = CacheService.getScriptCache();
  const id = Utilities.getUuid().replace(/-/g, '');
  const q = JSON.parse(cache.get('ytsum_q') || '[]');
  q.push({ id: id, url: yu });
  cache.put('ytsum_q', JSON.stringify(q), 3600);
  ScriptApp.newTrigger('ytsumRunJob').timeBased().after(30 * 1000).create();
  return { id: id, queued: true };
}

function ytsumApiGet_(id) {
  if (!/^[0-9a-f]{32}$/.test(id)) return { done: true, text: '找不到這個工作，請重新整理。' };
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('ytsum_r_' + id + '_n'));
  if (!n) return { done: false };
  let text = '';
  for (let i = 0; i < n; i++) text += cache.get('ytsum_r_' + id + '_' + i) || '';
  return { done: true, text: text };
}

// 排程執行：把佇列裡的工作一個個做完，結果存進快取
function ytsumRunJob() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'ytsumRunJob') ScriptApp.deleteTrigger(t); });
  const cache = CacheService.getScriptCache();
  let q = JSON.parse(cache.get('ytsum_q') || '[]');
  while (q.length) {
    const job = q.shift();
    cache.put('ytsum_q', JSON.stringify(q), 3600);
    let text;
    try { text = ytsumCall_(job.url); } catch (err) { text = ytsumFail_(err); }
    const parts = [];
    for (let i = 0; i < text.length; i += YTSUM_CHUNK_) parts.push(text.slice(i, i + YTSUM_CHUNK_));
    parts.forEach((p, i) => cache.put('ytsum_r_' + job.id + '_' + i, p, 3600));
    cache.put('ytsum_r_' + job.id + '_n', String(parts.length || 1), 3600);
    if (!parts.length) cache.put('ytsum_r_' + job.id + '_0', '', 3600);
    q = JSON.parse(cache.get('ytsum_q') || '[]');
  }
}

// 版本短碼（tools/stamp_gas.py 自動產生，請勿手動修改）
function gasStampYtSummary_() { return 'c8a3c80'; }
