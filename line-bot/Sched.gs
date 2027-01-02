/**
 * 排程用量量測（2026-12-22）
 * 每個定時觸發器的執行次數與秒數記在 SCHED_STATS（每天歸零）；每小時由 museWatch（每 5 分鐘）寫進主試算表「排程用量」分頁。
 * 不推 LINE。OpenAI、Gemini、YouTube、LINE 的今日累計數字一併寫入同一列。
 */
// 觸發器入口：包一層量秒數，原本的函式改名為 NAME_body
function schedWrap_(name, fn) {
  const t0 = Date.now();
  try { return fn(); }
  finally { schedAdd_(name, (Date.now() - t0) / 1000); }
}

// 細項計時：把一次執行裡各步驟花的秒數分開記（只寫進「排程細項」分頁，不併入「排程用量」的合計）
const SCHED_PARTS_ = {};
function schedPart_(name, part, fn) {
  const t0 = Date.now();
  try { return fn(); }
  finally {
    const k = name + '|' + part, r = SCHED_PARTS_[k] || (SCHED_PARTS_[k] = { n: 0, s: 0 });
    r.n += 1; r.s += (Date.now() - t0) / 1000;
  }
}
// 併進今天的累計（呼叫時已經拿到鎖）
function schedPartsSave_(day) {
  const keys = Object.keys(SCHED_PARTS_);
  if (!keys.length) return;
  let p = {}; try { p = JSON.parse(prop_('SCHED_PARTS') || '{}'); } catch (e) { p = {}; }
  if (p.day !== day) p = { day: day, t: {} };
  keys.forEach(k => {
    const r = p.t[k] || (p.t[k] = [0, 0]);
    r[0] += SCHED_PARTS_[k].n;
    r[1] = Math.round((r[1] + SCHED_PARTS_[k].s) * 10) / 10;
    delete SCHED_PARTS_[k];
  });
  setProp_('SCHED_PARTS', JSON.stringify(p));
}

function schedAdd_(name, sec) {
  try {
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const day = usageToday_();
      let st = {}; try { st = JSON.parse(prop_('SCHED_STATS') || '{}'); } catch (e) { st = {}; }
      if (st.day !== day) {
        // 2026-12-22：跨日前先把前一天的統計寫進「排程用量」分頁，免得最後一小時的數字遺失
        if (st.day && st.t && Object.keys(st.t).length) schedFlushDay_(st.day, st.t);
        st = { day: day, t: {}, synced: st.synced || 0 };
      }
      const r = st.t[name] || (st.t[name] = { n: 0, s: 0 });
      r.n += 1;
      r.s = Math.round((r.s + sec) * 10) / 10;
      setProp_('SCHED_STATS', JSON.stringify(st));
      schedPartsSave_(day);
    } finally { lock.releaseLock(); }
  } catch (e) { console.error('排程量測失敗：' + e); }
}

// 把某一天的統計寫成分頁列（跨日時呼叫一次）
function schedFlushDay_(day, t) {
  try {
    const ss = ss_();
    const sh = ss.getSheetByName('排程用量') || ss.insertSheet('排程用量');
    if (sh.getLastRow() === 0) sh.appendRow(['時間', '日期', '觸發器', '今天次數', '今天總秒數', 'OpenAI次數', 'Gemini次數', 'YouTube配額', 'LINE則數']);
    let all = {}; try { all = JSON.parse(prop_('USAGE_JSON') || '{}'); } catch (e) { all = {}; }
    const u = all[day] || {};
    const sum = svc => Object.keys(u).filter(k => k.split('|')[1] === svc).reduce((a, k) => a + u[k], 0);
    const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
    const rows = Object.keys(t).sort().map(n => [now, day, n, t[n].n, t[n].s, sum('OpenAI次數'), sum('Gemini次數'), sum('YouTube配額'), sum('LINE則數')]);
    sheetAppend_(sh, rows);
  } catch (e) { console.error('排程用量跨日寫入失敗：' + e); }
}

// 每小時寫一次（不用等觸發器）
function schedSync_() {
  try {
    let st = {}; try { st = JSON.parse(prop_('SCHED_STATS') || '{}'); } catch (e) { st = {}; }
    if (Date.now() - (st.synced || 0) < 3600000) return;
    st.synced = Date.now();
    setProp_('SCHED_STATS', JSON.stringify(st));
    const ss = ss_();
    const sh = ss.getSheetByName('排程用量') || ss.insertSheet('排程用量');
    if (sh.getLastRow() === 0) sh.appendRow(['時間', '日期', '觸發器', '今天次數', '今天總秒數', 'OpenAI次數', 'Gemini次數', 'YouTube配額', 'LINE則數']);
    const today = usageToday_();
    let all = {}; try { all = JSON.parse(prop_('USAGE_JSON') || '{}'); } catch (e) { all = {}; }
    // 2027-01-02：用量屬性超過 80% 就提早只留最近 5 天，並把長度寫進試算表，方便看是不是快滿了
    const ulenBefore = JSON.stringify(all).length;
    if (ulenBefore > 7200) { Object.keys(all).sort().slice(0, -5).forEach(k => delete all[k]); setProp_('USAGE_JSON', JSON.stringify(all)); }
    sheetAppend_(sh, [[now0_(), today, '（用量屬性）', ulenBefore, ulenBefore > 7200 ? '已清舊資料' : '正常', '', '', '', '']]);
    const u = all[today] || {};
    const sum = svc => Object.keys(u).filter(k => k.split('|')[1] === svc).reduce((a, k) => a + u[k], 0);
    const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
    const day = st.day || today;
    const names = Object.keys(st.t || {}).sort();
    const rows = (names.length ? names : ['（今天還沒有觸發器執行）']).map(n => {
      const r = (st.t || {})[n] || { n: 0, s: 0 };
      return [now, day, n, r.n, r.s, sum('OpenAI次數'), sum('Gemini次數'), sum('YouTube配額'), sum('LINE則數')];
    });
    sheetAppend_(sh, rows);
    // 各步驟的秒數：每次整張覆蓋，只留今天
    let ps = {}; try { ps = JSON.parse(prop_('SCHED_PARTS') || '{}'); } catch (e) { ps = {}; }
    const psh = ss.getSheetByName('排程細項') || ss.insertSheet('排程細項');
    const prows = Object.keys(ps.t || {}).map(k => { const a = k.split('|'), r = ps.t[k]; return [now, ps.day, a[0], a[1], r[0], r[1], Math.round(r[1] / r[0] * 10) / 10]; }).sort((a, b) => b[5] - a[5]);
    psh.clearContents();
    psh.getRange(1, 1, prows.length + 1, 7).setValues([['時間', '日期', '觸發器', '步驟', '今天次數', '今天總秒數', '平均秒數']].concat(prows));
    // 功能別明細：今天各功能各服務的次數（看 OpenAI 等是哪個功能用掉的）
    const fsh = ss.getSheetByName('用量功能明細') || ss.insertSheet('用量功能明細');
    if (fsh.getLastRow() === 0) fsh.appendRow(['時間', '日期', '功能', '服務', '今天次數']);
    const frows = Object.keys(u).sort().map(k => { const p = k.split('|'); return [now, today, p[0], p[1], u[k]]; });
    sheetAppend_(fsh, frows);
  } catch (e) {
    console.error('排程用量寫入失敗：' + e);
    // 2027-01-02：失敗也寫進試算表（之前只寫 console，看不到）
    try { const sh2 = ss_().getSheetByName('排程用量'); if (sh2) sheetAppend_(sh2, [[now0_(), usageToday_(), '（寫入失敗）', String(e).slice(0, 200), '', '', '', '', '']]); } catch (e2) { console.error('寫失敗紀錄也失敗：' + e2); }
  }
}
function now0_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'); }

// 節流：距離上次執行超過 ms 毫秒才回傳 true（時間存在 THROTTLE_JSON，一個屬性）
function throttleDue_(key, ms) {
  let t = {}; try { t = JSON.parse(prop_('THROTTLE_JSON') || '{}'); } catch (e) { t = {}; }
  if (Date.now() - (t[key] || 0) < ms) return false;
  Object.keys(t).forEach(k => { if (Date.now() - t[k] > 7 * 86400000) delete t[k]; });   // 一週前的紀錄清掉，不讓屬性越來越大
  t[key] = Date.now();
  setProp_('THROTTLE_JSON', JSON.stringify(t));
  return true;
}

// 每天只做一次的檢查（分類資料夾、播放清單、頻道說明、只留最近 7 集）用：今天第一次呼叫回傳 true
function ytDailyDue_() {
  const day = usageToday_();
  if (prop_('YT_DAILY_DAY') === day) return false;
  setProp_('YT_DAILY_DAY', day);
  return true;
}

// 觸發器入口包裝（自動產生）
function checkReminders(...a) { return schedWrap_('checkReminders', () => checkReminders_body(...a)); }
function wmWatchFolder(...a) { return schedWrap_('wmWatchFolder', () => wmWatchFolder_body(...a)); }
function autoPostJob(...a) { return schedWrap_('autoPostJob', () => autoPostJob_body(...a)); }
function chanDailyJob(...a) { return schedWrap_('chanDailyJob', () => chanDailyJob_body(...a)); }
function kitJob(...a) { return schedWrap_('kitJob', () => kitJob_body(...a)); }
function igJob(...a) { return schedWrap_('igJob', () => igJob_body(...a)); }
function pdlTick(...a) { return schedWrap_('pdlTick', () => pdlTick_body(...a)); }
function priceSyncRun(...a) { return schedWrap_('priceSyncRun', () => priceSyncRun_body(...a)); }
function threadsPatrolLate(...a) { return schedWrap_('threadsPatrolLate', () => threadsPatrolLate_body(...a)); }
function shenDailyPush(...a) { return schedWrap_('shenDailyPush', () => shenDailyPush_body(...a)); }
function shenDailyCatchUp(...a) { return schedWrap_('shenDailyCatchUp', () => shenDailyCatchUp_body(...a)); }
function thTick(...a) { return schedWrap_('thTick', () => thTick_body(...a)); }
function ytsumRunJob(...a) { return schedWrap_('ytsumRunJob', () => ytsumRunJob_body(...a)); }
function ytUploadNow(...a) { return schedWrap_('ytUploadNow', () => ytUploadNow_body(...a)); }
function socCardReport(...a) { return schedWrap_('socCardReport', () => socCardReport_body(...a)); }
function socTokenCheck(...a) { return schedWrap_('socTokenCheck', () => socTokenCheck_body(...a)); }
function ytIgKick(...a) { return schedWrap_('ytIgKick', () => ytIgKick_body(...a)); }
function ytRetryThumbs(...a) { return schedWrap_('ytRetryThumbs', () => ytRetryThumbs_body(...a)); }
function museWatch(...a) { return schedWrap_('museWatch', () => museWatch_body(...a)); }
