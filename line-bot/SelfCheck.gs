/* ============ 小乖自我檢查（2026-12-23 彥彬卡片「確認修改（四項都改）」）============
   跟著 ytUploadNow 每 15 分鐘呼叫 selfCheck_()，一輪最多做一件事，每件每天一次：
   1 備份：主試算表每天複製一份到雲端「小乖試算表備份」，留最近 7 天，舊的移到垃圾桶。
   2 貼文核對：近 14 天發過的 IG、Threads、FB 貼文還在不在，不見就通知（不自動重發）。
   3 缺片提醒：晚上 6 點後查明天 12:00、21:00（試行期間 18:00）有沒有排好影片，沒有就提醒。
   4 工作有沒有跑：上午 10 點後查每天該跑的工作今天有沒有留下紀錄，11 點還缺才通知。
   通知只走 Telegram，不用 LINE 額度。每件一天最多試 3 次。 */
const SC_TRIES_ = 3;
const SC_DAY_MS_ = 86400000;
const SC_BK_KEEP_ = 7;
const SC_BK_FOLDER_ = '小乖試算表備份';
const SC_BK_PRE_ = '彥彬特助小乖 備份 ';
const SC_POST_DAYS_ = 14;
const SC_LOG_SINCE_ = Date.parse('2026-12-20T00:00:00+08:00');   // 更早的 IG 缺漏已回報過，不重複通知
const SC_JOBS_ = [
  { key: 'gap', name: '缺片提醒', from: 18, wait: 30, run: st => scGap_(st) },
  { key: 'post', name: '貼文核對', from: 10, wait: 60, run: () => scPosts_() },
  { key: 'beat', name: '每日工作有沒有跑', from: 10, wait: 30, run: () => scBeat_() },
  { key: 'bak', name: '試算表備份', from: 4, wait: 60, run: () => scBackup_() },
];

function scFmt_(ms, f) { return Utilities.formatDate(new Date(ms), 'Asia/Taipei', f); }
// 試算表顯示的台北時間（「2026-12-22 5:06」也可以）→ 毫秒；看不懂回傳 0
function scParse_(s) {
  const m = /^(\d{4}-\d\d-\d\d) (\d{1,2}):(\d\d)/.exec(String(s || ''));
  return m ? Date.parse(m[1] + 'T' + ('0' + m[2]).slice(-2) + ':' + m[3] + ':00+08:00') : 0;
}
// 只傳 Telegram；沒送成功就丟出錯誤，讓這件事稍後重試
function scTell_(text) {
  if (nightHold_(text)) return;
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (!tg || !tgSend_(tg, text)) throw new Error('Telegram 通知沒有送出');
}

function selfCheck_() {
  const now = Date.now(), day = scFmt_(now, 'yyyy-MM-dd'), hour = Number(scFmt_(now, 'H'));
  let st = {};
  try { st = JSON.parse(prop_('SELFCHECK') || '{}'); } catch (e) { st = {}; }
  if (st.day !== day) st = { day: day };
  const job = SC_JOBS_.find(j => { const s = st[j.key] || {}; return hour >= j.from && !s.ok && (s.n || 0) < SC_TRIES_ && now >= (s.next || 0); });
  if (!job) return '沒有要做的檢查';
  const s = st[job.key] = st[job.key] || {};
  // 先記次數再做：中途超過執行時間也算一次，不會整天一直重跑
  s.n = (s.n || 0) + 1; s.next = now + job.wait * 60000;
  setProp_('SELFCHECK', JSON.stringify(st));
  let out = '';
  try {
    out = job.run(s);
    if (out === null) { s.n--; out = '稍後再查'; } else s.ok = 1;   // null＝還不能判斷，不算次數
  } catch (e) {
    out = '失敗（第 ' + s.n + ' 次）：' + netSafe_((e && e.message) || e).slice(0, 200);
    console.error(job.name + out);
    if (s.n >= SC_TRIES_) { try { scTell_('⚠️ 小乖的「' + job.name + '」今天試了 ' + s.n + ' 次都沒成功，明天會再試。\n' + out); } catch (e2) { console.error(e2); } }
  }
  setProp_('SELFCHECK', JSON.stringify(st));
  return job.name + '：' + out;
}

/* ---- 1 主試算表備份 ---- */
function scBackupFolder_(src) {
  const id = prop_('SC_BK_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { console.error('備份資料夾讀不到，重新建立：' + e); } }
  const ps = src.getParents(), f = (ps.hasNext() ? ps.next() : DriveApp.getRootFolder()).createFolder(SC_BK_FOLDER_);
  setProp_('SC_BK_FOLDER_ID', f.getId());
  return f;
}
// 備份檔（只認程式取的檔名；彥彬改過名字的檔案不會被清掉），新的在前
function scBackupList_(folder) {
  const out = [], it = folder.getFiles();
  while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf(SC_BK_PRE_) === 0 && /^\d{4}-\d\d-\d\d$/.test(f.getName().slice(SC_BK_PRE_.length))) out.push(f); }
  return out.sort((a, b) => (a.getName() < b.getName() ? 1 : -1));
}
function scBackup_() {
  const src = DriveApp.getFileById(prop_('SHEET_ID')), folder = scBackupFolder_(src), name = SC_BK_PRE_ + scFmt_(Date.now(), 'yyyy-MM-dd');
  const copy = scBackupList_(folder).find(f => f.getName() === name) || src.makeCopy(name, folder);
  // 打開備份確認分頁都在，才算成功、才清舊的
  const want = ss_().getSheets().length, got = SpreadsheetApp.openById(copy.getId()).getSheets().length;
  if (got < want) { copy.setTrashed(true); throw new Error('備份只有 ' + got + ' 個分頁，原本有 ' + want + ' 個'); }
  const old = scBackupList_(folder).slice(SC_BK_KEEP_);
  old.forEach(f => f.setTrashed(true));
  return '完成，' + got + ' 個分頁' + (old.length ? '，移走舊備份 ' + old.length + ' 份' : '');
}

/* ---- 2 貼文核對 ---- */
// 各平台現在查得到的貼文 [{id, at}]；partial＝有一部分讀不到
function scListPosts_(p) {
  const to = (d, t) => (d.data || []).map(x => ({ id: String(x.id), at: Date.parse(x[t]) }));
  if (p === 'ig') return { list: to(igCall_('get', prop_('IG_USER') + '/media', { fields: 'id,timestamp', limit: 50 }), 'timestamp') };
  if (p === 'th') return { list: to(thCall_('get', 'me/threads', { fields: 'id,timestamp', limit: 100 }), 'timestamp') };
  let list = [];
  const fails = [];
  ['video_reels', 'videos'].forEach(edge => {
    try { list = list.concat(to(fbCall_('get', prop_('FB_PAGE') + '/' + edge, { fields: 'id,created_time', limit: 50 }), 'created_time')); } catch (e) { fails.push(e.message); }
  });
  if (fails.length === 2) throw new Error(fails[0]);
  return { list: list, partial: fails.length > 0 };
}
// 用貼文 ID 直接再查一次：there 還在、gone 平台說不存在、unknown 其他原因（連線、權限），不當成不見
function scPostState_(p, id) {
  const host = p === 'ig' ? igHost_() : p === 'th' ? 'https://graph.threads.net/v1.0/' : 'https://graph.facebook.com/' + IG_VER + '/';
  const token = prop_(p === 'ig' ? 'IG_TOKEN' : p === 'th' ? 'TH_TOKEN' : 'FB_TOKEN');
  let res;
  try { res = netFetch_(host + id + '?fields=id&access_token=' + encodeURIComponent(token), { muteHttpExceptions: true }); } catch (e) { return 'unknown'; }
  const j = netJson_(res);
  if (res.getResponseCode() === 200 && j.id) return 'there';
  const e = j.error || {};
  return Number(e.error_subcode) === 33 || /does not exist/i.test(String(e.message || '')) ? 'gone' : 'unknown';
}
// 以前記過的貼文（「社群成效」分頁）與發佈成功的紀錄（「社群發佈紀錄」分頁），都只看近 14 天
function scKnownPosts_(name, since) {
  const sh = ss_().getSheetByName(SS_SHEET_), map = {};
  const n = sh ? Math.min(1500, sh.getLastRow() - SS_FIRST_ROW_ + 1) : 0;
  if (n > 0) sh.getRange(SS_FIRST_ROW_, 1, n, SS_COLS_.length).getDisplayValues().forEach(r => {
    const id = String(r[13]).replace(/^'/, ''), at = scParse_(r[4]);
    if (r[1] === name && id && r[12] && at >= since && !map[id]) map[id] = { id: id, at: at, label: (r[2] + ' ' + r[3]).trim() || String(r[12]).slice(0, 18) };
  });
  return Object.keys(map).map(k => map[k]);
}
function scSentLogs_(name, since) {
  const sh = ss_().getSheetByName('社群發佈紀錄');
  const last = sh ? sh.getLastRow() : 0, n = Math.min(500, last - 1);
  if (n < 1) return [];
  return sh.getRange(last - n + 1, 1, n, 5).getDisplayValues()
    .filter(r => r[1] === name && /^成功/.test(r[4])).map(r => ({ at: scParse_(r[0]), label: socShortName_(r[2]) }))
    .filter(x => x.at >= Math.max(since, SC_LOG_SINCE_) && x.at < Date.now() - 2 * 3600000);
}
// 比對一個平台，回傳 { miss: [{key, at, label}], total, unknown }
function scComparePosts_(p, since) {
  const name = SOC[p].name, cur = scListPosts_(p), known = scKnownPosts_(name, since), here = {};
  cur.list.forEach(x => { here[x.id] = true; });
  const miss = [];
  let unknown = 0;
  known.filter(x => !here[x.id]).slice(0, 20).forEach(x => {
    const s = scPostState_(p, x.id);
    if (s === 'gone') miss.push({ key: p + x.id, at: x.at, label: x.label });
    else if (s === 'unknown') unknown++;
  });
  // 發佈紀錄寫成功、但從來沒有被記到的貼文：紀錄時間比貼文時間晚幾分鐘，用時間對
  const near = (list, t) => list.some(x => x.at > t - 40 * 60000 && x.at < t + 10 * 60000);
  if (!cur.partial) scSentLogs_(name, since).filter(x => !near(cur.list, x.at) && !near(known, x.at)).forEach(x => miss.push({ key: p + x.at, at: x.at, label: x.label }));
  return { miss: miss, total: known.length, unknown: unknown };
}
function scPosts_() {
  const since = Date.now() - SC_POST_DAYS_ * SC_DAY_MS_ + 3600000;
  let told = [];
  try { told = JSON.parse(prop_('SC_POST_TOLD') || '[]'); } catch (e) { told = []; }
  const lines = [], fresh = [], logs = [], errs = [];
  ['ig', 'th', 'fb'].filter(p => SOC[p].ok()).forEach(p => {
    let r;
    try { r = scComparePosts_(p, since); } catch (e) { errs.push(SOC[p].name + ' 讀不到：' + netSafe_(e.message).slice(0, 80)); return; }
    const add = r.miss.filter(x => told.indexOf(x.key) < 0);
    add.forEach(x => { fresh.push(x.key); lines.push('・' + SOC[p].name + '｜' + x.label + '（' + scFmt_(x.at, 'MM/dd HH:mm') + ' 發）'); });
    logs.push([p, '近 14 天 ' + r.total + ' 則，' + (r.miss.length ? r.miss.length + ' 則不見：' + r.miss.map(x => x.label).join('、') : '沒有發現不見') + (r.unknown ? '；' + r.unknown + ' 則暫時無法確認' : '')]);
  });
  if (lines.length) {
    scTell_('⚠️ 有 ' + lines.length + ' 則貼文在平台上查不到了：\n' + lines.slice(0, 15).join('\n') + '\n如果是你自己刪的，不用理會。小乖不會自動重發。');
    setProp_('SC_POST_TOLD', JSON.stringify(told.concat(fresh).slice(-150)));
  }
  if (errs.length) throw new Error(errs.join('；'));
  logs.forEach(x => socSheetLog_(x[0], '貼文核對', 0, x[1]));
  return logs.map(x => SOC[x[0]].name + x[1]).join('；');
}

/* ---- 3 缺片提醒 ---- */
// 「雲端影片紀錄」裡各系列的待上傳支數與最新集數
function scStock_() {
  const sh = ss_().getSheetByName(CV_SHEET_), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(r => {
    const o = out[r[0]] = out[r[0]] || { wait: 0, ep: 0 }, m = /^EP(\d+)$/.exec(r[1]);
    if (!m) return;
    if (r[3] === '待上傳') o.wait++;
    o.ep = Math.max(o.ep, Number(m[1]));
  });
  return out;
}
function scGap_() {
  const t = Date.now() + SC_DAY_MS_, day = scFmt_(t, 'yyyy-MM-dd'), slots = ytScheduledSlots_(), stock = scStock_();
  // 2026-12-29：神對話與解心結隔天輪流，不是自己的那天不算缺片（解心結只在它輪到的那天才檢查）
  // 2026-12-31：解心結那天雲端有解心結影片才查解心結；沒有的話，那天照規則改由與神對話補（17:00 後）
  const own = ytDayOwner_(day), jxDay = own === '解心結' && ytJxWaiting_();
  const gaps = [['真誠同行', '真誠同行'], ['神對話', '與神對話'], ['解心結', '解心結']].map(x => ({ cat: x[0], show: x[1], hour: ytSlotHour_(x[0], YT_UP_CATS_[x[0]].hour, day), base: YT_UP_CATS_[x[0]].hour, s: stock[x[0]] || { wait: 0, ep: 0 } }))
    .filter(x => x.cat === '解心結' ? jxDay : !(own === '解心結' && jxDay && x.cat === '神對話'))
    .filter(x => !ytSlotTaken_(slots, x.base, day, x.cat));
  if (!gaps.length) return '明天的影片都排好了';
  // 還有影片在排隊上傳：晚上 9 點半前先等，下一輪再看
  if (gaps.some(x => x.s.wait) && Number(scFmt_(Date.now(), 'Hmm')) < 2130) return null;
  scTell_('🎬 明天（' + scFmt_(t, 'MM/dd') + '）還沒有影片：\n' + gaps.map(x => '・' + x.show + ' ' + x.hour + ':00' + (x.s.ep ? '，雲端最新到 EP' + ('0' + x.s.ep).slice(-Math.max(2, String(x.s.ep).length)) : '') +
    (x.s.wait ? '（有 ' + x.s.wait + ' 支待上傳，還沒排到明天）' : '')).join('\n') + '\n影片放進「' + YT_UP_FOLDER_NAME_ + '」對應的資料夾就會自動上傳，時段後 30 分鐘內放進去都算當天。');
  return '已提醒：' + gaps.map(x => x.show).join('、');
}

/* ---- 4 每日工作有沒有跑 ---- */
// 只查「每天一定會留下紀錄」的工作；封面、劇本頁沒有新內容時本來就不會有紀錄，不列入
function scBeatMissing_(day) {
  const cells = (name, a1) => { const sh = ss_().getSheetByName(name); return sh ? sh.getRange(a1).getDisplayValues() : []; };
  const tail = (name, cols) => { const sh = ss_().getSheetByName(name), last = sh ? sh.getLastRow() : 0, n = Math.min(10, last); return n ? sh.getRange(last - n + 1, 1, n, cols).getDisplayValues() : []; };
  const today = s => String(s || '').indexOf(day) >= 0, miss = [];
  if (prop_('CHAN_DAILY') !== 'off' && !tail('頻道數據紀錄', 1).some(r => today(r[0]))) miss.push('頻道數據（9:15）沒有今天的紀錄');
  if (!tail('神對話每日摘要', 2).some(r => today(r[0]) && r[1])) miss.push('劇本迭代（2:19）沒有今天的摘要');
  if (!tail('推送紀錄', 4).some(r => today(r[0]) && (r[2] === '成功' || r[3] === '成功'))) miss.push('每日回報（9:30）沒有送出');
  if (!cells('TikTok成效', 'B2').some(r => today(r[0]))) miss.push('TikTok 成效（1:41）今天沒有更新');
  cells('社群成效', 'A2:B4').forEach(r => { const p = { IG: 'ig', Threads: 'th', FB: 'fb' }[r[0]]; if (p && SOC[p].ok() && !(/^正常/.test(r[1]) && today(r[1]))) miss.push(r[0] + ' 成效：' + (/^正常/.test(r[1]) ? '今天沒有更新' : r[1].slice(0, 80))); });
  const rep = String((cells('劇本優化日報', 'B5')[0] || [''])[0]);
  if (/找不到|讀不到|失敗/.test(rep)) miss.push('劇本優化日報：' + rep.slice(0, 80));
  return miss;
}
function scBeat_() {
  const now = Date.now(), miss = scBeatMissing_(scFmt_(now, 'yyyy-MM-dd'));
  if (!miss.length) return '今天該跑的都跑了';
  if (Number(scFmt_(now, 'H')) < 11) return null;   // 可能只是晚一點，11 點再確認一次
  scTell_('🔎 今天有 ' + miss.length + ' 件每日工作沒有完成：\n' + miss.map(x => '・' + x).join('\n'));
  return '已提醒：' + miss.join('、');
}

// 手動執行用（編輯器下拉選單）：接著做今天還沒做的檢查
function runSelfCheck() { return selfCheck_(); }
