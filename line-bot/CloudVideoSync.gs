/* ============ 雲端影片紀錄（2026-12-22 彥彬指示「劇本如果有提早、已上傳的雲端影片檔也要納入 N+5」）============
   每 15 分鐘（跟著 ytUploadNow）把「全平台自動上傳」各系列資料夾裡的影片檔列進試算表「雲端影片紀錄」：
   位置「待上傳」＝還在分類資料夾裡、「已上傳」＝已上傳到 YouTube（私人、排程公開）。
   每日劇本迭代讀這一分頁，取系列裡最大的集數當作 n 的一部分。 */
const CV_SHEET_ = '雲端影片紀錄';
function cloudVideoSync_() {
  const ss = ss_();
  const sh = ss.getSheetByName(CV_SHEET_) || ss.insertSheet(CV_SHEET_);
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  const rows = [];
  const take = (dir, cat, where) => {
    const it = dir.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (!/^video\//.test(f.getMimeType())) continue;
      rows.push([cat, cat === YN_CAT_ ? '第' + (ynPartOf_(f.getName()) || '?') + '部' : ytEpKey_(f.getName()), f.getName(), where, now]);
    }
  };
  const sit = ytFolder_().getFolders();
  while (sit.hasNext()) {
    const sub = sit.next(), cat = ytCatOf_(sub.getName());
    if (!cat) continue;
    take(sub, cat, '待上傳');
    const dit = sub.getFoldersByName(YT_UP_DONE_NAME_);
    while (dit.hasNext()) take(dit.next(), cat, '已上傳');
  }
  rows.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
  sh.clear();
  sh.getRange(1, 1, 1, 5).setValues([['系列', '集數', '檔名', '位置', '同步時間']]);
  if (rows.length) sh.getRange(2, 1, rows.length, 5).setValues(rows);
}
