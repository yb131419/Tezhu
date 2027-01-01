// 彥彬PDF總整理（2026-12-21 彥彬指示「新增一個 彥彬PDF總整理，整理完的內容分類顯示，並整理到小乖主頁的介面，分類給我」）
// 來源：雲端硬碟「彥彬PDF總整理」資料夾（名稱查找，不寫死 ID），依子資料夾分類（根目錄的 PDF 歸「根目錄」）。
// 每份 PDF 的文字用 Drive 轉成文件再匯出純文字：
//   ・全文存成雲端「PDF全文文字檔」資料夾裡的 <檔案ID>.txt（給「看全文」、全文搜尋、小乖問答讀）
//   ・試算表「PDF總整理」只留前 2500 字當預覽，加上分類、檔名、重點
// 內容含個人資訊，所以只經小乖後台（需同步密碼）給主頁讀，不寫進公開的 GitHub 倉庫。
// 文字抽取比較慢：ytUploadNow 每 15 分鐘呼叫 pdlCheck_()，有還沒抽完的就裝一個 5 分鐘觸發器，全部抽完自動移除。
const PDL_FOLDER_NAME_ = '彥彬PDF總整理';
const PDL_TEXT_FOLDER_NAME_ = 'PDF全文文字檔';
const PDL_SHEET_ = 'PDF總整理';
const PDL_VER_ = '版本 v5 · 2026-12-22';
const PDL_TEXT_MAX_ = 2500;          // 試算表預覽的字數
const PDL_TEXT_CAP_ = 1000000;       // 單份全文的上限（字）
const PDL_RECHECK_BYTES_ = 15000;    // 2026-12-22 以前抽的全文檔可能只到第 80 頁：大於這個大小、又沒有頁數紀錄的，補查一次頁數
const PDL_MIN_TEXT_ = 20;               // 全文少於這個字數視為沒有文字：不存、不產生重點
const PDL_SUMMARY_IN_ = 40000;       // 產生重點時最多送進 AI 的字數
const PDL_BUDGET_MS_ = 4 * 60 * 1000;
const PDL_SUMMARY_MS_ = 90 * 1000;   // 重點產生的時間上限（與抽取分開計算）
const PDL_LIST_EVERY_MS_ = 30 * 60 * 1000;  // 15 分鐘檢查改成最少每 30 分鐘列出一次
const PDL_EXTRACT_DEADLINE_ = 270 * 1000;   // 從同步開始算，抽取最晚停在這裡（含列出檔案）
const PDL_SUMMARY_DEADLINE_ = 320 * 1000;   // 從同步開始算，重點最晚停在這裡，之後還要寫回試算表（GAS 上限 6 分鐘）
const PDL_SEARCH_MS_ = 40 * 1000;    // 全文搜尋的時間上限（超過就回傳部分結果）
const PDL_ASK_MS_ = 30 * 1000;       // 問答讀全文的時間上限
const PDL_FAIL_TAG_ = '·v2';         // 失敗標記的版本；改抽取方式時加一版，讓舊的失敗自動重抽
const PDL_SIDE_TAG_ = '・同名文字檔'; // 狀態裡的記號：已看過同名 .txt，不再重抽
const PDL_TICK = 'pdlTick';          // 觸發器要叫的函式名稱（必須跟下面的 function pdlTick 一樣）
const PDL_TICK_OLD_ = 'pdfLibTick';  // 2026-12-21 曾用錯名字，清掉這種殘留的觸發器
const PDL_ORPHAN_GRACE_MS_ = 24 * 60 * 60 * 1000;   // 孤兒全文檔要連續這麼久都找不到才移到垃圾桶
const PDL_SELFTEST_TAG_ = 'selftest-2026-12-22';    // 自我測試的版本標記：改這個字串，下一次同步就會再跑一次
const PDL_SELFTEST_Q_ = '封面標題怎麼寫';

// 第一次找不到的時間紀錄（{ '<檔案ID>.txt': 毫秒 }），存在指令碼屬性裡，只有程式讀寫
function pdlLoadMissing_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PDL_MISSING') || '{}') || {}; }
  catch (e) { return {}; }
}
function pdlSaveMissing_(obj) {
  PropertiesService.getScriptProperties().setProperty('PDL_MISSING', JSON.stringify(obj));
}

// 部署後自動跑一次「搜全文」與「問小乖」，結果寫在試算表 K 欄（K1 是版本標記，K2 是結果），方便查證
function pdlSelfTestOnce_(sh) {
  try {
    if (String(sh.getRange(1, 11).getValue()) === PDL_SELFTEST_TAG_) return;
    sh.getRange(1, 11).setValue(PDL_SELFTEST_TAG_);
    const at = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
    const t0 = Date.now();
    let search = '搜全文：未跑', ask = '問小乖：未跑';
    try {
      const s = pdlSearch_('封面');
      search = '搜全文：成功，找到 ' + (s.total || 0) + ' 份' + (s.hits && s.hits[0] ? '，第一份《' + s.hits[0].name + '》' : '');
    } catch (e) { search = '搜全文：失敗（' + String(e && e.message || e).slice(0, 120) + '）'; }
    try {
      const a = pdlAsk_(PDL_SELFTEST_Q_);
      const src = (a.sources || []).slice(0, 3).map(x => '[' + x.n + '] ' + x.name).join('；');
      ask = '問小乖：成功，出處 ' + (src || '無') + '，回答：' + String(a.answer || '').replace(/\s+/g, ' ').slice(0, 100);
    } catch (e) { ask = '問小乖：失敗（' + String(e && e.message || e).slice(0, 120) + '）'; }
    sh.getRange(2, 11).setValue('自我測試 ' + at + '（耗時 ' + Math.round((Date.now() - t0) / 1000) + ' 秒）・' + search + '・' + ask);
  } catch (e) { console.error('pdl 自我測試失敗：' + e); }
}

function pdlSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(PDL_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(PDL_SHEET_);
    sh.getRange(1, 1).setValue('彥彬PDF總整理（每 15 分鐘檢查，文字逐份抽取；只給小乖主頁讀）');
    sh.getRange(2, 1, 1, 9).setValues([['分類', '檔名', '修改時間', '連結', '檔案ID', '修改時戳', '內容（前2500字）', '狀態', '重點']]);
  }
  return sh;
}

function pdlAuthHeader_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; }

// 全文文字檔所在的資料夾（在「彥彬PDF總整理」底下；找不到就建立）
function pdlTextFolderId_() {
  const rootId = smFolderId_(PDL_FOLDER_NAME_, '');
  if (!rootId) throw new Error('找不到雲端「' + PDL_FOLDER_NAME_ + '」資料夾');
  let id = smFolderId_(PDL_TEXT_FOLDER_NAME_, rootId);
  if (!id) id = DriveApp.getFolderById(rootId).createFolder(PDL_TEXT_FOLDER_NAME_).getId();
  return id;
}

// 資料夾裡的全文檔：{ '<檔案ID>.txt': Drive 檔案ID }
function pdlTextMap_(textFolderId, zeroOut, sizes) {
  const map = {};
  let token = null;
  do {
    const r = Drive.Files.list({ q: "'" + textFolderId + "' in parents and trashed = false", pageSize: 200,
      pageToken: token || undefined, fields: 'nextPageToken,files(id,name,size)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    (r.files || []).forEach(f => { map[f.name] = f.id; if (zeroOut && Number(f.size || 0) === 0) zeroOut[f.name] = true; if (sizes) sizes[f.name] = Number(f.size || 0); });   // 0 位元組的全文檔視為沒有全文（2026-12-22 測試檔被存成 0 位元組）
    token = r.nextPageToken;
  } while (token);
  return map;
}

// 存全文：有舊檔就覆蓋，沒有就新建
function pdlSaveText_(textFolderId, fileId, text, map) {
  const name = fileId + '.txt';
  if (!String(text || '').trim()) { console.error('pdl 全文為空，不覆寫舊全文檔：' + fileId); return; }   // 空字串不能蓋掉已存的全文（2026-12-22 測試檔的全文檔被存成 0 位元組）
  if (map[name]) {
    DriveApp.getFileById(map[name]).setContent(text);
  } else {
    const f = DriveApp.getFolderById(textFolderId).createFile(name, text, 'text/plain');
    map[name] = f.getId();
  }
}

// 有些 PDF 的中文是畫上去的字形，轉不出文字（2026-12-22 小莫那批 99 份）：改讀同資料夾的同名 .txt
function pdlHan_(t) { return (String(t || '').match(/\p{Script=Han}/gu) || []).length; }
function pdlReadBest_(f) {
  const x = pdlRead_(f.id);
  if (!f.side || pdlHan_(x.text) >= PDL_MIN_TEXT_) return x;
  const t = pdlClean_(DriveApp.getFileById(f.side).getBlob().getDataAsString('UTF-8'));
  return pdlHan_(t) >= PDL_MIN_TEXT_ ? { text: t, pages: x.pages, side: true } : x;
}

// 列出資料夾裡的 PDF 與子資料夾（最多兩層）
function pdlCollect_() {
  const rootId = smFolderId_(PDL_FOLDER_NAME_, '');
  if (!rootId) return null;
  const out = [];
  const listPdfs = (folderId, cat) => {
    const from = out.length, side = {};   // side：同資料夾的文字檔 { 不含副檔名的檔名: 檔案ID }
    let token = null;
    do {
      const r = Drive.Files.list({ q: "'" + folderId + "' in parents and trashed = false and (mimeType = 'application/pdf' or mimeType = 'text/plain')", pageSize: 200,
        pageToken: token || undefined, fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink)', supportsAllDrives: true, includeItemsFromAllDrives: true });
      (r.files || []).forEach(f => f.mimeType === 'text/plain' ? (side[f.name.replace(/\.txt$/i, '')] = f.id) : out.push({ id: f.id, name: f.name, cat: cat, mod: f.modifiedTime, url: f.webViewLink || ('https://drive.google.com/file/d/' + f.id + '/view') }));
      token = r.nextPageToken;
    } while (token);
    for (let i = from; i < out.length; i++) out[i].side = side[out[i].name.replace(/\.pdf$/i, '')] || '';
  };
  const listFolders = folderId => {
    const r = Drive.Files.list({ q: "'" + folderId + "' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'", pageSize: 200,
      fields: 'files(id,name)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    return r.files || [];
  };
  listPdfs(rootId, '根目錄');
  listFolders(rootId).filter(d => d.name !== PDL_TEXT_FOLDER_NAME_).forEach(d => {   // 全文文字檔資料夾不是分類
    listPdfs(d.id, d.name);
    listFolders(d.id).forEach(s => listPdfs(s.id, d.name));   // 子資料夾裡的再下一層，分類仍用第一層名稱
  });
  return out;
}

// 抽取一份 PDF 的全文：轉成 Google 文件（會做 OCR）→ 匯出純文字 → 刪掉暫存文件
// Google 雲端只轉前 80 頁，超過的分段轉再接起來（PdfSplit.gs，2026-12-22）。
// 回傳 { text, pages }；看不懂的 PDF 格式照舊整份轉一次，pages 是 '頁數未知'。
// onlyIfLong 為 true 時（補查舊檔），80 頁以內就不轉換，text 是 null。
function pdlRead_(fileId, onlyIfLong) {
  const pdf = netFetch_('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', { headers: pdlAuthHeader_(), muteHttpExceptions: true });
  if (pdf.getResponseCode() !== 200) throw new Error('下載失敗 ' + pdf.getResponseCode());
  const blob = pdf.getBlob().setContentType('application/pdf');
  let raw = '', p = null;
  try { raw = blob.getDataAsString('ISO-8859-1'); p = pdsParse_(raw); }
  catch (e) { console.error('pdl 讀不出頁數（' + fileId + '）：' + e); }
  if (onlyIfLong && (!p || p.pages.length <= PDS_PAGES_)) return { text: null, pages: p ? p.pages.length : '頁數未知' };
  if (!p || p.pages.length <= PDS_PAGES_) return { text: pdlClean_(pdlConvert_(blob, fileId)), pages: p ? p.pages.length : '頁數未知' };
  const parts = [];
  for (let i = 0; i < p.pages.length; i += PDS_PAGES_) {
    const part = Utilities.newBlob('', 'application/pdf', 'part.pdf').setDataFromString(pdsSlice_(raw, p, i, i + PDS_PAGES_), 'ISO-8859-1').setContentType('application/pdf');
    const t = pdlConvert_(part, fileId);
    if (!t.trim()) throw new Error('第 ' + (i + 1) + ' 頁起沒有轉出文字');
    parts.push(t);
  }
  return { text: pdlClean_(parts.join('\n')), pages: p.pages.length };
}

function pdlClean_(t) {
  return t.replace(/\uFEFF/g, '').replace(/[ \t\u3000]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, PDL_TEXT_CAP_);
}

function pdlConvert_(blob, fileId) {
  let tmpId = '';
  try {
    const tmp = Drive.Files.create({ name: 'pdl-tmp-' + fileId, mimeType: 'application/vnd.google-apps.document' }, blob, {});   // 不指定 OCR 語言（Drive 只接受 ISO 639-1 且 zh-TW 被拒）；文字型 PDF 直接轉換
    tmpId = tmp.id;
    const ex = netFetch_('https://www.googleapis.com/drive/v3/files/' + tmpId + '/export?mimeType=text%2Fplain',
      { headers: pdlAuthHeader_(), muteHttpExceptions: true });
    if (ex.getResponseCode() !== 200) throw new Error('匯出失敗 ' + ex.getResponseCode());
    return ex.getContentText('UTF-8');
  } finally {
    if (tmpId) { try { Drive.Files.remove(tmpId); } catch (e) { console.error('pdl 暫存刪除失敗：' + e); } }
  }
}

// 試算表的預覽：全部空白收成一行、只留前 2500 字；開頭是 = + - @ 的加單引號，免得被當公式
function pdlPreview_(t) {
  const p = String(t || '').replace(/\s+/g, ' ').trim().slice(0, PDL_TEXT_MAX_);
  return /^[=+\-@]/.test(p) ? "'" + p : p;
}

// 用 OpenAI 把文字整理成 3–5 個重點（繁體中文）。失敗就回傳一個標記，不會一直重試。
function pdlSummary_(text) {
  try {
    const out = callOpenAI_('你是整理助手。請用繁體中文（台灣用語）把內容整理成 3 到 5 個重點，每點一行，以「•」開頭，每點不超過 60 字。只根據內容，不要捏造，不要加開場白。', [{ role: 'user', content: text }], false, null, { maxTokens: 500, feature: 'PDF總整理' });
    const t = String(out || '').replace(/\s+$/, '').slice(0, 800);
    return /^[=+\-@]/.test(t) ? "'" + t : t || '（沒有產生重點，請看全文）';
  } catch (e) {
    console.error('PDF 重點產生失敗：' + e);
    return '（重點產生失敗，請看全文）';
  }
}

// 同步：列出 PDF → 合併舊的抽取結果 → 抽取還沒有內容的、補存缺少的全文（有時間預算）→ 寫回試算表。
// 抽取失敗的記下來、不會一直重試（檔案改過才會再抽）。budgetMs 為 0 時只列出與合併，不抽取。
function pdlSync_(budgetMs) {
  const started = Date.now();
  const files = pdlCollect_();
  if (files === null) return { ok: false, error: '找不到雲端「' + PDL_FOLDER_NAME_ + '」資料夾', pending: 0 };
  PropertiesService.getScriptProperties().setProperty('PDL_LAST_LIST', String(Date.now()));
  const sh = pdlSheet_();
  sh.getRange(1, 9).setValue(PDL_VER_);
  const textFid = pdlTextFolderId_();
  const txtZero = {}, txtSize = {};
  const txtMap = pdlTextMap_(textFid, txtZero, txtSize);
  sh.getRange(2, 10).setValue('頁數');
  const old = {};
  if (sh.getLastRow() >= 3) {
    sh.getRange(3, 1, sh.getLastRow() - 2, 10).getValues().forEach(r => { if (r[4]) old[String(r[4])] = r; });
  }
  pdmApply_(files, old);   // 影片總結分成影片／圖文（PdfMedia.gs）
  const rows = files.map(f => {
    const o = old[f.id];
    const sameMod = o && String(o[5]) === String(Date.parse(f.mod));
    const garbled = o && f.side && pdlHan_(o[6]) < PDL_MIN_TEXT_ && String(o[7]).indexOf(PDL_SIDE_TAG_) < 0;   // 之前抽不到中文、又有同名文字檔：重抽一次
    const okKeep = sameMod && !garbled && o[6] && String(o[7]).indexOf('已整理') === 0;
    const failKeep = sameMod && !garbled && String(o[7]).indexOf('抽取失敗' + PDL_FAIL_TAG_) === 0;   // 舊版的失敗標記不算，會重抽
    const pages = (okKeep || failKeep) ? String(o[9] === undefined ? '' : o[9]) : '';
    return { f: f, pages: pages,
      recheck: !!okKeep && (!pages || pages.indexOf('重試') === 0) && (txtSize[f.id + '.txt'] || 0) > PDL_RECHECK_BYTES_,   // 舊的長全文：補查是不是只抽到第 80 頁
      text: okKeep ? String(o[6]) : '', full: '', ok: !!okKeep, failed: !!failKeep,
      status: (okKeep || failKeep) ? String(o[7]) : '', keptFromSheet: !!okKeep,
      summary: okKeep ? String(o[8] || '') : '',
      needText: !!okKeep && (!txtMap[f.id + '.txt'] || !!txtZero[f.id + '.txt']) };   // 已整理但還沒有全文檔：補抽補存
  });
  rows.sort((a, b) => a.f.cat.localeCompare(b.f.cat) || a.f.name.localeCompare(b.f.name));
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  // 抽取用自己的時間（不含列出檔案的時間）：2026-12-22 查出，列出檔案就吃掉 4 分鐘，新檔永遠排不到。
  // 同時設硬性上限（GAS 單次最多 6 分鐘），超過就停，寫回試算表才不會整次白跑。
  const extStart = Date.now();
  const listSecs = Math.round((extStart - started) / 1000);
  let attempted = 0, extracted = 0, exFailed = 0, summaries = 0, checked = 0, refilled = 0;
  for (const r of rows) {
    if ((r.ok && !r.needText && !r.recheck) || r.failed) continue;
    if (!budgetMs || Date.now() - extStart > budgetMs || Date.now() > started + PDL_EXTRACT_DEADLINE_) break;
    if (r.ok && !r.needText) {   // 補查頁數：超過 80 頁的重抽完整全文，預覽與重點沿用
      checked++;
      try {
        const x = pdlRead_(r.f.id, true);
        if (x.text !== null) { pdlSaveText_(textFid, r.f.id, x.text, txtMap); refilled++; }
        r.pages = String(x.pages); r.recheck = false;
      } catch (e) {   // 失敗最多試 3 次，之後標記下來，不會一直重跑
        console.error('pdl 補查頁數失敗（' + r.f.name + '）：' + e);
        const n = Number((/^重試(\d)/.exec(r.pages) || [])[1] || 0) + 1;
        r.pages = n < 3 ? '重試' + n : '補查失敗（' + String(e && e.message || e).slice(0, 60) + '）';
        if (n >= 3) r.recheck = false;
      }
      continue;
    }
    attempted++;
    if (r.ok) {   // 只缺全文：重抽一次存全文，預覽與重點沿用原來的
      try { const x = pdlReadBest_(r.f), t = x.text; r.pages = String(x.pages); try { pdlSaveText_(textFid, r.f.id, t, txtMap); } catch (e) { console.error('pdl 全文存檔失敗（' + r.f.name + '）：' + e); } }
      catch (e) { console.error('pdl 補全文失敗（' + r.f.name + '）：' + e); }
      r.needText = false;
      continue;
    }
    try {
      const x = pdlReadBest_(r.f), t = x.text;
      r.pages = String(x.pages);
      // 抽到的是空字串：不能當成「已整理」（下一輪會被判成沒抽過，一直重抽、狀態又被改回待抽取）。記成失敗，檔案改過才會再抽。
      if (String(t || '').trim().length < PDL_MIN_TEXT_) throw new Error('沒有文字（可能是掃描檔，或 Drive 無法辨識）');
      try { pdlSaveText_(textFid, r.f.id, t, txtMap); } catch (e) { console.error('pdl 全文存檔失敗（' + r.f.name + '）：' + e); }
      r.full = t; r.text = pdlPreview_(t); r.ok = true; r.needText = false; r.status = '已整理（' + now + (r.f.side && pdlHan_(r.text) < PDL_MIN_TEXT_ || x.side ? PDL_SIDE_TAG_ : '') + '）';
      extracted++;
    } catch (e) {
      console.error('PDF 抽取失敗（' + r.f.name + '）：' + e);
      r.failed = true; exFailed++; r.status = '抽取失敗' + PDL_FAIL_TAG_ + (r.f.side ? PDL_SIDE_TAG_ : '') + '（' + String(e && e.message || e).slice(0, 60) + '）';
    }
  }
  // 重點：已抽到文字但還沒有重點的，逐份產生。原本和抽取共用同一段時間，抽取一拖長重點就永遠排不到（2026-12-22 查出）。
  // 現在用自己的時間預算（PDL_SUMMARY_MS_），總時間仍在 GAS 6 分鐘內；15 分鐘檢查（budgetMs 0）不產生重點，由觸發器做。
  const sumStart = Date.now();
  for (const r of rows) {
    if (!r.ok || r.summary) continue;
    // 內文太短或是空的，不交給 AI 產生重點（否則會編出看起來不相干的內容）
    if (String(r.full || r.text || '').trim().length < PDL_MIN_TEXT_) { r.summary = '（沒有文字，無法產生重點）'; continue; }
    if (!budgetMs || Date.now() - sumStart > PDL_SUMMARY_MS_ || Date.now() > started + PDL_SUMMARY_DEADLINE_) break;
    r.summary = pdlSummary_((r.full || r.text).slice(0, PDL_SUMMARY_IN_));
    summaries++;
  }
  // 孤兒全文檔：PDF 不在資料夾（可能是小莫搬檔時暫時不在）→ 先記下第一次找不到的時間，連續一天都找不到才移到垃圾桶
  // 只有列出的 PDF 不是空的才做，避免清單異常時誤刪
  if (files.length) {
    const missing = pdlLoadMissing_();
    const live = {};
    files.forEach(f => { live[f.id + '.txt'] = true; });
    Object.keys(txtMap).forEach(name => {
      if (live[name]) { delete missing[name]; return; }
      if (!missing[name]) { missing[name] = Date.now(); return; }
      if (Date.now() - missing[name] >= PDL_ORPHAN_GRACE_MS_) {
        try { DriveApp.getFileById(txtMap[name]).setTrashed(true); delete missing[name]; }
        catch (e) { console.error('pdl 孤兒全文移除失敗（' + name + '）：' + e); }
      }
    });
    pdlSaveMissing_(missing);
  }
  const kept = rows.filter(r => r.ok && r.keptFromSheet).length;
  const fresh = rows.filter(r => r.ok && !r.keptFromSheet).length;
  const okN = rows.filter(r => r.ok).length;
  const fullN = rows.filter(r => r.ok && txtMap[r.f.id + '.txt']).length;   // 已有全文檔的份數
  sh.getRange(1, 2).setValue('保留 ' + kept + ' 份・本次新抽 ' + fresh + ' 份・待抽 ' + rows.filter(r => !r.ok && !r.failed).length + ' 份・全文已存 ' + fullN + ' 份、缺 ' + (okN - fullN) + ' 份・更新於 ' + now);
  const values = rows.map(r => [r.f.cat, r.f.name, Utilities.formatDate(new Date(Date.parse(r.f.mod)), TZ, 'yyyy-MM-dd HH:mm'), r.f.url, r.f.id,
    String(Date.parse(r.f.mod)), r.text, r.status || '待抽取', r.summary || '', r.pages]);
  const last = Math.max(sh.getLastRow(), 3);
  // 不先清空整張表：直接覆蓋要寫的範圍，多出來的舊列才清掉（避免中途失敗時內容整片消失）
  if (last - 2 > values.length) sh.getRange(3 + values.length, 1, last - 2 - values.length, 10).clearContent();
  if (values.length) {
    if (sh.getMaxRows() < 2 + values.length) sh.insertRowsAfter(sh.getMaxRows(), 2 + values.length - sh.getMaxRows());
    sh.getRange(3, 1, values.length, 10).setValues(values);
  }
  pdlSelfTestOnce_(sh);   // 每次部署只跑一次（改 PDL_SELFTEST_TAG_ 才會再跑）；15 分鐘檢查也會跑到，所以不會卡在沒有待抽的時候
  const pending = rows.filter(r => (!r.ok && !r.failed) || (r.ok && !r.summary) || r.needText || r.recheck).length;
  if (budgetMs > 0) {   // 最近一次抽取的紀錄，寫在 K4（方便查為什麼沒抽）
    const waiting = rows.filter(r => !r.ok && !r.failed).length;
    sh.getRange(4, 11).setValue('最近一次（' + now + '）：列出 ' + listSecs + ' 秒；抽取嘗試 ' + attempted + ' 份（成功 ' + extracted + '、失敗 ' + exFailed + '）；待抽 ' + waiting + ' 份；新寫重點 ' + summaries + ' 份；補查頁數 ' + checked + ' 份（補齊 ' + refilled + '）；總待辦 ' + pending + ' 份');
  }
  return { ok: true, total: rows.length, pending: pending };
}

// 5 分鐘觸發器：一直抽到沒有待抽為止，然後自己移除
function pdlTick_body() {
  const r = pdlSync_(PDL_BUDGET_MS_);   // 抽取與重點都在這裡做
  try { pdlLinksStep_(); } catch (e) { console.error('原連結抽取略過：' + e); }   // 2027-01-01 原連結抽取（PdfLinks.gs）：只讀全文、失敗不影響其他流程
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === PDL_TICK);
  if ((r.ok && r.pending > 0) || pdlLinksPending_()) {   // 原連結還沒抽完也保留 5 分鐘觸發器
    if (!triggers.length) ScriptApp.newTrigger(PDL_TICK).timeBased().everyMinutes(5).create();
  } else {
    triggers.forEach(t => ScriptApp.deleteTrigger(t));
  }
  return r;
}

// 15 分鐘檢查（ytUploadNow 呼叫）：只列出與合併（不抽取，很快）；有待抽的就確保 5 分鐘觸發器在跑
function pdlCheck_() {
  try {
    // 列出全部檔案要 17–31 秒，每 15 分鐘做一次太耗資源：距離上次列出不到 30 分鐘就跳過（抽取的觸發器仍會自己列出）
    const last = Number(PropertiesService.getScriptProperties().getProperty('PDL_LAST_LIST') || 0);
    if (Date.now() - last < PDL_LIST_EVERY_MS_) return;
    const r = pdlSync_(0);
    ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === PDL_TICK_OLD_) ScriptApp.deleteTrigger(t); });
    const has = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === PDL_TICK);
    if (r.ok && r.pending > 0 && !has) ScriptApp.newTrigger(PDL_TICK).timeBased().everyMinutes(5).create();
  } catch (e) { console.error('PDF 總整理失敗：' + e); }
}

// 小乖主頁讀取（只讀試算表，不呼叫 Drive，很快）
function pdlApi_() {
  const sh = pdlSheet_();
  const items = sh.getLastRow() >= 3 ? sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues() : [];
  const cats = {}, order = [];
  items.forEach(r => {
    const c = String(r[0] || '根目錄');
    if (!cats[c]) { cats[c] = []; order.push(c); }
    cats[c].push({ id: String(r[4]), name: String(r[1]), mod: String(r[2]), url: String(r[3]), text: String(r[6] || ''), summary: String(r[8] || ''), ready: String(r[7]).indexOf('已整理') === 0 });
  });
  return { ok: true, at: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), total: items.length,
    pending: items.filter(r => String(r[7]).indexOf('已整理') !== 0).length,
    cats: order.map(c => ({ name: c, items: cats[c] })) };
}

// ===== 全文：看全文、全文搜尋、小乖問 PDF（讀 <檔案ID>.txt）=====

// 讀所有已整理的文件的全文（平行抓取，超過時間就停，回傳已讀到的部分）
function pdlDocs_(budgetMs) {
  const started = Date.now();
  const sh = pdlSheet_();
  const rows = sh.getLastRow() >= 3 ? sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues() : [];
  const map = pdlTextMap_(pdlTextFolderId_());
  const docs = [], need = [];
  rows.forEach(r => {
    if (String(r[7]).indexOf('已整理') !== 0) return;
    const d = { id: String(r[4]), name: String(r[1]), cat: String(r[0]), url: String(r[3]), mod: String(r[2]), text: String(r[6] || '') };
    docs.push(d);
    const fid = map[d.id + '.txt'];
    if (fid) need.push({ d: d, fid: fid, got: false });
  });
  for (let i = 0; i < need.length; i += 20) {
    if (Date.now() - started > budgetMs) break;
    const batch = need.slice(i, i + 20);
    const res = UrlFetchApp.fetchAll(batch.map(x => ({ url: 'https://www.googleapis.com/drive/v3/files/' + x.fid + '?alt=media', headers: pdlAuthHeader_(), muteHttpExceptions: true })));
    res.forEach((resp, j) => { if (resp.getResponseCode() === 200) { batch[j].d.text = resp.getContentText('UTF-8'); batch[j].got = true; } });
  }
  return { docs: docs, partial: need.some(x => !x.got) };
}

// 看全文：有全文檔就給全文，沒有就給試算表的預覽
function pdlTextApi_(id) {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return { ok: false, error: '檔案編號不對' };
  const map = pdlTextMap_(pdlTextFolderId_());
  const fid = map[id + '.txt'];
  if (fid) {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fid + '?alt=media', { headers: pdlAuthHeader_(), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return { ok: true, text: r.getContentText('UTF-8'), full: true };
  }
  const sh = pdlSheet_();
  const rows = sh.getLastRow() >= 3 ? sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues() : [];
  const hit = rows.find(r => String(r[4]) === id);
  return { ok: true, text: hit ? String(hit[6] || '') : '', full: false };
}

// 全文搜尋：每個詞都要出現在檔名或內容裡（不分大小寫）
function pdlSearch_(q) {
  q = String(q || '').trim().slice(0, 100);
  if (!q) return { ok: true, hits: [], partial: false };
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const r = pdlDocs_(PDL_SEARCH_MS_);
  const hits = [];
  r.docs.forEach(d => {
    const hay = (d.name + '\n' + d.text).toLowerCase();
    if (!terms.every(t => hay.indexOf(t) >= 0)) return;
    const at = d.text.toLowerCase().indexOf(terms[0]);
    const snip = at >= 0
      ? (at > 40 ? '…' : '') + d.text.slice(Math.max(0, at - 40), at + terms[0].length + 80).replace(/\s+/g, ' ') + '…'
      : d.text.slice(0, 120).replace(/\s+/g, ' ');
    hits.push({ id: d.id, name: d.name, cat: d.cat, url: d.url, mod: d.mod, snippet: snip });
  });
  return { ok: true, hits: hits.slice(0, 50), total: hits.length, partial: r.partial };
}

// 問題拆成「雙字詞」（中文沒有空白，雙字比較準），去掉常見的虛詞
function pdlGrams_(q) {
  const STOP = ['怎麼', '什麼', '如何', '請問', '可以', '這個', '那個', '哪些', '有沒', '沒有', '一下', '告訴', '還是', '麼寫', '嗎我'];
  const clean = String(q).toLowerCase().replace(/[\s，。？?！!、：:；;「」『』（）()\-“”"'《》]+/g, '');
  const set = {};
  for (let i = 0; i + 1 < clean.length; i++) {
    const g = clean.slice(i, i + 2);
    if (STOP.indexOf(g) < 0) set[g] = true;
  }
  return Object.keys(set).slice(0, 40);
}

// 問小乖：找出最相關的段落（附出處），只根據這些段落用 AI 回答
function pdlAsk_(q) {
  q = String(q || '').trim().slice(0, 300);
  if (!q) return { ok: false, error: '請輸入問題' };
  const grams = pdlGrams_(q);
  if (!grams.length) return { ok: true, answer: '請把問題說得更具體一點，例如「封面標題怎麼寫」。', sources: [], partial: false };
  const r = pdlDocs_(PDL_ASK_MS_);
  const chunks = [];
  const need = Math.min(2, grams.length);
  r.docs.forEach(d => {
    const t = d.text;
    for (let i = 0; i < t.length; i += 500) {
      const piece = t.slice(i, i + 700);
      const low = piece.toLowerCase();
      let score = 0;
      grams.forEach(g => { if (low.indexOf(g) >= 0) score++; });
      if (score >= need) chunks.push({ d: d, piece: piece, score: score });
    }
  });
  chunks.sort((a, b) => b.score - a.score);
  const top = chunks.slice(0, 6);
  if (!top.length) return { ok: true, answer: '在 PDF 總整理裡找不到和這個問題相關的內容。可以換個關鍵字再問。', sources: [], partial: r.partial };
  const ctx = top.map((c, i) => '[' + (i + 1) + ']（檔名：' + c.d.name + '）\n' + c.piece).join('\n\n');
  const ans = callOpenAI_('你是「彥彬」的特助小乖。只能根據下面的 PDF 摘錄回答，用繁體中文（台灣用語）。先給結論，再補說明。摘錄裡沒有寫到的，就直接說「PDF 裡沒有寫到」，不要猜，也不要補充摘錄以外的內容。引用時在句末用 [1]、[2] 標出摘錄編號。',
    [{ role: 'user', content: '問題：' + q + '\n\nPDF 摘錄：\n\n' + ctx }], false, null, { maxTokens: 900, temperature: 0.2, feature: '小乖問PDF' });
  return {
    ok: true,
    answer: String(ans || '').trim() || '小乖這次沒有回答出來，請再問一次。',
    sources: top.map((c, i) => ({ n: i + 1, name: c.d.name, cat: c.d.cat, url: c.d.url, snippet: c.piece.replace(/\s+/g, ' ').slice(0, 120) })),
    partial: r.partial
  };
}

// Code.gs 的入口（pdfText、pdfSearch、pdfAsk；呼叫前已檢查同步密碼）
function pdlRoute_(body) {
  if (body.action === 'pdfText') return pdlTextApi_(String(body.id || ''));
  if (body.action === 'pdfSearch') return pdlSearch_(body.q);
  if (body.action === 'pdfAsk') return pdlAsk_(body.q);
  return { ok: false, error: '未知的操作' };
}

// 手動執行用（編輯器下拉選單）：列出＋抽取（有時間預算，抽不完就由觸發器接著做）
function syncPdfLibrary() { return pdlTick(); }
