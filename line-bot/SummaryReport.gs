// 小莫產出：每天的「影片總結」「視訊筆記」PDF（2026-12-19 彥彬指示，納入每日升級迭代）
// 小莫把 PDF 存進雲端「彥彬｜特助小乖／小莫產出（影片總結與視訊筆記）」下的「影片總結」「視訊筆記」子資料夾，
// 檔名 影片總結_YYYY-MM-DD.pdf、視訊筆記_YYYY-MM-DD.pdf。
// 2026-12-22 起也找 影片總結日報-YYYY-MM-DD、視訊筆記日報-YYYY-MM-DD（同內容，常比「小莫產出」早放進雲端），取日期最新的。
// ytUploadNow 每 60 分鐘呼叫 smSync_(false)：檔案有更新就把全文抄進試算表「小莫每日PDF」分頁，
// 給每天 2:19 的劇本迭代讀取。檔案與資料夾用名稱找，ID 不寫進公開倉庫。
// 版面：B2 影片總結檔名、B3 狀態、B4 視訊筆記檔名、B5 狀態；「影片總結」全文從 A7 起，「視訊筆記」全文從 C7 起；
//       「影片總結」和上一版相比新增的行從 E7 起（累積檔很長，迭代先讀這一欄）；上次迭代後才進來、還沒讀的會往下接，不蓋掉。
const SM_SHEET_ = '小莫每日PDF';
const SM_VER_ = '版本 v4 · 2026-12-22';   // 右上角（E1）顯示版本號，每次同步都寫入
const SM_ROOT_NAME_ = '小莫產出（影片總結與視訊筆記）';
const SM_FIRST_ROW_ = 7;
const SM_MAX_ROWS_ = 30000;   // 2026-12-22 由 3000 調高：影片總結是累積檔，3000 行會把後面截掉
const SM_KINDS_ = [
  { name: '影片總結', nameCol: 2, statusCol: 2, textCol: 1, newCol: 5, nameRow: 2, statusRow: 3 },
  { name: '視訊筆記', nameCol: 2, statusCol: 2, textCol: 3, nameRow: 4, statusRow: 5 },
];

function smSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(SM_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(SM_SHEET_);
    sh.getRange(1, 1, 6, 1).setValues([['小莫產出（每日自動同步）'], ['影片總結檔名'], ['影片總結狀態'], ['視訊筆記檔名'], ['視訊筆記狀態'], ['影片總結內容']]);
    sh.getRange(6, 3).setValue('視訊筆記內容');
  }
  return sh;
}

function smFolderId_(name, parentId) {
  const q = "name = '" + name.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" +
    (parentId ? " and '" + parentId + "' in parents" : '');
  const r = Drive.Files.list({ q: q, pageSize: 5, fields: 'files(id,name)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  return r.files && r.files.length ? r.files[0].id : '';
}

// 找子資料夾裡檔名開頭是 kind 的最新一份（檔名含日期，倒序即最新）
function smLatestFile_(folderId, kind) {
  const q = "'" + folderId + "' in parents and trashed = false and name contains '" + kind + "_' and mimeType != 'application/vnd.google-apps.folder'";
  const r = Drive.Files.list({ q: q, orderBy: 'name desc', pageSize: 5, fields: 'files(id,name,mimeType,modifiedTime)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  return r.files && r.files.length ? r.files[0] : null;
}

// 最近 4 天的日報，依「日期新→舊、txt 先於 pdf、小莫產出先於日報、修改時間新→舊」取第一份。
// 用完整檔名查，不用 contains：雲端有幾百份「影片總結-編號」檔，模糊查會把日報擠掉。
function smRecentFile_(kind) {
  const names = [];
  for (let d = 0; d < 4; d++) {
    const day = Utilities.formatDate(new Date(Date.now() - d * 24 * 3600 * 1000), 'Asia/Taipei', 'yyyy-MM-dd');
    ['txt', 'pdf'].forEach(ext => [kind + '_', kind + '日報-'].forEach(head => names.push(head + day + '.' + ext)));
  }
  const q = "trashed = false and 'me' in owners and (" + names.map(n => "name = '" + n + "'").join(' or ') + ')';
  const files = Drive.Files.list({ q: q, pageSize: 100, fields: 'files(id,name,mimeType,modifiedTime)' }).files || [];
  files.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name) || (a.modifiedTime < b.modifiedTime ? 1 : -1));
  return files[0] || null;
}

// E6 標題裡的時間晚於最近一次 2:15（台北）＝這批新增內容還沒被每日迭代讀過
function smUnread_(title, nowMs) {
  const at = (/(20\d\d-\d\d-\d\d \d\d:\d\d)/.exec(String(title || '')) || [])[1];
  if (!at) return false;
  const now = srFmt_(nowMs);
  const cut = now.slice(11) >= '02:15' ? now.slice(0, 10) : srFmt_(nowMs - 24 * 3600 * 1000).slice(0, 10);
  return at >= cut + ' 02:15';
}

function smSync_(force) {
  const sh = smSheet_();
  sh.getRange(1, 5).setValue(SM_VER_);
  const now = srFmt_(Date.now());
  const rootId = smFolderId_(SM_ROOT_NAME_, '');
  const results = [];
  SM_KINDS_.forEach(k => {
    const setStatus = (nameVal, statusVal) => {
      sh.getRange(k.nameRow, k.nameCol).setValue(nameVal);
      sh.getRange(k.statusRow, k.statusCol).setValue(statusVal);
    };
    try {
      let meta = smRecentFile_(k.name);
      const folderId = meta ? '' : rootId ? smFolderId_(k.name, rootId) : '';
      if (!meta && !folderId) { setStatus('', '找不到資料夾（' + now + '）：請確認雲端「小莫產出（影片總結與視訊筆記）」下有「' + k.name + '」子資料夾'); results.push(k.name + ' 無資料夾'); return; }
      if (!meta) meta = smLatestFile_(folderId, k.name);   // 最近 4 天都沒有：退回資料夾裡最新的一份
      if (!meta) { setStatus('', '還沒有檔案（' + now + '）'); results.push(k.name + ' 無檔案'); return; }
      const key = meta.id + '@' + meta.modifiedTime;
      if (!force && prop_('SM_LAST_' + k.name) === key && String(sh.getRange(k.statusRow, k.statusCol).getValue()).indexOf('後面略過') < 0) { results.push(k.name + ' 沒有更新'); return; }
      let text;
      try { text = srText_(meta); } catch (e) {
        setStatus(meta.name, '取文字失敗（' + now + '）：' + String(e && e.message || e).slice(0, 150));
        results.push(k.name + ' 取文字失敗'); return;
      }
      const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n')
        .map(s => s.replace(/\s+$/, '')).filter((s, i, a) => s || (i > 0 && a[i - 1]));
      const rows = lines.slice(0, SM_MAX_ROWS_).map(s => [s.slice(0, 45000)]);
      const last = Math.max(sh.getLastRow(), SM_FIRST_ROW_);
      const before = {};
      if (k.newCol) sh.getRange(SM_FIRST_ROW_, k.textCol, last - SM_FIRST_ROW_ + 1, 1).getValues().forEach(r => { before[String(r[0]).trim()] = true; });
      sh.getRange(SM_FIRST_ROW_, k.textCol, last - SM_FIRST_ROW_ + 1, 1).clearContent();
      if (rows.length) {
        if (sh.getMaxRows() < SM_FIRST_ROW_ + rows.length) sh.insertRowsAfter(sh.getMaxRows(), SM_FIRST_ROW_ + rows.length - sh.getMaxRows());
        sh.getRange(SM_FIRST_ROW_, k.textCol, rows.length, 1).setNumberFormat('@').setValues(rows);
      }
      if (k.newCol) {   // 只在內容真的有新增時才換掉，重抄同一份不會把還沒讀的新增內容清空
        let fresh = rows.filter(r => r[0].trim() && !before[r[0].trim()]);
        if (fresh.length) {
          if (smUnread_(sh.getRange(SM_FIRST_ROW_ - 1, k.newCol).getValue(), Date.now())) {
            const old = sh.getRange(SM_FIRST_ROW_, k.newCol, last - SM_FIRST_ROW_ + 1, 1).getValues().map(r => [String(r[0])]).filter(r => r[0]);
            fresh = old.concat(fresh).slice(0, SM_MAX_ROWS_);
            if (sh.getMaxRows() < SM_FIRST_ROW_ + fresh.length) sh.insertRowsAfter(sh.getMaxRows(), SM_FIRST_ROW_ + fresh.length - sh.getMaxRows());
          }
          sh.getRange(SM_FIRST_ROW_ - 1, k.newCol).setValue(k.name + '新增內容（' + fresh.length + ' 行，' + now + '）');
          sh.getRange(SM_FIRST_ROW_, k.newCol, last - SM_FIRST_ROW_ + 1, 1).clearContent();
          sh.getRange(SM_FIRST_ROW_, k.newCol, fresh.length, 1).setNumberFormat('@').setValues(fresh);
        }
      }
      const note = '已同步 ' + rows.length + ' 行（' + now + '）' + (lines.length > SM_MAX_ROWS_ ? '，超過 ' + SM_MAX_ROWS_ + ' 行，後面略過' : '');
      setStatus(meta.name, note);
      setProp_('SM_LAST_' + k.name, key);
      results.push(k.name + ' ' + note);
    } catch (e) {
      console.error('小莫產出同步失敗（' + k.name + '）：' + e);
      results.push(k.name + ' 同步失敗：' + String(e && e.message || e).slice(0, 120));
    }
  });
  return results.join('；');
}

// 手動執行用（編輯器下拉選單）：強制重抄兩份
function syncSummaryReports() { return smSync_(true); }
