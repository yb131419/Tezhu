/**
 * 用量與耗損紀錄（2026-12-21）
 * 每次呼叫 OpenAI、Gemini、YouTube 配額時記一筆；在 LINE 或 Telegram 輸入「用量」看報表。
 * 全部存在一個指令碼屬性 USAGE_JSON，只留近 10 天，避免超過屬性大小上限。
 * 注意：這裡記的是「呼叫次數」與「配額單位」，OpenAI 的金額請到 OpenAI 後台帳單看。
 */
const USAGE_KEEP_DAYS_ = 10;

function usageToday_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'); }

// 記一筆：feature 是功能名稱，svc 是服務（例如 OpenAI次數、YouTube配額），n 是數量
function usageAdd_(feature, svc, n) {
  try {
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const props = PropertiesService.getScriptProperties();
      const all = JSON.parse(props.getProperty('USAGE_JSON') || '{}');
      const day = usageToday_();
      const d = all[day] || (all[day] = {});
      const key = feature + '|' + svc;
      d[key] = (d[key] || 0) + (Number(n) || 1);
      Object.keys(all).sort().slice(0, -USAGE_KEEP_DAYS_).forEach(k => delete all[k]);
      setProp_('USAGE_JSON', JSON.stringify(all));   // 2027-01-02 改用 setProp_：超過單一屬性上限時自動分段，不再丟錯停寫
    } finally { lock.releaseLock(); }
  } catch (err) { console.error('用量紀錄失敗：' + err.message); }
}

// OpenAI 回應：記次數，若回應有 usage.total_tokens 也記字數（tokens）
function usageOpenAI_(feature, data) {
  usageAdd_(feature, 'OpenAI次數', 1);
  const tk = data && data.usage && data.usage.total_tokens;
  if (tk) usageAdd_(feature, 'OpenAI tokens', tk);
}

// 報表：今天與近 7 天，依功能列出；附改善方案
function usageReport_() {
  const all = JSON.parse(prop_('USAGE_JSON') || '{}');
  const today = usageToday_();
  const days = Object.keys(all).sort().slice(-7);
  const sumOf = ds => { const t = {}; ds.forEach(d => Object.keys(all[d] || {}).forEach(k => { t[k] = (t[k] || 0) + all[d][k]; })); return t; };
  const td = sumOf([today]), wk = sumOf(days);
  const feats = {};
  Object.keys(wk).forEach(k => {
    const [f, s] = k.split('|');
    (feats[f] = feats[f] || {})[s] = [td[k] || 0, wk[k]];
  });
  const names = Object.keys(feats).sort();
  let out = '📊 小乖用量（台北時間）\n今天／近 7 天\n';
  if (!names.length) out += '\n還沒有紀錄，之後使用就會開始累計。\n';
  names.forEach(f => {
    out += '\n【' + f + '】\n';
    Object.keys(feats[f]).forEach(s => {
      const v = feats[f][s];
      out += '・' + s + '：' + v[0] + ' ／ ' + v[1] + '\n';
    });
  });
  const ytToday = td['YT上傳檢查|YouTube配額'] || 0;
  out += '\n🎬 YouTube 配額（今天，上限約 10,000）：' + ytToday + ' 單位（只計搜尋與上傳）\n';
  out += lineQuotaText_();
  out += '\n💡 改善方案\n';
  out += '1. 上傳檢查改用 playlistItems（1 單位）取代 search（100 單位），是最大的省額空間。\n';
  out += '2. 同一輪的 videos 查詢合併批次，減少重複呼叫。\n';
  out += '3. OpenAI、Gemini 的結果加快取，同一支影片或同一問題不重複計費。\n';
  out += '4. 逐字稿失敗時只重做失敗那段，不整支重跑。\n';
  out += '\n（OpenAI 金額請到 OpenAI 後台帳單看；以上數字是小乖記下的次數，不含非搜尋類的 YouTube 小呼叫。）';
  return out;
}

// LINE 官方帳號本月免費則數：查官方 quota 與 consumption（用同一個 Channel Access Token，不寫進程式）
function lineQuotaFetch_() {
  const h = { headers: { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') }, muteHttpExceptions: true };
  const get = u => { const r = netFetch_(u, h); if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode()); return netJson_(r); };   // 出錯就丟出去，不能當成「無上限」
  const q = get('https://api.line.me/v2/bot/message/quota');
  const c = get('https://api.line.me/v2/bot/message/quota/consumption');
  return { limit: q.type === 'limited' ? Number(q.value) : null, used: Number(c.totalUsage) || 0 };
}

function lineQuotaText_() {
  try {
    const q = lineQuotaFetch_();
    let s = '\n📮 LINE 官方帳號本月額度\n';
    s += q.limit ? ('上限 ' + q.limit + '／已用 ' + q.used + '／剩餘 ' + Math.max(0, q.limit - q.used) + '\n') : ('已用 ' + q.used + '（無上限方案）\n');
    if (q.limit && q.used >= q.limit * 0.8) s += '⚠️ 已用超過 80%，請留意月底前是否用完。\n';
    return s;
  } catch (err) { return '\n📮 LINE 額度查詢失敗：' + err.message + '\n'; }
}

// 把官方額度寫進主試算表「LINE用量」分頁第 2 列（每小時最多一次；第 1 列是標題）
function usageSyncLineQuota_() {
  try {
    const last = Number(prop_('LINE_QUOTA_SYNC_AT')) || 0;
    if (Date.now() - last < 3600000) return;
    setProp_('LINE_QUOTA_SYNC_AT', String(Date.now()));
    const q = lineQuotaFetch_();
    const ss = ss_();
    const sh = ss.getSheetByName('LINE用量') || ss.insertSheet('LINE用量');
    if (sh.getLastRow() === 0) sh.appendRow(['更新時間', '本月上限', '已用', '剩餘', '來源']);
    const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
    sh.getRange(2, 1, 1, 5).setValues([[now, q.limit == null ? '無上限' : q.limit, q.used, q.limit == null ? '' : Math.max(0, q.limit - q.used), 'LINE 官方 message/quota 與 consumption']]);
  } catch (err) { console.error('LINE 額度寫入試算表失敗：' + err.message); }
}

// 額度快照（存在 LINE_QUOTA_CACHE，一小時重抓一次；每送出一則主動推播就 +1）
function lineQuotaCache_() {
  let c = {};
  try { c = JSON.parse(prop_('LINE_QUOTA_CACHE') || '{}'); } catch (e) { c = {}; }
  if (!c.at || Date.now() - c.at > 3600000) {
    try { const q = lineQuotaFetch_(); c = { limit: q.limit, used: q.used, at: Date.now() }; setProp_('LINE_QUOTA_CACHE', JSON.stringify(c)); }
    catch (err) { console.error('LINE 額度查詢失敗：' + err.message); }
  }
  return c;
}
function lineQuotaCount_(n) {
  const c = lineQuotaCache_();
  c.used = (Number(c.used) || 0) + (Number(n) || 1);
  setProp_('LINE_QUOTA_CACHE', JSON.stringify(c));
}
// 本月 LINE 免費額度是否已用完（已用 ≥ 上限）
function lineQuotaExhausted_() {
  const c = lineQuotaCache_();
  return c.limit != null && Number(c.used) >= Number(c.limit);
}
// 剩下的額度夠不夠撐到月底：每天至少留 3 則給重要通知（每日回報、失敗、需要決定的事），再多留 5 則緩衝
function lineQuotaHasRoom_() {
  const c = lineQuotaCache_();
  if (c.limit == null || c.limit === undefined) return true;   // 無上限方案或查不到，就照常推
  const tpe = usageToday_();
  const y = Number(tpe.slice(0, 4)), m = Number(tpe.slice(5, 7)), d = Number(tpe.slice(8, 10));
  const lastDay = new Date(y, m, 0).getDate();
  const daysLeft = lastDay - d + 1;
  return (Number(c.limit) - (Number(c.used) || 0)) > daysLeft * 3 + 5;
}
