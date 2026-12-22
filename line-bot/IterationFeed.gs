// 迭代素材（2026-12-22 彥彬指示「這個迭代流程要完整，資料都在雲端硬碟裡面」）
// 每日劇本迭代沒有雲端硬碟權限，只讀得到試算表。這支把「PDF總整理」裡每一份已整理的 PDF 逐份排進「迭代素材」分頁，
// 迭代讀完在「狀態」欄寫「已讀 日期」、「採用結果」欄寫採用了什麼，就知道哪些還沒讀，不會漏也不會重複。
// 版面：第 1 列標題與版本；第 2～5 列各來源狀態；第 6 列未讀列範圍；第 7 列欄名；第 8 列起一份一列，只往下加、不重排，
// 這樣迭代寫回狀態時不會寫錯列。
const IF_SHEET_ = '迭代素材';
const IF_VER_ = '版本 v1 · 2026-12-22';
const IF_FIRST_ROW_ = 8;
const IF_COLS_ = 8;   // 排入時間、分類、檔名、檔案ID、修改時間、重點、狀態、採用結果
const IF_UNREAD_ = '未讀';
const IF_BASELINE_ = '既有（已收進知識手冊）';
const IF_BASELINE_MS_ = Date.parse('2026-12-22T21:30:00+08:00');   // 這之前的 PDF 已由知識手冊整理過，第一次建立時不再排成未讀

function ifSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(IF_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(IF_SHEET_);
    sh.getRange(1, 1).setValue('迭代素材（雲端 PDF 逐份排隊，給每日劇本迭代讀）');
    sh.getRange(IF_FIRST_ROW_ - 1, 1, 1, IF_COLS_).setValues([['排入時間', '分類', '檔名', '檔案ID', '修改時間', '重點', '狀態', '採用結果']]);
    sh.setFrozenRows(IF_FIRST_ROW_ - 1);
  }
  return sh;
}

// 每日檔案有沒有準時：檔名裡的日期比昨天還舊就標出來
function ifDaily_(sheetName, nameCell, statusCell) {
  const sh = ss_().getSheetByName(sheetName);
  if (!sh) return '⚠️ 找不到「' + sheetName + '」分頁';
  const name = String(sh.getRange(nameCell).getValue() || ''), status = String(sh.getRange(statusCell).getValue() || '');
  const day = (/(20\d\d-\d\d-\d\d)/.exec(name) || [])[1] || '';
  const yesterday = Utilities.formatDate(new Date(Date.now() - 24 * 3600 * 1000), TZ, 'yyyy-MM-dd');
  const bad = status.indexOf('已同步') !== 0 || status.indexOf('後面略過') >= 0 || !day || day < yesterday;
  return (bad ? '⚠️ ' : '正常：') + (name || '沒有檔案') + '，' + (status || '沒有狀態') + (day && day < yesterday ? '，' + yesterday + ' 的還沒進來' : '');
}

function ifSync_() {
  const src = ss_().getSheetByName(PDL_SHEET_);
  if (!src || src.getLastRow() < 3) return '「' + PDL_SHEET_ + '」還沒有資料';
  const n = src.getLastRow() - 2;
  const head = src.getRange(3, 1, n, 6).getValues(), tail = src.getRange(3, 8, n, 2).getValues();
  const sh = ifSheet_();
  const have = {};
  const oldN = Math.max(0, sh.getLastRow() - IF_FIRST_ROW_ + 1);
  if (oldN) sh.getRange(IF_FIRST_ROW_, 4, oldN, 3).getValues().forEach((r, i) => { have[String(r[0])] = { row: IF_FIRST_ROW_ + i, summary: String(r[2]) }; });
  const first = !oldN;
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  const add = [], waiting = [], failed = [];
  head.forEach((h, i) => {
    const id = String(h[4] || '');
    if (!id) return;
    const status = String(tail[i][0] || ''), summary = String(tail[i][1] || '');
    if (status.indexOf('已整理') !== 0) { (status.indexOf('抽取失敗') === 0 ? failed : waiting).push(String(h[1])); return; }
    if (!summary) { waiting.push(String(h[1])); return; }   // 重點還沒產生，下一輪再排
    const o = have[id];
    if (!o) {
      add.push([now, h[0], h[1], id, h[2], summary, first && Number(h[5]) <= IF_BASELINE_MS_ ? IF_BASELINE_ : IF_UNREAD_, '']);
    } else if (o.summary !== summary) {   // 檔案改過、重點不同：回到未讀
      sh.getRange(o.row, 5, 1, 3).setNumberFormat('@').setValues([[ifText_(h[2]), summary, IF_UNREAD_]]);
    }
  });
  if (add.length) {
    const at = Math.max(sh.getLastRow() + 1, IF_FIRST_ROW_);
    if (sh.getMaxRows() < at + add.length) sh.insertRowsAfter(sh.getMaxRows(), at + add.length - sh.getMaxRows());
    sh.getRange(at, 1, add.length, IF_COLS_).setNumberFormat('@').setValues(add.map(r => r.map(ifText_)));
  }
  const total = Math.max(0, sh.getLastRow() - IF_FIRST_ROW_ + 1);
  const unread = [];
  if (total) sh.getRange(IF_FIRST_ROW_, 7, total, 1).getValues().forEach((r, i) => { if (String(r[0]).indexOf(IF_UNREAD_) === 0) unread.push(IF_FIRST_ROW_ + i); });
  const list = a => a.length ? a.length + ' 份（' + a.slice(0, 5).join('、') + (a.length > 5 ? '…' : '') + '）' : '0 份';
  sh.getRange(1, 5, 1, 2).setValues([[IF_VER_, '更新於 ' + now]]);
  sh.getRange(2, 1, 5, 2).setValues([
    ['影片總結', ifDaily_(SM_SHEET_, 'B2', 'B3')],
    ['視訊筆記', ifDaily_(SM_SHEET_, 'B4', 'B5')],
    ['劇本優化日報', ifDaily_(SR_SHEET_, 'B3', 'B5')],
    ['PDF總整理', '共 ' + total + ' 份已排入；等待整理 ' + list(waiting) + '；抽取失敗 ' + list(failed)],
    ['未讀', unread.length ? unread.length + ' 份，在第 ' + unread[0] + ' 到 ' + unread[unread.length - 1] + ' 列' : '0 份'],
  ]);
  return '新增 ' + add.length + ' 份，未讀 ' + unread.length + ' 份';
}

function ifText_(v) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm') : String(v === null || v === undefined ? '' : v);
}

// 手動執行用（編輯器下拉選單）
function syncIterationFeed() { return ifSync_(); }
