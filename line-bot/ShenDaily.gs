/* ============ 每日合併推送：神對話每日迭代 + 頻道數據，做成 A4 直式圖卡傳到小乖對話（LINE 與 Telegram） ============
   9:15：頻道數據更新（chanDailyJob 寫進試算表，並把數字與文字暫存在 CHAN_DAILY_MSG，不直接傳）。
   排程 9:15：把當天的神對話摘要寫進試算表「神對話每日摘要」分頁（A 日期、B 摘要、C 劇本網址（推送時一律改用 SHEN_SCRIPT_URL，不讀 C 欄），D 推送時間，E 推送錯誤）。
   9:30 左右：shenDailyPush 把頻道數據與還沒傳的摘要排成 A4 直式圖卡（900 × 1273，Google 簡報轉 PNG，跟試算報表同一套做法），傳到 LINE 與 Telegram；
   內容多時自動拆成第 1／2／3 頁，不截斷。圖卡畫不出來時改傳純文字，不會漏掉內容。
   只有確實送出（沒有例外）才寫入 D 欄推送時間，並清掉頻道數據暫存；送不出去時寫入 E 欄原因、保留頻道數據，手動再執行就會重試。 */
const SHEN_DAILY_SHEET = '神對話每日摘要';
const SHEN_CARD_FOLDER = '每日回報圖卡';
// 配色沿用小乖的象牙白香檳金（和試算報表、對話頁一致）
const SC_ = { BG: '#F4EFE6', CARD: '#FBF8F2', BOX: '#FFFDF8', GOLD: '#C9A56A', GOLD_D: '#8E6D3A', FRAME: '#E3D3B0',
  INK: '#2A2118', SOFT: '#7A6A55', MUTE: '#9A8A70', RULE: '#E6DCC8', BRAND: '#A8834A' };

// 只需要執行一次（在編輯器選「shenDailyOn」按執行）：建立分頁與標題列，並設定每天 9:30 的時間觸發器
function shenDailyOn() {
  const ss = ss_();
  let sh = ss.getSheetByName(SHEN_DAILY_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEN_DAILY_SHEET);
    sh.appendRow(['日期', '摘要', '劇本網址', '推送時間', '推送錯誤']);
    sh.setFrozenRows(1);
  }
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'shenDailyPush').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('shenDailyPush').timeBased().everyDays(1).atHour(9).nearMinute(30).inTimezone('Asia/Taipei').create();
  return '神對話每日摘要：已設定，每天 9:30 左右與頻道數據合併，做成 A4 圖卡傳出。';
}

// 頻道數據裡要放進圖卡的數字（chanDailyJob 會一起存進 CHAN_DAILY_MSG 的 st 欄位）
// 平均看了％超過 100 時照原樣顯示（pctWarn 只作記錄，圖卡不標註）
function chanStats_(d) {
  const v = d.videos || [];
  const pv = v.filter(x => x.avgPct != null);
  const pctNum = pv.length ? Math.round(pv.reduce((s, x) => s + x.avgPct, 0) / pv.length) : null;
  return {
    subs: chanNum_(d.subs),
    views: d.views == null ? '—' : chanNum_(d.views),   // 2026-12-20：頻道總觀看（每天實際數字，來自 YouTube 頻道統計）
    avg: v.length ? chanNum_(Math.round(v.reduce((s, x) => s + x.views, 0) / v.length)) : '—',
    pct: pctNum == null ? '—' : pctNum + '%',
    pctWarn: pctNum != null && pctNum > 100,
  };
}

// 去掉條列符號與編號；不截斷內容
function scClip_(s) {
  return String(s).replace(/^[\s・•\-*]+/, '').replace(/^\d+[.、)]\s*/, '').trim();
}

// 把長訊息依段落（空行）切成數段，每段不超過 max 字；單一段超過時依字元切（不切斷表情符號）
function shenChunks_(text, max) {
  const out = [];
  let cur = '';
  String(text).split('\n\n').forEach(p => {
    const add = cur ? '\n\n' + p : p;
    if (cur.length + add.length <= max) { cur += add; return; }
    if (cur) out.push(cur);
    cur = '';
    if (p.length <= max) { cur = p; return; }
    let buf = '';
    Array.from(p).forEach(ch => {
      if ((buf + ch).length > max) { out.push(buf); buf = ''; }
      buf += ch;
    });
    cur = buf;
  });
  if (cur) out.push(cur);
  return out;
}


// 2026-12-06 使用者指示「每日回報也要把真誠同行納入進去」：摘要沒寫【真誠同行】時，從雲端硬碟待上傳資料夾
// 與「頻道數據紀錄」整理上架狀態和影片數據。讀不到的部分略過，不影響神對話回報。
function zhenchenStatus_() {
  const out = [];
  try {
    const root = ytFolder_();
    const it = root.getFoldersByName('真誠同行');
    if (it.hasNext()) {
      const names = [];
      const fit = it.next().getFiles();
      while (fit.hasNext()) { const f = fit.next(); if (/\.(mp4|mov)$/i.test(f.getName())) names.push(ytEpKey_(f.getName()) || f.getName()); }
      names.sort();
      out.push(names.length ? '待上傳 ' + names.length + ' 支：' + names.join('、') : '雲端硬碟沒有待上傳的影片');
    }
  } catch (e) { console.error('讀取真誠同行待上傳資料夾失敗：' + e); }
  try {
    const sh = ss_().getSheetByName(CHAN_LOG_SHEET);
    if (sh && sh.getLastRow() >= 2) {
      const n = Math.min(sh.getLastRow() - 1, 300);
      const rows = sh.getRange(sh.getLastRow() - n + 1, 1, n, 9).getValues();
      const last = String(rows[rows.length - 1][0]).slice(0, 10);
      const zc = rows.filter(r => String(r[0]).slice(0, 10) === last && /真誠同行/.test(String(r[2])));
      // 2026-12-11 使用者指示「每日回報改成簡易重點式」：已上架集數併成一行
      const eps = zc.map(r => {
        const ep = (String(r[2]).match(/EP\d+/) || [''])[0];
        return ep + ' ' + r[4] + ' 次' + (r[8] !== '' && r[8] !== null ? ' ' + Math.round(Number(r[8])) + '%' : '');
      }).sort();
      out.push(eps.length ? '已上架：' + eps.join('｜') : '還沒有已上架的影片');
    }
  } catch (e) { console.error('讀取真誠同行數據失敗：' + e); }
  return out;
}

// 2026-12-10 使用者指示「把這個（Threads 海巡資料庫）也納入我每日的回報進度」：讀「彥彬｜生活筆記 Threads 海巡資料庫」的
// 「每日回報」分頁最後一列（A 回報日期、B 時間、C 涵蓋場次、D 搜尋次數、E 候選、F 草稿、G 已發布、H 限流、I 摘要、J 待確認、O 串文數據），
// 整理成「Threads 海巡／發文」分類（使用者說明這是每日 Threads 海巡與發文的管理紀錄）。試算表用檔名在雲端硬碟找（ID 不寫進公開倉庫），找到後把 ID 暫存在指令碼屬性 THREADS_PATROL_ID。
// 海巡的每日回報約 9:30 才寫入，9:30 推送時若今天的還沒寫好，就先顯示最近一次，約 10:15 再補送今天的。
const THREADS_PATROL_NAME = '彥彬｜生活筆記 Threads 海巡資料庫';
const THREADS_PATROL_SHEET = '每日回報';
function threadsPatrolSs_() {
  const id = prop_('THREADS_PATROL_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { console.error('Threads 海巡試算表 ID 打不開，改用檔名找：' + e); } }
  const it = DriveApp.getFilesByName(THREADS_PATROL_NAME);
  if (!it.hasNext()) return null;
  const f = it.next();
  setProp_('THREADS_PATROL_ID', f.getId());
  return SpreadsheetApp.openById(f.getId());
}
function threadsPatrolStatus_() {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  try {
    const ss = threadsPatrolSs_();
    if (!ss) return { date: '', items: ['雲端硬碟找不到「' + THREADS_PATROL_NAME + '」試算表。'] };
    const sh = ss.getSheetByName(THREADS_PATROL_SHEET);
    if (!sh || sh.getLastRow() < 4) return { date: '', items: ['Threads 海巡的「每日回報」還沒有資料。'] };
    const r = sh.getRange(sh.getLastRow(), 1, 1, 15).getDisplayValues()[0];
    const date = String(r[0]).slice(0, 10);
    const out = [];
    // 2026-12-11 使用者指示「海巡回報簡化給我」：只留幾行重點（則數、限流、互動、待處理），不放場次與逐則長描述
    const unapproved = (String(r[8] || '').match(/未批准\s*(\d+)\s*篇/) || [])[1];
    out.push((date !== today ? '（' + date.slice(5).replace('-', '/') + '）' : '') + '搜尋 ' + (r[3] || 0) + '｜候選 ' + (r[4] || 0) + '｜草稿 ' + (r[5] || 0) + '｜已發布 ' + (r[6] || 0) + (unapproved ? '｜未批准 ' + unapproved : ''));
    // 互動：加總「我的回覆」「原創串文」「自己的串文」的數字；Threads 沒回傳的（未提供）不計
    const lines = String(r[14] || '').split('\n').filter(l => /我的回覆|原創串文|自己的串文/.test(l) && /\d/.test(l.replace(/^D\d+/, '')));
    let inter = '';
    if (lines.length) {
      const sum = (re) => { let n = 0, c = 0; lines.forEach(l => { const m = l.match(re); if (m) { n += Number(m[1]); c++; } }); return c ? n : null; };
      const v = sum(/瀏覽\s*(\d+)/), h = sum(/愛心\s*(\d+)/), c = sum(/回覆\s*(\d+)\s*$/);
      const f = (x) => x === null ? '—' : x;
      inter = '｜瀏覽 ' + f(v) + '・愛心 ' + f(h) + '・回覆 ' + f(c);
    }
    const todo = String(r[9] || '').trim();
    out.push('限流：' + (r[7] || '未記錄') + inter + (todo && !/^無$/.test(todo) ? '｜待處理 ' + todo.replace(/\s+/g, ' ').slice(0, 30) : ''));
    const cnt = re => Number((String(r[6] || '').match(re) || [])[1] || 0);
    return { date: date, items: out, patrol: cnt(/海巡\s*(\d+)/), own: cnt(/自己的串文\s*(\d+)/),
      limited: /^是/.test(String(r[7] || '').trim()), todo: (todo.match(/D\d+/g) || []).length };
  } catch (e) {
    console.error('讀取 Threads 海巡回報失敗：' + e);
    return { date: '', items: ['讀不到 Threads 海巡回報：' + String(e && e.message || e).slice(0, 80)] };
  }
}
// 9:30 推送時今天的海巡回報還沒寫好，約 10:15 補送今天的（只送一次）
function threadsPatrolLate_body() {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  if (prop_('THREADS_PATROL_SENT') === today) return 'already_sent';
  const st = threadsPatrolStatus_();
  if (st.date !== today) { console.log('今天的 Threads 海巡回報還沒寫入，不補送。'); return 'not_ready'; }
  const text = '🧵 Threads 海巡／發文（補充今天的回報）\n' + st.items.map(x => '・' + x).join('\n');
  const owner = prop_('OWNER_USER_ID'), tgOwner = prop_('TG_OWNER_CHAT_ID');
  if (owner) { try { shenLinePush_(owner, withQuick_([{ type: 'text', text: text }])); } catch (e) { console.error('LINE 補送海巡失敗：' + e); } }
  if (tgOwner && prop_('TELEGRAM_BOT_TOKEN')) { try { shenTgSend_(tgOwner, { text: text }); } catch (e) { console.error('Telegram 補送海巡失敗：' + e); } }
  setProp_('THREADS_PATROL_SENT', today);
  return 'ok';
}
function threadsPatrolEnsureTrigger_() {
  try {
    if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'threadsPatrolLate')) return;
    ScriptApp.newTrigger('threadsPatrolLate').timeBased().everyDays(1).atHour(10).nearMinute(15).inTimezone('Asia/Taipei').create();
  } catch (e) { console.error('建立 Threads 海巡補送排程失敗：' + e); }
}

// 2026-12-04 使用者指示「GAS 有更動也要納入每日回報、分類給我」：摘要改成分類格式
// 【劇本】…【數據】…【GAS 更新】…【建議】①…②…【不確定】…；沒有【】的舊格式照舊用 shenCardItems_ 解析。
function shenSummarySections_(body) {
  const s = String(body || '').replace(/\r/g, '');
  if (!/【[^】]+】/.test(s)) return null;
  const out = [];
  s.split(/(?=【[^】]+】)/).forEach(seg => {
    const m = seg.match(/^【([^】]+)】([\s\S]*)$/);
    if (!m) return;
    const label = m[1].trim(), text = m[2].replace(/\n+/g, ' ').trim();
    if (!text || /^不確定/.test(label)) return;   // 「不確定」不上圖卡（文字訊息仍保留）
    out.push({ label: label, text: text, raw: m[2].trim() });
  });
  return out;
}
// 最近 24 小時 GitHub 上 line-bot/ 的更動（含自動部署、修錯、新功能；不含自動產生的版本短碼提交）。連不上就回傳 null。
function gasRecentChanges_(skipNums) {
  try {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const r = UrlFetchApp.fetch('https://api.github.com/repos/' + GAS_REPO_ + '/commits?path=line-bot&per_page=30&since=' + encodeURIComponent(since),
      { muteHttpExceptions: true, headers: { Accept: 'application/vnd.github+json' } });
    if (r.getResponseCode() !== 200) return null;
    const seen = {};
    return JSON.parse(r.getContentText())
      .map(c => String(c.commit && c.commit.message || '').split('\n')[0].trim())
      .filter(m => m && !/^GS 檔版本短碼自動更新/.test(m) && !seen[m] && (seen[m] = true))
      .filter(m => { const k = m.match(/\(#(\d+)\)\s*$/); return !(skipNums && k && skipNums[k[1]]); })
      .reverse();
  } catch (e) { console.error('GAS 更動查詢失敗：' + e); return null; }
}

// 系統升級（2026-12-17 使用者指示「升級納入每日回報」）：每 2 小時自動優化小乖程式的 PR 都掛「系統升級」標籤，
// 這裡列出最近 24 小時合併的那幾個，和「GAS 更新」分開顯示（GAS 更新會排除這些 PR，避免重複）。
// 回傳 { items: [標題], nums: { PR 編號: true } }；連不上 GitHub 回傳 null。
const SYS_UPGRADE_LABEL_ = '系統升級';
function sysUpgradeChanges_() {
  try {
    const sinceMs = Date.now() - 24 * 3600 * 1000;
    const r = UrlFetchApp.fetch('https://api.github.com/repos/' + GAS_REPO_ + '/issues?state=closed&per_page=50&labels='
      + encodeURIComponent(SYS_UPGRADE_LABEL_) + '&since=' + encodeURIComponent(new Date(sinceMs).toISOString()),
      { muteHttpExceptions: true, headers: { Accept: 'application/vnd.github+json' } });
    if (r.getResponseCode() !== 200) return null;
    const nums = {};
    const items = JSON.parse(r.getContentText())
      .filter(i => i.pull_request && i.pull_request.merged_at && new Date(i.pull_request.merged_at).getTime() >= sinceMs)
      .sort((a, b) => new Date(a.pull_request.merged_at) - new Date(b.pull_request.merged_at))
      .map(i => { nums[i.number] = true; return String(i.title || '').replace(/^系統升級[｜:：\s]*/, '').trim(); })
      .filter(Boolean);
    return { items: items, nums: nums };
  } catch (e) { console.error('系統升級查詢失敗：' + e); return null; }
}

// 圖卡共用的版面外框：{ W, H, build(slideId) }，交給 layoutPng_ 畫成 PNG。
function shenCardPage_(W, H, draw) {
  const build = pg => {
    const req = [];
    let k = 0;
    const place = (x, y, w, h) => ({ pageObjectId: pg,
      size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
      transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: y, unit: 'PT' } });
    const rect = (x, y, w, h, fill, outline) => {
      const id = 'sc_r_' + (k++);
      req.push({ createShape: { objectId: id, shapeType: 'RECTANGLE', elementProperties: place(x, y, w, h) } });
      req.push({ updateShapeProperties: { objectId: id, fields: 'shapeBackgroundFill,outline', shapeProperties: {
        shapeBackgroundFill: fill ? { solidFill: { color: { rgbColor: rgb_(fill) } } } : { propertyState: 'NOT_RENDERED' },
        outline: outline ? { outlineFill: { solidFill: { color: { rgbColor: rgb_(outline) } } }, weight: { magnitude: 1, unit: 'PT' } }
          : { propertyState: 'NOT_RENDERED' } } } });
    };
    const text = (x, y, w, h, txt, o) => {
      const id = 'sc_t_' + (k++);
      req.push({ createShape: { objectId: id, shapeType: 'TEXT_BOX', elementProperties: place(x, y, w, h) } });
      req.push({ insertText: { objectId: id, text: String(txt), insertionIndex: 0 } });
      req.push({ updateTextStyle: { objectId: id, textRange: { type: 'ALL' }, fields: 'fontFamily,fontSize,bold,foregroundColor', style: {
        fontFamily: o.font, fontSize: { magnitude: o.size, unit: 'PT' }, bold: !!o.bold,
        foregroundColor: { opaqueColor: { rgbColor: rgb_(o.color) } } } } });
      req.push({ updateParagraphStyle: { objectId: id, textRange: { type: 'ALL' }, fields: 'alignment', style: { alignment: o.align || 'CENTER' } } });
      req.push({ updateShapeProperties: { objectId: id, fields: 'contentAlignment', shapeProperties: { contentAlignment: o.middle ? 'MIDDLE' : 'TOP' } } });
    };
    req.push({ updatePageProperties: { objectId: pg, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb_(SC_.CARD) } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
    // 平台標誌（2026-12-21 使用者確認全平台重點）：圖片網址由 GitHub raw 提供，Slides 會抓取
    const image = (x, y, w, h, url) => {
      const id = 'sc_i_' + (k++);
      req.push({ createImage: { objectId: id, url: url, elementProperties: place(x, y, w, h) } });
    };
    const diamond = (cx, cy, size, fill) => {
      const id = 'sc_d_' + (k++);
      req.push({ createShape: { objectId: id, shapeType: 'DIAMOND', elementProperties: place(cx - size / 2, cy - size / 2, size, size) } });
      req.push({ updateShapeProperties: { objectId: id, fields: 'shapeBackgroundFill,outline', shapeProperties: {
        shapeBackgroundFill: { solidFill: { color: { rgbColor: rgb_(fill) } } }, outline: { propertyState: 'NOT_RENDERED' } } } });
    };
    draw({ rect: rect, text: text, image: image, diamond: diamond });
    return req;
  };
  return { W: W, H: H, build: build };
}





// 平台標誌（2026-12-21 使用者確認）
const PLAT_ICON_URL_ = 'https://raw.githubusercontent.com/yb131419/Tezhu/main/assets/soc-icons/';
function platDay_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd');
  return String(v || '').slice(0, 10);
}

// ============ 每日回報內容（2026-12-24 使用者確認）：成功／失敗／數據／要你處理，一句一行 ============
// 只寫真的做了的事；沒做、查不到的整行拿掉。讀不到的來源寫進「失敗」，不會誤報成「今天沒有失敗」。
// 統計時間：昨天 9:30 到今天 9:30，每天接著算，不重複也不漏。
const RPT_EPS_ = 8;   // 各集觀看列最近幾集
const RPT_PLATS_ = [['IG', 'ig'], ['Threads', 'th'], ['FB', 'fb']];
function rptStamp_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  return String(v || '').trim().replace(/ (\d):/, ' 0$1:').slice(0, 16);
}
function rptWindow_(today) {
  const y = Utilities.formatDate(new Date(Date.parse(today + 'T12:00:00+08:00') - 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  return { from: y + ' 09:30', to: today + ' 09:30', day: y };
}
function rptEp_(name) { return (String(name || '').match(/EP\d+/i) || [''])[0].toUpperCase(); }
function rptShow_(name) { return String(name || '').replace(/\.[A-Za-z0-9]{2,4}$/, '').trim(); }
// 平台回傳的英文錯誤改成看得懂的一句話
function rptWhy_(t) {
  const s = String(t || '').replace(/^失敗[：:]\s*/, '').replace(/（會自動再試）/, '').trim();
  if (/金鑰|權杖|token|OAuth/i.test(s)) return '金鑰過期';
  if (/unknown|unexpected|retry your request/i.test(s)) return '平台暫時出錯';
  const a = Array.from(s.split(/[。\n]/)[0]);
  return a.length ? (a.length > 30 ? a.slice(0, 29).join('') + '…' : a.join('')) : '平台沒有說明原因';
}

// 社群發佈紀錄：同一支影片在同一平台只看最後結果（重試後成功就算成功）
function rptSocial_(win) {
  const out = { posts: [], fail: [], err: false };
  try {
    const sh = ss_().getSheetByName('社群發佈紀錄');
    if (!sh || sh.getLastRow() < 2) return out;
    const n = Math.min(400, sh.getLastRow() - 1), last = {};
    sh.getRange(sh.getLastRow() - n + 1, 1, n, 5).getValues().forEach(r => {
      const at = rptStamp_(r[0]), p = String(r[1]), t = String(r[4]);
      if (at < win.from || at >= win.to || !RPT_PLATS_.some(a => a[0] === p) || !/^(成功|失敗)/.test(t)) return;
      last[p + '|' + r[2]] = { p: p, name: rptShow_(r[2]), t: t };
    });
    Object.keys(last).map(k => last[k]).forEach(x => {
      if (x.t.indexOf('成功') === 0) out.posts.push(x);
      else out.fail.push({ p: x.p, name: x.name, text: x.p + ' 發文失敗（' + x.name + '），原因：' + rptWhy_(x.t) + (/會自動再試/.test(x.t) ? '，正在自動再試' : ''), key: rptWhy_(x.t) === '金鑰過期' });
    });
  } catch (e) { console.error('社群發佈紀錄讀取失敗：' + e); out.err = true; }
  return out;
}
// TikTok、小紅書由小莫發：只算有寫集數的回報（同一集看最後結果，判斷在 socMuseEps_）；YouTube 上傳失敗也記在這裡
function rptMuse_(win) {
  const out = { tk: { pub: [], sched: [], due: [], draft: [], fail: [] }, xhs: { pub: [], sched: [], due: [], draft: [], fail: [] }, yt: { fail: [] }, err: false };
  let log = [];
  try { log = JSON.parse(prop_(SOC_LOG_KEY_) || '[]'); } catch (e) { out.err = true; return out; }
  const from = Date.parse(win.from.replace(' ', 'T') + ':00+08:00'), to = Date.parse(win.to.replace(' ', 'T') + ':00+08:00');
  // 和「全平台發佈回報」用同一套判斷：小莫回報已公開才算成功；排定的列到公開為止，時間過了沒回報就是「等小莫回報」
  socMuseEps_(log.filter(x => x.t < to), to).forEach(x => {
    if (!x.ep || x.kind === 'wait') return;
    const open = x.kind === 'sched' ? x.at || x.t >= from : x.kind === 'due' ? x.at >= from : x.t >= from;
    if (open) out[x.p][x.kind].push({ p: x.p, ep: x.ep, name: rptShow_(x.name), info: x.info, at: x.at });
  });
  const bad = {};
  log.filter(x => x.p === 'yt' && x.s === 'fail' && x.t >= from && x.t < to).forEach(x => { bad[rptEp_(x.name) || x.name] = { p: 'yt', ep: rptEp_(x.name), name: rptShow_(x.name), info: x.info || '' }; });
  out.yt.fail = Object.keys(bad).map(k => bad[k]);
  return out;
}
// 頻道數據紀錄：最新一批和前一天那批比，算出訂閱、總觀看、各集增加多少
function rptChannel_() {
  const sh = ss_().getSheetByName('頻道數據紀錄');
  if (!sh || sh.getLastRow() < 2) return null;
  const n = Math.min(400, sh.getLastRow() - 1);
  const rows = sh.getRange(sh.getLastRow() - n + 1, 1, n, 11).getValues().map(r => ({ at: rptStamp_(r[0]), id: String(r[1]), title: String(r[2]), pub: rptStamp_(r[3]), views: Number(r[4]), subs: r[9], total: r[10] }));
  const at = rows[rows.length - 1].at, day = at.slice(0, 10), cur = rows.filter(r => r.at === at);
  const old = rows.filter(r => r.at.slice(0, 10) < day), prevAt = old.length ? old[old.length - 1].at : '';
  const prev = {}; old.filter(r => r.at === prevAt).forEach(r => { prev[r.id] = r; });
  const p0 = old.length ? old[old.length - 1] : null;
  const num = v => v === '' || v == null || isNaN(Number(v)) ? null : Number(v);
  const diff = (a, b) => a == null || b == null ? null : a - b;
  return { day: day, prevAt: prevAt || '9999', subs: num(cur[0].subs), total: num(cur[0].total), dSubs: p0 ? diff(num(cur[0].subs), num(p0.subs)) : null, dTotal: p0 ? diff(num(cur[0].total), num(p0.total)) : null,
    eps: cur.slice().sort((a, b) => a.pub < b.pub ? 1 : -1).map(r => ({ title: r.title, pub: r.pub, views: r.views, d: prev[r.id] ? r.views - prev[r.id].views : null })) };
}
// 「EP08｜外星人問我記不記仇 #真誠同行」→「真誠同行 EP08　外星人問我記不記仇」
function rptEpName_(title) {
  const t = String(title), zc = /真誠同行/.test(t), m = t.split('#')[0].replace(/^(與神對話|真誠同行)\s*/, '').split('｜');
  const a = Array.from((m[1] || '').trim());
  return (zc ? '真誠同行 ' : '') + m[0].trim() + (a.length ? '　' + (a.length > 12 ? a.slice(0, 11).join('') + '…' : a.join('')) : '');
}
// 劇本摘要裡真的有改的句子（每句只留第一段，沒改、不用改的不列）
function rptChanged_(text, pre) {
  return String(text || '').split(/[。；\n]/).map(x => x.replace(/^[\s・•\-\d.、]+/, '').split(/，(?![^「」]*」)/)[0].trim())   // 引號裡的逗號不切
    .filter(x => /改成|改了|改好|新增|補到|補好|換成|寫好|修好|更新/.test(x) && !/沒|未|不用|還/.test(x))
    .map(x => (pre && x.indexOf(pre) < 0 ? pre + ' ' : '') + x);
}
function rptShort_(t) {
  const s = String(t || '').replace(/\s*\(#\d+\)\s*$/, '').replace(/。$/, '').trim();
  return Array.from(s).length > 18 ? s.split(/[：；，、]/)[0] : s;   // 前面加「小乖更新：」後剛好一行
}
// 今天沒排到影片、雲端也沒有待上傳的系列（和傍晚的缺片提醒同一套判斷）
function rptGaps_(today) {
  const slots = ytScheduledSlots_(), stock = scStock_();
  const own = ytDayOwner_(today);   // 2026-12-29：今天輪到解心結的話，與神對話不算缺片
  return [['真誠同行', '真誠同行'], ['神對話', '與神對話']].filter(x => {
    const s = stock[x[0]];
    if (x[0] === '神對話' && own === '解心結' && ytJxWaiting_()) return false;   // 那天輪到解心結、雲端有影片，由解心結上
    return s && s.ep && !s.wait && !ytSlotTaken_(slots, YT_UP_CATS_[x[0]].hour, today, x[0]);
  }).map(x => x[1] + ' EP' + ('0' + (stock[x[0]].ep + 1)).slice(-Math.max(2, String(stock[x[0]].ep + 1).length)));
}

// 昨天上架的每一集：系列、集數、標題、上到哪些平台（同一集合成一筆，照 YouTube → 小紅書 排）
function rptPosts_(win, soc, muse, ch) {
  const zc = t => /真誠同行/.test(t) ? '真誠同行' : '與神對話';
  const eps = ch ? ch.eps : [], out = [];
  const put = (series, ep, raw, plat) => {
    // 小莫的回報只有集數：先對這次已知的集數，再對頻道上最新的同號集數
    if (ep && !series) series = (out.find(x => x.ep === ep) || {}).series || (v => v ? zc(v.title) : '')(eps.find(v => rptEp_(v.title) === ep));
    const key = ep ? series + ' ' + ep : raw;
    let it = out.find(x => x.key === key);
    if (!it) {
      const v = ep && eps.find(v => rptEp_(v.title) === ep && zc(v.title) === series), t = v ? (v.title.split('#')[0].split('｜')[1] || '').trim() : '';
      out.push(it = { key: key, ep: ep, series: series, name: key.trim() + (t ? '｜' + t : ''), plats: [] });
    }
    if (it.plats.indexOf(plat) < 0) it.plats.push(plat);
  };
  eps.filter(x => x.pub >= win.from && x.pub < win.to).forEach(x => put(rptEp_(x.title) ? zc(x.title) : '', rptEp_(x.title), rptShow_(x.title.split('#')[0]), 'YouTube'));
  RPT_PLATS_.forEach(p => soc.posts.filter(x => x.p === p[0]).forEach(x => put(rptEp_(x.name) ? zc(x.name) : '', rptEp_(x.name), x.name, x.p)));
  muse.tk.pub.forEach(x => put(/真誠/.test(x.name) ? '真誠同行' : '', x.ep, x.name, 'TikTok'));
  muse.xhs.pub.forEach(x => put(/真誠/.test(x.name) ? '真誠同行' : '', x.ep, x.name, '小紅書'));
  return out;
}

// 六平台固定都列（2026-12-24 使用者指示「維持六平台顯示」）：這次發了什麼、成功或失敗；沒發的也看得出來
const RPT_SIX_ = [['YouTube', 'yt'], ['IG', 'ig'], ['Threads', 'th'], ['FB', 'fb'], ['TikTok', 'tk'], ['小紅書', 'xhs']];
function rptPlats_(posts, soc, muse, ch, tp) {
  const label = x => x.ep ? (x.series === '真誠同行' ? '真誠同行 ' : '') + x.ep : Array.from(x.name).slice(0, 10).join('');
  return RPT_SIX_.map(p => {
    const mu = muse[p[1]], byMuse = p[1] === 'tk' || p[1] === 'xhs';
    const done = posts.filter(x => x.plats.indexOf(p[0]) >= 0).map(label);
    const bad = (mu ? mu.fail.map(f => f.ep || f.name) : []).concat(soc.fail.filter(f => f.p === p[0]).map(f => f.name.replace(/^與神對話\s*/, '')));
    const err = p[1] === 'yt' ? !ch : byMuse ? muse.err : soc.err;
    const out = (st, word, text) => ({ icon: PLAT_ICON_URL_ + p[1] + '.png', name: p[0], st: st, word: word, text: text });
    const more = p[1] === 'th' ? [tp.own ? '串文 ' + tp.own + ' 篇' : '', tp.patrol ? '回覆 ' + tp.patrol + ' 則' : ''].filter(Boolean) : [];
    if (bad.length) return out('fail', done.length ? '部分失敗' : '失敗', bad.join('、') + ' 沒發成功');
    if (err) return out('none', '讀不到', more.join('、'));
    if (done.length || more.length) return out('ok', '成功', done.concat(more).join('、'));
    if (byMuse && mu.due.length) return out('none', '等小莫回報', mu.due.map(f => f.ep).join('、'));
    if (byMuse && mu.sched.length) return out('none', '已排程', mu.sched.map(f => f.ep + (f.at ? ' ' + socMd_(f.at) + ' 公開' : '')).join('、'));
    if (byMuse && mu.draft.length) return out('none', '已存草稿', mu.draft.map(f => f.ep).join('、'));
    // 有新片卻沒有這個平台的結果：照實寫還沒有，不算成功也不算失敗
    return posts.length ? out('none', byMuse ? '等小莫回報' : '還沒有結果', '') : out('none', '沒有發文', '');
  });
}

function rptData_(o) {
  const win = rptWindow_(o.today), ok = [], fail = [], todo = [];
  const icon = p => PLAT_ICON_URL_ + p + '.png';
  const soc = rptSocial_(win), muse = rptMuse_(win), tp = o.tp || {};
  let ch = null;
  try { ch = rptChannel_(); } catch (e) { console.error('頻道數據紀錄讀取失敗：' + e); }

  // 成功：先列上架了哪一集，再列調整了什麼（上到哪些平台看最上面的六平台）
  const posts = rptPosts_(win, soc, muse, ch);
  posts.forEach(x => ok.push({ text: '上架 ' + x.name, strong: true }));
  [['TikTok ', 'tk'], ['小紅書', 'xhs']].forEach(x => {
    const m = muse[x[1]];
    m.fail.forEach(f => fail.push({ icon: icon(x[1]), text: x[0] + '發文失敗（' + f.ep + '），原因：' + (/^沒成功$|^$/.test(f.info) ? '小莫沒發成功' : rptWhy_(f.info)) }));
  });
  const yt = String(o.ytNote || ''), cnt = k => Number((yt.match(new RegExp(k + ' (\\d+) 支')) || [])[1] || 0);
  // 第二行是集數清單「EP54（說明、標記）」，直接寫改了哪一集；有失敗時清單分不出哪支成功，改寫支數
  const upd = ['標題', '說明', '標記'].filter(k => cnt(k)).map(k => k + '更新 ' + cnt(k) + ' 支'), eps = (/沒改成功/.test(yt) ? '' : yt.split('\n')[1] || '').match(/[^、（）]+（[^）]+）/g) || [];
  if (upd.length) ok.push({ icon: icon('yt'), text: 'YouTube ' + (eps.length ? '改好 ' + eps.slice(0, 2).join('、') + (eps.length > 2 ? ' 等 ' + eps.length + ' 支' : '') : upd.join('、')) });
  const secs = (o.bodies || []).reduce((a, b) => a.concat(shenSummarySections_(b) || []), []);
  const of = re => secs.filter(x => re.test(x.label)).map(x => x.raw).join('\n');
  rptChanged_(of(/劇本/)).concat(rptChanged_(of(/真誠同行/), '真誠同行')).slice(0, 4).forEach(t => ok.push({ text: t }));
  // 小乖自己的更新：摘要的白話句子優先，沒寫才用 GitHub 的標題；最多三行
  const gasTxt = of(/GAS/i).split(/[。\n]/).map(x => x.trim()).filter(x => x && !/沒有更動|沒有更新/.test(x));
  gasTxt.length || (o.gasChanges || []).forEach(x => gasTxt.push(x));
  ((o.sysUp && o.sysUp.items) || []).forEach(x => gasTxt.push(x));
  gasTxt.slice(0, 3).forEach(t => ok.push({ text: '小乖更新：' + rptShort_(t) }));
  if (gasTxt.length > 3) ok.push({ text: '小乖另外更新 ' + (gasTxt.length - 3) + ' 項' });

  // 失敗
  soc.fail.forEach(f => fail.push({ icon: icon(RPT_PLATS_.find(x => x[0] === f.p)[1]), text: f.text }));
  muse.yt.fail.forEach(f => fail.push({ icon: icon('yt'), text: 'YouTube 上傳失敗（' + f.name + '），原因：' + rptWhy_(f.info) }));
  const bad = yt.split('\n').find(l => /^沒改成功/.test(l));
  if (bad) fail.push({ icon: icon('yt'), text: 'YouTube 有影片沒改成功，原因：' + rptWhy_(bad.replace(/^沒改成功[的：:]*/, '')) });
  else if (/沒有完成/.test(yt)) fail.push({ icon: icon('yt'), text: 'YouTube 自動更新沒完成，原因：' + rptWhy_(yt.split('：').slice(1).join('：')) });
  if (tp.date === o.today && tp.limited) fail.push({ icon: icon('th'), text: 'Threads 海巡被限流，先停下來' });
  if (soc.err || muse.err) fail.push({ text: '讀不到發文紀錄，昨天發了幾則還不確定' });
  if (!ch) fail.push({ text: '讀不到頻道數據' });
  else if (ch.day !== o.today) fail.push({ text: '今天的頻道數據沒更新，先放 ' + ch.day.slice(5).replace('-', '/') + ' 的' });
  if (!o.scriptReady) fail.push({ text: '劇本摘要還沒寫好，會放進下一次回報' });

  // 要你處理
  soc.fail.filter(f => f.key).map(f => f.p).filter((p, i, a) => a.indexOf(p) === i).forEach(p => todo.push({ text: '重新產生 ' + p + ' 金鑰，才能繼續自動發文' }));
  try { rptGaps_(o.today).forEach(t => todo.push({ text: t + ' 的影片要放進雲端' })); }
  catch (e) { console.error('缺片查詢失敗：' + e); fail.push({ text: '查不到今天的影片有沒有排好' }); }
  if (tp.date === o.today && tp.todo) todo.push({ text: 'Threads 有 ' + tp.todo + ' 則回覆等你按確認' });
  if (typeof ynParts_ === 'function') ynParts_().forEach(n => {
    const r = ynLoad_(n);
    if (r && r.vid && !r.pub && Date.now() - (r.up || 0) < 3 * 86400000) todo.push({ text: ynName_(n) + '已上傳，等你決定要不要公開' });
  });
  if (o.gasNote) todo.push({ text: '小乖有程式要手動貼上，連結在下面的訊息' });
  of(/要你處理|待處理/).split(/[。\n]/).map(x => x.replace(/^[\s・•\-\d.、]+/, '').trim()).filter(x => x && !/^(無|沒有|不用處理)$/.test(x))
    .filter(x => { const e = rptEp_(x); return !e || !todo.some(t => rptEp_(t.text) === e && /真誠同行/.test(t.text) === /真誠同行/.test(x)); })
    .forEach(x => todo.push({ text: x }));
  return { ok: ok, fail: fail, ch: ch, todo: todo, plats: rptPlats_(posts, soc, muse, ch, tp.date === o.today ? tp : {}) };
}
function rptNum_(n) { return n == null ? '讀不到' : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function rptDiff_(d) { return d == null ? '' : d > 0 ? '+' + rptNum_(d) : d < 0 ? '−' + rptNum_(-d) : ''; }

// 四個分類的列；圖卡和純文字備援共用，內容才會一致
function rptSections_(r) {
  const ch = r.ch, rows = [];
  rows.push({ text: '訂閱', val: rptNum_(ch && ch.subs), diff: ch ? rptDiff_(ch.dSubs) : '', big: true });
  rows.push({ text: '總觀看', val: rptNum_(ch && ch.total), diff: ch ? rptDiff_(ch.dTotal) : '', big: true });
  if (ch) ch.eps.slice(0, RPT_EPS_).forEach(x => rows.push({ text: rptEpName_(x.title), val: rptNum_(x.views), diff: x.d == null ? (x.pub >= ch.prevAt ? '新上架' : '') : rptDiff_(x.d) }));
  return [
    { key: 'ok', emoji: '✅', label: '成功', color: '#4F7350', rows: r.ok.length ? r.ok : [{ text: '昨天到今早沒有新的發文或調整' }] },
    { key: 'fail', emoji: '❌', label: '失敗', color: '#9C4A3A', rows: r.fail.length ? r.fail : [{ text: '今天沒有失敗' }] },
    { key: 'data', emoji: '📊', label: '數據', color: '#A8834A', rows: rows },
    { key: 'todo', emoji: '✋', label: '要你處理', color: '#2A2118', rows: r.todo.length ? r.todo : [{ text: '不用處理' }] },
  ];
}
function rptText_(r) {
  return '六平台\n' + r.plats.map(x => '・' + x.name + '：' + x.word + (x.text ? '（' + x.text + '）' : '')).join('\n') + '\n\n' + rptSections_(r).map(s => s.emoji + ' ' + s.label + '\n' + s.rows.map(x => '・' + x.text + (x.val ? '：' + x.val + (x.diff ? '（' + x.diff + '）' : '') : '')).join('\n')).join('\n\n');
}

// 版面（2026-12-25 使用者「設計成a4版面、滿版」）：A4 直式、不留外框；先決定哪些內容放同一頁，再把字放大、行距拉開，排滿整頁
const RPT_W_ = 900, RPT_H_ = 1273, RPT_PAD_ = 52, RPT_IN_ = RPT_W_ - RPT_PAD_ * 2;
const RPT_TOP1_ = 456, RPT_TOP_ = 268, RPT_END_ = RPT_H_ - 44, RPT_FOOT_ = 48, RPT_HEAD_ = 58, RPT_GAP_ = 26, RPT_KMAX_ = 1.5;
// 文字寬度（以一個中文字為 1）：英文、數字約 0.6，全部當中文算會多留一行空白
function rptTextW_(t) { return Array.from(String(t)).reduce((n, c) => n + (c === ' ' ? 0.25 : /[!-~]/.test(c) ? 0.6 : 1), 0); }
// 一行放得下的最大字級（不超過原本的字級）；文字框左右各有約 7 的留白
function rptFit_(t, size, w) { return Math.max(16, Math.min(size, Math.floor((w - 16) / Math.max(1, rptTextW_(t)) * 10) / 10)); }
// 一句話要幾行、用多大的字：只超出一點點就把字縮小一些，留在同一行
function rptWrap_(x, k) {
  const over = rptTextW_(x.text) * 30 * k / (RPT_IN_ - 50 * k - 16);
  return over <= 1.12 ? { lines: 1, size: 30 * k / Math.max(1, over) } : { lines: Math.ceil(over * 1.03), size: 30 * k };
}
function rptRowH_(x, k) {
  if (x.plat) return 46 * k;
  if (x.val) return (x.big ? 60 : 46) * k;
  return (rptWrap_(x, k).lines * 42 + 4) * k;
}
// 每一頁最多用到哪裡：最後一頁下方留給劇本網址
function rptRoom_(first, last) { return RPT_END_ - (last ? RPT_FOOT_ : 0) - (first ? RPT_TOP1_ : RPT_TOP_); }
// 從第 a 項到第 b 項（不含）排成一頁：補上分類標題與間距，算出字級 k 時的總高度
function rptPageItems_(items, a, b) {
  const out = [];
  for (let i = a; i < b; i++) {
    const it = items[i], head = it.sec && (i === a || items[i - 1].sec !== it.sec);
    if (head) out.push({ head: it.sec, more: i > 0 && items[i - 1].sec === it.sec, gap: i > a ? RPT_GAP_ : 0 });
    out.push(it);
  }
  return out;
}
function rptItemsH_(list, k) { return list.reduce((n, x) => n + (x.head ? (RPT_HEAD_ + x.gap) * k : rptRowH_(x.row, k)), 0); }
function rptPages_(r, dateLine) {
  const items = r.plats.map(x => ({ row: { plat: x } }));
  rptSections_(r).forEach(s => s.rows.forEach(x => items.push({ sec: s, row: x })));
  const n = items.length;
  // 分頁：頁數越少越好，再來是每頁都接近排滿；盡量在分類之間換頁，非拆不可時前後至少各留兩行
  const run = i => { let a = i; while (a > 0 && items[a - 1].sec === items[i].sec) a--; let b = i; while (b < n && items[b].sec === items[i].sec) b++; return { up: i - a, down: b - i }; };
  const best = [{ cost: 0, from: -1 }];
  for (let b = 1; b <= n; b++) {
    best[b] = null;
    for (let a = b - 1; a >= 0; a--) {
      const fill = rptItemsH_(rptPageItems_(items, a, b), 1) / rptRoom_(a === 0, b === n);
      if (fill > 1 && a < b - 1) break;
      if (!best[a]) continue;
      const cut = a ? run(a) : null, split = !cut || !cut.up ? 0 : !items[a].sec || cut.up < 2 || cut.down < 2 ? 3 : items[a].sec.key === 'data' ? 0.3 : 0.08;
      const cost = best[a].cost + 10 + (1 - fill) * (1 - fill) + split;
      if (!best[b] || cost < best[b].cost) best[b] = { cost: cost, from: a };
    }
  }
  const pages = [];
  for (let b = n; b > 0; b = best[b].from) pages.unshift({ list: rptPageItems_(items, best[b].from, b), room: rptRoom_(best[b].from === 0, b === n) });
  // 每頁能放到多大；各頁字級不要差太多
  pages.forEach(p => { p.k = 0.8; while (p.k < RPT_KMAX_ && rptItemsH_(p.list, p.k + 0.01) <= p.room) p.k += 0.01; });
  const kMin = Math.min.apply(null, pages.map(p => p.k));
  const count = { ok: r.ok.length, fail: r.fail.length, todo: r.todo.length };
  pages.forEach((p, i) => {
    p.k = Math.min(p.k, kMin * 1.15);
    p.index = i + 1; p.total = pages.length; p.dateLine = dateLine; p.count = i ? null : count;
    // 剩下的高度按比例分給每一行和分類間距，排到頁底
    const grow = Math.max(1, p.room / rptItemsH_(p.list, p.k));
    let y = i ? RPT_TOP_ : RPT_TOP1_;
    p.blocks = p.list.map(x => {
      const gap = x.head ? x.gap * p.k * grow : 0, h = (x.head ? RPT_HEAD_ * p.k : rptRowH_(x.row, p.k)) * grow;
      const b = { y: y + gap, h: h, head: x.head, more: x.more, row: x.row, color: x.sec && x.sec.color };
      y += gap + h;
      return b;
    });
  });
  return pages;
}
// 標題區（每日回報與全平台發佈回報共用）：黑底金框，左右和上緣貼齊頁面
// 2026-12-26 彥彬「黑色保留那里」、12-27「每日回報怎沒更改」；icons＝要不要放六個平台標誌（續頁不放，標題區較矮）
function rptHead_(d, title, sub, pageNo, icons) {
  const W = RPT_W_, SANS = 'Noto Sans TC', h = icons ? 322 : 248;
  d.rect(0, 0, W, h, '#211A13', null);
  d.rect(14, 14, W - 28, h - 28, null, SC_.GOLD);
  d.rect(20, 20, W - 40, h - 40, null, '#5A4A32');
  d.text(40, 32, W - 80, 40, 'X I A O G U A I　·　小乖' + pageNo, { font: SANS, size: 22, bold: true, color: SC_.GOLD, middle: true });
  d.text(40, 72, W - 80, 92, title, { font: 'Noto Serif TC', size: 64, bold: true, color: '#F7EFDF', middle: true });
  d.rect(W / 2 - 200, 170, 170, 1, SC_.GOLD, null);
  d.rect(W / 2 + 30, 170, 170, 1, SC_.GOLD, null);
  d.diamond(W / 2, 170, 14, SC_.GOLD);
  if (icons) {
    const size = 60, gap = 30, x0 = (W - SOC_PLATS_.length * size - (SOC_PLATS_.length - 1) * gap) / 2;
    SOC_PLATS_.forEach(([p], i) => {
      const x = x0 + i * (size + gap);
      d.rect(x, 188, size, size, '#F7EFDF', SC_.GOLD);
      d.image(x + 9, 197, 42, 42, PLAT_ICON_URL_ + p + '.png');
    });
  }
  d.text(40, icons ? 253 : 180, W - 80, 44, sub, { font: SANS, size: 26, bold: true, color: '#CDBB98', middle: true });
}
function rptPageLayout_(page) {
  const W = RPT_W_, H = RPT_H_, P = RPT_PAD_, IN = RPT_IN_, SANS = 'Noto Sans TC', SERIF = 'Noto Serif TC', k = page.k, px = v => Math.round(v * k * 10) / 10;
  return shenCardPage_(W, H, d => {
    rptHead_(d, '每日回報', page.dateLine, page.total > 1 ? '　' + page.index + ' / ' + page.total : '', !!page.count);
    if (page.count) {
      const w = (IN - 32) / 3;
      [[page.count.ok, '成功', '#4F7350'], [page.count.fail, '失敗', '#9C4A3A'], [page.count.todo, '要你處理', '#2A2118']].forEach((c, i) => {
        const x = P + i * (w + 16);
        d.rect(x, 338, w, 104, SC_.BOX, SC_.FRAME);
        d.text(x, 336, w, 70, String(c[0]), { font: SERIF, size: 52, bold: true, color: c[0] ? c[2] : SC_.MUTE, middle: true });
        d.text(x, 394, w, 44, c[1], { font: SANS, size: 26, color: SC_.SOFT, middle: true });
      });
    }
    // 名稱太長時整頁各集一起縮小一點，不換行
    const nameW = IN - px(186), names = page.blocks.filter(b => b.row && b.row.val && !b.row.big).map(b => rptFit_(b.row.text, px(26), nameW));
    const nameSize = names.length ? Math.min.apply(null, names) : 0;
    page.blocks.forEach(b => {
      const mid = b.y + b.h / 2;
      if (b.head) {
        const s = px(42);
        d.image(P, mid - s / 2, s, s, PLAT_ICON_URL_ + 'rp-' + b.head.key + '.png');
        d.text(P + px(50), b.y, IN - px(50), b.h, b.head.label + (b.more ? '（續）' : ''), { font: SERIF, size: px(36), bold: true, color: b.head.color, align: 'START', middle: true });
        return;
      }
      const r = b.row, ic = px(32);
      if (r.plat) {
        const x = r.plat, c = { ok: '#4F7350', fail: '#9C4A3A', none: SC_.MUTE }[x.st], ww = px(28) * rptTextW_(x.word) + 18, tw = IN - px(196) - ww;
        d.image(P + px(4), mid - ic / 2, ic, ic, x.icon);
        d.text(P + px(50), b.y, px(150), b.h, x.name, { font: SANS, size: px(28), bold: true, color: SC_.INK, align: 'START', middle: true });
        d.text(P + px(196), b.y, tw, b.h, x.text || ' ', { font: SANS, size: rptFit_(x.text, px(26), tw), color: SC_.SOFT, align: 'START', middle: true });
        d.text(P + IN - ww, b.y, ww, b.h, x.word, { font: SANS, size: px(28), bold: true, color: c, align: 'END', middle: true });
        d.rect(P, b.y + b.h - 1, IN, 1, SC_.RULE, null);
        return;
      }
      if (r.val) {
        d.text(P, b.y, nameW, b.h, r.text, { font: SANS, size: r.big ? px(30) : nameSize, color: SC_.INK, align: 'START', middle: true });
        d.text(P + IN - px(284), b.y, px(184), b.h, r.val, { font: SERIF, size: px(r.big ? 34 : 28), bold: true, color: SC_.INK, align: 'END', middle: true });
        if (r.diff) d.text(P + IN - px(100), b.y, px(100), b.h, r.diff, { font: SANS, size: px(22), color: SC_.GOLD_D, align: 'END', middle: true });
        d.rect(P, b.y + b.h - 1, IN, 1, SC_.RULE, null);
        return;
      }
      // 圖示對齊第一行字的中間
      const wr = rptWrap_(r, k), line = mid - (wr.lines - 1) * px(21), top = line - wr.size * 0.7 - 7;
      if (r.icon) d.image(P + px(4), line - ic / 2, ic, ic, r.icon);
      else d.rect(P + px(15), line - px(5), px(10), px(10), b.color, null);
      d.text(P + px(50), top, IN - px(50), wr.lines * px(42) + 14, r.text, { font: SANS, size: Math.round(wr.size * 10) / 10, bold: !!r.strong, color: SC_.INK, align: 'START' });
    });
    if (page.index === page.total) d.text(40, H - 66, W - 80, 40, '劇本網址　' + SHEN_PAGE_URL, { font: SANS, size: 22, color: SC_.MUTE });
  });
}

// 把圖卡存進雲端硬碟、設成知道連結的人都能看（LINE 用的圖片網址）
function shenCardUrl_(png) {
  const it = DriveApp.getFoldersByName(SHEN_CARD_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(SHEN_CARD_FOLDER);
  const file = folder.createFile(png.copyBlob());
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://lh3.googleusercontent.com/d/' + file.getId();
}


// 推送失敗：不寫推送時間，把原因寫進「推送錯誤」欄，之後手動再執行就會重試
function shenPushFail_(sh, pending, stamp, reason) {
  console.error('每日推送失敗：' + reason);
  if (sh) pending.forEach(p => sh.getRange(p.row, 5).setValue('推送失敗 ' + stamp + '：' + reason));
}

// Telegram 直接呼叫 API 並檢查回應碼（失敗就丟錯，讓上層記錄原因）
function shenTgSend_(chatId, payload) {
  const token = prop_('TELEGRAM_BOT_TOKEN');
  const isPhoto = !!payload.png;
  const url = 'https://api.telegram.org/bot' + token + (isPhoto ? '/sendPhoto' : '/sendMessage');
  const body = isPhoto
    ? { chat_id: String(chatId), photo: payload.png, caption: String(payload.text || '').slice(0, 1000) }
    : { chat_id: String(chatId), text: String(payload.text) };
  const res = netFetch_(url, { method: 'post', muteHttpExceptions: true, payload: body }, { wait: 2000 });
  const code = res.getResponseCode();
  const txt = res.getContentText().slice(0, 200);
  console.log('Telegram ' + (isPhoto ? 'sendPhoto' : 'sendMessage') + ' 回應：' + code + ' ' + txt);
  if (code !== 200) throw new Error('Telegram HTTP ' + code + '：' + txt);
  return code;
}

// LINE 輪播：每張圖卡一個泡泡（A4 直式），左右滑動看下一頁；點圖可放大
// 2026-12-22 額度：文字說明併成輪播最後一張文字卡（同一則推播，LINE 只算一則）；輪播最多 12 張，所以有文字卡時圖卡最多 11 張
// 2026-12-23 使用者選「拿掉白卡，內容併進圖卡」：輪播只放圖卡，點任何一張就打開劇本頁
function shenCarousel_(urls) {
  const imgs = urls.slice(0, 12).map(u => ({ type: 'bubble', size: 'giga',
    hero: { type: 'image', url: u, size: 'full', aspectRatio: RPT_W_ + ':' + RPT_H_, aspectMode: 'cover', action: { type: 'uri', label: '開啟劇本頁', uri: SHEN_PAGE_URL } } }));
  return { type: 'flex', altText: '小乖每日回報（' + urls.length + ' 頁，左右滑動）',
    contents: { type: 'carousel', contents: imgs } };
}

// Telegram 相簿（sendMediaGroup）：最多 10 張，說明文字放在第一張
function shenTgAlbum_(chatId, pngs, caption) {
  const token = prop_('TELEGRAM_BOT_TOKEN');
  const body = { chat_id: String(chatId) };
  const media = pngs.slice(0, 10).map((p, i) => {
    body['p' + i] = p.copyBlob().setName('card' + i + '.png');
    return i === 0 ? { type: 'photo', media: 'attach://p' + i, caption: String(caption || '').slice(0, 1000) } : { type: 'photo', media: 'attach://p' + i };
  });
  body.media = JSON.stringify(media);
  const res = netFetch_('https://api.telegram.org/bot' + token + '/sendMediaGroup', { method: 'post', muteHttpExceptions: true, payload: body }, { wait: 2000 });
  const code = res.getResponseCode();
  console.log('Telegram sendMediaGroup 回應：' + code + ' ' + res.getContentText().slice(0, 200));
  if (code !== 200) throw new Error('Telegram HTTP ' + code);
  return code;
}

// LINE：lineApi_ 會回傳 HTTP 狀態碼，非 200 就丟錯
function shenLinePush_(to, messages) {
  // 2026-12-20：所有 LINE 回報都帶快速回覆（小莫回報、每日回報、全平台回報），已有的不覆蓋
  const code = lineApi_('push', { to: to, messages: withQuick_(messages) }, { noFallback: true, allow: true });
  console.log('LINE push 回應碼：' + code);
  if (code !== 200) throw new Error('LINE HTTP ' + code);
  return code;
}

// 由時間觸發器執行（9:30）：只推送還沒送出的內容
function shenDailyPush_body() { shenDailyRun_(false); }

// 測試 YouTube 自動更新（2026-11-27）：在編輯器選函式按執行，結果傳到 LINE 與 Telegram
//   ytAutoTest：只預覽 9:30 會改幾支，不會改 YouTube
//   ytAutoRun：馬上真的改一次（原內容一樣先存進「標題更改紀錄」分頁）
// 回報只寫一行數量（2026-11-27 使用者指示「每日回報簡單寫就好，不用寫這麼長」），不逐集列出
function ytAutoTest() { return ytAutoSend_(ytAutoPreview_()); }
function ytAutoRun() { return ytAutoSend_(ytShort_(titleAutoApply_().text)); }
function ytAutoPreview_() {
  const items = titleBuildItems_('auto');
  if (!items.length) return '🧪 YouTube 自動更新預覽：都是最新的，不會改。';
  const n = k => items.filter(x => x[k]).length;
  return '🧪 YouTube 自動更新預覽（只看不改）：標題 ' + n('titleChg') + ' 支、說明 ' + n('descChg') + ' 支、標記 ' + n('tagsChg') + ' 支';
}
// 只留第一行的數量；有失敗再加一行簡短原因
function ytShort_(t) {
  const lines = String(t || '').split('\n');
  const bad = lines.find(l => l.indexOf('沒改成功') === 0);
  return lines[0] + (bad ? '\n' + bad.slice(0, 100) : '');
}
function ytAutoSend_(text) {
  console.log(text);
  const owner = prop_('OWNER_USER_ID'), tg = prop_('TG_OWNER_CHAT_ID');
  if (owner) shenLinePush_(owner, withQuick_([{ type: 'text', text: text }]));
  if (tg && prop_('TELEGRAM_BOT_TOKEN')) shenTgSend_(tg, { text: text });
  return text;
}

// 手動重送（在編輯器選 shenDailyResend 按執行）：不看推送時間，把最新一筆摘要重新送出（頻道數據已在 9:30 送過就不會再附）
function shenDailyResend() { return shenDailyRun_(true); }

function shenDailyRun_(resend) {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const stamp = () => Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  const cm = JSON.parse(prop_('CHAN_DAILY_MSG') || 'null');
  const chanText = !resend && cm && cm.d === today ? cm.t : '';
  const sh = ss_().getSheetByName(SHEN_DAILY_SHEET);
  const pending = [];
  if (sh && sh.getLastRow() >= 2) {
    const all = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().map((r, i) => ({
      row: i + 2, date: r[0], body: String(r[1] || '').split('\n').filter(l => !/頻道總觀看/.test(l)).join('\n').trim(), url: SHEN_PAGE_URL, sent: String(r[3] || '').trim() }))
      .filter(p => p.body);
    if (resend) { if (all.length) pending.push(all[all.length - 1]); }
    else all.forEach(p => { if (!p.sent) pending.push(p); });
  }
  console.log('shenDailyRun_ 開始（' + (resend ? '手動重送' : '排程') + '）：' + today + '，頻道數據' + (chanText ? '有' : '無') + '，待推送摘要 ' + pending.length + ' 筆');
  // 2026-12-22 修正：缺當天摘要也照送已有的分類，並在「劇本」標明還沒好（不再默默不送）
  const scriptReady = pending.some(p => platDay_(p.date) === today);
  let pageCount = 0;
  // 每日迭代後自動套用 YouTube 標題、說明、標記（2026-11-27）：計畫表以 GitHub 上的 shen-plans.json 為準，
  // 原內容備份在「標題更改紀錄」分頁；只在排程時執行，手動重送不改。
  let ytNote = '', ytFull = '';
  if (!resend && typeof titleAutoApply_ === 'function') {
    try { ytFull = titleAutoApply_().text; ytNote = ytShort_(ytFull); }
    catch (e) { ytNote = '📺 YouTube 自動更新沒有完成：' + String(e && e.message || e).slice(0, 80); }
    console.log(ytNote);
  }
  try { museEnsureTrigger_(); } catch (e) { console.error('小莫回報監看安裝失敗：' + e); }
  const gasNote = gasUpdateNote_();
  const sysUp = sysUpgradeChanges_();
  const gasChanges = gasRecentChanges_(sysUp ? sysUp.nums : null);
  const tpStatus = threadsPatrolStatus_();
  threadsPatrolEnsureTrigger_();
  const rpt = rptData_({ today: today, bodies: pending.map(p => p.body), scriptReady: scriptReady, ytNote: ytFull || ytNote, tp: tpStatus, gasNote: gasNote, gasChanges: gasChanges, sysUp: sysUp });
  const msg = rptText_(rpt) + '\n\n📜 劇本網址：' + SHEN_PAGE_URL + (gasNote ? '\n\n' + gasNote : '') + '\n\n' + verTag_();
  const owner = prop_('OWNER_USER_ID'), tgOwner = prop_('TG_OWNER_CHAT_ID');
  const tgOn = !!(tgOwner && prop_('TELEGRAM_BOT_TOKEN'));
  console.log('推送目標：LINE ' + (owner ? '已設定' : '未設定（OWNER_USER_ID 空白）') + '，Telegram ' + (tgOn ? '已設定' : '未設定（TG_OWNER_CHAT_ID 或 TELEGRAM_BOT_TOKEN 空白）'));
  if (!owner && !tgOn) {
    shenPushFail_(sh, pending, stamp(), '推送目標都沒有設定');
    shenCatchUpArm_(today);
    shenPushLog_({ kind: '每日回報', line: '未設定', tg: '未設定', script: scriptReady ? '有' : '未好', content: '沒有推送', note: '推送目標都沒有設定' });
    return 'no_target';
  }

  const errs = [];
  // 沒設定的管道不算失敗；設定了但沒有成功送出，才算失敗
  let lineOk = !owner, tgOk = !tgOn;
  // 2026-12-22：今天已經成功的管道不重送（補送時只補失敗的那一邊，不浪費 LINE 額度）；
  // LINE 本月額度用完時改由 Telegram 送，不算失敗，不會一直補送
  let sentPart = {}; try { sentPart = JSON.parse(prop_('SHEN_SENT_PART') || '{}'); } catch (e) { sentPart = {}; }
  if (resend || sentPart.day !== today) sentPart = { day: today };
  const lineFull = !!owner && tgOn && lineQuotaExhausted_();
  const goLine = !!owner && !sentPart.line && !lineFull, goTg = tgOn && !sentPart.tg;
  if (!goLine) lineOk = true;
  if (!goTg) tgOk = true;
  const lineWord = !owner ? '未啟用' : lineFull ? '額度用完，改走 Telegram' : '成功';
  try {
    const dateLine = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy 年 M 月 d 日');
    const pages = rptPages_(rpt, dateLine);
    const pngs = pages.map((p, i) => layoutPng_(rptPageLayout_(p), '每日回報_' + today + '_' + (i + 1) + '.png')).filter(Boolean);
    console.log('圖卡：' + pngs.length + ' / ' + pages.length + ' 頁產生成功');
    pageCount = pngs.length;
    if (pngs.length === pages.length) {
      const urls = pngs.map(p => shenCardUrl_(p));
      const imgs = urls.map(u => ({ type: 'image', originalContentUrl: u, previewImageUrl: u }));
      if (goLine) {
        try {
          const tail = { type: 'text', text: '📜 劇本網址：' + SHEN_PAGE_URL + (gasNote ? '\n\n' + gasNote : '') };   // 只有圖卡要一張張送時才用
          // YouTube 自動更新已寫在圖卡上；只有 GS 檔要手動貼上時（需要點連結）才在同一則推播多帶一段文字
          // 2026-12-04 使用者指示「回報改成左右顯示，而不是上下」：多張圖卡放進同一則可左右滑動的輪播
          let carouselOk = false;
          try { shenLinePush_(owner, withQuick_([shenCarousel_(urls)].concat(gasNote ? [{ type: 'text', text: gasNote.slice(0, 4800) }] : []))); carouselOk = true; }
          catch (e) { console.error('LINE 輪播送不出去，改成一張張送：' + e); }
          if (!carouselOk) {
            // LINE 每次最多 5 則訊息，超過就分批推送
            for (let i = 0; i < imgs.length; i += 5) {
              const batch = imgs.slice(i, i + 5);
              if (i + 5 >= imgs.length) batch.push(tail);
              shenLinePush_(owner, i === 0 ? withQuick_(batch) : batch);
            }
          }
          lineOk = true;
        } catch (e) { errs.push('LINE 圖卡：' + e); }
      }
      if (goTg) {
        try {
          // 多張圖卡用相簿一次送出（點開可左右滑動）；相簿送不出去才一張張送
          let albumOk = false;
          if (pngs.length > 1) {
            try { shenTgAlbum_(tgOwner, pngs, '📜 劇本網址：' + SHEN_PAGE_URL); albumOk = true; }
            catch (e) { console.error('Telegram 相簿送不出去，改成一張張送：' + e); }
          }
          if (!albumOk) pngs.forEach(p => shenTgSend_(tgOwner, { text: '📜 劇本網址：' + SHEN_PAGE_URL, png: p }));
          if (gasNote) shenTgSend_(tgOwner, { text: gasNote });
          tgOk = true;
        } catch (e) { errs.push('Telegram 圖卡：' + e); }
      }
    } else {
      // 圖卡畫不出來：照舊傳純文字，內容不漏
      console.error('每日回報圖卡沒產生，改傳文字。' + (REPORT_ERR_ || ''));
      if (goLine) {
        try { shenChunks_(msg, 4800).forEach(t => shenLinePush_(owner, withQuick_([{ type: 'text', text: t }]))); lineOk = true; }
        catch (e) { errs.push('LINE 文字：' + e); }
      }
      if (goTg) {
        try { shenChunks_(msg, 3800).forEach(t => shenTgSend_(tgOwner, { text: t })); tgOk = true; }
        catch (e) { errs.push('Telegram 文字：' + e); }
      }
    }
  } catch (e) {
    errs.push('產生圖卡：' + e);
    // 做圖卡的途中出錯（例如雲端硬碟暫時連不上）：還沒送出的管道改傳文字，不讓當天整份回報消失
    if (goLine && !lineOk) { try { shenChunks_(msg, 4800).forEach(t => shenLinePush_(owner, withQuick_([{ type: 'text', text: t }]))); lineOk = true; } catch (e2) { errs.push('LINE 文字：' + e2); } }
    if (goTg && !tgOk) { try { shenChunks_(msg, 3800).forEach(t => shenTgSend_(tgOwner, { text: t })); tgOk = true; } catch (e2) { errs.push('Telegram 文字：' + e2); } }
  }

  errs.forEach((e, i) => { errs[i] = netSafe_(e); });   // 錯誤原因會寫進試算表，權杖要遮掉
  if (!lineOk || !tgOk) {
    if (goLine && lineOk) sentPart.line = 1;
    if (goTg && tgOk) sentPart.tg = 1;
    setProp_('SHEN_SENT_PART', JSON.stringify(sentPart));
    shenPushFail_(sh, pending, stamp(), errs.join('；') || '未知錯誤');
    shenCatchUpArm_(today);
    shenPushLog_({ kind: '每日回報', line: lineOk ? '成功' : '失敗', tg: tgOk ? '成功' : '失敗', script: scriptReady ? '有' : '未好', content: pageCount + ' 頁圖卡', note: errs.join('；') || '未知錯誤' });
    return 'failed: ' + errs.join('；');
  }
  console.log('推送完成：LINE ' + (owner ? 'OK' : '未啟用') + '，Telegram ' + (tgOn ? 'OK' : '未啟用'));
  shenPushLog_({ kind: '每日回報', line: lineWord, tg: tgOn ? '成功' : '未啟用', script: scriptReady ? '有' : '未好（已標明，下一次回報補上）', content: pageCount + ' 頁圖卡', note: scriptReady ? '' : '缺當天劇本摘要' });
  const now = stamp();
  pending.forEach(p => { sh.getRange(p.row, 4).setValue(now); sh.getRange(p.row, 5).setValue(''); });
  if (prop_('SHEN_SENT_PART')) setProp_('SHEN_SENT_PART', '');
  if (chanText) setProp_('CHAN_DAILY_MSG', '');
  if (!resend && tpStatus.date === today) setProp_('THREADS_PATROL_SENT', today);
  return 'ok';
}


// ============ 推送紀錄與補送（2026-12-22）：每次發送都留紀錄；當天真的沒送出，摘要補上後自動補送一次 ============
// 紀錄寫在試算表「推送紀錄」分頁（時間、LINE 與 Telegram 各自成功或失敗、劇本是否齊、內容、備註）。
function shenPushLog_(e) {
  try {
    const ss = ss_();
    let sh = ss.getSheetByName('推送紀錄');
    if (!sh) { sh = ss.insertSheet('推送紀錄'); sh.appendRow(['時間（台北）', '段落', 'LINE', 'Telegram', '劇本摘要', '內容', '備註']); }
    sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), e.kind, e.line, e.tg, e.script, e.content, e.note || '']);
  } catch (err) { console.error('推送紀錄寫入失敗：' + err); }
}
const SHEN_CATCHUP_FN_ = 'shenDailyCatchUp';
function shenCatchUpDeleteTriggers_() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === SHEN_CATCHUP_FN_).forEach(t => ScriptApp.deleteTrigger(t));
}
// 只有「當天沒送出」才武裝：記下日期與重試次數，每 30 分鐘檢查一次
function shenCatchUpArm_(today) {
  // 同一天已經在補送就沿用次數（以前每次失敗都歸零，「最多 6 次」不會生效）
  if (prop_('SHEN_CATCHUP_DAY') !== today) setProp_('SHEN_CATCHUP_TRIES', '0');
  setProp_('SHEN_CATCHUP_DAY', today);
  shenCatchUpDeleteTriggers_();
  ScriptApp.newTrigger(SHEN_CATCHUP_FN_).timeBased().everyMinutes(30).create();
}
// 摘要補上（今天的列有內容）才重送一次；成功或重試 6 次後就停止
function shenDailyCatchUp_body() {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  if (prop_('SHEN_CATCHUP_DAY') !== today) { shenCatchUpDeleteTriggers_(); return 'not_armed'; }
  const sh = ss_().getSheetByName(SHEN_DAILY_SHEET);
  if (!sh || sh.getLastRow() < 2) return 'waiting';
  const ready = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().some(r => platDay_(r[0]) === today && String(r[1] || '').trim());
  if (!ready) return 'waiting';
  const tries = Number(prop_('SHEN_CATCHUP_TRIES') || '0') + 1;
  setProp_('SHEN_CATCHUP_TRIES', String(tries));
  const res = shenDailyRun_(false);   // 只送還沒推送的列（今天的摘要），不會重送已送過的內容
  if (res === 'ok' || tries >= 6) { setProp_('SHEN_CATCHUP_DAY', ''); shenCatchUpDeleteTriggers_(); }
  shenPushLog_({ kind: '補送', line: res === 'ok' ? '成功' : '未成功', tg: '', script: '有', content: '第 ' + tries + ' 次', note: res });
  return res;
}

// ============ GAS 版本檢查（2026-11-27）：每日回報時比對 GitHub 上最新的 GS 檔 ============
// 每個 GS 檔最後都有 gasStampXxx_()，回傳該檔內容的短碼（tools/stamp_gas.py 產生，內容沒變短碼就不變）。
// 跟 GitHub main 上的短碼不一樣，就在每日回報加一則「需要更改 GAS」，附檔名、要貼的分頁、行數、開頭文字與固定 commit 的連結。
// PriceSync.gs 只有在這個專案裡有用到（找得到該檔的函式）時才檢查。
const GAS_REPO_ = 'yb131419/Tezhu';
// 小莫（原 Muse）任務狀態（2026-12-19）：讀雲端硬碟「Muse交接（任務單與回報）」的三個子資料夾。
// 任務單/ 每個檔一件任務；有「驗收」檔就看最後一次寫的是「通過」或「退回」；只有「回報」沒有驗收＝待驗收；都沒有＝新任務。
const MUSE_HANDOFF_FOLDER_ID_ = '1QTvuoCKHLFKtc2uiMbmSKruvD9JMa60M';

function gasFiles_() {
  return [
    { file: 'Code.gs', mine: typeof gasStampCode_ === 'function' ? gasStampCode_() : '', on: true },
    { file: 'ShenDaily.gs', mine: typeof gasStampShenDaily_ === 'function' ? gasStampShenDaily_() : '', on: true },
    { file: 'PriceSync.gs', mine: typeof gasStampPriceSync_ === 'function' ? gasStampPriceSync_() : '', on: typeof priceSyncRun === 'function' },
  ];
}
// 回傳提醒文字；都是最新版、或連不上 GitHub 時回傳空字串（不影響每日回報）
function gasUpdateNote_() {
  try {
    let sha = 'main';
    const r = UrlFetchApp.fetch('https://api.github.com/repos/' + GAS_REPO_ + '/commits/main',
      { muteHttpExceptions: true, headers: { Accept: 'application/vnd.github+json' } });
    if (r.getResponseCode() === 200) sha = JSON.parse(r.getContentText()).sha || 'main';
    const need = [];
    gasFiles_().filter(f => f.on).forEach(f => {
      const url = 'https://raw.githubusercontent.com/' + GAS_REPO_ + '/' + sha + '/line-bot/' + f.file;
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) return;
      const src = res.getContentText();
      const m = src.match(/function gasStamp\w+_\(\) \{ return '([0-9a-f]+)'; \}/);
      if (!m || m[1] === f.mine) return;
      const lines = src.split('\n');
      const n = src.slice(-1) === '\n' ? lines.length - 1 : lines.length;
      const head = (lines.find(l => l.trim()) || '').trim().slice(0, 30);
      need.push('・' + f.file + ' → 整份貼到「' + f.file + '」分頁（共 ' + n + ' 行，開頭「' + head + '」）\n' + url);
    });
    console.log('GAS 版本檢查：' + (need.length ? need.length + ' 個檔案要更新' : '都是最新版'));
    return need.length ? '⚠️ 需要更改 GAS（GitHub 上有新版）\n' + need.join('\n') + '\n貼好後記得部署新版本。' : '';
  } catch (e) { console.error('GAS 版本檢查失敗：' + e); return ''; }
}
// 手動檢查（在編輯器選 gasCheck 按執行）
function gasCheck() { const t = gasUpdateNote_() || 'GAS 都是最新版，不用更改。'; console.log(t); return t; }

// 版本短碼（tools/stamp_gas.py 自動產生，請勿手動修改）
function gasStampShenDaily_() { return '859f006'; }
