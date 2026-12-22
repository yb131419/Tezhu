// 劇本優化日報（2026-12-19 使用者指示「把劇本優化日報納入每日劇本迭代」）
// 雲端硬碟上的「劇本優化日報」由小乖每 15 分鐘（ytUploadNow）檢查一次，檔案有更新就把全文抄進
// 試算表「劇本優化日報」分頁，給每天 9:15 的劇本迭代讀。
// 來源檔案的網址或 ID 放在分頁 B1（試算表是私人的，不寫進公開倉庫）；B1 空白時用檔名「劇本優化日報」找最新一份。
// A2:B5 是同步時間、檔名、檔案更新時間、狀態；第 7 列起是全文，一行一列。
const SR_SHEET_ = '劇本優化日報';
const SR_FIRST_ROW_ = 7;
const SR_MAX_ROWS_ = 3000;
const SR_GDOC_ = 'application/vnd.google-apps.';

function srSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(SR_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(SR_SHEET_);
    sh.getRange(1, 1, 6, 1).setValues([['來源檔案'], ['同步時間'], ['檔名'], ['檔案更新時間'], ['狀態'], ['內容']]);
  }
  return sh;
}

function srFileId_(sh) {
  const raw = String(sh.getRange(1, 2).getValue() || '').trim();
  const m = raw.match(/\/d\/([-\w]{20,})/) || raw.match(/[?&]id=([-\w]{20,})/) || raw.match(/^([-\w]{20,})$/);
  if (m) return m[1];
  // 沒填網址：找檔名有「劇本優化日報」、最近更新的那份
  const r = Drive.Files.list({ q: "name contains '劇本優化日報' and trashed = false", orderBy: 'modifiedTime desc',
    pageSize: 1, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  return r.files && r.files.length ? r.files[0].id : '';
}

function srExport_(id, mime) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=' + encodeURIComponent(mime),
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('匯出失敗 ' + res.getResponseCode() + '：' + res.getContentText().slice(0, 120));
  return res.getContentText('UTF-8');
}

// 依檔案類型取出文字：Google 文件／簡報／試算表直接匯出；純文字直接讀；PDF、Word 等先轉成暫存 Google 文件再取文字，取完丟到垃圾桶
function srText_(meta) {
  const mt = meta.mimeType || '';
  if (mt === SR_GDOC_ + 'document' || mt === SR_GDOC_ + 'presentation') return srExport_(meta.id, 'text/plain');
  if (mt === SR_GDOC_ + 'spreadsheet') return srExport_(meta.id, 'text/csv');
  if (/^text\/|json|markdown|xml/.test(mt)) return DriveApp.getFileById(meta.id).getBlob().getDataAsString('UTF-8');
  if (mt === 'application/pdf') {   // 超過 80 頁的 PDF 要分段轉，否則只拿得到前 80 頁（PdfSplit.gs，2026-12-22）
    let long = null;
    try { long = pdlRead_(meta.id, true).text; } catch (e) { console.error('長 PDF 分段失敗，改用整份轉換（只有前 80 頁）：' + e); }
    if (long) return long;
  }
  const tmp = Drive.Files.copy({ name: '（暫存）劇本優化日報轉文字', mimeType: SR_GDOC_ + 'document' }, meta.id,
    { ocrLanguage: 'zh-TW', supportsAllDrives: true, fields: 'id' });
  try { return srExport_(tmp.id, 'text/plain'); }
  finally { try { DriveApp.getFileById(tmp.id).setTrashed(true); } catch (e) { console.error('暫存檔丟垃圾桶失敗：' + e); } }
}

function srFmt_(t) { return t ? Utilities.formatDate(new Date(t), 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : ''; }

// force：不管檔案有沒有更新都重抄一次
function srSync_(force) {
  const sh = srSheet_();
  const now = srFmt_(Date.now());
  let meta;
  try {
    const id = srFileId_(sh);
    if (!id) { sh.getRange(5, 2).setValue('找不到來源檔案（' + now + '）：請在 B1 貼上雲端硬碟檔案網址'); return '找不到來源檔案'; }
    meta = Drive.Files.get(id, { fields: 'id,name,mimeType,modifiedTime,shortcutDetails', supportsAllDrives: true });
    if (meta.mimeType === SR_GDOC_ + 'shortcut' && meta.shortcutDetails && meta.shortcutDetails.targetId)
      meta = Drive.Files.get(meta.shortcutDetails.targetId, { fields: 'id,name,mimeType,modifiedTime', supportsAllDrives: true });
  } catch (e) {
    sh.getRange(5, 2).setValue('讀不到來源檔案（' + now + '）：' + String(e && e.message || e).slice(0, 150));
    return '讀不到來源檔案';
  }
  const mod = srFmt_(meta.modifiedTime);
  const key = meta.id + '@' + meta.modifiedTime;
  if (!force && prop_('SR_LAST') === key) return '沒有更新';
  let text;
  try { text = srText_(meta); } catch (e) {
    sh.getRange(2, 2, 4, 1).setValues([[now], [meta.name], [mod], ['取文字失敗：' + String(e && e.message || e).slice(0, 150)]]);
    return '取文字失敗';
  }
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n')
    .map(s => s.replace(/\s+$/, '')).filter((s, i, a) => s || (i > 0 && a[i - 1]));   // 連續空行只留一行
  const rows = lines.slice(0, SR_MAX_ROWS_).map(s => [s.slice(0, 45000)]);
  const last = Math.max(sh.getLastRow(), SR_FIRST_ROW_);
  sh.getRange(SR_FIRST_ROW_, 1, last - SR_FIRST_ROW_ + 1, 1).clearContent();
  if (rows.length) {
    if (sh.getMaxRows() < SR_FIRST_ROW_ + rows.length) sh.insertRowsAfter(sh.getMaxRows(), SR_FIRST_ROW_ + rows.length - sh.getMaxRows());
    sh.getRange(SR_FIRST_ROW_, 1, rows.length, 1).setNumberFormat('@').setValues(rows);
  }
  const note = '已同步 ' + rows.length + ' 行' + (lines.length > SR_MAX_ROWS_ ? '（超過 ' + SR_MAX_ROWS_ + ' 行，後面略過）' : '');
  sh.getRange(2, 2, 4, 1).setValues([[now], [meta.name], [mod], [note]]);
  setProp_('SR_LAST', key);
  return note;
}

// 手動執行用（Apps Script 編輯器下拉選單選這個）：強制重抄一次
function syncScriptReport() { return srSync_(true); }
