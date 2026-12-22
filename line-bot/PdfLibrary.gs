// 彥彬PDF總整理（2026-12-21 彥彬指示「新增一個 彥彬PDF總整理，整理完的內容分類顯示，並整理到小乖主頁的介面，分類給我」）
// 來源：雲端硬碟「彥彬PDF總整理」資料夾（名稱查找，不寫死 ID），依子資料夾分類（根目錄的 PDF 歸「根目錄」）。
// 每份 PDF 的文字用 Drive 轉成文件再匯出純文字，只保留前 2500 字，寫進試算表「PDF總整理」分頁。
// 內容含個人資訊，所以只經小乖後台（action pdfLib，需同步密碼）給主頁讀，不寫進公開的 GitHub 倉庫。
// 文字抽取比較慢：ytUploadNow 每 15 分鐘呼叫 pdfLibEnsure_()，有還沒抽完的就裝一個 5 分鐘觸發器，全部抽完自動移除。
const PDL_FOLDER_NAME_ = '彥彬PDF總整理';
const PDL_SHEET_ = 'PDF總整理';
const PDL_VER_ = '版本 v1 · 2026-12-21';
const PDL_TEXT_MAX_ = 2500;
const PDL_BUDGET_MS_ = 4 * 60 * 1000;
const PDL_FAIL_TAG_ = '·v2';   // 失敗標記的版本；改抽取方式時加一版，讓舊的失敗自動重抽
const PDL_TICK = 'pdlTick';   // 觸發器要叫的函式名稱（必須跟下面的 function pdlTick 一樣）
const PDL_TICK_OLD_ = 'pdfLibTick';   // 2026-12-21 曾用錯名字，清掉這種殘留的觸發器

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

// 列出資料夾裡的 PDF 與子資料夾（最多兩層）
function pdlCollect_() {
  const rootId = smFolderId_(PDL_FOLDER_NAME_, '');
  if (!rootId) return null;
  const out = [];
  const listPdfs = (folderId, cat) => {
    let token = null;
    do {
      const r = Drive.Files.list({ q: "'" + folderId + "' in parents and trashed = false and mimeType = 'application/pdf'", pageSize: 200,
        pageToken: token || undefined, fields: 'nextPageToken,files(id,name,modifiedTime,webViewLink)', supportsAllDrives: true, includeItemsFromAllDrives: true });
      (r.files || []).forEach(f => out.push({ id: f.id, name: f.name, cat: cat, mod: f.modifiedTime, url: f.webViewLink || ('https://drive.google.com/file/d/' + f.id + '/view') }));
      token = r.nextPageToken;
    } while (token);
  };
  const listFolders = folderId => {
    const r = Drive.Files.list({ q: "'" + folderId + "' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'", pageSize: 200,
      fields: 'files(id,name)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    return r.files || [];
  };
  listPdfs(rootId, '根目錄');
  listFolders(rootId).forEach(d => {
    listPdfs(d.id, d.name);
    listFolders(d.id).forEach(s => listPdfs(s.id, d.name));   // 子資料夾裡的再下一層，分類仍用第一層名稱
  });
  return out;
}

// 抽取一份 PDF 的文字：轉成 Google 文件（會做 OCR）→ 匯出純文字 → 刪掉暫存文件
function pdlText_(f) {
  const pdf = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.id + '?alt=media',
    { headers: pdlAuthHeader_(), muteHttpExceptions: true });
  if (pdf.getResponseCode() !== 200) throw new Error('下載失敗 ' + pdf.getResponseCode());
  let tmpId = '';
  try {
    const tmp = Drive.Files.create({ name: 'pdl-tmp-' + f.id, mimeType: 'application/vnd.google-apps.document' }, pdf.getBlob().setContentType('application/pdf'), {});   // 不指定 OCR 語言（Drive 只接受 ISO 639-1 且 zh-TW 被拒）；文字型 PDF 直接轉換
    tmpId = tmp.id;
    const ex = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + tmpId + '/export?mimeType=text%2Fplain',
      { headers: pdlAuthHeader_(), muteHttpExceptions: true });
    if (ex.getResponseCode() !== 200) throw new Error('匯出失敗 ' + ex.getResponseCode());
    return ex.getContentText('UTF-8').replace(/\uFEFF/g, '').replace(/\s+/g, ' ').trim().slice(0, PDL_TEXT_MAX_);
  } finally {
    if (tmpId) { try { Drive.Files.remove(tmpId); } catch (e) { console.error('pdl 暫存刪除失敗：' + e); } }
  }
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

// 同步：列出 PDF → 合併舊的抽取結果 → 抽取還沒有內容的（有時間預算）→ 寫回試算表。
// 抽取失敗的記下來、不會一直重試（檔案改過才會再抽）。budgetMs 為 0 時只列出與合併，不抽取。
function pdlSync_(budgetMs) {
  const started = Date.now();
  const files = pdlCollect_();
  if (files === null) return { ok: false, error: '找不到雲端「' + PDL_FOLDER_NAME_ + '」資料夾', pending: 0 };
  const sh = pdlSheet_();
  sh.getRange(1, 9).setValue(PDL_VER_);
  const old = {};
  if (sh.getLastRow() >= 3) {
    sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues().forEach(r => { if (r[4]) old[String(r[4])] = r; });
  }
  const rows = files.map(f => {
    const o = old[f.id];
    const sameMod = o && String(o[5]) === String(Date.parse(f.mod));
    const okKeep = sameMod && o[6] && String(o[7]).indexOf('已整理') === 0;
    const failKeep = sameMod && String(o[7]).indexOf('抽取失敗' + PDL_FAIL_TAG_) === 0;   // 舊版的失敗標記不算，會重抽
    return { f: f, text: okKeep ? String(o[6]) : '', ok: !!okKeep, failed: !!failKeep, status: (okKeep || failKeep) ? String(o[7]) : '', keptFromSheet: !!okKeep,   // 保留的列要沿用原本的狀態（之前沒沿用，會被改成「待抽取」，內容下一輪又被清掉）
      summary: okKeep ? String(o[8] || '') : '' };
  });
  rows.sort((a, b) => a.f.cat.localeCompare(b.f.cat) || a.f.name.localeCompare(b.f.name));
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  for (const r of rows) {
    if (r.ok || r.failed) continue;
    if (Date.now() - started > (budgetMs || 0)) break;
    try { const t = pdlText_(r.f); r.text = /^[=+\-@]/.test(t) ? "'" + t : t; r.ok = true; r.status = '已整理（' + now + '）'; }
    catch (e) {
      console.error('PDF 抽取失敗（' + r.f.name + '）：' + e);
      r.failed = true; r.status = '抽取失敗' + PDL_FAIL_TAG_ + '（' + String(e && e.message || e).slice(0, 60) + '）';
    }
  }
  // 重點：已抽到文字但還沒有重點的，逐份產生（有時間預算）
  for (const r of rows) {
    if (!r.ok || r.summary) continue;
    if (Date.now() - started > (budgetMs || 0)) break;
    r.summary = pdlSummary_(r.text);
  }
  const kept = rows.filter(r => r.ok && r.keptFromSheet).length;
  const fresh = rows.filter(r => r.ok && !r.keptFromSheet).length;
  sh.getRange(1, 2).setValue('保留 ' + kept + ' 份・本次新抽 ' + fresh + ' 份・待抽 ' + rows.filter(r => !r.ok && !r.failed).length + ' 份・更新於 ' + now);
  const values = rows.map(r => [r.f.cat, r.f.name, Utilities.formatDate(new Date(Date.parse(r.f.mod)), TZ, 'yyyy-MM-dd HH:mm'), r.f.url, r.f.id,
    String(Date.parse(r.f.mod)), r.text, r.status || '待抽取', r.summary || '']);
  const last = Math.max(sh.getLastRow(), 3);
  // 不先清空整張表：直接覆蓋要寫的範圍，多出來的舊列才清掉（避免中途失敗時內容整片消失）
  if (last - 2 > values.length) sh.getRange(3 + values.length, 1, last - 2 - values.length, 9).clearContent();
  if (values.length) {
    if (sh.getMaxRows() < 2 + values.length) sh.insertRowsAfter(sh.getMaxRows(), 2 + values.length - sh.getMaxRows());
    sh.getRange(3, 1, values.length, 9).setValues(values);
  }
  const pending = rows.filter(r => (!r.ok && !r.failed) || (r.ok && !r.summary)).length;
  return { ok: true, total: rows.length, pending: pending };
}

// 5 分鐘觸發器：一直抽到沒有待抽為止，然後自己移除
function pdlTick() {
  const r = pdlSync_(PDL_BUDGET_MS_);   // 抽取與重點都在這裡做
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === PDL_TICK);
  if (r.ok && r.pending > 0) {
    if (!triggers.length) ScriptApp.newTrigger(PDL_TICK).timeBased().everyMinutes(5).create();
  } else {
    triggers.forEach(t => ScriptApp.deleteTrigger(t));
  }
  return r;
}

// 15 分鐘檢查（ytUploadNow 呼叫）：只列出與合併（不抽取，很快）；有待抽的就確保 5 分鐘觸發器在跑
function pdlCheck_() {
  try {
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
    cats[c].push({ name: String(r[1]), mod: String(r[2]), url: String(r[3]), text: String(r[6] || ''), summary: String(r[8] || ''), ready: String(r[7]).indexOf('已整理') === 0 });
  });
  return { ok: true, at: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), total: items.length,
    pending: items.filter(r => String(r[7]).indexOf('已整理') !== 0).length,
    cats: order.map(c => ({ name: c, items: cats[c] })) };
}

// 手動執行用（編輯器下拉選單）：列出＋抽取（有時間預算，抽不完就由觸發器接著做）
function syncPdfLibrary() { return pdlTick(); }
