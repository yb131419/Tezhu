/* ============ 每日合併推送：神對話每日迭代 + 頻道數據，做成 3:4 直式圖卡傳到小乖對話（LINE 與 Telegram） ============
   9:15：頻道數據更新（chanDailyJob 寫進試算表，並把數字與文字暫存在 CHAN_DAILY_MSG，不直接傳）。
   排程 9:15：把當天的神對話摘要寫進試算表「神對話每日摘要」分頁（A 日期、B 摘要、C 劇本網址（推送時一律改用 SHEN_SCRIPT_URL，不讀 C 欄），D 推送時間，E 推送錯誤）。
   9:30 左右：shenDailyPush 把頻道數據與還沒傳的摘要排成 3:4 圖卡（900 × 1200，Google 簡報轉 PNG，跟試算報表同一套做法），傳到 LINE 與 Telegram；
   內容多時自動拆成第 1／2／3 頁，不截斷。圖卡畫不出來時改傳純文字，不會漏掉內容。
   只有確實送出（沒有例外）才寫入 D 欄推送時間，並清掉頻道數據暫存；送不出去時寫入 E 欄原因、保留頻道數據，手動再執行就會重試。 */
const SHEN_DAILY_SHEET = '神對話每日摘要';
const SHEN_CARD_FOLDER = '每日回報圖卡';
// 配色沿用小乖的象牙白香檳金（和試算報表、對話頁一致）
const SC_ = { BG: '#F4EFE6', CARD: '#FBF8F2', BOX: '#FFFDF8', GOLD: '#C9A56A', GOLD_D: '#8E6D3A', FRAME: '#E3D3B0',
  INK: '#2A2118', SOFT: '#7A6A55', MUTE: '#9A8A70', RULE: '#E6DCC8', BRAND: '#A8834A' };
const SC_NUMS = ['一', '二', '三', '四', '五', '六'];
// 3:4 直式圖卡尺寸（PT）與版面常數
const SC_PW = 900, SC_PH = 1200, SC_PAD = 72;
const SC_BODY = 30, SC_MUTE = 26, SC_LABEL = 28;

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
  return '神對話每日摘要：已設定，每天 9:30 左右與頻道數據合併，做成 3:4 圖卡傳出。';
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

// 把迭代摘要拆成幾列：開頭結論（lead）、①②… 各一列（num）、最後「不確定」一列（muted）
function shenCardItems_(body) {
  const s = String(body || '').replace(/\r/g, '').replace(/\n+/g, ' ').trim();
  if (!s) return [];
  const out = [];
  // 只認最後一次出現的「不確定：」（句中的「仍不確定」不算）
  const ui = Math.max(s.lastIndexOf('不確定：'), s.lastIndexOf('不確定:'));
  const tail = ui >= 0 ? s.slice(ui).trim() : '';
  const main = ui >= 0 ? s.slice(0, ui) : s;
  const ci = main.search(/[①②③④⑤⑥⑦⑧⑨]/);
  const lead = (ci >= 0 ? main.slice(0, ci) : main).replace(/(頻道)?改善建議[：:]?\s*$/, '').trim();
  const rest = ci >= 0 ? main.slice(ci) : '';
  if (lead) out.push({ num: '', text: lead, lead: true });
  rest.split(/(?=[①②③④⑤⑥⑦⑧⑨])/).forEach(seg => {
    const m = seg.match(/^([①②③④⑤⑥⑦⑧⑨])\s*([\s\S]*)$/);
    if (m) out.push({ num: m[1], text: m[2].replace(/[；;]\s*$/, '').trim() });
  });
  if (tail) out.push({ num: '', text: tail, muted: true });
  return out.length ? out : [{ num: '', text: s, lead: true }];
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
    return { date: date, items: out };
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
// 建議區：用 ①②… 或 1. 2. 分點
function shenNumItems_(text) {
  const s = String(text || '').trim();
  const marks = '①②③④⑤⑥⑦⑧⑨';
  const norm = s.replace(/(^|\s)([1-9])[.、．]\s*/g, (all, sp, d) => sp + marks[Number(d) - 1]);
  const ci = norm.search(/[①②③④⑤⑥⑦⑧⑨]/);
  const out = [];
  const lead = (ci >= 0 ? norm.slice(0, ci) : norm).trim();
  if (lead) out.push({ num: '', text: lead });
  if (ci >= 0) norm.slice(ci).split(/(?=[①②③④⑤⑥⑦⑧⑨])/).forEach(seg => {
    const m = seg.match(/^([①②③④⑤⑥⑦⑧⑨])\s*([\s\S]*)$/);
    if (m && m[2].trim()) out.push({ num: m[1], text: m[2].replace(/[；;]\s*$/, '').trim() });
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

// 把一段結論依句號拆成幾句，讓手機上一句一行好讀
function scSentences_(t) {
  // 句末標點後面接右引號、括號時不拆（例如「……？」）
  return String(t).split(/(?<=[。！？])(?![」』）])/).map(x => x.trim()).filter(Boolean);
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
    req.push({ updatePageProperties: { objectId: pg, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb_(SC_.BG) } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
    // 外框：金色細線＋內側一道淡框
    rect(14, 14, W - 28, H - 28, SC_.CARD, SC_.GOLD);
    rect(22, 22, W - 44, H - 44, null, SC_.FRAME);
    // 平台標誌（2026-12-21 使用者確認全平台重點）：圖片網址由 GitHub raw 提供，Slides 會抓取
    const image = (x, y, w, h, url) => {
      const id = 'sc_i_' + (k++);
      req.push({ createImage: { objectId: id, url: url, elementProperties: place(x, y, w, h) } });
    };
    draw({ rect: rect, text: text, image: image });
    return req;
  };
  return { W: W, H: H, build: build };
}

// 內文區塊的高度估算（CJK 約一字一個字級寬）；回傳行數
function scLines_(text, size, width) {
  const cpl = Math.max(6, Math.floor((width - 15) / size));   // 文字框左右各有約 7PT 內距，不扣掉會少算一行、跟下一列疊在一起
  return String(text).split('\n').reduce((n, seg) => n + Math.max(1, Math.ceil(Array.from(seg).length / cpl)), 0);
}

// 把各區（今日重點／熱門歸納／頻道改善建議）攤平成一列列區塊，每個區塊帶高度
function scBlocksFromSections_(sections) {
  const blocks = [];
  sections.forEach((sec, si) => {
    sec.items.forEach((it, ii) => {
      const size = it.muted ? SC_MUTE : SC_BODY;
      const width = SC_PW - SC_PAD * 2 - (it.num ? 64 : 0);
      const textH = scLines_(it.text, size, width) * Math.round(size * 1.5) + 10;
      const head = ii === 0 ? 52 + (si > 0 ? 36 : 0) : 0;
      blocks.push({ label: ii === 0 ? sec.label : null, icon: ii === 0 ? (sec.icon || '') : '', gap: ii === 0 && si > 0, num: it.num || '',
        text: it.text, size: size, muted: !!it.muted, textH: textH, h: head + textH });
    });
  });
  return blocks;
}

// 依高度把區塊分頁：第 1 頁有數字方塊（較高），之後每頁版面較寬
function scPages_(stats, sections, dateLine) {
  const blocks = scBlocksFromSections_(sections);
  const pages = [];
  let cur = [];
  let used = 0;
  const avail = p => SC_PH - 130 - (p === 0 && stats ? 600 : 300);
  blocks.forEach(b => {
    if (cur.length && used + b.h > avail(pages.length)) { pages.push(cur); cur = []; used = 0; }
    cur.push(b);
    used += b.h;
  });
  if (cur.length || !pages.length) pages.push(cur);
  return pages.map((bl, i) => ({ blocks: bl, stats: i === 0 ? stats : null, index: i + 1, total: pages.length, dateLine: dateLine }));
}

// 一頁 3:4 圖卡：頂部品牌列＋標題＋日期；第 1 頁有三個數字方塊；內容依區分行排列；底部劇本網址
function scPageLayout_(page) {
  const W = SC_PW, H = SC_PH;
  return shenCardPage_(W, H, d => {
    const pg = page.total > 1 ? '　' + page.index + ' / ' + page.total : '';
    d.text(40, 50, W - 80, 40, 'XIAOGUAI · 小乖每日回報' + pg, { font: 'Noto Sans TC', size: 26, bold: true, color: SC_.BRAND });
    d.text(40, 100, W - 80, 110, '每日回報', { font: 'Noto Serif TC', size: 72, bold: true, color: SC_.INK, middle: true });
    d.text(40, 212, W - 80, 50, page.dateLine, { font: 'Noto Sans TC', size: 30, color: SC_.SOFT });
    d.rect(SC_PAD, 276, W - SC_PAD * 2, 1, SC_.GOLD, null);
    let y = 306;
    if (page.stats) {
      const s = page.stats;
      const cells = s.cells || [[s.subs, '訂閱數'], [s.avg, '最近影片平均觀看'], [s.pct, '平均看了']];
      cells.forEach((c, i) => {
        const x = SC_PAD + i * 258;
        d.rect(x, 306, 240, 240, SC_.BOX, SC_.FRAME);
        d.text(x, 336, 240, 110, c[0], { font: 'Noto Serif TC', size: 58, bold: true, color: SC_.INK, middle: true });
        d.text(x + 8, 452, 224, 76, c[1], { font: 'Noto Sans TC', size: 26, color: SC_.SOFT });
      });
      y = 606;
    }
    page.blocks.forEach(b => {
      if (b.gap) y += 36;
      if (b.label) {
        const lx = b.icon ? SC_PAD + 44 : SC_PAD;
        if (b.icon) d.image(SC_PAD, y + 4, 36, 36, b.icon);
        d.text(lx, y, W - lx - SC_PAD, 44, b.label, { font: 'Noto Sans TC', size: SC_LABEL, bold: true, color: SC_.BRAND, align: 'START' });
        y += 52;
      }
      if (b.num) {
        d.text(SC_PAD, y, 64, b.textH, b.num, { font: 'Noto Sans TC', size: b.size, bold: true, color: SC_.BRAND, align: 'START' });
        d.text(SC_PAD + 64, y, W - SC_PAD * 2 - 64, b.textH, b.text, { font: 'Noto Sans TC', size: b.size, color: SC_.INK, align: 'START' });
      } else {
        d.text(SC_PAD, y, W - SC_PAD * 2, b.textH, b.text, { font: 'Noto Sans TC', size: b.size,
          color: b.muted ? SC_.MUTE : SC_.INK, align: 'START' });
      }
      y += b.textH;
    });
    d.text(40, H - 110, W - 80, 40, '劇本網址　' + SHEN_PAGE_URL, { font: 'Noto Sans TC', size: 22, color: SC_.MUTE });
  });
}


// ============ 全平台重點（2026-12-21 使用者確認）：YouTube、Instagram、Threads、Facebook、TikTok、小紅書 ============
// 數字全部來自試算表與 YouTube 統計；讀不到的一律寫「讀不到」，不用假數字。發文數以「昨天」為準。
const PLAT_ICON_URL_ = 'https://raw.githubusercontent.com/yb131419/Tezhu/main/assets/soc-icons/';
function platDay_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd');
  return String(v || '').slice(0, 10);
}
function platYesterday_() {
  return Utilities.formatDate(new Date(Date.now() - 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
}
// 社群發佈紀錄：昨天各平台成功的則數（IG、Threads、FB）
function platSocialCount_(day) {
  const out = { IG: 0, Threads: 0, FB: 0, ok: false };
  try {
    const sh = ss_().getSheetByName('社群發佈紀錄');
    if (sh && sh.getLastRow() >= 2) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(r => {
        if (platDay_(r[0]) !== day || String(r[4]).indexOf('成功') !== 0) return;
        const p = String(r[1]);
        if (out[p] != null) out[p]++;
      });
    }
    out.ok = true;
  } catch (e) { console.error('社群發佈紀錄讀取失敗：' + e); }
  return out;
}
// TikTok、小紅書由小莫排定公開（2026-12-22 起）：從小莫的回報整理昨天到現在的結果（SOC_LOG，MuseWatch 寫入）
function platMuseLines_(p) {
  let log = [];
  try { log = JSON.parse(prop_(SOC_LOG_KEY_) || '[]'); } catch (e) { return ['讀不到']; }
  const from = Date.parse(platYesterday_() + 'T00:00:00+08:00');
  const last = {};   // 同一件只看最後一次的結果
  log.filter(x => x.p === p && x.t >= from).forEach(x => { last[x.name] = x; });
  const n = s => Object.keys(last).filter(k => last[k].s === s).length;
  const parts = [[n('ok'), '完成 '], [n('wait'), '待小莫處理 '], [n('fail'), '沒成功 ']].filter(x => x[0]).map(x => x[1] + x[0] + ' 則');
  return [parts.length ? '昨天到現在：' + parts.join('、') : '昨天到現在沒有小莫的回報'];
}
// 頻道數據紀錄：挑一支「上架至少一天」的最新影片（不用舊集數的固定值）
function platRepVideo_(day) {
  try {
    const sh = ss_().getSheetByName('頻道數據紀錄');
    if (!sh || sh.getLastRow() < 2) return null;
    const rows = sh.getRange(Math.max(2, sh.getLastRow() - 400), 1, Math.min(401, sh.getLastRow() - 1), 9).getValues();
    let pick = null;
    rows.forEach(r => {
      const at = r[3] instanceof Date ? Utilities.formatDate(r[3], 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : String(r[3] || '');
      const pub = at.slice(0, 10);
      if (!r[2] || !pub || pub >= day) return;   // 上架未滿一天就跳過
      if (pick && at < pick.at) return;   // 每批紀錄是新的影片排前面，要比上架時間，不能直接拿最後一列（會變成最舊的那支）
      pick = { at: at, title: String(r[2]).split('#')[0].trim(), views: r[4], pct: r[8] };   // 同一支影片取最後一次紀錄
    });
    return pick;
  } catch (e) { console.error('頻道數據紀錄讀取失敗：' + e); return null; }
}
// YouTube 自動更新結果縮成圖卡上的一行（有失敗原因時接在後面）；沒有執行就回傳空字串
function platYtNote_(ytNote) {
  const a = Array.from(String(ytNote || '').replace(/^📺\s*YouTube\s*/, '').split('\n').map(x => x.trim()).filter(Boolean).join('；'));
  return a.length > 90 ? a.slice(0, 89).join('') + '…' : a.join('');
}
function platSections_(chanSt, sections, tpStatus, zcStatus, museStatus, sysUp, gasChanges, ytNote) {
  const day = platYesterday_();
  const n = platSocialCount_(day);
  const rep = platRepVideo_(day);
  const pick = l => (sections.find(s => s.label === l) || { items: [] }).items;
  const line = t => ({ num: '・', text: t });
  const short = t => { const a = Array.from(String(t).replace(/\s*\(#\d+\)$/, '')); return a.length > 45 ? a.slice(0, 44).join('') + '…' : a.join(''); };
  const yt = rep
    ? '最近影片 ' + String(rep.title).slice(0, 18) + '：觀看 ' + (rep.views != null ? rep.views : '讀不到') + '，平均看了 ' + (rep.pct != null && rep.pct !== '' ? Math.round(Number(rep.pct)) + '%' : '還沒有數據')
    : '最近影片數據：讀不到';
  const soc = k => !n.ok ? '讀不到' : '昨日發文成功 ' + n[k] + ' 則';
  const out = [
    { label: 'YouTube', icon: PLAT_ICON_URL_ + 'yt.png', items: [yt, platYtNote_(ytNote)].filter(Boolean).map(line) },
    { label: 'Instagram', icon: PLAT_ICON_URL_ + 'ig.png', items: [line(soc('IG'))] },
    { label: 'Threads', icon: PLAT_ICON_URL_ + 'th.png', items: [line(soc('Threads'))].concat(((tpStatus && tpStatus.items) || []).slice(0, 1).map(line)) },
    { label: 'Facebook 粉專', icon: PLAT_ICON_URL_ + 'fb.png', items: [line(soc('FB'))] },
    { label: 'TikTok', icon: PLAT_ICON_URL_ + 'tk.png', items: platMuseLines_('tk').map(line) },
    { label: '小紅書', icon: PLAT_ICON_URL_ + 'xhs.png', items: platMuseLines_('xhs').map(line) },
    { label: '真誠同行', items: (zcStatus || []).slice(0, 2).map(line) },
    { label: '劇本', items: pick('劇本').slice(0, 2) },
    { label: 'GAS 更新', items: (gasChanges === null ? ['查不到 GitHub 的更動紀錄'] : gasChanges.length ? gasChanges.map(short) : ['沒有更動']).slice(0, 2).map(line) },
    { label: '系統升級', items: (sysUp === null ? ['查不到 GitHub 的升級紀錄'] : sysUp.items.length ? sysUp.items.map(short) : ['沒有升級']).slice(0, 2).map(line) },
  ];
  return out.filter(sec => sec.items.length);
}
function platformSections_(chanSt, sections, tpStatus, zcStatus, museStatus, sysUp, gasChanges, ytNote) {
  const n = platSocialCount_(platYesterday_());
  const stats = {
    cells: [
      [chanSt && chanSt.subs ? chanSt.subs : '讀不到', 'YouTube 訂閱'],
      [chanSt && chanSt.views && chanSt.views !== '—' ? chanSt.views : '讀不到', 'YouTube 總觀看'],
      [n.ok ? String(n.IG + n.Threads + n.FB) : '讀不到', '昨日發文成功'],
    ],
  };
  return { stats: stats, sections: platSections_(chanSt, sections, tpStatus, zcStatus, museStatus, sysUp, gasChanges, ytNote) };
}

// 把圖卡存進雲端硬碟、設成知道連結的人都能看（LINE 用的圖片網址）
function shenCardUrl_(png) {
  const it = DriveApp.getFoldersByName(SHEN_CARD_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(SHEN_CARD_FOLDER);
  const file = folder.createFile(png.copyBlob());
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://lh3.googleusercontent.com/d/' + file.getId();
}

// 每日回報要帶上「劇本關鍵字」分頁的前幾名（最新一次搜尋字詞，依觀看次數排序）；沒有資料就回傳空字串
function shenKeywordLine_() {
  const kw = ss_().getSheetByName(CHAN_KEYWORD_SHEET);
  if (!kw || kw.getLastRow() < 2) return '';
  const rows = kw.getRange(2, 1, kw.getLastRow() - 1, 3).getValues()
    .filter(r => String(r[1] || '').trim())
    .sort((a, b) => Number(b[2]) - Number(a[2]))
    .slice(0, 5);
  if (!rows.length) return '';
  const t0 = rows[0][0];
  const when = t0 instanceof Date ? Utilities.formatDate(t0, 'Asia/Taipei', 'yyyy-MM-dd') : String(t0 || '').trim();
  return '劇本關鍵字（' + when + '）：' + rows.map(r => String(r[1]).trim() + ' ' + Number(r[2]) + ' 次').join('、');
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

// LINE 輪播：每張圖卡一個泡泡（3:4），左右滑動看下一頁；點圖可放大
// 2026-12-22 額度：文字說明併成輪播最後一張文字卡（同一則推播，LINE 只算一則）；輪播最多 12 張，所以有文字卡時圖卡最多 11 張
// 2026-12-23 使用者選「拿掉白卡，內容併進圖卡」：輪播只放圖卡，點任何一張就打開劇本頁
function shenCarousel_(urls) {
  const imgs = urls.slice(0, 12).map(u => ({ type: 'bubble', size: 'giga',
    hero: { type: 'image', url: u, size: 'full', aspectRatio: '3:4', aspectMode: 'cover', action: { type: 'uri', label: '開啟劇本頁', uri: SHEN_PAGE_URL } } }));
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
  const chanSt = !resend && cm && cm.d === today ? cm.st : null;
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
  const kwLine = shenKeywordLine_();
  // 每日迭代後自動套用 YouTube 標題、說明、標記（2026-11-27）：計畫表以 GitHub 上的 shen-plans.json 為準，
  // 原內容備份在「標題更改紀錄」分頁；只在排程時執行，手動重送不改。
  let ytNote = '';
  if (!resend && typeof titleAutoApply_ === 'function') {
    try { ytNote = ytShort_(titleAutoApply_().text); }
    catch (e) { ytNote = '📺 YouTube 自動更新沒有完成：' + String(e && e.message || e).slice(0, 80); }
    console.log(ytNote);
  }
  try { museEnsureTrigger_(); } catch (e) { console.error('小莫回報監看安裝失敗：' + e); }
  const gasNote = gasUpdateNote_();
  const sysUp = sysUpgradeChanges_();
  const gasChanges = gasRecentChanges_(sysUp ? sysUp.nums : null);
  const zcStatus = zhenchenStatus_();
  const tpStatus = threadsPatrolStatus_();
  const museStatus = museStatusLines_();   // 2026-12-19：小莫（原 Muse）交接狀態，來自雲端硬碟「Muse交接」
  tpStatus.items = tpStatus.items.concat(thDailyStatusLines_());   // 2026-12-15：每晚 19:00 原創串也放進 Threads 分類
  threadsPatrolEnsureTrigger_();
  const parts = [];
  if (chanText) parts.push(chanText);
  pending.forEach(p => parts.push('🌿 與神對話每日迭代（' + p.date + '）\n\n' + p.body + '\n\n📜 劇本網址：' + p.url));
  if (kwLine) parts.push('🔎 ' + kwLine);
  if (ytNote) parts.push(ytNote);
  if (!pending.some(p => /【GAS/i.test(p.body))) parts.push('🛠 GAS 更新（最近 24 小時）\n' + (gasChanges === null ? '查不到 GitHub 的更動紀錄。'
    : gasChanges.length ? gasChanges.map(x => '・' + x).join('\n') : '沒有更動。'));
  if (!pending.some(p => /【系統升級/.test(p.body))) parts.push('⬆️ 系統升級（最近 24 小時）\n' + (sysUp === null ? '查不到 GitHub 的升級紀錄。'
    : sysUp.items.length ? sysUp.items.map(x => '・' + x).join('\n') : '沒有升級。'));
  if (!pending.some(p => /【真誠同行/.test(p.body)) && zcStatus.length) parts.push('🤝 真誠同行\n' + zcStatus.map(x => '・' + x).join('\n'));
  if (!pending.some(p => /【Threads/.test(p.body)) && tpStatus.items.length) parts.push('🧵 Threads 海巡／發文\n' + tpStatus.items.map(x => '・' + x).join('\n'));
  if (gasNote) parts.push(gasNote);
  const msg = parts.join('\n\n━━━━━━━━\n\n') + '\n\n' + verTag_();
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
    // 把摘要拆成幾區：劇本、數據、熱門歸納（劇本關鍵字）、GAS 更新、頻道改善建議（①–⑨）；「不確定」的內容不上圖卡
    const byLabel = {};
    const add = (label, list) => { if (list && list.length) byLabel[label] = (byLabel[label] || []).concat(list); };
    // 2026-12-11 使用者指示「每日回報訊息太長，改成簡易回報重點式，細節不用」：每個分類最多 2 行、每行約 45 字
    const clip = (t, n) => { const a = Array.from(String(t).replace(/\s+/g, ' ').trim()); n = n || 45; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
    const bullets = text => scSentences_(text).slice(0, 2).map(x => ({ num: '・', text: clip(x) }));
    const legacy = [];
    pending.forEach(p => {
      const ss = shenSummarySections_(p.body);
      if (!ss) { shenCardItems_(p.body).forEach(it => legacy.push(it)); return; }
      ss.forEach(x => {
        if (/建議/.test(x.label)) add('頻道改善建議', shenNumItems_(x.raw || x.text).filter(it => it.num).map(it => ({ num: it.num, text: clip(scSentences_(String(it.text).split('\n')[0])[0] || it.text) })));
        else if (/GAS/i.test(x.label)) add('GAS 更新', bullets(x.text));
        else if (/升級/.test(x.label)) add('系統升級', bullets(x.text));
        else if (/真誠同行/.test(x.label)) add('真誠同行', bullets(x.text));
        else if (/Threads|海巡/.test(x.label)) add('Threads 海巡／發文', bullets(x.text));
        else add(x.label, bullets(x.text));
      });
    });
    const leads = legacy.filter(it => it.lead);
    const kw = legacy.filter(it => it.muted && String(it.text).indexOf('劇本關鍵字') === 0);
    add('今日重點', leads.reduce((a, it) => a.concat(bullets(it.text)), []));
    add('頻道改善建議', legacy.filter(it => it.num).map(it => ({ num: it.num, text: it.text })));
    const kwText = kw.length ? String(kw[0].text) : kwLine;
    if (kwText) add('熱門歸納', [{ num: '・', text: clip('搜尋字詞：' + kwText.replace(/^劇本關鍵字[^：]*：/, '').split('、').map(x => x.trim()).filter(Boolean).slice(0, 3).join('、')) }]);
    // GAS 更新：摘要沒寫就從 GitHub 查最近 24 小時 line-bot/ 的更動；有檔案要手動貼上時加一行提醒
    if (!byLabel['GAS 更新']) add('GAS 更新', gasChanges === null ? [{ num: '・', text: '查不到 GitHub 的更動紀錄。' }]
      : gasChanges.length ? gasChanges.map(x => ({ num: '・', text: clip(x.replace(/\s*\(#\d+\)$/, '')) })) : [{ num: '・', text: '沒有更動' }]);
    if (gasNote) byLabel['GAS 更新'].unshift({ num: '・', text: '有 GS 檔要手動貼上，見下方文字訊息' });
    // 系統升級（2026-12-17）：摘要沒寫就列最近 24 小時合併、掛「系統升級」標籤的 PR
    if (!byLabel['系統升級']) add('系統升級', sysUp === null ? [{ num: '・', text: '查不到 GitHub 的升級紀錄。' }]
      : sysUp.items.length ? sysUp.items.map(x => ({ num: '・', text: clip(x.replace(/\s*\(#\d+\)$/, '')) })) : [{ num: '・', text: '沒有升級' }]);
    // 真誠同行（2026-12-06）：摘要沒寫就用 zhenchenStatus_() 的上架狀態與數據
    if (!byLabel['真誠同行'] && zcStatus.length) add('真誠同行', zcStatus.map(x => ({ num: '・', text: clip(x, 60) })));
    // Threads 海巡（2026-12-10）：摘要沒寫就讀海巡資料庫「每日回報」最後一列
    if (!byLabel['Threads 海巡／發文'] && tpStatus.items.length) add('Threads 海巡／發文', tpStatus.items.map(x => ({ num: '・', text: x })));
    if (!byLabel['小莫任務'] && museStatus.length) add('小莫任務', museStatus);
    // 2026-12-20：小莫回報一天一次，併入每日回報（不再每則推圖卡）
    const museRep = museDailyLines_();
    if (museRep.length) add('小莫回報', museRep);
    // 2026-12-20：數據區第一行放每天實際的頻道總觀看（與 EP 數據並列）
    if (chanSt && chanSt.views && chanSt.views !== '—') byLabel['數據'] = [{ num: '・', text: '頻道總觀看 ' + chanSt.views + ' 次' }].concat(byLabel['數據'] || []);
    if (!byLabel['劇本'] && !scriptReady) add('劇本', [{ num: '・', text: '今天的劇本摘要還沒好，會放進下一次的每日回報' }]);
    const ORDER = ['今日重點', '劇本', '數據', '熱門歸納', '真誠同行', 'Threads 海巡／發文', '小莫任務', '小莫回報', 'GAS 更新', '系統升級', '頻道改善建議'];
    Object.keys(byLabel).forEach(l => { byLabel[l] = byLabel[l].slice(0, 2); });
    const labels = Object.keys(byLabel).sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
    const sections = labels.map(l => ({ label: l, items: byLabel[l] }));
    if (!labels.some(l => l !== 'GAS 更新' && l !== '系統升級' && l !== '真誠同行' && l !== 'Threads 海巡／發文' && l !== '小莫任務' && l !== '小莫回報')) sections.unshift({ label: '今日重點', items: [{ text: '今天還沒有新的與神對話迭代建議。' }] });
    const dateLine = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy 年 M 月 d 日') + ' ・ 每日回報';
    const plat = platformSections_(chanSt, sections, tpStatus, zcStatus, museStatus, sysUp, gasChanges, ytNote);
    const pages = scPages_(plat.stats, plat.sections, dateLine);
    const pngs = pages.map((p, i) => layoutPng_(scPageLayout_(p), '每日回報_' + today + '_' + (i + 1) + '.png')).filter(Boolean);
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
function museStatusLines_() {
  try {
    const root = DriveApp.getFolderById(MUSE_HANDOFF_FOLDER_ID_);
    const listOf_ = name => {
      const it = root.getFoldersByName(name);
      if (!it.hasNext()) return [];
      const out = [];
      const fi = it.next().getFiles();
      while (fi.hasNext()) { const f = fi.next(); out.push({ base: f.getName().replace(/\.md$/i, '').replace(/_(回報|驗收)$/, ''), file: f }); }
      return out;
    };
    const tasks = listOf_('任務單'), reps = listOf_('回報'), accs = listOf_('驗收');
    const repSet = new Set(reps.map(r => r.base));
    const accResult = {};
    accs.forEach(a => {
      const txt = a.file.getBlob().getDataAsString('UTF-8');
      accResult[a.base] = txt.lastIndexOf('通過') > txt.lastIndexOf('退回') ? '已完成' : '退回';
    });
    const st = { 新任務: [], 待驗收: [], 已完成: [], 退回: [] };
    tasks.forEach(t => {
      const r = accResult[t.base];
      if (r === '已完成') st.已完成.push(t.base);
      else if (r === '退回') st.退回.push(t.base);
      else if (repSet.has(t.base)) st.待驗收.push(t.base);
      else st.新任務.push(t.base);
    });
    if (!tasks.length) return [];
    const clip_ = t => { const a = Array.from(String(t)); return a.length > 45 ? a.slice(0, 44).join('') + '…' : a.join(''); };
    const lines = [{ num: '・', text: `新任務 ${st.新任務.length}｜待驗收 ${st.待驗收.length}｜已完成 ${st.已完成.length}｜退回 ${st.退回.length}` }];
    const open = [].concat(st.退回.map(x => '退回：' + x), st.待驗收.map(x => '待驗收：' + x), st.新任務.map(x => '新任務：' + x));
    if (open.length) lines.push({ num: '・', text: clip_(open[0]) });
    return lines;
  } catch (e) {
    console.error('小莫任務狀態讀取失敗：' + e);
    return [{ num: '・', text: '查不到小莫的交接資料夾。' }];
  }
}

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
function gasStampShenDaily_() { return '8a0e8c6'; }
