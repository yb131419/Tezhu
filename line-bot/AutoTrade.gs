/* ============ 自動模擬單（只在 IG 模擬帳戶跑）============
   這個檔案要跟 Code.gs、Trade.gs 放在同一個 Apps Script 專案（新增一個分頁叫 AutoTrade）。

   策略（沿用 Trade.gs 同一套 4 小時規則，不另外發明）：
   - 進場：4 小時已收盤 K 線，EMA6 上穿 EMA21 且收盤在 EMA200 之上 → 做多；反過來 → 做空。
   - 出場：下單時就帶停損與停利（Trade.gs 的 TRADE_ITEMS：停利是停損的 2 倍），由 IG 自動平倉。
   - 數量：用各商品的預設數量（納指用「納指單位」設定），不加碼。

   安全規則（任何一條不符合就不下單）：
   1. 只在 TRADE_CFG 的 mode = practice、env 不是 live 時執行。真實帳戶永遠不會自動下單。
   2. 同一根 4 小時 K 線、同一個商品只進場一次；同一個商品已經有持倉就不再進場。
   3. 每天自動下單最多 AUTO_MAX_DAILY 筆，並且仍受 Trade.gs 的每日上限與同時持倉上限限制。
   4. 模擬帳戶淨值比開啟時少 AUTO_STOP_DD（20%）就自動關閉，並發通知。
   5. 已有待確認的手動提案時，這一輪不動作，避免搶掉你的提案。
   6. 語音不能開啟自動模擬；開啟要按「確認開啟自動模擬」。

   使用方式：在對話或交易面板按「🤖 自動模擬」看狀態與開關；或在編輯器執行 tradeAutoOn／tradeAutoOff。
   狀態存在 TRADE_STATE.auto（不新增指令碼屬性）。 */

const AUTO_MAX_DAILY = 3;     // 每天自動下單上限（筆）
const AUTO_STOP_DD = 0.2;     // 淨值回撤超過 20% 自動關閉

function tradeAutoOn() { console.log(tradeAutoSwitch_(true)); }
function tradeAutoOff() { console.log(tradeAutoSwitch_(false)); }

function tradeAutoState_() { return tradeState_().auto || {}; }
function tradeAutoSave_(patch) {
  const st = tradeState_();
  tradeSaveState_(Object.assign(st, { auto: Object.assign(st.auto || {}, patch) }));
}

// 只有 IG 模擬帳戶可以自動下單
function tradeAutoAllowed_() {
  if (tradeMode_() !== 'practice') return '交易模式不是「IG 模擬帳戶」（目前是 ' + tradeModeZh_() + '），自動模擬單不會執行。請把 TRADE_CFG 的 mode 設成 practice。';
  if (tradeCfg_().env === 'live') return 'TRADE_CFG 的 env 是 live，自動模擬單不會執行。請把 env 設成 demo。';
  return '';
}

// IG 帳戶淨值（餘額＋未實現損益）；取不到回傳 NaN
function tradeAutoEquity_() {
  try {
    const list = tradeFetch_('get', '/accounts', 1).accounts || [];
    const acc = list.filter(a => a.preferred)[0] || list[0];
    if (!acc || !acc.balance) return NaN;
    return Number(acc.balance.balance) + Number(acc.balance.profitLoss || 0);
  } catch (e) { return NaN; }
}

function tradeAutoSwitch_(on) {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'tradeAutoTick') ScriptApp.deleteTrigger(t); });
  if (!on) { tradeAutoSave_({ on: false }); return '⏸ 自動模擬單已關閉。'; }
  const why = tradeAutoAllowed_();
  if (why) { tradeAutoSave_({ on: false }); return '沒有開啟：' + why; }
  const eq = tradeAutoEquity_();
  const a = tradeAutoState_();
  tradeAutoSave_({
    on: true, since: a.since || Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm'),
    start: a.start > 0 ? a.start : (isFinite(eq) ? eq : null), seen: a.seen || {}, log: a.log || [],
  });
  ScriptApp.newTrigger('tradeAutoTick').timeBased().everyMinutes(15).create();
  return '▶️ 自動模擬單已開啟（IG 模擬帳戶），每 15 分鐘檢查一次訊號。' + (isFinite(eq) ? '\n起始淨值：' + eq.toFixed(2) : '\n（暫時取不到模擬帳戶淨值，報酬率會從下次取得時開始算）');
}

// 排程每 15 分鐘執行
function tradeAutoTick() {
  try {
    const a = tradeAutoState_();
    if (!a.on) return;
    const why = tradeAutoAllowed_();
    if (why) { tradeAutoSwitch_(false); tradeNotify_('🤖 自動模擬單已停止\n' + why); return; }
    const eq = tradeAutoEquity_();
    if (!(a.start > 0) && isFinite(eq)) tradeAutoSave_({ start: eq });
    if (a.start > 0 && isFinite(eq) && eq < a.start * (1 - AUTO_STOP_DD)) {
      tradeAutoSwitch_(false);
      tradeNotify_('🤖 自動模擬單已停止：淨值 ' + eq.toFixed(2) + '，比開啟時的 ' + a.start.toFixed(2) + ' 少了超過 ' + (AUTO_STOP_DD * 100) + '%。');
      return;
    }
    const cur = tradePending_();
    if (cur && cur.expires > Date.now()) return;   // 你有待確認的提案，先不動
    const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    const n = a.day === today ? Number(a.n) || 0 : 0;
    if (n >= AUTO_MAX_DAILY) return;
    const open = tradeOpenPositions_();
    tradeReconcile_(open);   // 順便比對停損停利，會發停損／停利通知
    if (open.length >= TRADE_MAX_OPEN) return;
    const seen = a.seen || {};
    for (const name of Object.keys(TRADE_ITEMS)) {
      const it = TRADE_ITEMS[name];
      if (it.off) continue;
      if (open.some(x => x.epic === it.epic)) continue;   // 同商品已有持倉
      let h;
      try { h = tradeH4Look_(it); } catch (e) { continue; }
      if (!h.sig || !h.bar || h.stale || seen[name] === h.bar) continue;
      seen[name] = h.bar;
      tradeAutoSave_({ seen: seen });
      tradeAutoPlace_(name, h.sig, today, n);
      return;   // 一輪只下一筆
    }
  } catch (err) {
    console.error(err);
  }
}

// 自動下單：用 Trade.gs 同一套提案與確認流程（同樣的停損停利、報價跳動檢查、每日與持倉上限）
function tradeAutoPlace_(name, side, today, n) {
  tradePropose_(name, side, '', '🤖 自動模擬單');
  const p = tradePending_();
  if (!p) return;
  const res = tradeConfirm_(p.id);
  const text = typeof res === 'string' ? res : (res && res.text) || '';
  const ok = /^✅/.test(text);
  const a = tradeAutoState_();
  const log = (a.log || []).concat([{ at: Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd HH:mm'), name: name, side: side, ok: ok, note: ok ? '' : text.split('\n')[0].slice(0, 60) }]).slice(-20);
  tradeAutoSave_({ day: today, n: ok ? n + 1 : n, log: log });
  if (!ok) tradeNotify_('🤖 自動模擬單沒有成交：' + tradeLabelOf_(name) + ' ' + (side === 'buy' ? '買進' : '賣出') + '\n' + text.split('\n')[0]);
}

// 狀態：開關、起始與目前淨值、報酬率、最近自動單
function tradeAutoStatus_(note) {
  const a = tradeAutoState_();
  const why = tradeAutoAllowed_();
  const eq = why ? NaN : tradeAutoEquity_();
  const ret = a.start > 0 && isFinite(eq) ? (eq / a.start - 1) * 100 : NaN;
  const lines = [
    '🤖 自動模擬單（IG 模擬帳戶）',
    '狀態：' + (a.on ? '▶️ 執行中' : '⏸ 關閉'),
    a.since ? '開始時間：' + a.since : '',
    a.start > 0 ? '起始淨值：' + Number(a.start).toFixed(2) : '',
    isFinite(eq) ? '目前淨值：' + eq.toFixed(2) : '',
    isFinite(ret) ? '報酬率：' + (ret >= 0 ? '+' : '') + ret.toFixed(2) + '%' : '',
    '規則：4 小時 EMA6 穿越 EMA21，順著 EMA200 方向進場；停利是停損的 2 倍；每天最多 ' + AUTO_MAX_DAILY + ' 筆；淨值少 ' + (AUTO_STOP_DD * 100) + '% 自動停止。',
    why ? '⚠️ ' + why : '',
  ].filter(Boolean);
  lines.push('', '最近自動單：');
  const log = (a.log || []).slice(-5).reverse();
  lines.push(log.length ? log.map(x => '・' + x.at + ' ' + tradeLabelOf_(x.name) + ' ' + (x.side === 'buy' ? '買進' : '賣出') + (x.ok ? ' 已成交' : ' 未成交 ' + x.note)).join('\n') : '・還沒有');
  const rows = [[a.on ? '⏸ 關閉自動模擬' : '▶️ 開啟自動模擬'], ['📊 查看持倉', '📋 停損停利紀錄']];
  const text = (note ? note + '\n\n' : '') + lines.join('\n');
  return { text: text, buttons: rows, flex: tradeFlex_('🤖 自動模擬單', text, rows), alt: '🤖 自動模擬單' };
}

// 指令入口（Trade.gs 的 tradeAsk_ 先呼叫這裡）
function tradeAutoAsk_(raw) {
  const s = String(raw || '').replace(/\s+/g, '').replace(/^[^\p{L}\p{N}]+/u, '');
  if (/^(自動模擬|自動模擬單)$/.test(s)) return tradeAutoStatus_('');
  if (/^(開啟自動模擬|確認開啟自動模擬)$/.test(s) && VOICE_IN_) return '自動模擬單不能用語音開啟，請在卡片上按按鈕。';
  if (s === '開啟自動模擬') {
    const why = tradeAutoAllowed_();
    if (why) return tradeAutoStatus_('沒有開啟：' + why);
    const rows = [['✅ 確認開啟自動模擬'], ['🤖 自動模擬']];
    const text = '開啟後，小乖會在 IG 模擬帳戶自動下單，不用你按確認。\n只用模擬帳戶，真實帳戶不會動。\n確定要開啟嗎？';
    return { text: text, buttons: rows, flex: tradeFlex_('🤖 開啟自動模擬', text, rows), alt: '🤖 開啟自動模擬' };
  }
  if (s === '確認開啟自動模擬') return tradeAutoStatus_(tradeAutoSwitch_(true));
  if (s === '關閉自動模擬') return tradeAutoStatus_(tradeAutoSwitch_(false));
  return null;
}
