// Threads 每日原創串（2026-12-15 使用者指示：每晚 19:00 自動發一則生活化、提問式的原創主串＋一則延伸回覆，不需人工批准）
// 發文走 Meta 官方 Threads API（thCall_／thPublish_，金鑰沿用「設定 Threads金鑰」）。
// 每天 19:00（台北）由觸發器 thDailyRun 執行；ytUploadNow 每 15 分鐘順便確認觸發器存在。
// 結果記在指令碼屬性 TH_DAILY_LAST，每日回報的「Threads 海巡／發文」分類會讀取；失敗才馬上通知。

const TH_DAILY_HOUR = 19;
const TH_DAILY_RECENT_N = 14;   // 記住最近 14 則主題，避免重複

// 2026-12-15 使用者指示「不要整點發，要範圍發文」：每天 18:30 排定當天 19:05–19:55 之間的隨機一個時間發文。
// 舊版固定 19:00 的觸發器在第一次部署時刪掉（TH_DAILY_VER）。
function thDailyEnsure_() {
  if (prop_('TH_DAILY_VER') !== 'range-1') {
    ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'thDailyRun' || t.getHandlerFunction() === 'thDailyPlan').forEach(t => ScriptApp.deleteTrigger(t));
    ScriptApp.newTrigger('thDailyPlan').timeBased().everyDays(1).atHour(18).nearMinute(30).inTimezone(TZ).create();
    setProp_('TH_DAILY_VER', 'range-1');
    return;
  }
  const have = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'thDailyPlan').length;
  if (have < 1) ScriptApp.newTrigger('thDailyPlan').timeBased().everyDays(1).atHour(18).nearMinute(30).inTimezone(TZ).create();
}

// 18:30 觸發：排定今天 19:05–19:55（台北）之間的隨機時間，一次性觸發 thDailyRun
function thDailyPlan() {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (prop_('TH_DAILY_DAY') === today) return 'already_posted';
  const start = Date.parse(today + 'T19:05:00+08:00');
  const target = start + Math.floor(Math.random() * 50 * 60000);
  ScriptApp.newTrigger('thDailyRun').timeBased().at(new Date(target)).create();
  setProp_('TH_DAILY_PLAN', Utilities.formatDate(new Date(target), TZ, 'HH:mm'));
  return 'planned';
}

// 用 OpenAI 寫一組「主串＋延伸回覆」；最近的主題不重複。回傳 { main, reply }
function thDailyWrite_(today, weekday) {
  let recent = [];
  try { recent = JSON.parse(prop_('TH_DAILY_RECENT') || '[]'); } catch (e) { recent = []; }
  const system = [
    '你是「彥彬｜生活筆記」在 Threads 的寫作助手，用繁體中文（台灣用語）寫。',
    '風格：像朋友聊天，生活化、真實、溫和，不說教、不推銷、不提任何產品、不談投資賺錢或健康功效、不用 hashtag、表情符號最多一個。',
    '時間：今天是 ' + today + '（' + weekday + '）晚上 ' + TH_DAILY_HOUR + ' 點，寫的是晚上的生活情境。',
    '主串（main）：50 到 120 字，描寫一個生活小情境或觀察，最後用一個具體、容易回答的提問結尾，讓人想留言。',
    '延伸回覆（reply）：作者本人接在主串下的第一則留言，30 到 80 字，寫自己實際的一個做法或想法，回應主串的情境，不要把問題完整答完。',
    '不要重複下列最近寫過的題材：' + (recent.length ? recent.join('｜') : '（無）'),
    '只輸出 JSON，格式：{"main":"主串","reply":"延伸回覆"}',
  ].join('\n');
  const raw = callOpenAI_(system, [{ role: 'user', content: '寫今天晚上的一組主串與延伸回覆。' }], true, null, { temperature: 0.9, maxTokens: 800 });
  const j = JSON.parse(raw);
  const main = String(j.main || '').trim(), reply = String(j.reply || '').trim();
  if (main.length < 15 || reply.length < 8) throw new Error('AI 寫出的內容太短，重新產生');
  return { main: main, reply: reply };
}

// 排定的時間到了：寫文 → 發主串 → 發延伸回覆。同一天只發一次。
function thDailyRun() {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (prop_('TH_DAILY_DAY') === today) return 'already_posted';
  const tg = prop_('TG_OWNER_CHAT_ID'), line = prop_('OWNER_USER_ID');
  const tell = text => { try { tg ? tgSend_(tg, text) : line && lineApi_('push', { to: line, messages: [{ type: 'text', text: text }] }); } catch (e) { console.error('通知失敗：' + e); } };
  const th = prop_('TH_USER');
  if (!th || !prop_('TH_TOKEN')) { tell('🧵 每晚原創串沒發：還沒設定 Threads 金鑰（傳「設定 Threads金鑰」）。'); return 'no_key'; }
  const weekday = WEEK[Number(Utilities.formatDate(new Date(), TZ, 'u')) % 7];
  let w = null, lastErr = '';
  for (let i = 0; i < 2 && !w; i++) {   // AI 寫文失敗先重試一次
    try { w = thDailyWrite_(today, weekday); } catch (e) { lastErr = String(e && e.message || e); console.error('Threads 原創串寫文失敗（第 ' + (i + 1) + ' 次）：' + lastErr); }
  }
  if (!w) { setProp_('TH_DAILY_DAY', today); tell('🧵 今晚的 Threads 原創串沒發成：寫文失敗（' + noTok_(lastErr).slice(0, 120) + '）。'); return 'write_failed'; }
  setProp_('TH_DAILY_DAY', today);   // 先標記，避免重試時重複發
  let link = '';
  try {
    const rc = thCall_('post', th + '/threads', { media_type: 'TEXT', text: thText_(w.main) });
    link = thPublish_(rc.id, w.reply);   // 延伸回覆在 thPublish_ 內發（失敗會排進佇列補）
  } catch (e) {
    const msg = noTok_(String(e && e.message || e)).slice(0, 160);
    console.error('Threads 原創串發文失敗：' + msg);
    socSheetLog_('th', '每日原創串', 0, '失敗：' + msg);
    setProp_('TH_DAILY_DAY', '');
    if (prop_('TH_DAILY_RETRIED') !== today) {   // 發文失敗先自動再試一次（10 分鐘後），兩次都失敗才通知
      setProp_('TH_DAILY_RETRIED', today);
      ScriptApp.newTrigger('thDailyRun').timeBased().after(10 * 60 * 1000).create();
      return 'retry_scheduled';
    }
    setProp_('TH_DAILY_DAY', today);   // 今天不再自動重試
    tell('🧵 今晚的 Threads 原創串發文失敗（已自動重試一次）：' + msg);
    return 'post_failed';
  }
  const recent = (() => { try { return JSON.parse(prop_('TH_DAILY_RECENT') || '[]'); } catch (e) { return []; } })();
  recent.push(w.main.slice(0, 40));
  setProp_('TH_DAILY_RECENT', JSON.stringify(recent.slice(-TH_DAILY_RECENT_N)));
  setProp_('TH_DAILY_LAST', JSON.stringify({ date: today, main: w.main.slice(0, 60), reply: w.reply.slice(0, 40), link: link }));
  socSheetLog_('th', '每日原創串', 0, '已發：' + w.main.slice(0, 40) + (link ? '（' + link + '）' : ''));
  return 'posted';
}

// 每日回報用：昨天（或最近一次）原創串的狀態，回傳幾行文字
function thDailyStatusLines_() {
  let last = null;
  try { last = JSON.parse(prop_('TH_DAILY_LAST') || 'null'); } catch (e) { last = null; }
  if (!last) return [];
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const yest = Utilities.formatDate(new Date(Date.now() - 86400000), TZ, 'yyyy-MM-dd');
  if (last.date !== today && last.date !== yest) return [];
  return ['原創串 ' + (last.date === today ? '今晚' : '昨晚') + ' 19:00 已發：' + last.main.slice(0, 30) + '…（含延伸回覆）'];
}
