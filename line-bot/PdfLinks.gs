// 知識手冊「原連結」抽取（2027-01-01 協調者交辦：不用逐份下載，從全文文字檔一次抽出網址）
// 來源：試算表「PDF總整理」的 A 分類、B 檔名、E 檔案ID；全文在「PDF全文文字檔」的 <檔案ID>.txt。
// 只讀全文、只寫新分頁「PDF原連結」，不動「PDF總整理」原本的欄位，也不動 PDF。
// 不另外裝觸發器：由既有的 pdlTick 每次順便跑一段（pdlLinksStep_），錯誤包 try/catch，不影響影片上傳。
// 進度存在「PDF原連結」的 H1（已處理到的列號）。新增的列（每日整理的新 PDF）會在下一輪自動接上。
// 網址規則：照全文「原連結」那行抄，不猜；全文有多個內容網址且分不出來的標「待確認」；
//           只寫「打開原連結」沒有網址的標「需查PDF註解」；沒有全文的標「無全文」。

const PDL_LINKS_SHEET_ = 'PDF原連結';
const PDL_LINKS_BUDGET_MS_ = 90 * 1000;      // 每次 pdlTick 最多花這麼久，避免拖慢影片流程
const PDL_LINKS_CATS_ = ['14-1', '14-2', '14-3'];   // 影片、圖文、待確認；日報與其他類不抽
// 內容網址的來源（小紅書、抖音、YouTube、IG、Threads、FB、TikTok 等）；Drive、GitHub 等不算
const PDL_LINKS_CONTENT_RE_ = /https?:\/\/(?:[a-z0-9-]+\.)*(?:rednote\.com|xiaohongshu\.com|xhslink\.com|douyin\.com|iesdouyin\.com|v\.douyin\.com|youtube\.com|youtu\.be|instagram\.com|threads\.com|threads\.net|facebook\.com|fb\.watch|tiktok\.com|bilibili\.com)\/[^\s）)「」，,<>"']+/g;

function pdlLinksSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(PDL_LINKS_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(PDL_LINKS_SHEET_);
    sh.getRange(1, 1).setValue('原連結抽取（由全文文字檔抽出，照原文、不猜）');
    sh.getRange(2, 1, 1, 7).setValues([['列號', '分類', '檔名', '檔案ID', '原連結', '狀態', '備註']]);
    sh.getRange(1, 8).setValue(0);   // H1：已處理到的「PDF總整理」列號
  }
  return sh;
}

// 全文的原連結：去掉所有空白（網址常被換行切開），找「原連結」之後第一個網址
function pdlLinksFind_(text) {
  const s = String(text || '').replace(/\s+/g, '');
  const m = s.match(/原連結[^\n]{0,30}?(https?:\/\/[^\s）)「」，,<>"']+)/);
  return m ? m[1] : '';
}

// 全文裡所有不同的內容網址（判斷是否分不出來）
function pdlLinksAll_(text) {
  const s = String(text || '').replace(/\s+/g, '');
  const found = s.match(PDL_LINKS_CONTENT_RE_) || [];
  return Array.from(new Set(found));
}

// 分段處理：從 H1 的下一列開始，花不到 PDL_LINKS_BUDGET_MS_，處理完就停
// 回傳 { ok, doneRow, lastRow, wrote }；任何錯誤只記 log，不丟出去
function pdlLinksStep_() {
  try {
    const t0 = Date.now();
    const src = pdlSheet_();
    const out = pdlLinksSheet_();
    const last = src.getLastRow();
    let done = Number(out.getRange(1, 8).getValue()) || 0;
    if (done >= last) return { ok: true, doneRow: done, lastRow: last, wrote: 0 };   // 已全部處理，不呼叫 Drive
    const textMap = pdlTextMap_(pdlTextFolderId_());
    const rows = src.getRange(3, 1, last - 2, 5).getValues();
    const result = [];
    let row = done + 1;
    while (row <= last && Date.now() - t0 < PDL_LINKS_BUDGET_MS_) {
      const r = rows[row - 3];
      const cat = String(r[0] || '');
      const fileId = String(r[4] || '');
      if (PDL_LINKS_CATS_.some(c => cat.indexOf(c) === 0) && fileId) {
        let link = '', status = '', note = '';
        const tid = textMap[fileId + '.txt'];
        if (!tid) {
          status = '無全文';
        } else {
          const resp = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + tid + '?alt=media',
            { headers: pdlAuthHeader_(), muteHttpExceptions: true });
          const text = resp.getResponseCode() === 200 ? resp.getContentText('UTF-8') : '';
          link = pdlLinksFind_(text);
          const all = pdlLinksAll_(text);
          if (!text) status = '全文讀取失敗';
          else if (link) {
            status = '已抽出';   // 「原連結」那行的網址即為準；其他網址只記備註
            if (all.length > 1) note = '全文另有網址：' + all.filter(u => u !== link).join(' ');
          } else if (all.length === 1) { link = all[0]; status = '待確認'; note = '全文沒有「原連結」標籤，只找到這個網址'; }
          else if (all.length > 1) { status = '待確認'; note = '全文有 ' + all.length + ' 個內容網址，分不出哪個是原連結：' + all.join(' '); }
          else if (/打開原連結/.test(text)) status = '需查PDF註解';
          else status = '全文無網址';
        }
        result.push([row, cat, String(r[1] || ''), fileId, link, status, note]);
      }
      done = row;
      row++;
    }
    if (result.length) out.getRange(out.getLastRow() + 1, 1, result.length, 7).setValues(result);
    out.getRange(1, 8).setValue(done);
    setProp_('PDL_LINKS_FAIL', '0');   // 成功一次就清掉連續失敗次數
    console.log('原連結抽取：處理到列 ' + done + '／' + last + '，寫入 ' + result.length + ' 筆');
    return { ok: true, doneRow: done, lastRow: last, wrote: result.length };
  } catch (e) {
    console.error('原連結抽取失敗（不影響其他流程）：' + e);
    // 2027-01-02：連續失敗次數記在屬性，錯誤寫進 I1；連續 3 次就不再要求 pdlTick 留著觸發器（避免每 5 分鐘空轉）
    try { const f = Number(prop_('PDL_LINKS_FAIL') || 0) + 1; setProp_('PDL_LINKS_FAIL', String(f)); pdlLinksSheet_().getRange(1, 9).setValue(new Date().toISOString() + ' #' + f + ' ' + String(e).slice(0, 200)); } catch (e2) { console.error('原連結失敗紀錄也失敗：' + e2); }
    return { ok: false, error: String(e) };
  }
}

// 還有沒處理完的列？（給 pdlTick 判斷要不要保留 5 分鐘觸發器）
function pdlLinksPending_() {
  try {
    if (Number(prop_('PDL_LINKS_FAIL') || 0) >= 3) return false;   // 連續失敗 3 次就停，等根治後再說
    const sh = pdlLinksSheet_();
    return (Number(sh.getRange(1, 8).getValue()) || 0) < pdlSheet_().getLastRow();
  } catch (e) { return false; }
}
