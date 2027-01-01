// 知識手冊「原連結」抽取（2027-01-01 協調者交辦：不用逐份下載，從全文文字檔一次抽出網址）
// 來源：試算表「PDF總整理」的 A 分類、B 檔名、E 檔案ID；全文在「PDF全文文字檔」的 <檔案ID>.txt。
// 只讀全文、只寫新分頁「PDF原連結」，不動「PDF總整理」原本的欄位，也不動 PDF。
// 分段執行：每次最多跑 PDL_LINKS_BUDGET_MS_，記住做到哪一列（存在「PDF原連結」的 H1），做完自己移除觸發器。
// 網址規則：照全文原樣抄，不猜；全文只寫「打開原連結」沒有網址的標成「需查PDF註解」；沒有全文的標「無全文」。

const PDL_LINKS_SHEET_ = 'PDF原連結';
const PDL_LINKS_BUDGET_MS_ = 4.5 * 60 * 1000;
const PDL_LINKS_TICK_ = 'pdlLinksBatch';
const PDL_LINKS_CATS_ = ['14-1', '14-2', '14-3'];   // 影片、圖文、待確認；日報與其他類不抽

function pdlLinksSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(PDL_LINKS_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(PDL_LINKS_SHEET_);
    sh.getRange(1, 1).setValue('原連結抽取（由全文文字檔抽出，照原文、不猜）');
    sh.getRange(2, 1, 1, 6).setValues([['列號', '分類', '檔名', '檔案ID', '原連結', '狀態']]);
    sh.getRange(1, 8).setValue(0);   // H1：已處理到的「PDF總整理」列號
  }
  return sh;
}

// 從全文找第一個原連結：先去掉所有空白（全文裡網址常被換行切開），再找 rednote 或 xhslink
function pdlLinksFind_(text) {
  const s = String(text || '').replace(/\s+/g, '');
  const m = s.match(/https?:\/\/(?:www\.)?(?:rednote\.com\/(?:discovery\/item|search_result)\/[0-9a-f]{24}|xhslink\.com\/o\/[A-Za-z0-9]+)/);
  return m ? m[0] : '';
}

// 一次最多跑 PDL_LINKS_BUDGET_MS_；做到最後一列就移除觸發器
function pdlLinksBatch() {
  const t0 = Date.now();
  const src = pdlSheet_();
  const out = pdlLinksSheet_();
  const last = src.getLastRow();
  const textMap = pdlTextMap_(pdlTextFolderId_());
  let done = Number(out.getRange(1, 8).getValue()) || 0;   // 已處理到的列號（含）
  const rows = last >= 3 ? src.getRange(3, 1, last - 2, 5).getValues() : [];
  const result = [];
  let row = done + 1;
  while (row <= last && Date.now() - t0 < PDL_LINKS_BUDGET_MS_) {
    const r = rows[row - 3];
    const cat = String(r[0] || '');
    const fileId = String(r[4] || '');
    if (PDL_LINKS_CATS_.some(c => cat.indexOf(c) === 0) && fileId) {
      let link = '', status = '';
      const tid = textMap[fileId + '.txt'];
      if (!tid) {
        status = '無全文';
      } else {
        const resp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + tid + '?alt=media',
          { headers: pdlAuthHeader_(), muteHttpExceptions: true });
        const text = resp.getResponseCode() === 200 ? resp.getContentText('UTF-8') : '';
        link = pdlLinksFind_(text);
        if (!text) status = '全文讀取失敗';
        else if (link) status = '已抽出';
        else if (/打開原連結/.test(text)) status = '需查PDF註解';
        else status = '全文無網址';
      }
      result.push([row, cat, String(r[1] || ''), fileId, link, status]);
    }
    done = row;
    row++;
  }
  if (result.length) {
    const start = out.getLastRow() + 1;
    out.getRange(start, 1, result.length, 6).setValues(result);
  }
  out.getRange(1, 8).setValue(done);
  const finished = done >= last;
  pdlLinksSetTrigger_(finished);
  console.log('原連結抽取：處理到列 ' + done + '／' + last + '，寫入 ' + result.length + ' 筆' + (finished ? '，完成' : ''));
  return { doneRow: done, lastRow: last, wrote: result.length, finished: finished };
}

// 未完成就裝 5 分鐘後再跑的觸發器；完成就移除
function pdlLinksSetTrigger_(finished) {
  const ts = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === PDL_LINKS_TICK_);
  if (finished) { ts.forEach(t => ScriptApp.deleteTrigger(t)); return; }
  if (ts.length === 0) ScriptApp.newTrigger(PDL_LINKS_TICK_).timeBased().after(5 * 60 * 1000).create();
}

// 手動啟動：從頭（或從 H1 記的列號）開始，之後自動分段
function pdlLinksStart() {
  return pdlLinksBatch();
}
