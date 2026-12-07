/* ============ 自動模擬單（只在 IG 模擬帳戶跑）============
   這個檔案要跟 Code.gs、Trade.gs 放在同一個 Apps Script 專案（新增一個分頁叫 AutoTrade）。

   策略（2026-12-07 起：防止停損被掃，「碰到支撐先別進，等它掃完，走出 123」）：
   - 方向：1 小時收盤在 EMA200 之上只做多、之下只做空（2026-12-08 使用者選擇由 4 小時改 1 小時）。
   - 支撐／壓力：1 小時線最近 48 根（約 2 天，扣掉最新 3 根）的最低點／最高點，區域寬度是區間的 15%。
   - 第 1 格「碰到支撐區」：報價進到支撐區（做空是壓力區）先不進場，只記下來等待（最多 24 小時）。
   - 第 2 格「切小級別」：改看 15 分鐘已收盤 K 線，要先看到價格刺穿支撐（線下面的停損被掃）。
   - 第 3 格「走出 123」：1＝收盤突破掃之前最後一個空頭反彈高點；2＝之後回檔的低點，不能再破掃的低點；
     3＝收盤突破 1 的高點 → 進場。三格都打勾才下單。
   - 停損放在 2 的下面（不是支撐線下面那一整排停損的位置）；停利是停損的 2 倍。
     停損太遠（超過商品預設停損 1.5 倍）就放棄這次；太近就用預設停損的一半。
   - 數量：用各商品的預設數量（納指用「納指單位」設定），不加碼。

   安全規則（任何一條不符合就不下單）：
   1. 只在 TRADE_CFG 的 mode = practice、env 不是 live 時執行。真實帳戶永遠不會自動下單。
   2. 同一個等待中的機會只進場一次；同一個商品已經有持倉就不再進場。
   3. 每天自動下單最多 AUTO_MAX_DAILY 筆，並且仍受 Trade.gs 的每日上限與同時持倉上限限制。
   4. 模擬帳戶淨值比開啟時少 AUTO_STOP_DD（20%）就自動關閉，並發通知。
   5. 已有待確認的手動提案時，這一輪不動作，避免搶掉你的提案。
   6. 語音不能開啟自動模擬；開啟要按「確認開啟自動模擬」。

   使用方式：在對話或交易面板按「🤖 自動模擬」看狀態與開關；或在編輯器執行 tradeAutoOn／tradeAutoOff。
   狀態存在 TRADE_STATE.auto（不新增指令碼屬性）。 */

const AUTO_MAX_DAILY = 3;     // 每天自動下單上限（筆）
const AUTO_STOP_DD = 0.2;     // 淨值回撤超過 20% 自動關閉
const AUTO_ZONE = 0.15;       // 支撐／壓力區寬度＝1 小時區間 × 15%
const AUTO_WAIT_H = 24;       // 碰到支撐後最多等幾小時走出 123（2026-12-08 使用者指示由 12 改 24）
const AUTO_SL_MAX = 1.5;      // 結構停損最多是商品預設停損的幾倍
const AUTO_SL_MIN = 0.5;      // 結構停損最少是商品預設停損的幾倍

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
  ScriptApp.getProjectTriggers().forEach(t => { if (['tradeAutoTick', 'tradeAutoReportPush'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  if (!on) { tradeAutoSave_({ on: false }); return '⏸ 自動模擬單已關閉，定時回報也停止。'; }
  const why = tradeAutoAllowed_();
  if (why) { tradeAutoSave_({ on: false }); return '沒有開啟：' + why; }
  const eq = tradeAutoEquity_();
  const a = tradeAutoState_();
  tradeAutoSave_({
    on: true, since: a.since || Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm'),
    start: a.start > 0 ? a.start : (isFinite(eq) ? eq : null), seen: a.seen || {}, log: a.log || [],
  });
  ScriptApp.newTrigger('tradeAutoTick').timeBased().everyMinutes(15).create();
  tradeAutoReportTriggers_();
  return '▶️ 自動模擬單已開啟（IG 模擬帳戶），每 15 分鐘檢查一次訊號。' + (isFinite(eq) ? '\n起始淨值：' + eq.toFixed(2) : '\n（暫時取不到模擬帳戶淨值，報酬率會從下次取得時開始算）');
}

// 排程每 15 分鐘執行
function tradeAutoTick() {
  try {
    const a = tradeAutoState_();
    if (!a.on) return;
    tradeAutoSave_({ lastTick: Date.now() });
    if (!a.reportOk) tradeAutoReportTriggers_();   // 舊版開啟的，補上定時回報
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
    const open = tradeOpenPositions_();
    tradeReconcile_(open);   // 順便比對停損停利，會發停損／停利通知
    // 達到每日上限或持倉上限時，訊號卡照樣更新，只是不下單
    const block = n >= AUTO_MAX_DAILY ? '今天已達自動下單上限 ' + AUTO_MAX_DAILY + ' 筆' : open.length >= TRADE_MAX_OPEN ? '同時持倉已達上限 ' + TRADE_MAX_OPEN + ' 筆' : '';
    const setups = a.setups || {};
    const sigs = a.sigs || {};
    let place = null;
    for (const name of Object.keys(TRADE_ITEMS)) {
      const it = TRADE_ITEMS[name];
      if (it.off) { delete setups[name]; delete sigs[name]; continue; }
      if (open.some(x => x.epic === it.epic)) { delete setups[name]; sigs[name] = { hold: true, at: Date.now() }; continue; }   // 同商品已有持倉
      let r = null;
      try { r = tradeAutoSetup_(name, it, setups[name]); } catch (e) { console.error(e); continue; }
      if (r.setup) setups[name] = r.setup; else delete setups[name];
      if (r.sig) sigs[name] = Object.assign(r.sig, { at: Date.now(), block: r.sig.step >= 2 ? block : '' });
      if (r.go && !place && !block) { place = { name: name, side: r.side, opts: r.opts, why: r.why }; delete setups[name]; }
    }
    tradeAutoSave_({ setups: setups, sigs: sigs });
    if (place) tradeAutoPlace_(place.name, place.side, today, n, place.opts, place.why);   // 一輪只下一筆
  } catch (err) {
    console.error(err);
    const msg = String(err && err.message || err).slice(0, 120);
    const a = tradeAutoState_();
    tradeAutoSave_({ lastErr: { at: Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd HH:mm'), msg: msg } });
    if (!a.lastErr || a.lastErr.msg !== msg) tradeNotify_('⚠️ 自動模擬單出錯\n' + msg);   // 同一個錯誤只通知一次
  }
}

// 自動下單：用 Trade.gs 同一套提案與確認流程（同樣的停損停利、報價跳動檢查、每日與持倉上限）
function tradeAutoPlace_(name, side, today, n, opts, why) {
  tradePropose_(name, side, '', '🤖 自動模擬單' + (why ? '\n' + why : ''), opts);
  const p = tradePending_();
  if (!p) return;
  const res = tradeConfirm_(p.id);
  const text = typeof res === 'string' ? res : (res && res.text) || '';
  const ok = /^✅/.test(text);
  const a = tradeAutoState_();
  const log = (a.log || []).concat([{ at: Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd HH:mm'), name: name, side: side, ok: ok, note: ok ? '' : text.split('\n')[0].slice(0, 60) }]).slice(-20);
  tradeAutoSave_({ day: today, n: ok ? n + 1 : n, log: log });
  if (!ok) { tradeNotify_('🤖 自動模擬單沒有成交：' + tradeLabelOf_(name) + ' ' + (side === 'buy' ? '買進' : '賣出') + '\n【異常檢查】⚠️ ' + text.split('\n')[0]); return; }
  tradeNotify_(tradeAutoOpenReport_(name, side, p) + (why ? '\n【進場理由】' + why : ''));
}

/* ---------- 防止停損被掃：支撐區 → 15 分鐘掃停損 → 走出 123 ---------- */

const autoMid_ = o => o && o.bid != null && o.ask != null ? (Number(o.bid) + Number(o.ask)) / 2 : NaN;
function autoBars_(prices) {
  return (prices || []).map(c => ({ t: c.snapshotTimeUTC || c.snapshotTime || '', h: autoMid_(c.highPrice), l: autoMid_(c.lowPrice), c: autoMid_(c.closePrice) }))
    .filter(b => b.t && isFinite(b.h) && isFinite(b.l) && isFinite(b.c));
}
function autoQuota_(err) { if (tradeIsQuota_(err)) { tradeMarkQuota_(); return true; } return false; }

// 1 小時已收盤 K 線（EMA200 與支撐壓力共用）：第一次抓 211 根，之後每小時只補最新 3 根，省 IG 歷史資料額度
function tradeAuto1h_(it) {
  const cache = CacheService.getScriptCache();
  const key = 'AH1_' + it.epic;
  let v = null;
  try { v = JSON.parse(cache.get(key) || 'null'); } catch (e) { v = null; }
  const hour = Math.floor(Date.now() / 3600000);
  if (v && v.hour === hour) return v.bars;
  if (cache.get('K15_QUOTA')) return null;   // 額度用完時不用舊資料找新機會
  const full = !v || hour - v.hour > 2;
  let data;
  try { data = tradeFetch_('get', '/prices/' + it.epic + '/HOUR/' + (full ? 211 : 4), 2); } catch (e) { if (autoQuota_(e)) return null; throw e; }
  const fresh = autoBars_((data && data.prices || []).slice(0, -1));   // 丟掉還沒收盤的最後一根
  const map = {};
  (full ? [] : v.bars).concat(fresh).forEach(b => { map[b.t] = b; });
  const bars = Object.keys(map).sort().map(t => map[t]).slice(-215);
  cache.put(key, JSON.stringify({ hour: hour, bars: bars }), 21600);
  return bars;
}

// 15 分鐘已收盤 K 線：第一次抓 40 根（約 10 小時），之後每 15 分鐘只補最新 3 根，省 IG 歷史資料額度
function tradeAuto15m_(it) {
  const cache = CacheService.getScriptCache();
  const key = 'AM15_' + it.epic;
  let v = null;
  try { v = JSON.parse(cache.get(key) || 'null'); } catch (e) { v = null; }
  const age = v ? Date.now() - v.at : Infinity;
  if (v && age < 14 * 60000) return v.bars;
  if (cache.get('K15_QUOTA')) return v ? v.bars : null;
  const full = !v || age > 40 * 60000;
  let data;
  try { data = tradeFetch_('get', '/prices/' + it.epic + '/MINUTE_15/' + (full ? 41 : 3), 2); } catch (e) { if (autoQuota_(e)) return v ? v.bars : null; throw e; }
  const fresh = autoBars_((data && data.prices || []).slice(0, -1));   // 丟掉還沒收盤的最後一根
  const map = {};
  (full ? [] : v.bars).concat(fresh).forEach(b => { map[b.t] = b; });
  const bars = Object.keys(map).sort().map(t => map[t]).slice(-110);   // 約 27 小時，涵蓋 24 小時等待
  cache.put(key, JSON.stringify({ at: Date.now(), bars: bars }), 21600);
  return bars;
}

// 在 15 分鐘 K 線上找「掃停損 → 123」。只處理做多；做空時先把價格上下翻轉再丟進來
// 回傳 { st: 狀態文字, go: 是否進場, p2: 第 2 點, low: 掃的最低點 }
function tradeAuto123_(bars, level, fromMs) {
  const idx = bars.map((b, i) => i).filter(i => Date.parse(bars[i].t.replace(/Z?$/, 'Z').replace(/\//g, '-')) >= fromMs - 30 * 60000);
  if (!idx.length) return { st: '等 15 分鐘 K 線' };
  let s = idx[0];
  idx.forEach(i => { if (bars[i].l < bars[s].l) s = i; });
  const low = bars[s].l;
  if (!(low < level)) return { st: '碰到支撐區，先別進，等它掃停損', low: low };
  // 掃之前最後一個空頭反彈高點（左右兩根都比它低）
  let bear = NaN;
  for (let j = s - 1; j >= 1; j--) if (bars[j].h >= bars[j - 1].h && bars[j].h >= bars[j + 1].h) { bear = bars[j].h; break; }
  if (!isFinite(bear)) bear = Math.max(...bars.slice(Math.max(0, s - 8), s + 1).map(b => b.h));
  let k1 = -1;
  for (let k = s + 1; k < bars.length; k++) if (bars[k].c > bear) { k1 = k; break; }
  if (k1 < 0) return { st: '已掃停損，等收盤突破空頭高點（第 1 點）', low: low, swept: true, trig: bear, stop: low };
  const last = bars.length - 1;
  for (let k = k1 + 1; k <= last; k++) {
    let pk = k1;
    for (let j = k1; j < k; j++) if (bars[j].h > bars[pk].h) pk = j;
    if (pk >= k - 1) continue;   // 還沒有回檔
    const p2 = Math.min(...bars.slice(pk + 1, k).map(b => b.l));
    if (!(p2 > low)) return { st: '回檔又破掃的低點，重新等', low: low, swept: true };
    if (bars[k].c > bars[pk].h) {
      if (k < last - 1) return { st: '123 已走完但已過時，不追', low: low, done: true };
      return { st: '走出 123', go: true, swept: true, p2: p2, p1: bars[pk].h, low: low };
    }
  }
  let pk = k1;
  for (let j = k1; j <= last; j++) if (bars[j].h > bars[pk].h) pk = j;
  const p2 = pk < last ? Math.min(...bars.slice(pk + 1).map(b => b.l)) : NaN;
  return { st: '已突破第 1 點，等回檔（第 2 點）再突破（第 3 點）', low: low, swept: true, trig: bars[pk].h, stop: isFinite(p2) ? p2 : low };
}

// 一個商品的等待與進場判斷。回傳 { setup: 要保留的等待紀錄或 null, sig: 訊號卡資料, go, side, opts, why }
// 訊號卡（小乖主頁）：方向、條件完成幾格、觸發價、停損價、目標價 1（實際停利 2R）、目標價 2（3R 參考）
function tradeAutoSetup_(name, it, setup) {
  const now = Date.now();
  if (setup && now - setup.at > AUTO_WAIT_H * 3600000) setup = null;   // 等太久，放棄
  const h1 = tradeAuto1h_(it);
  const ok1 = h1 && h1.length >= 200;
  let bias = '', z = null;
  if (ok1) {
    const closes = h1.map(b => b.c);
    const e200 = tradeEma_(closes, 200);
    bias = closes[closes.length - 1] > e200[e200.length - 1] ? 'buy' : 'sell';
    const win = h1.slice(-51, -3);
    z = { sup: Math.min(...win.map(b => b.l)), res: Math.max(...win.map(b => b.h)) };
    z.zone = (z.res - z.sup) * AUTO_ZONE;
  }
  const sig = { side: setup ? setup.side : bias, step: 0, price: ok1 ? h1[h1.length - 1].c : null, sup: z ? z.sup : null, res: z ? z.res : null, zone: z ? z.zone : null, prec: it.prec };
  if (!setup) {
    if (!ok1 || !(z.zone > 0)) { sig.st = 'K 線資料暫時取不到（可能是 IG 額度用完），稍後自動再試'; return { setup: null, sig: sig }; }
    const q = tradeQuote_(it);
    sig.price = q;
    if (bias === 'buy' && q <= z.sup + z.zone && q >= z.sup - 2 * z.zone) setup = { side: 'buy', level: z.sup, zone: z.zone, at: now };
    else if (bias === 'sell' && q >= z.res - z.zone && q <= z.res + 2 * z.zone) setup = { side: 'sell', level: z.res, zone: z.zone, at: now };
    else {
      sig.st = bias === 'buy' ? '偏多，等價格回到支撐區 ' + z.sup.toFixed(it.prec) + '～' + (z.sup + z.zone).toFixed(it.prec) + ' 再看'
        : '偏空，等價格反彈到壓力區 ' + (z.res - z.zone).toFixed(it.prec) + '～' + z.res.toFixed(it.prec) + ' 再看';
      return { setup: null, sig: sig };
    }
    setup.since = Utilities.formatDate(new Date(now), 'Asia/Taipei', 'MM/dd HH:mm');
  }
  sig.side = setup.side; sig.level = setup.level; sig.step = 1; sig.since = setup.since;
  const bars = tradeAuto15m_(it);
  if (!bars || !bars.length) { setup.st = sig.st = '等 15 分鐘 K 線（IG 額度或資料暫時取不到）'; return { setup: setup, sig: sig }; }
  const f = setup.side === 'buy' ? 1 : -1;   // 做空：價格乘 -1，高低互換，就能用同一套做多的判斷
  const fb = bars.map(b => f > 0 ? b : { t: b.t, h: -b.l, l: -b.h, c: -b.c });
  const r = tradeAuto123_(fb, f * setup.level, setup.at);
  setup.st = sig.st = r.st;
  sig.price = bars[bars.length - 1].c;
  if (r.swept) sig.step = 2;
  if (isFinite(r.low)) sig.low = f * r.low;
  // 預估：觸發價＝要突破的高點；停損＝第 2 點（還沒有就用掃的低點）外一點；目標 1＝2 倍風險，目標 2＝3 倍風險
  if (isFinite(r.trig) && isFinite(r.stop)) {
    const stop = r.stop - setup.zone * 0.1, risk = r.trig - stop;
    if (risk > 0) { sig.trig = f * r.trig; sig.stop = f * stop; sig.tp1 = f * (r.trig + 2 * risk); sig.tp2 = f * (r.trig + 3 * risk); }
  }
  if (!r.go) return { setup: r.done ? null : setup, sig: sig };
  const q = f * tradeQuote_(it);
  const stop = r.p2 - setup.zone * 0.1;   // 停損放在第 2 點下面一點
  let pts = Math.ceil((q - stop) / it.pip);
  if (!(pts > 0) || pts > it.sl * AUTO_SL_MAX) { setup.st = sig.st = '走出 123，但停損要 ' + pts + ' 點，太遠，放棄'; return { setup: null, sig: sig }; }
  pts = Math.max(pts, Math.ceil(it.sl * AUTO_SL_MIN));
  sig.step = 3; sig.st = '三格都打勾，進場';
  sig.trig = f * q; sig.stop = f * (q - pts * it.pip); sig.tp1 = f * (q + 2 * pts * it.pip); sig.tp2 = f * (q + 3 * pts * it.pip);
  const p = it.prec;
  const why = (setup.side === 'buy' ? '碰到支撐 ' : '碰到壓力 ') + setup.level.toFixed(p) + '，15 分鐘先刺穿到 ' + (f * r.low).toFixed(p) +
    '（掃停損），再走出 123（第 2 點 ' + (f * r.p2).toFixed(p) + '、突破第 1 點 ' + (f * r.p1).toFixed(p) + '）；停損 ' + pts + ' 點，放在第 2 點外';
  return { setup: null, sig: sig, go: true, side: setup.side, opts: { sl: pts, tp: pts * 2 }, why: why };
}

// 訊號卡的白話說明
function tradeAutoSigNote_(x) {
  const f = v => v == null ? '—' : Number(v).toFixed(x.prec);
  if (x.hold) return '已經有持倉，看上方持倉卡。';
  const up = x.side === 'buy';
  let t = x.st || '';
  if (x.step >= 1 && x.trig != null) t += '。' + (up ? '突破 ' : '跌破 ') + f(x.trig) + ' 才進場，停損放在 ' + f(x.stop) + '，第一目標 ' + f(x.tp1) + '（實際停利），第二目標 ' + f(x.tp2) + '（參考）';
  else if (x.step >= 1) t += '。' + (up ? '支撐 ' : '壓力 ') + f(x.level) + '，要先' + (up ? '跌破' : '突破') + '再站回來，才會開始找 123';
  if (x.block) t += '。⚠️ ' + x.block + '，這次不會下單';
  return t;
}

// 每一筆自動開倉的回報：持倉、持續時間（剛開倉）、異常檢查（有沒有帶停損停利、數量對不對）
function tradeAutoOpenReport_(name, side, p) {
  const it = TRADE_ITEMS[name];
  const warn = [];
  let x = null;
  try {
    const list = tradeOpenPositions_().filter(y => y.epic === it.epic && y.dir === side);
    x = list.sort((u, v) => String(v.created).localeCompare(String(u.created)))[0] || null;
  } catch (e) { warn.push('查持倉失敗：' + String(e.message || e).slice(0, 60)); }
  if (!x) warn.push('IG 持倉裡找不到這筆單，請按「📊 查看持倉」核對');
  if (x && (x.sl == null || x.tp == null)) warn.push('這筆持倉沒有停損或停利');
  if (x && Math.abs(x.size - p.size) > 1e-9) warn.push('持倉數量 ' + x.size + ' 跟下單數量 ' + p.size + ' 不一樣');
  const born = x ? Date.parse(String(x.created || '').replace(/Z?$/, 'Z')) : NaN;
  return '🤖 自動開倉回報\n' +
    '【持倉】' + tradeLabelOf_(name) + ' ' + (side === 'buy' ? '多' : '空') + ' ' + (x ? x.size : p.size) + ' 單位\n' +
    '開倉 ' + (x ? Number(x.open).toFixed(it.prec) : p.price.toFixed(it.prec) + '（提案參考價）') + '\n' +
    '停損 ' + (x ? (x.sl == null ? '未設定' : x.sl) : p.sl.toFixed(it.prec)) + '，停利 ' + (x ? (x.tp == null ? '未設定' : x.tp) : p.tp.toFixed(it.prec)) + '\n' +
    '【持續時間】' + (born > 0 ? '剛開倉（' + Utilities.formatDate(new Date(born), 'Asia/Taipei', 'MM/dd HH:mm') + '）' : '剛開倉') + '\n' +
    '【異常檢查】' + (warn.length ? '\n' + warn.map(w => '⚠️ ' + w).join('\n') : '✅ 沒有異常');
}

// 狀態：開關、起始與目前淨值、報酬率、最近自動單
function tradeAutoStatus_(note) {
  if (tradeAutoState_().on || tradeAutoState_().since) {
    const a0 = tradeAutoState_();
    const rows0 = [[a0.on ? '⏸ 關閉自動模擬' : '▶️ 開啟自動模擬'], ['📊 查看持倉', '📋 停損停利紀錄']];
    const text0 = (note ? note + '\n\n' : '') + tradeAutoReport_() + '\n\n回報時間：每天 ' + AUTO_REPORT_HOURS.map(h => ('0' + h).slice(-2) + ':00').join('、') + ' 推到 Telegram。';
    return { text: text0, buttons: rows0, flex: tradeFlex_('🤖 自動模擬單', text0, rows0), alt: '🤖 自動模擬單' };
  }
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
    '規則：順著 1 小時 EMA200 方向；支撐壓力看 1 小時線近 2 天；碰到支撐先別進，等 15 分鐘掃完停損、走出 123 才進場；停損放在第 2 點外，停利是停損的 2 倍；每天最多 ' + AUTO_MAX_DAILY + ' 筆；淨值少 ' + (AUTO_STOP_DD * 100) + '% 自動停止。',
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
  if (/^(自動模擬|自動模擬單|自動模擬回報)$/.test(s)) return tradeAutoStatus_('');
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

/* ---------- 定時回報：每天 08:00、20:00 推到 Telegram（LINE 依 TRADE_CFG.notify.line） ----------
   重點是「能不能養活自己」：累積損益、每日平均、照這個速度 30 天的推估；
   另外列出持倉與持續時間，並做異常檢查。 */
const AUTO_REPORT_HOURS = [8, 20];

function tradeAutoReportTriggers_() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'tradeAutoReportPush') ScriptApp.deleteTrigger(t); });
  AUTO_REPORT_HOURS.forEach(h => ScriptApp.newTrigger('tradeAutoReportPush').timeBased().everyDays(1).atHour(h).nearMinute(0).inTimezone('Asia/Taipei').create());
  tradeAutoSave_({ reportOk: true });
}

function tradeAutoReportPush() {
  try {
    if (!tradeAutoState_().on) return;
    tradeNotify_(tradeAutoReport_());
  } catch (err) {
    console.error(err);
    tradeNotify_('⚠️ 自動模擬回報產生失敗：' + String(err && err.message || err).slice(0, 120));
  }
}

// 持續時間文字：例如「1 天 4 小時」「35 分鐘」
function tradeAutoDur_(ms) { return tradeDur_(ms); }

// 自動模擬的資料（回報文字與小乖主頁「持倉」卡片共用）：淨值、養活自己指標、持倉與持續時間、最近自動單、異常
function tradeAutoData_() {
  const a = tradeAutoState_();
  const now = Date.now();
  const why = tradeAutoAllowed_();
  const eq = why ? NaN : tradeAutoEquity_();
  const warn = [];
  const d = { on: !!a.on, since: a.since || '', start: a.start > 0 ? Number(a.start) : null, equity: isFinite(eq) ? eq : null,
    pnl: null, ret: null, days: null, perDay: null, month: null, runFor: '', positions: [], log: [], warn: warn, at: Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd HH:mm') };
  const startMs = a.since ? Date.parse(String(a.since).replace(/\//g, '-').replace(' ', 'T') + ':00+08:00') : NaN;
  const days = isFinite(startMs) ? Math.max((now - startMs) / 86400000, 1 / 24) : NaN;
  if (d.start && d.equity !== null) {
    d.pnl = d.equity - d.start; d.ret = d.pnl / d.start * 100;
    if (isFinite(days)) { d.days = days; d.perDay = d.pnl / days; d.month = d.perDay * 30; d.runFor = tradeAutoDur_(now - startMs); }
  } else if (a.on || a.since) warn.push('取不到模擬帳戶淨值');
  let open = [];
  if (!why) { try { open = tradeOpenPositions_(); } catch (e) { warn.push('查持倉失敗：' + String(e.message || e).slice(0, 60)); } }
  open.forEach(x => {
    const it = TRADE_ITEMS[x.name] || { prec: x.prec };
    const nowPx = x.dir === 'buy' ? x.bid : x.offer;
    const upl = (x.dir === 'buy' ? nowPx - x.open : x.open - nowPx) * x.size;
    const born = Date.parse(String(x.created || '').replace(/Z?$/, 'Z'));
    const w = [];
    if (x.sl == null || x.tp == null) w.push('沒有停損或停利');
    if (now - born > 7 * 86400000) w.push('持倉超過 7 天');
    w.forEach(t => warn.push(tradeLabelOf_(x.name) + ' ' + t));
    d.positions.push({ name: x.name, label: tradeLabelOf_(x.name), dir: x.dir, dirZh: x.dirZh, size: x.size, prec: it.prec,
      open: Number(x.open), now: isFinite(nowPx) ? nowPx : null, upl: isFinite(upl) ? upl : null,
      sl: x.sl == null ? null : Number(x.sl), tp: x.tp == null ? null : Number(x.tp),
      since: born > 0 ? Utilities.formatDate(new Date(born), 'Asia/Taipei', 'MM/dd HH:mm') : '', dur: tradeAutoDur_(now - born), warn: w });
  });
  const sigs = a.sigs || {};
  d.signals = Object.keys(TRADE_ITEMS).filter(nm => sigs[nm]).map(nm => Object.assign({ name: nm, label: tradeLabelOf_(nm),
    upd: Utilities.formatDate(new Date(sigs[nm].at || now), 'Asia/Taipei', 'MM/dd HH:mm'), note: tradeAutoSigNote_(sigs[nm]) }, sigs[nm]));
  d.setups = Object.keys(a.setups || {}).map(nm => { const x = a.setups[nm]; const pr = (TRADE_ITEMS[nm] || { prec: 2 }).prec;
    return { label: tradeLabelOf_(nm), side: x.side, level: Number(x.level).toFixed(pr), since: x.since || '', st: x.st || '' }; });
  d.log = (a.log || []).slice(-5).reverse().map(x => ({ at: x.at, label: tradeLabelOf_(x.name), side: x.side, ok: !!x.ok }));
  if (d.log.length && !d.log[0].ok) warn.push('最近一筆自動單沒有成交');
  if (!a.on) warn.push('自動模擬單是關閉的');
  if (why) warn.push(why);
  if (a.on && !(a.lastTick > 0 && now - a.lastTick < 45 * 60000)) warn.push('排程超過 45 分鐘沒有執行' + (a.lastTick ? '（上次 ' + Utilities.formatDate(new Date(a.lastTick), 'Asia/Taipei', 'MM/dd HH:mm') + '）' : ''));
  if (a.on && !ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'tradeAutoTick')) warn.push('找不到每 15 分鐘的排程');
  if (a.lastErr && a.lastErr.msg) warn.push('最近錯誤（' + a.lastErr.at + '）：' + a.lastErr.msg);
  if (d.start && d.equity !== null && d.equity < d.start * (1 - AUTO_STOP_DD / 2)) warn.push('淨值回撤超過 ' + (AUTO_STOP_DD * 50) + '%，再少到 ' + (AUTO_STOP_DD * 100) + '% 會自動停止');
  return d;
}

// 小乖主頁「持倉」卡片用（Code.gs doPost 的 action: 'autoPos'）
function tradeAutoPosApi_() { return Object.assign({ ok: true }, tradeAutoData_()); }

function tradeAutoReport_() {
  const d = tradeAutoData_();
  const sg = v => (v >= 0 ? '+' : '') + v.toFixed(2);
  const out = ['🤖 自動模擬回報 ' + d.at, '', '【能不能養活自己】'];
  if (d.pnl !== null) {
    out.push('起始淨值 ' + d.start.toFixed(2) + ' → 目前 ' + d.equity.toFixed(2));
    out.push('累積損益 ' + sg(d.pnl) + '（' + sg(d.ret) + '%）');
    if (d.days !== null) {
      out.push('已運行 ' + d.runFor + '，平均每天 ' + sg(d.perDay));
      out.push('照這個速度，30 天約 ' + sg(d.month) + (d.days < 7 ? '（運行不到 7 天，推估不準）' : ''));
    }
    out.push(d.pnl > 0 ? '目前是賺的。' : d.pnl < 0 ? '目前是虧的，還沒辦法養活自己。' : '目前打平。');
  } else out.push('取不到淨值，無法計算。');
  out.push('', '【持倉】');
  if (!d.positions.length) out.push('・目前沒有持倉');
  d.positions.forEach(x => {
    out.push('・' + x.label + ' ' + x.dirZh + ' ' + x.size + ' 單位，開倉 ' + x.open.toFixed(x.prec) + '，現價 ' + (x.now !== null ? x.now.toFixed(x.prec) : '—'));
    out.push('  未實現損益 ' + (x.upl !== null ? sg(x.upl) : '—') + '，持續 ' + x.dur);
    out.push('  停損 ' + (x.sl === null ? '未設定' : x.sl) + '，停利 ' + (x.tp === null ? '未設定' : x.tp));
  });
  out.push('', '【交易訊號】');
  out.push(d.signals.length ? d.signals.map(x => '・' + x.label + (x.hold ? '' : (x.side === 'buy' ? ' 看漲' : x.side === 'sell' ? ' 看跌' : '') + '（條件 ' + (x.step || 0) + '/3）') + '：' + x.note).join('\n') : '・還沒有訊號資料（開啟後 15 分鐘內產生）');
  out.push('', '【最近自動單】');
  out.push(d.log.length ? d.log.map(x => '・' + x.at + ' ' + x.label + ' ' + (x.side === 'buy' ? '買進' : '賣出') + (x.ok ? ' 已成交' : ' 未成交')).join('\n') : '・還沒有');
  out.push('', '【異常檢查】');
  out.push(d.warn.length ? d.warn.map(w => '⚠️ ' + w).join('\n') : '✅ 沒有發現異常');
  return out.join('\n');
}
