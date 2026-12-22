// 小莫產出：每天的「影片總結」「視訊筆記」PDF（2026-12-19 彥彬指示，納入每日升級迭代）
// 小莫把 PDF 存進雲端「彥彬｜特助小乖／小莫產出（影片總結與視訊筆記）」下的「影片總結」「視訊筆記」子資料夾，
// 檔名 影片總結_YYYY-MM-DD.pdf、視訊筆記_YYYY-MM-DD.pdf。
// ytUploadNow 每 15 分鐘呼叫 smSync_(false)：兩個資料夾各取最新一份，檔案有更新就把全文抄進試算表「小莫每日PDF」分頁，
// 給每天 9:15 的劇本迭代讀取。資料夾用名稱找，ID 不寫進公開倉庫。
// 版面：B2 影片總結檔名、B3 狀態、B4 視訊筆記檔名、B5 狀態；「影片總結」全文從 A7 起，「視訊筆記」全文從 C7 起；
//       「影片總結」和上一版相比新增的行從 E7 起（累積檔很長，迭代先讀這一欄）。
const SM_SHEET_ = '小莫每日PDF';
const SM_VER_ = '版本 v3 · 2026-12-22';   // 右上角（E1）顯示版本號，每次同步都寫入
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
      const folderId = rootId ? smFolderId_(k.name, rootId) : '';
      if (!folderId) { setStatus('', '找不到資料夾（' + now + '）：請確認雲端「小莫產出（影片總結與視訊筆記）」下有「' + k.name + '」子資料夾'); results.push(k.name + ' 無資料夾'); return; }
      const meta = smLatestFile_(folderId, k.name);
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
        const fresh = rows.filter(r => r[0].trim() && !before[r[0].trim()]);
        if (fresh.length) {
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
