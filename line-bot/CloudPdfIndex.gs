// 雲端 PDF 每日整理（2026-12-20 彥彬指示「雲端產出的 PDF 也要每日整理到試算表備用」）
// ytUploadNow 每小時呼叫 cpiSync_()：掃「彥彬｜特助小乖」根資料夾本身與第一層子資料夾裡的 PDF，
// 只列出最近 3 天修改過的，寫進試算表「雲端PDF每日」分頁（每份一列：檔名、資料夾、修改時間、連結）。
// 資料夾用名稱查找，不寫死 ID。只寫入這個分頁，不改其他資料。「小莫產出」的影片總結與視訊筆記已由 SummaryReport.gs 處理，這裡略過。
const CPI_SHEET_ = '雲端PDF每日';
const CPI_VER_ = '版本 v2 · 2026-12-20';   // 右上角（E1）顯示版本號，每次整理都寫入
const CPI_ROOT_NAME_ = '彥彬｜特助小乖';
const CPI_DAYS_ = 3;
const CPI_MAX_ROWS_ = 300;

function cpiSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(CPI_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(CPI_SHEET_);
    sh.getRange(1, 1, 1, 5).setValues([['雲端 PDF 每日整理（每 15 分鐘檢查，只列最近 3 天修改的）', '', '', '', '']]);
    sh.getRange(2, 1, 1, 5).setValues([['檔名', '所在資料夾', '修改時間', '連結', '狀態']]);
  }
  return sh;
}

function cpiListFolder_(folderId, q2) {
  const out = [];
  let token = null;
  do {
    const r = Drive.Files.list({ q: "'" + folderId + "' in parents and trashed = false and " + q2, pageSize: 200, pageToken: token || undefined,
      fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    (r.files || []).forEach(f => out.push(f));
    token = r.nextPageToken;
  } while (token && out.length < 2000);
  return out;
}

function cpiSync_() {
  const sh = cpiSheet_();
  sh.getRange(1, 5).setValue(CPI_VER_);
  const now = srFmt_(Date.now());
  const rootId = smFolderId_(CPI_ROOT_NAME_, '');
  if (!rootId) { sh.getRange(1, 5).setValue('找不到雲端「' + CPI_ROOT_NAME_ + '」資料夾（' + now + '）'); return '找不到根資料夾'; }
  const since = new Date(Date.now() - CPI_DAYS_ * 24 * 3600 * 1000).toISOString();
  const pdfQ = "mimeType = 'application/pdf' and modifiedTime > '" + since + "'";
  const folders = cpiListFolder_(rootId, "mimeType = 'application/vnd.google-apps.folder'");
  const items = [];
  const where = {};   // 2026-12-23：所有資料夾一次查完，不再一個一個查
  where[rootId] = '根資料夾';
  folders.forEach(d => { where[d.id] = d.name; });
  pdlKids_(Object.keys(where), pdfQ, 'id,name,mimeType,modifiedTime,webViewLink,parents').forEach(f => items.push({ f: f, where: where[(f.parents || [])[0]] || '' }));
  items.sort((a, b) => String(b.f.modifiedTime).localeCompare(String(a.f.modifiedTime)));
  const rows = items.slice(0, CPI_MAX_ROWS_).map(x => [
    x.f.name, x.where, srFmt_(Date.parse(x.f.modifiedTime)), x.f.webViewLink || ('https://drive.google.com/file/d/' + x.f.id + '/view'), '已整理（' + now + '）']);
  const last = Math.max(sh.getLastRow(), 3);
  sh.getRange(3, 1, last - 2, 5).clearContent();
  if (rows.length) {
    if (sh.getMaxRows() < 2 + rows.length) sh.insertRowsAfter(sh.getMaxRows(), 2 + rows.length - sh.getMaxRows());
    sh.getRange(3, 1, rows.length, 5).setValues(rows);
  } else {
    sh.getRange(3, 1).setValue('最近 ' + CPI_DAYS_ + ' 天沒有新的 PDF（' + now + '）');
  }
  return '雲端 PDF 整理 ' + rows.length + ' 份';
}

// 手動執行用（編輯器下拉選單）
function syncCloudPdfs() { return cpiSync_(); }
