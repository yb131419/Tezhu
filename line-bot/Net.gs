/**
 * 對外連線共用工具（2026-12-22 全面檢查）
 * UrlFetchApp 遇到網路斷線、DNS 失敗、逾時會直接丟例外（muteHttpExceptions 擋不住），
 * 而且例外訊息會帶完整網址（裡面可能有權杖）。這裡統一處理：暫時性錯誤重試一次、錯誤訊息遮掉金鑰。
 */
// 把訊息裡的權杖、金鑰遮掉，才能寫進紀錄或傳到聊天
function netSafe_(m) {
  return String(m || '')
    .replace(/(access_token|client_secret|fb_exchange_token|key|token)=[^&\s"']+/gi, '$1=…')
    .replace(/\/bot\d+:[\w-]+/g, '/bot…')
    .replace(/\bBearer\s+[\w.~+\/=-]+/gi, 'Bearer …')
    .replace(/\b(sk|ghp|gho|github_pat)[-_][\w-]{16,}/g, '$1…')
    .replace(/\b(EAA|IGAA|THAA)[A-Za-z0-9]{20,}/g, '$1…');
}

// 暫時性錯誤（網路例外、429、5xx）短暫等待後再試；其他結果原樣回傳。
// cfg：tries 總次數（預設 2）、wait 每次等待毫秒（預設 1500）、maxMs 前一次已花這麼久就不再重試（預設 25 秒，避免整體逾時）
// 只用在重送也不會產生重複結果的請求（查詢、AI 產生文字）；發文、上傳影片不要用
function netFetch_(url, opt, cfg) {
  const c = Object.assign({ tries: 2, wait: 1500, maxMs: 25000 }, cfg || {});
  for (let i = 1; ; i++) {
    const t0 = Date.now();
    let res = null, err = null;
    try { res = UrlFetchApp.fetch(url, opt || {}); } catch (e) { err = String(e && e.message || e); }
    if (i < c.tries && Date.now() - t0 < c.maxMs && netTemporary_(res, err)) {
      console.log('連線暫時失敗，再試一次：' + (err ? netSafe_(err).slice(0, 160) : 'HTTP ' + res.getResponseCode()));
      Utilities.sleep(c.wait * i);
      continue;
    }
    if (err) throw new Error(netSafe_(err));
    return res;
  }
}

function netTemporary_(res, err) {
  if (err) return !/code 4(?!29)\d\d|too many times|Bandwidth quota|Invalid argument|permission|權限|Exceeded maximum/i.test(err);
  const code = res.getResponseCode();
  if (code >= 500) return true;
  return code === 429 && !/insufficient_quota|billing/i.test(res.getContentText().slice(0, 2000));   // 額度用完重試也沒用
}

// 讀 JSON：伺服器回傳錯誤網頁（不是 JSON）時回傳空物件，讓呼叫端照狀態碼回報，不會變成看不懂的「Unexpected token」
function netJson_(res) {
  try { return JSON.parse(res.getContentText() || '{}') || {}; } catch (e) { return {}; }
}

// 把多列接在分頁最後面；列數不夠時先補列（分頁列數用完時 getRange 會超出範圍，整批寫不進去）
function sheetAppend_(sh, rows) {
  if (!rows || !rows.length) return;
  const last = sh.getLastRow(), need = last + rows.length - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need + 200);
  sh.getRange(last + 1, 1, rows.length, rows[0].length).setValues(rows);
}
