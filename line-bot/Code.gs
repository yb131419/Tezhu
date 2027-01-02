/**
 * 私人助理小乖：LINE 官方帳號 + Telegram + 雲端同步（Google Apps Script）
 *
 * 一支程式做三件事：
 *  1. LINE Webhook：在 LINE 跟小乖聊天，小乖用 OpenAI 回話，並能幫你新增待辦、行程、提醒、筆記。
 *  2. Telegram Webhook：在 Telegram 跟小乖聊天，功能與 LINE 相同。LINE、Telegram 可以只接其中一個。
 *  3. 雲端同步：Assistant.html 把待辦、行程、提醒、筆記同步到這份試算表，LINE、Telegram 與網頁看到同一份資料。
 * 另外每 5 分鐘檢查一次提醒，時間到就用 LINE／Telegram 通知你。
 *
 * 設定步驟請看同資料夾的 README.md。
 */

const TZ = 'Asia/Taipei';
const COLS = ['todos', 'events', 'reminders', 'notes'];
const SHEETS = {
  todos: '待辦', events: '行程', reminders: '提醒', notes: '筆記',
  deleted: '刪除紀錄', profile: '個人資料', chat: '聊天紀錄',
};
const PRICE_SHEET = '價目表';   // 試算用；第一次試算時自動建立，之後直接在試算表改價格
// 以下規則對齊「彥彬試算系統」（康園試算報表）
const TARGETS_PV = [220000, 300000];
const CASH_GIFT_AMOUNT = 20000;    // 現金每滿 2 萬，送「贈品 211(30)」一瓶；刷卡沒有
const GIFT_NAME = '贈品 211(30)';
const DAYS_PER_BOX = 15;           // 預估天數＝2 字頭品項最高盒數 × 15 天
const NEW_MEMBER_PV = 20000;       // 有新入會時，總 PV 要先滿 2 萬才有獎金
const BONUS_RATES = {
  '非經理': [[280000, 0.23], [220000, 0.20], [160000, 0.16], [100000, 0.12], [50000, 0.06], [10000, 0.03]],
  '經理': [[220000, 0.24], [160000, 0.21], [100000, 0.18], [48000, 0.08], [4000, 0.04]],
};
const HISTORY_TURNS = 12;      // 送給 AI 的聊天則數（LINE 與 Telegram 共用）
const TOMBSTONE_DAYS = 60;     // 刪除紀錄保留天數
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
// 快捷按鈕：LINE 是訊息下方的快速回覆，Telegram 是輸入框下方的按鈕
const MENU = [['🐾 小乖', '📋 試算'], ['🪶 智囊軍師', '⏰ 今天行程'], ['✅ 我的待辦', '📝 我的筆記'], ['📁 本機找', '🌐 上網找'], ['🗂️ 案例分類', '⚙️ 圖卡設定'], ['❓ 說明']];
// 快速回覆只留最常用的 5 個，其他收進「💎 選單」精品卡片（LINE 輪播卡片；Telegram／對話頁用分組按鈕）
const MENU_BTN = '💎 選單';
const MUSE_BTN = '📥 小莫';   // 快速回覆的小莫：直接打開小乖主頁的「小莫回報」（#muse）
const REELS_BTN = '🎬 剪 Reels';
const REELS_LONG_BTN = '🎞️ 剪大片';
const WM_BTN = '🧽 去浮水印';   // 去除浮水印（獨立功能，不經過剪 Reels）
const PASTE_EV_BTN = '📋 貼上行程';   // 快速回覆：按了之後貼上一段行程文字，小乖自動整理加進行程
const AUTO_TOGGLE_BTN = '🕗 自動發文開關';   // 快速回覆上的自動發文開關（按一下切換）；軍師卡片只留「自動發文」一項
const HERO_BTN = '👤 設定主角';   // 短劇主角：按了一步步問名字、性別、年齡、外型
const HERO2_BTN = '👤 設定第二主角';   // 短劇第二位主角（需一男一女）
const QUICK = [['🐾 小乖', MUSE_BTN, MENU_BTN, '🪶軍師'],['📋 試算', AUTO_TOGGLE_BTN]];   // 2026-12-22 彥彬指示：底部快速回覆拿掉「貼上行程」「設定主角」「設定第二主角」（功能與文字指令保留）   // 「🪶軍師」不加空格：「🪶 軍師」是軍師卡片裡的「軍師判定」主題按鈕
const WALL_BTN = '🔎 見證庫';   // 見證庫網頁按鈕（LINE／Telegram 直接打開網頁）
const CHAN_BTN = '📺 頻道數據', CHAN_ADV_BTN = '💡 改善建議', CHAN_DIAG_BTN = '🧪 頻道診斷', CHAN_PL_BTN = '🎵 播放清單';   // YouTube 頻道：查數據、依數據給改善建議
const MENU_CARDS = [
  { en: 'XIAOGUAI', title: '小乖', sub: '你的專屬特助，語音對話、使用說明', items: [['🐾 小乖', '語音・選照片'], ['📅 行程', '今天・接下來・新增'], ['📊 用量', 'AI・YouTube 配額用量'], ['❓ 說明', '使用方式']] },   // 2026-12-22 彥彬指示拿掉「每日更新」「手動更新」按鈕（排程與文字指令保留）
  { en: 'MUSE', title: '小莫', sub: '小莫交來的回報與任務，都在小乖主頁一頁看完', items: [[MUSE_BTN, '最新回報・打開小乖主頁']] },   // 2026-12-22：取代「全平台經營」卡片（全平台經營的指令仍保留，打字可用）
  { en: 'REPLY', title: '回覆', sub: '貼上別人的留言，照與神對話的角度寫溫和回覆', items: [['📨 回覆留言', '貼上留言，寫溫和回覆'], ['📷 上傳截圖', '傳留言的截圖，讀出後回覆']] },   // 獨立卡片，放在頻道後面（字串直接寫，因為 RP_BTN 在後面才宣告）
  { en: 'CONCIERGE', title: '軍師', sub: '經營文案與個人化設定', items: [['🪶 智囊軍師', '經營文案'], ['✍️ 貼文案改寫', '貼上文案，照主題改寫'], ['📕 7張＋PDF', '輪播圖卡＋PDF'], ['💬 自動留言', '按一下開／關'], ['🕗 自動發文', '看狀態・開關在快速回覆']] },
  { en: 'VIDEO', title: '剪輯', sub: '傳影片給小乖，自動剪接、上字幕、動畫、配樂', items: [[REELS_BTN, '直式短影音'], [REELS_LONG_BTN, '完整長片'], [WM_BTN, '去掉固定位置的浮水印']] },
  { en: 'TESTIMONY', title: '見證', sub: '好見證整理好，隨時轉傳分享', items: [['💬 見證案例', '看見證・轉傳'], ['➕ 新增見證', '圖片影片文字'], ['🔍 查詢案例', '關鍵字找見證'], ['🗂️ 案例分類', '全部分類'], [WALL_BTN, '網頁找・一鍵分享']] },
  { en: 'BUSINESS', title: '試算', sub: '明細表一傳，金額與 PV 立刻算好', items: [['📋 試算', '傳明細表照片']] },
  { en: 'SEARCH', title: '搜尋', sub: '本機、網路，一找就到', items: [['📁 本機找', '存過的資料'], ['🌐 上網找', '即時搜尋']] },
];
const MENU_GROUPS = MENU_CARDS.map(c => c.items.filter(i => i[0][0] !== '§').map(i => i[0]));
// 回覆按鈕裡的整組常用選單換成精簡的 5 個（試算問題等專屬按鈕照留）；每組快速回覆都要有「💎 選單」，沒有就補一列
function quick_(b) {
  if (!b || !b.length || b === QUICK) return b;
  if (b === MENU) return QUICK;
  if ([].concat.apply([], b).indexOf(MENU_BTN) >= 0) return b;
  const rest = b.filter(r => MENU.indexOf(r) < 0);
  if (rest.length === b.length) return b.concat([[MENU_BTN]]);
  // 已經排在前面的按鈕不再在 QUICK 裡重複列出（例如「行程」回覆把「📋 貼上行程」放在「📅 行程頁」後面）
  const first = [].concat.apply([], rest);
  return rest.concat(QUICK.map(r => r.filter(t => first.indexOf(t) < 0)).filter(r => r.length));
}
// 超過上限（LINE 快速回覆最多 13 個、對話頁最多 16 個）時，先省掉前面的專屬按鈕，「💎 選單」一定留著
function capMenu_(items, max) {
  return items.length > max ? items.filter(t => t !== MENU_BTN).slice(0, max - 1).concat(MENU_BTN) : items;
}
function menuCard_() {
  const text = '💎 小乖功能選單\n' + MENU_CARDS.map(c => '\n【' + c.title + '】\n' + c.items.filter(i => i[0][0] !== '§').map(i => i[0] + '　' + i[1]).join('\n')).join('\n');
  return { text: text, buttons: MENU_GROUPS, flex: menuFlex_() };
}
// 象牙白＋香檳金精品風輪播卡片：每類一張，按一下就送出那個功能
function menuFlex_() {
  const GOLD = '#B08D57', INK = '#2A2118', SOFT = '#9A8B74', LINE = '#E8DCC4';
  const act = t => t === MUSE_BTN ? { type: 'uri', label: '小莫', uri: TALK_PAGE + '#muse' }
    : t === '📊 用量' ? { type: 'message', label: '用量', text: '用量' }
    : isTalkBtn_(t)
    ? { type: 'uri', label: '小乖', uri: talkUrl_() + (talkUrl_().indexOf('?') >= 0 ? '&' : '?') + 'openExternalBrowser=1' }
    : t === WALL_BTN ? { type: 'uri', label: '見證庫', uri: wallUrl_() }
    : t === SCHED_QUICK_BTN ? { type: 'uri', label: t.slice(0, 20), uri: talkMenuUrl_() }
    : { type: 'message', label: t.slice(0, 20), text: t };
  const name = t => t.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  const row = (it, first) => ({
    type: 'box', layout: 'horizontal', alignItems: 'center', paddingAll: '13px', cornerRadius: '12px',
    borderWidth: '1px', borderColor: first ? '#C9A56A' : LINE,
    background: first ? { type: 'linearGradient', angle: '120deg', startColor: '#E9D3A2', endColor: '#C9A56A' } : undefined,
    backgroundColor: first ? '#D9BC85' : '#FFFFFF',
    action: act(it[0] === '⏰ 每日更新' ? chanDailyTxt_() : it[0] === '🔄 手動更新' ? CHAN_BTN : it[0]), contents: [
      { type: 'text', text: name(it[0]), size: 'sm', weight: 'bold', color: INK, flex: 0 },
      { type: 'text', text: it[0] === '⏰ 每日更新' ? (chanDailyOn_() ? '已開啟・按一下關' : '已關閉・按一下開') : it[0] === '💬 自動留言' ? (prop_('LEAD_ON') === '1' ? '開著・按一下關' : '關著・按一下開')
        : it[0] === '🕗 自動發文' ? (prop_('AUTO_POST') === 'on' ? '開著・看詳情' : '關著・看詳情') : it[1], size: 'xxs', color: first ? '#5A4630' : SOFT, align: 'end', flex: 1, margin: 'md' },
      { type: 'text', text: '›', size: 'md', weight: 'bold', color: first ? INK : GOLD, flex: 0, margin: 'md' },
    ] });
  return { type: 'carousel', contents: MENU_CARDS.map((c, i) => ({
    type: 'bubble', size: 'kilo',
    styles: { body: { backgroundColor: '#FBF8F2' } },
    body: { type: 'box', layout: 'vertical', paddingAll: '0px', contents: [
      { type: 'box', layout: 'vertical', paddingAll: '22px', paddingBottom: '18px',
        background: { type: 'linearGradient', angle: '180deg', startColor: '#F4EAD6', endColor: '#FBF8F2' }, contents: [
        { type: 'box', layout: 'horizontal', contents: [
          { type: 'text', text: '小乖 · PRIVATE', size: 'xxs', weight: 'bold', color: GOLD, flex: 1 },
          { type: 'text', text: '0' + (i + 1) + ' / 0' + MENU_CARDS.length, size: 'xxs', color: '#B5A88F', align: 'end', flex: 0 },
        ] },
        { type: 'text', text: c.en.split('').join(' '), size: 'xxs', color: SOFT, margin: 'xxl' },
        { type: 'text', text: c.title, size: 'xxl', weight: 'bold', color: INK, margin: 'sm' },
        { type: 'box', layout: 'vertical', width: '28px', height: '2px', backgroundColor: '#C9A56A', margin: 'md', contents: [{ type: 'filler' }] },
        { type: 'text', text: c.sub, size: 'xs', color: '#7D6F5B', wrap: true, margin: 'md' },
      ] },
      { type: 'box', layout: 'vertical', spacing: 'sm', paddingStart: '22px', paddingEnd: '22px', contents: c.items.map((it, k) => it[0][0] === '§' ? { type: 'text', text: it[0].slice(1), size: 'xxs', weight: 'bold', color: GOLD, margin: k ? 'lg' : 'none' } : row(it, k === 0)) },
      { type: 'filler' },
      { type: 'text', text: '彥彬｜特助小乖', size: 'xxs', color: '#B5A88F', align: 'center', margin: 'xl' },
      { type: 'box', layout: 'vertical', height: '18px', contents: [{ type: 'filler' }] },
    ] },
  })) };
}

const HELP_TEXT = [
  '小乖可以幫你 👇（按「💎 選單」看全部卡片）',
  '',
  '🪶 軍師：選主題，寫文案＋3 張圖卡',
  '💬 見證：按「新增見證」再傳圖片影片，之後查詢、轉傳分享',
  '📋 試算：先按「試算」再傳明細表照片',
  '🎬 Reels：在 Telegram 傳影片，自動剪輯、字幕、動畫字卡、配樂，回覆就能改',
  '📅 行程：新增、今天、這週、刪除',
  '📝 筆記：新增筆記、看筆記和待辦',
  '📁 搜尋：本機找、上網找',
  '🎤 語音：傳語音給小乖，小乖用語音回',
  '',
  '也可以直接說：「明天3點提醒我開會」',
].join('\n');
const HELP_MORE = [
  '📖 更多用法',
  '',
  '【🪶 軍師】',
  '・按「🪶 智囊軍師」選主題：修行、軍師判定、觀念、健康、火山草本、經營、網路行銷',
  '・按「📨 回覆留言」（或說「回覆留言」），貼上別人的留言，照與神對話的角度寫一段溫和的回覆',
  '・文案會畫成 3 張圖卡（不同切角）一起給你，長按圖片可以存；「🔁 再寫一篇」同主題換一篇',
  '・按「⚙️ 圖卡設定」看、改圖卡署名、文案標題和「新增見證」的說明（打「預設」改回原本的）',
  '',
  '【💬 見證】',
  '・按「➕ 新增見證」後 10 分鐘內傳的圖片、影片都存成見證（LINE、Telegram 都可以），傳完按「✅ 存好了」',
  '・Telegram 轉傳時說明打「#見證案例」也可以；LINE 傳影片一律存進案例庫',
  '・LINE、Telegram 存的見證兩邊都看得到、都能轉傳',
  '・按「💬 見證案例」看見證：圖片影片會直接傳出來，長按就能轉傳',
  '・改說明：存好時或見證卡片上按「✏️ 改說明」，再打新的說明（打「取消」不改）',
  '・查詢：按「🔍 查詢案例」再打關鍵字（產品、人名、說明都可以），也能直接打「查詢案例 王太太」',
  '・刪除：存好時或見證卡片上按「🗑️ 刪除」，再按「確定刪除」才會刪',
  '・案例分類：看每類有幾筆；改分類 名稱：改剛存那筆的分類',
  '・新增分類／分類改名 舊 新／刪除分類',
  '',
  '【🎬 剪輯】',
  '・在 Telegram 按「🎬 剪 Reels」再傳影片，或傳影片時說明寫「剪 Reels」',
  '・自動挑精華、剪掉停頓，剪成直式 9:16、上中英短句字幕、開頭動畫字卡、配背景音樂，大約 3～6 分鐘傳回來，還附貼文文案',
  '・要改哪裡：長按小乖傳回的影片按「回覆」直接說（例如：字幕大一點、標題久一點、剪成 30 秒），就會再剪一版',
  '・學風格：傳一張喜歡的影片截圖，說明寫「風格」，之後都照那個字幕樣子剪；打「Reels 風格預設」換回原本的',
  '・說明可以加：「30秒」「標題：邀約三招」「只要中文字幕」「不要字幕」「不要配樂」「清新／溫暖／沉穩」（配樂風格）',
  '・影片要在 20MB 以內（Telegram 傳影片時選壓縮就好）',
  '',
  '【📋 試算】',
  '・先按「📋 試算」再傳明細表 → 回答 4 題就出報表',
  '・LINE 沒按試算就傳圖片，小乖會問要「試算這張／存成見證／看圖說明」',
  '・讀錯可打：改 255A 3顆／刪 270／加 260 3顆',
  '・打「取消」停止試算',
  '',
  '【📅 行程】',
  '・按「➕ 新增行程」（或快速回覆的「📋 貼上行程」）→ 直接打或貼上行程，小乖自動排好，一次可以排好幾筆',
  '・今天行程、行程：照日期時間排好，已經過了的不顯示',
  '・按「🗑️ 刪除行程」點一筆就刪，刪錯可以按「↩️ 復原」；也可以說「刪除 名稱」',
  '・過了日期的行程會自動刪掉',
  '',
  '【📝 筆記】',
  '・按「✍️ 新增筆記」再打內容就存好',
  '・行程有固定時間；待辦是沒有時間、做完才算的事',
  '・說「完成 名稱」「刪除 名稱」整理待辦和筆記',
  '',
  '【📁 搜尋】',
  '・本機找 關鍵字：找案例庫、待辦、筆記',
  '・上網找 關鍵字：上網找資料（按按鈕後也可以傳語音）',
  '',
  '【🎤 語音對話】',
  '・傳語音給小乖，小乖也用語音回你',
  '・語音回覆 開：打字也用語音回；語音回覆 關：只回文字',
  '',
  '【👥 群組】',
  '・邀請小乖：10 分鐘內由你邀進群組；群組裡開頭打「小乖」才會回',
  '・小乖離開：退出群組；群組關：離開全部群組',
  '',
  '【其他】',
  '・清除對話：忘掉聊天內容（資料不刪）',
].join('\n');

/* ============ 設定值（指令碼屬性） ============ */
// 指令碼屬性一格只能放約 9KB（中文約 3000 字），超過會直接出錯、整筆存不進去（2026-12-24：一次放 5 支以上影片，社群佇列就會超過）。
// 太長的內容自動拆成好幾格存（k#1、k#2…），k 本身只放「分段標記｜這次的編號｜格數」；讀的時候接回來。沒超過的跟以前一樣存一格。
const PROP_MAX_BYTES_ = 8500, PROP_PART_ = 2800, PROP_SPLIT_ = '@@分段|';
function propBytes_(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); n += c < 128 ? 1 : c < 2048 ? 2 : 3; }
  return n;
}
function prop_(k) {
  const store = PropertiesService.getScriptProperties();
  for (let t = 0; t < 3; t++) {
    const v = store.getProperty(k) || '';
    if (v.indexOf(PROP_SPLIT_) !== 0) return v;
    const m = v.split('|'), parts = [];
    for (let i = 1; i <= Number(m[2]); i++) {
      const p = store.getProperty(k + '#' + i) || '';
      if (p.indexOf(m[1] + '|') !== 0) break;   // 剛好有別的排程正在寫：等一下重讀
      parts.push(p.slice(m[1].length + 1));
    }
    if (parts.length === Number(m[2])) return parts.join('');
    Utilities.sleep(300);
  }
  throw new Error('設定「' + k + '」分段資料不完整，讀不到');
}
function setProp_(k, v) {
  const store = PropertiesService.getScriptProperties(), s = String(v);
  if (s.length <= PROP_PART_ || propBytes_(s) <= PROP_MAX_BYTES_) { store.setProperty(k, v); return; }
  const id = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), parts = [];
  for (let i = 0; i < s.length;) {
    let end = Math.min(s.length, i + PROP_PART_);
    const c = s.charCodeAt(end - 1);
    if (end < s.length && c >= 0xD800 && c <= 0xDBFF) end--;   // 不把一個表情符號切成兩半
    parts.push(s.slice(i, end)); i = end;
  }
  parts.forEach((p, i) => store.setProperty(k + '#' + (i + 1), id + '|' + p));
  store.setProperty(k, PROP_SPLIT_ + id + '|' + parts.length);
}

/* ============ 一次性安裝：在編輯器選 setup 執行 ============ */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('請從試算表的「擴充功能 → Apps Script」開啟這份程式，再執行 setup。');
  setProp_('SHEET_ID', ss.getId());

  const headers = {
    todos: ['id', '更新時間', '摘要', '資料（請勿手動修改）'],
    events: ['id', '更新時間', '摘要', '資料（請勿手動修改）'],
    reminders: ['id', '更新時間', '摘要', '資料（請勿手動修改）'],
    notes: ['id', '更新時間', '摘要', '資料（請勿手動修改）'],
    deleted: ['id', '刪除時間（毫秒）'],
    profile: ['資料（請勿手動修改）'],
    chat: ['時間', '角色', '內容'],
  };
  Object.keys(SHEETS).forEach(k => {
    const sh = ss.getSheetByName(SHEETS[k]) || ss.insertSheet(SHEETS[k]);
    sh.getRange(1, 1, 1, headers[k].length).setValues([headers[k]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });

  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'checkReminders')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkReminders').timeBased().everyMinutes(5).create();

  if (!prop_('SYNC_KEY')) setProp_('SYNC_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 12));
  if (!prop_('MODEL')) setProp_('MODEL', AI_MODEL_);
  Logger.log('安裝完成！你的同步密碼是：' + prop_('SYNC_KEY'));
}

// 一次性小工具（2026-11-18）：在編輯器選這個函式按「執行」，SYNC_KEY 的值會印在「執行記錄」裡。只讀取，不改任何屬性。
function showSyncKey() {
  Logger.log('SYNC_KEY 目前是：' + prop_('SYNC_KEY'));
}

/* ============ 接上 Telegram：部署完成後在編輯器選 setupTelegram 執行 ============ */
function setupTelegram() {
  if (!prop_('TELEGRAM_BOT_TOKEN')) throw new Error('請先在指令碼屬性填入 TELEGRAM_BOT_TOKEN。');
  const base = prop_('WEBAPP_URL');
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(base)) throw new Error('請先在指令碼屬性填入 WEBAPP_URL（部署後拿到、結尾是 /exec 的網址）。');
  const res = tgApi_('setWebhook', {
    url: base + '?key=' + encodeURIComponent(prop_('SYNC_KEY')),
    allowed_updates: ['message'],
    drop_pending_updates: true,
  });
  Logger.log('Telegram 回應：' + res);
}

/* ============ 入口 ============ */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.state && (p.code || p.error) && prop_('TK_STATE')) return tkCallback_(p);   // TikTok 登入回來
  // 「嘿 Siri，小乖」：iPhone 捷徑把聽到的話用 ?key=同步密碼&ask=… 傳進來，小乖回一段可以直接念出來的文字
  if (p.ask !== undefined) {
    if (!prop_('SYNC_KEY') || p.key !== prop_('SYNC_KEY')) return ContentService.createTextOutput('同步密碼不對，請檢查捷徑裡的網址。');
    return ContentService.createTextOutput(askByVoice_(String(p.ask), '', true));
  }
  // 「小乖對話」頁面：手機打開 Webhook 網址再加 &page=talk，加到主畫面就像 App
  if (p.page === 'talk') {
    // 舊的橘棕對話頁已停用：轉到小乖主頁（Assistant.html，對話分頁）；密碼仍在主頁輸入
    const to = TALK_PAGE;
    return HtmlService.createHtmlOutput('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><script>try{window.top.location.replace(' + JSON.stringify(to) + ');}catch(e){}</script></head>' +
      '<body style="margin:0;background:#15120E;color:#F3EBDD;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh">' +
      '<a href="' + to + '" target="_top" style="color:#C9A56A;font-size:18px;text-decoration:none;border:1px solid #C9A56A;border-radius:12px;padding:14px 22px">開啟小乖</a></body></html>')
      .setTitle('小乖').addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
      .setFaviconUrl('https://fonts.gstatic.com/s/e/notoemoji/latest/1f43e/512.png');
  }
  return ContentService.createTextOutput('小乖雲端服務運作中');
}

// 小乖主頁的程式存在使用者的雲端硬碟（不在 GitHub）。檔案 ID 存在「指令碼屬性」ASSISTANT_FILE_ID，只需執行一次 setAssistantFileId。
// 程式版本標記：貼上新檔後，執行記錄與錯誤訊息會顯示這個版本，方便確認是不是新版
const ASSISTANT_CODE_VERSION = 'gh-v1';
function assistantHtml_() {
  // 先讀 GitHub 上最新的主頁（assistant-src/Assistant.html），合併後立刻生效，不用再同步雲端硬碟
  try {
    // 用最新 commit 的固定網址讀，避開 GitHub 的 main 快取（最多 5 分鐘），合併後馬上就是新版
    const gh = UrlFetchApp.fetch('https://raw.githubusercontent.com/yb131419/Tezhu/' + gitMainSha_() + '/assistant-src/Assistant.html', { muteHttpExceptions: true });
    if (gh.getResponseCode() === 200 && gh.getContentText('UTF-8').indexOf('<html') >= 0) return gh.getContentText('UTF-8');
  } catch (e) { console.error('讀取 GitHub 主頁失敗，改用雲端硬碟：' + e); }
  const id = String(PropertiesService.getScriptProperties().getProperty('ASSISTANT_FILE_ID') || '').trim();
  if (!id) throw new Error('尚未設定小乖主頁檔案 ID：請在編輯器執行一次 setAssistantFileId');
  // 第一步：用 Drive 進階服務看這個 ID 是什麼（捷徑改找目標、資料夾直接說明）
  let target = id, meta = null, advErr = '';
  try { meta = Drive.Files.get(id, { fields: 'id,name,mimeType,shortcutDetails', supportsAllDrives: true }); }
  catch (e) { advErr = errText_(e); }
  if (meta) {
    if (meta.mimeType === 'application/vnd.google-apps.folder') throw new Error('這個 ID 是資料夾（' + meta.name + '），要填的是 Assistant.html 檔案的 ID');
    if (meta.mimeType === 'application/vnd.google-apps.shortcut' && meta.shortcutDetails && meta.shortcutDetails.targetId) target = meta.shortcutDetails.targetId;
  }
  // 第二步：讀取檔案內容，失敗時把 Drive 的錯誤與進階服務的結果一併回報
  try { return DriveApp.getFileById(target).getBlob().getDataAsString('UTF-8'); }
  catch (e2) { throw new Error('讀取檔案失敗（ID ' + target + '）：' + errText_(e2) + (advErr ? '；進階服務：' + advErr : '')); }
}

// 一次性：在 Apps Script 編輯器選「setAssistantFileId」按「執行」一次，把檔案 ID 寫進指令碼屬性。
// 執行記錄會顯示「已設定」與讀回的 ID。之後可以刪掉這個函式。
function setAssistantFileId() {
  const id = '1nxumIhDo6tUeXxOKagDUAcQlaNReOqLa';
  PropertiesService.getScriptProperties().setProperty('ASSISTANT_FILE_ID', id);
  Logger.log('已設定 ASSISTANT_FILE_ID，讀回：' + PropertiesService.getScriptProperties().getProperty('ASSISTANT_FILE_ID'));
}

// 把錯誤轉成可讀文字：名稱｜訊息（訊息空白時改用 String(錯誤)）
function errText_(e) {
  const name = (e && e.name) || 'Error';
  const msg = (e && e.message) || String(e);
  return name + '｜' + msg;
}

// 在 Apps Script 編輯器選「authorizeAssistant」按「執行」：會跳出雲端硬碟授權，並在「執行記錄」顯示能不能讀到小乖主頁（不影響網頁）。
function authorizeAssistant() {
  Logger.log('版本：' + ASSISTANT_CODE_VERSION);
  try {
    const html = assistantHtml_();
    Logger.log('小乖主頁讀取成功，長度 ' + html.length + '，開頭：' + html.slice(0, 40));
  } catch (err) {
    Logger.log('版本 ' + ASSISTANT_CODE_VERSION + '｜小乖主頁讀取失敗：' + errText_(err) + (err && err.stack ? '\n' + err.stack : ''));
    throw err;
  }
}

// 對話頁網址：小乖網址放在 ?u= 裡，第一次打開會自動填好，只要輸入同步密碼（密碼不放網址）
let TALK_URL_ = null;
function talkUrl_() {
  if (TALK_URL_ !== null) return TALK_URL_;
  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { console.error(e); }
  TALK_URL_ = TALK_PAGE + (url ? '?u=' + encodeURIComponent(url) : '');
  return TALK_URL_;
}

function talkLink_() {
  return '🐾 小乖對話頁：\n' + talkUrl_()
    + '\n\n第一次打開只要輸入同步密碼（會藏起來、記在手機上）。在 Safari 按「分享 → 加入主畫面」，桌面就有小乖。';
}

// 「🐾 對話頁」按鈕直接打開網頁：LINE 用網址按鈕（開到 Safari，麥克風才能用），Telegram 用 Web App 按鈕
const TALK_BTN = '🐾 小乖';
const TALK_BTN_OLD_ = '🐾 對話頁';   // 舊按鈕文字（舊的鍵盤還在手機上時仍然要能用）
function isTalkBtn_(t) { return t === TALK_BTN || t === TALK_BTN_OLD_; }
const SCHED_QUICK_BTN = '📅 行程';   // 快速回覆的行程：直接打開對話頁的 ☰ 選單（#menu）
function talkMenuUrl_() { return talkUrl_() + (talkUrl_().indexOf('?') >= 0 ? '&' : '?') + 'openExternalBrowser=1#menu'; }
const SCHED_BTN = '📅 行程頁';   // 「行程」回覆的第一個快速回覆：直接打開 Assistant.html#sched（行程面板）
function lineQuick_(t) {
  if (t === PHOTO_BTNS[0]) return { type: 'action', action: { type: 'cameraRoll', label: t } };
  if (t === PHOTO_BTNS[1]) return { type: 'action', action: { type: 'camera', label: t } };
  if (isTalkBtn_(t)) return { type: 'action', action: { type: 'uri', label: t, uri: talkUrl_() + (talkUrl_().indexOf('?') >= 0 ? '&' : '?') + 'openExternalBrowser=1' } };
  if (t === SCHED_QUICK_BTN) return { type: 'action', action: { type: 'uri', label: t, uri: talkMenuUrl_() } };
  if (t === SCHED_BTN) return { type: 'action', action: { type: 'uri', label: t, uri: SCHEDULE_URL } };
  if (t === MUSE_BTN) return { type: 'action', action: { type: 'uri', label: t, uri: TALK_PAGE + '#muse' } };
  if (t === WALL_BTN) return { type: 'action', action: { type: 'uri', label: t, uri: wallUrl_() } };
  return { type: 'action', action: { type: 'message', label: t.slice(0, 20), text: t } };
}
// 試算要照片時給的按鈕：LINE 直接打開相簿／相機，對話頁打開選照片；Telegram 沒有這種按鈕，改成文字提示
const PHOTO_BTNS = ['📷 選照片', '📸 拍照'];
function tgKey_(t) { return t === MUSE_BTN ? { text: t, web_app: { url: TALK_PAGE + '#muse' } } : t === SCHED_BTN ? { text: t, web_app: { url: SCHEDULE_URL } } : isTalkBtn_(t) ? { text: t, web_app: { url: talkUrl_() } } : t === SCHED_QUICK_BTN ? { text: t, web_app: { url: talkUrl_() + '#menu' } } : t === WALL_BTN ? { text: t, web_app: { url: wallUrl_().replace(/[?&]openExternalBrowser=1$/, '') } } : { text: t }; }
// 「🔎 見證庫」網頁（Cases.html）：跟對話頁一樣把小乖網址放 ?u=，密碼不放網址
const WALL_PAGE = 'https://yb131419.github.io/Tezhu/Cases.html';
function wallUrl_() { const t = talkUrl_(), i = t.indexOf('?'); return WALL_PAGE + (i >= 0 ? t.slice(i) + '&' : '?') + 'openExternalBrowser=1'; }
function wallLink_() { return '🔎 見證庫網頁：\n' + wallUrl_() + '\n\n① 打關鍵字或點分類找見證\n② 點縮圖看影片／圖片\n③ 按「分享到 LINE」選要傳給誰\n\n常用的按 ⭐ 會排在最前面。第一次打開要輸入同步密碼。'; }

// 「小乖對話」頁面用 google.script.run 呼叫這個（名字不能加底線，頁面才叫得到）；回 { say: 念的, show: 畫面顯示的 }
// 小乖主頁的對話分頁（google.script.run）先只轉文字，再用 talk(..., spoken) 送出去執行
function talkHeard(key, audio64, audioType) {
  if (!prop_('SYNC_KEY') || key !== prop_('SYNC_KEY')) throw new Error('同步密碼不對');
  return { heard: transcribeAudio_(audio64, audioType) };
}
function transcribeAudio_(audio64, audioType) {
  const mt = String(audioType || 'audio/mp4');
  const ext = /webm/.test(mt) ? 'webm' : /ogg/.test(mt) ? 'ogg' : /wav/.test(mt) ? 'wav' : 'm4a';
  return transcribe_(Utilities.newBlob(Utilities.base64Decode(String(audio64)), mt, 'voice.' + ext), 'voice.' + ext);
}
function talk(key, q, image, voice, audio64, audioType, spoken) {
  if (!prop_('SYNC_KEY') || key !== prop_('SYNC_KEY')) return { say: '同步密碼不對。', show: '同步密碼不對。' };
  ASK_SHOW_ = ''; ASK_BTNS_ = []; ASK_IMG_ = ''; ASK_IMGS_ = []; TALK_CASES_ = []; TALK_MODE_ = true;
  let heard = '';
  if (audio64) {   // 對話頁按麥克風錄的音：先轉文字
    const mt = String(audioType || 'audio/mp4');
    try {
      heard = transcribe_(Utilities.newBlob(Utilities.base64Decode(String(audio64)), mt, 'voice.' + (/webm/.test(mt) ? 'webm' : /ogg/.test(mt) ? 'ogg' : 'm4a')), 'voice.' + (/webm/.test(mt) ? 'webm' : /ogg/.test(mt) ? 'ogg' : 'm4a'));
    } catch (e) { console.error(e.message); }
    if (!heard) return { say: '抱歉，我沒聽清楚，請再說一次。', show: '抱歉，我沒聽清楚，請再說一次。', buttons: [], audio: '', heard: '' };   // 聽不清楚就再問一次，不執行也不記錄
    q = heard;
  }
  const say = askByVoice_(String(q || ''), image || '', !!audio64 || !!spoken);   // 對話頁按麥克風錄的音＝語音；打字或按按鈕＝不是
  let audio = '';
  if (voice && say && prop_('OPENAI_API_KEY')) {   // 用跟 LINE／Telegram 一樣的小乖聲音念
    try { audio = Utilities.base64Encode(tts_(say, 'mp3').getBytes()); } catch (e) { console.error(e.message); }
  }
  return { say: say, show: String(ASK_SHOW_ || say).replace(/\*\*/g, ''), buttons: ASK_BTNS_, audio: audio, heard: heard, img: ASK_IMG_, imgs: ASK_IMGS_, cases: TALK_CASES_ };
}
let ASK_SHOW_ = '', ASK_BTNS_ = [], ASK_IMG_ = '', ASK_IMGS_ = [], TALK_MODE_ = false, VOICE_ONLY_ = false;
let VOICE_IN_ = false;   // 這句話是用講的來的（語音、捷徑）：交易的買賣、確認只能在卡片按鈕上做，語音不直接下單
const TALK_PAGE = 'https://yb131419.github.io/Tezhu/Assistant.html';
// 回覆帶的按鈕（例如試算問「現金／刷卡」）給對話頁當快速回覆；一般選單就不用
function askButtons_(ans) {
  const b = quick_(ans && typeof ans === 'object' && ans.buttons);
  ASK_BTNS_ = b && b !== QUICK ? capMenu_([].concat.apply([], b).filter(t => !isTalkBtn_(t)), 16) : [];
}

// 語音轉成的字結尾常多一個「。」（例如「試算。」），指令就對不上、變成一般聊天；結尾的標點和空白拿掉
function voiceText_(t) { return String(t || '').trim().replace(/[\s。．.！!？?，,、；;~～…]+$/u, ''); }

function askByVoice_(q, image, spoken) {
  VOICE_IN_ = !!spoken;
  q = voiceText_(q);
  if (image) { const rpp = rpPhoto_(image); if (rpp) return rpp; return askPhoto_(q, image); }   // 回覆留言等截圖時，先讀出留言再照規則寫回覆
  if (!q) return '我在，請說。';
  // 用講的、又不像要小乖做事或問問題（例如電視或旁人的話被辨識出來）：不叫 AI，免得它回「我會幫你記下」卻沒記
  if (VOICE_IN_ && !ADD_WORDS.test(q) && !WHEN_WORDS.test(q) && !DEL_WORDS.test(q) && !ASK_WORDS.test(q)) return '我沒有聽出要我做的事。要我記下什麼，請說「幫我記…」；想問什麼，直接問我。';
  if (/^(沒事了?|沒有了?|結束|掰掰|再見|不用了?|謝謝)[。！!]?$/.test(q)) return '好，有事再叫我。';
  CURRENT_TG_CHAT_ = ''; LINE_MODE_ = false;
  VOICE_ONLY_ = !TALK_MODE_;
  let ans;
  try { ans = answer_(q); } catch (err) { console.error(err); return '小乖現在有點問題，等一下再試試看。'; }
  ASK_SHOW_ = String(ans && typeof ans === 'object' ? ans.text : ans || '');
  askButtons_(ans);
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (LAST_QUOTE_ && TALK_MODE_) {   // 對話頁：跟 LINE 一樣在畫面上顯示報表，不傳到 Telegram
    const rp = reportLine_();
    const imgs = rp.msgs.filter(m => m.type === 'image').map(m => m.originalContentUrl);
    ASK_IMGS_ = imgs;
    ASK_SHOW_ = imgs.length ? rp.short : ASK_SHOW_ + '\n\n' + rp.msgs[0].text;
    return speechText_(rp.short || ASK_SHOW_) || '試算好了。';
  }
  if (LAST_QUOTE_ && tg) {   // 回答完試算問題就出報表：圖片傳到 Telegram
    const short = sendReportTg_(tg);
    tgSend_(tg, short || ans);
    return '試算好了，報表已經傳到 Telegram。';
  }
  LAST_QUOTE_ = null;
  if (KIT_PENDING_) {   // 7張＋PDF：對話頁直接等做好；捷徑就傳到 Telegram
    if (TALK_MODE_) {
      const fail = kitRun_(() => { try { ASK_IMG_ = kitTalk_(); } catch (e) { console.error(e); } });
      if (fail) { ASK_SHOW_ = String(fail.text || fail); return ASK_SHOW_; }
      return '7 張圖卡和 PDF 做好了，在畫面上。';
    }
    if (tg) { const fail = kitRun_(() => kitTg_(tg)); return fail ? String(fail.text || fail) : '7 張圖卡和 PDF 做好了，已經傳到 Telegram。'; }
    KIT_PENDING_ = ''; busyEnd_('KIT_BUSY');
    return '7張＋PDF 要在 LINE、Telegram 或對話頁按按鈕做喔。';
  }
  if (LAST_CARD_) {   // 智囊軍師：對話頁直接顯示圖卡；捷徑（嘿 小乖）就傳到 Telegram
    if (TALK_MODE_) { try { ASK_IMG_ = cardData_(); } catch (e) { console.error(e); ASK_IMG_ = ''; } return '文案和圖卡寫好了，在畫面上，長按圖卡可以存。'; }
    if (tg) { sendCardTg_(tg); tgSend_(tg, ans); return '文案和圖卡寫好了，已經傳到 Telegram。'; }
    LAST_CARD_ = null;
  }
  return speechText_(ans) || '好的。';
}

// 捷徑從手機相簿選照片傳來（base64）：明細表就試算，報表傳到 Telegram；其他照片就看圖回答
function askPhoto_(q, b64) {
  CURRENT_TG_CHAT_ = '';
  const raw = String(b64).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (raw.length < 100) return '照片沒有收到，再試一次看看。';
  if (raw.length > 14e6) return '照片太大了，換一張小一點的再傳。';
  const img = 'data:image/jpeg;base64,' + raw;
  const before = prop_('QUOTE_STATE');
  let ans;
  try { ans = image_(q, img); } catch (err) { console.error(err); return '照片讀取失敗（' + String(err && err.message || err).slice(0, 120) + '），等一下再試試看。'; }
  ASK_SHOW_ = String(ans && typeof ans === 'object' ? ans.text : ans || '');
  askButtons_(ans);
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (LAST_QUOTE_ && TALK_MODE_) {   // 對話頁：跟 LINE 一樣，文字重點＋報表圖片，不傳到 Telegram
    const rp = reportLine_();
    const imgs = rp.msgs.filter(m => m.type === 'image').map(m => m.originalContentUrl);
    ASK_IMGS_ = imgs;
    ASK_SHOW_ = imgs.length ? rp.short : ASK_SHOW_ + '\n\n' + rp.msgs[0].text;
    return speechText_(rp.short || ASK_SHOW_) || '試算好了。';
  }
  if (LAST_QUOTE_) {
    if (tg) {
      const short = sendReportTg_(tg);
      tgSend_(tg, short || ans);
      return '試算好了，報表和明細已經傳到 Telegram。';
    }
    LAST_QUOTE_ = null;
  }
  // 試算的問題（現金還是刷卡…）傳到 Telegram 用按鈕回答，手機只回一句短的（使用者不要一直念）
  if (!TALK_MODE_ && tg && prop_('QUOTE_STATE') && prop_('QUOTE_STATE') !== before) {
    tgSend_(tg, ans);
    return '收到明細表，問題傳到 Telegram 了，按按鈕回答就好。';
  }
  return speechText_(ans) || '好的。';
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: '格式錯誤' }); }

  // 官方 LINE「彥彬｜生活筆記」的 Webhook（網址帶 ?oa=通關密碼，跟小乖自己的 LINE 分開）
  if (Array.isArray(body.events) && !body.action && e.parameter.oa !== undefined) {
    if (!prop_('OA_KEY') || e.parameter.oa !== prop_('OA_KEY')) return text_('forbidden');
    body.events.forEach(ev => { try { oaHandle_(ev); } catch (err) { console.error(err); } });
    return ack_();
  }

  // LINE Webhook（Apps Script 讀不到 X-Line-Signature，改用網址上的 key 當通關密碼）
  if (Array.isArray(body.events) && !body.action) {   // LINE 的通知沒有 action；網頁的請求（例如批次貼上行程）有 action，不能被這裡攔下
    if (e.parameter.key !== prop_('SYNC_KEY')) return text_('forbidden');
    body.events.forEach(ev => {
      try { handleLine_(ev); } catch (err) { console.error(err); }
    });
    return ack_();
  }

  // Telegram Webhook（同樣用網址上的 key 驗證）
  if (body.update_id !== undefined) {
    if (e.parameter.key !== prop_('SYNC_KEY')) return text_('forbidden');
    try { handleTelegram_(body); } catch (err) { console.error(err); }
    return ack_();
  }

  // IG／FB 留言 → 小乖私訊（Meta 通知先到 Cloudflare 中繼站，中繼站把通關密碼放進 relay 再轉來）
  if (body.object && Array.isArray(body.entry)) {
    if (!prop_('LEAD_RELAY') || body.relay !== prop_('LEAD_RELAY')) { leadLog_('收到通知，但中繼站的 RELAY_KEY 對不上（Cloudflare 的 RELAY_KEY 要跟「留言設定」給的一樣）'); return text_('forbidden'); }
    try { leadHandle_(body); } catch (err) { console.error(err); }
    return ack_();
  }

  // 網頁 AI 代理（ai-proxy/AiProxy.gs 一起貼進專案後才會啟用）
  if (body.action === 'openai' && typeof handleAiProxy_ === 'function') return handleAiProxy_(body);
  if (body.action === 'imgUpload') return imgUploadHandle_(body);

  // GitHub Actions 自動部署後回報版本數：超過 100 個就推 LINE／Telegram 提醒清理（金鑰在指令碼屬性 VERSION_ALERT_KEY）
  if (body.action === 'gasVersionAlert') {
    if (!prop_('VERSION_ALERT_KEY') || String(body.key || '') !== prop_('VERSION_ALERT_KEY')) return text_('forbidden');
    try { versionAlertPush_(Number(body.count) || 0); } catch (err) { console.error(err); }
    return text_('ok');
  }

  // 小乖主頁（Assistant.html）：程式不放在公開的 GitHub，由這裡回傳。密碼放在 POST 本文（不進網址、不進請求紀錄）；
  // 用文字回傳（不用 HtmlService），因為主頁以 fetch 取得後再寫入頁面，HtmlService 不能跨網域讀取。
  // 上線檢查：只回目前主頁的版本號（不含任何資料，不需要密碼），給 GitHub 的「檢查主頁是否上線」用
  if (body.action === 'assistantVersion') {
    try { const m = /<meta name="xg-version" content="([^"]*)">/.exec(assistantHtml_()); return text_('主頁版本：' + (m ? m[1] : '（沒有版本號）')); }
    catch (err) { return text_('主頁讀取失敗：' + errText_(err)); }
  }
  if (body.action === 'assistant') {
    if (!prop_('SYNC_KEY') || String(body.key || '') !== prop_('SYNC_KEY')) return text_('同步密碼不對');
    try { return text_(assistantHtml_()); }
    catch (err) { console.error(err); return text_('版本 ' + ASSISTANT_CODE_VERSION + '｜小乖主頁讀取失敗：' + errText_(err)); }
  }

  // 小乖主頁「🎬 轉成文字稿」：先排進佇列（ytsumStart），再用 ytsumGet 取結果（YtSummary.gs）
  if (body.action === 'ytsumStart' || body.action === 'ytsumGet') {
    if (!prop_('SYNC_KEY') || String(body.key || '') !== prop_('SYNC_KEY')) return json_({ text: '同步密碼不對' });
    try { return json_(body.action === 'ytsumStart' ? ytsumApiStart_(String(body.url || '')) : ytsumApiGet_(String(body.id || ''))); }
    catch (err) { console.error(err); return json_({ done: true, text: '小乖這邊出錯：' + errText_(err) }); }   // 出錯也回 JSON，網頁才看得到原因（不會變成 Load failed）
  }

  // 對話頁兩步語音：先只轉文字（馬上顯示你說的話），再用 action:'talk' 送出去執行
  // 對話頁真人語音：文字先出來，語音另外合成（不擋住回答）
  if (body.action === 'tts') {
    if (!prop_('SYNC_KEY') || String(body.key || '') !== prop_('SYNC_KEY')) return json_({ audio: '' });
    try { return json_({ audio: Utilities.base64Encode(tts_(String(body.text || ''), 'mp3').getBytes()) }); }
    catch (err) { console.error(err); return json_({ audio: '' }); }
  }

  if (body.action === 'transcribe') {
    if (!prop_('SYNC_KEY') || String(body.key || '') !== prop_('SYNC_KEY')) return json_({ heard: '', say: '同步密碼不對。' });
    try { return json_({ heard: transcribeAudio_(body.audio, body.audioType) }); }
    catch (err) { console.error(err); return json_({ heard: '' }); }
  }

  // 前端「小乖對話」網頁（Assistant.html 的對話分頁）：回 JSON { say, show, buttons }
  if (body.action === 'talk') {   // 出錯也要回 JSON，對話頁才看得到原因（不然只會顯示「連線有問題」）
    try { return json_(talk(String(body.key || ''), body.ask, body.image, body.voice, body.audio, body.audioType, body.spoken)); }
    catch (err) { console.error(err); const m = '小乖出了點問題：' + (err && err.message || err); return json_({ say: m, show: m, buttons: [], audio: '', heard: '', img: '' }); }
  }

  // 「嘿小乖」捷徑傳照片（POST JSON：{ action:'ask', key, ask, image: base64 }）
  if (body.action === 'ask') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return text_('同步密碼不對，請檢查捷徑裡的設定。');
    return text_(askByVoice_(String(body.ask || ''), body.image || '', true));
  }

  // 「嘿 小乖 寫文案」捷徑：POST JSON { action:'card', key, ask:'火山草本' } → { text: 可直接貼的文案, img: 圖卡 PNG 的 base64 }
  if (body.action === 'card') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, text: '同步密碼不對，請檢查捷徑裡的 key。', img: '' });
    return json_(cardApi_(String(body.ask || '')));
  }

  // 小乖主頁「🏢 系統辦公室」開會回報（Office.gs）：各部門進度，只讀
  if (body.action === 'officeReport') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼不對' });
    try { return json_(typeof officeReport_ === 'function' ? officeReport_() : { ok: false, error: '還沒有開會回報功能' }); }
    catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }
  // 一次讀一個部門（手機一次讀全部會 Load failed）
  if (body.action === 'officeDept') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼不對' });
    try { return json_(officeDept_(String(body.dept || ''))); }
    catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }
  // 小乖主頁「📥 小莫回報」：直接在頁面看回報內容（MuseWatch.gs 的 museReportsApi_，只讀）
  if (body.action === 'museReports') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼不對' });
    try { return json_(museReportsApi_()); }
    catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }
  // 小乖主頁「📚 PDF 總整理」：分類列出雲端「彥彬PDF總整理」的內容（PdfLibrary.gs，只讀試算表，需同步密碼）
  if (body.action === 'pdfLib') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼不對' });
    try { return json_(pdlApi_()); }
    catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }
  // 小乖主頁 PDF 總整理的全文功能（PdfLibrary.gs）：pdfText 看全文、pdfSearch 全文搜尋、pdfAsk 問小乖（附出處）；需同步密碼
  if (['pdfText', 'pdfSearch', 'pdfAsk'].indexOf(body.action) >= 0) {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼不對' });
    try { return json_(pdlRoute_(body)); }
    catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }
  // GitHub Actions 檢查用：不回傳內容，只回傳每個部門花的時間（不用密碼）
  if (body.action === 'officePing') {
    try { return json_(officePing_()); } catch (err) { return json_({ ok: false, error: String(err && err.message || err) }); }
  }

  // 見證庫網頁（Cases.html）：列案例、⭐ 常用、取分享連結
  if (['cases', 'caseStar', 'caseLink', 'caseDel'].indexOf(body.action) >= 0) {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼不對' });
    try { return json_(wallApi_(body)); } catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }

  // 行程網頁（Schedule.html）：列出、新增或修改、刪除行程
  if (['evList', 'evSave', 'evSaveMany', 'evDel'].indexOf(body.action) >= 0) {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼錯誤' });
    try { return json_(eventApi_(body)); } catch (err) { console.error(err); return json_({ ok: false, error: String(err && err.message || err) }); }
  }

  // 網頁同步
  if (body.action === 'sync') {
    if (!prop_('SYNC_KEY') || body.key !== prop_('SYNC_KEY')) return json_({ ok: false, error: '同步密碼錯誤' });
    const data = withLock_(() => {
      const stored = readAll_();
      const merged = merge_(stored, body.data || {});
      if (canon_(merged) !== canon_(stored)) writeAll_(merged);
      return merged;
    });
    return json_({ ok: true, data: data, now: Date.now() });
  }

  return json_({ ok: false, error: '未知的請求' });
}

/* ============ LINE 群組 ============ */
// 只有主人能把小乖邀進群組：主人先私訊「邀請小乖」開 10 分鐘的邀請時間，而且主人本人要在那個群組裡；
// 其他人邀請（或超過時間）小乖一進群組就馬上退出。LINE 不會告訴我們是誰邀的，所以用這兩個條件確認
const INVITE_MINUTES = 10;
function inviteOpen_() { return Number(prop_('GROUP_INVITE_UNTIL')) > Date.now(); }
function lineGroups_() { try { return JSON.parse(prop_('LINE_GROUPS') || '{}'); } catch (e) { return {}; } }
function saveLineGroups_(g) { setProp_('LINE_GROUPS', JSON.stringify(g)); }

function groupSwitch_(cmd) {
  if (/開/.test(cmd)) {
    setProp_('GROUP_INVITE_UNTIL', String(Date.now() + INVITE_MINUTES * 60 * 1000));
    return '✅ 接下來 ' + INVITE_MINUTES + ' 分鐘內，請你自己把小乖邀進群組（你本人要在群組裡）。\n別人邀請小乖，小乖會馬上退出。\n在群組裡，訊息開頭打「小乖」小乖才會回，而且只回你；打「小乖離開」小乖就退出。';
  }
  if (/關/.test(cmd)) {
    setProp_('GROUP_INVITE_UNTIL', '0');
    const groups = lineGroups_();
    Object.keys(groups).forEach(id => leaveLineGroup_(id, groups[id]));
    saveLineGroups_({});
    const n = Object.keys(groups).length;
    return '⛔ 已關閉' + (n ? '，小乖已經離開目前的 ' + n + ' 個群組。' : '，小乖現在不在任何群組。') + '\n之後要再加入，私訊「邀請小乖」。';
  }
  const n = Object.keys(lineGroups_()).length;
  return '小乖目前在 ' + n + ' 個群組。\n要邀小乖進新群組：先私訊「邀請小乖」，再由你在 ' + INVITE_MINUTES + ' 分鐘內邀請。\n要小乖離開全部群組：「群組關」。';
}

// 主人本人在不在這個群組（LINE 查得到群組成員的個人資料就代表在）
function ownerInGroup_(gid, type) {
  const owner = prop_('OWNER_USER_ID');
  if (!owner) return false;
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/' + (type === 'room' ? 'room' : 'group') + '/' + gid + '/member/' + owner, {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') },
  });
  return res.getResponseCode() === 200;
}

function leaveLineGroup_(id, type) {
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/' + (type === 'room' ? 'room' : 'group') + '/' + id + '/leave', {
    method: 'post', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') },
  });
  if (res.getResponseCode() !== 200) console.error('LINE 離開群組失敗：' + res.getContentText());
}

function handleLineGroup_(ev, gid, type) {
  const groups = lineGroups_();
  if (ev.type === 'leave') { delete groups[gid]; saveLineGroups_(groups); return; }
  if (ev.type === 'join') {
    if (!inviteOpen_() || !ownerInGroup_(gid, type)) {
      leaveLineGroup_(gid, type);
      return;
    }
    setProp_('GROUP_INVITE_UNTIL', '0');   // 一次邀請只用一次
    groups[gid] = type; saveLineGroups_(groups);
    reply_(ev.replyToken, '大家好，我是小乖 🙋‍♀️\n我只回主人的訊息：訊息開頭打「小乖」我才會回；主人打「小乖離開」我就退出群組。');
    return;
  }
  if (ev.type !== 'message' || !ev.replyToken) return;
  const uid = ev.source.userId, owner = prop_('OWNER_USER_ID');
  // 不是主人邀進來的群組（例如舊版時加入的）：一有訊息就離開
  if (!groups[gid]) { leaveLineGroup_(gid, type); return; }
  if (!owner || uid !== owner) return;   // 群組裡別人的訊息一律不回
  if (ev.message.type === 'image') {
    // 群組裡的圖片：主人先打「小乖 試算」才會讀，免得把大家聊天的照片都拿去算
    if (Number(prop_('QUOTE_UNTIL')) > Date.now()) {
      const ans = image_('試算', lineImage_(ev.message.id)); const rp = reportLine_(); reply_(ev.replyToken, rp.short || ans, rp.msgs);
    }
    return;
  }
  if (ev.message.type !== 'text') return;
  const raw = ev.message.text.trim();
  if (/^小乖\s*(離開|退出|掰掰|bye)/i.test(raw)) {
    reply_(ev.replyToken, '好的，小乖先離開群組，掰掰 👋');
    leaveLineGroup_(gid, type); delete groups[gid]; saveLineGroups_(groups);
    return;
  }
  const called = /^小乖[\s,，:：]*/.test(raw);
  const text = raw.replace(/^小乖[\s,，:：]*/, '');
  // 試算進行中，主人回答問題（現金、22萬…）不用再打「小乖」
  const st = quoteState_();
  const answering = st && !called && text.length <= 15 && (/^(取消|改|加|刪|删)/.test(text) || Object.keys(quoteOpts_(text)).length);
  if (!called && !answering) return;
  if (!text) return reply_(ev.replyToken, '主人叫我嗎？在「小乖」後面接著打要我做的事喔。');
  const ans = answer_(text);
  const rp = reportLine_();
  reply_(ev.replyToken, rp.short || ans, rp.msgs);
}

/* ============ LINE ============ */
let DM_REPLY_ = false;   // 2026-12-22：只有彥彬本人一對一的對話，額度用完後回覆才改走 Telegram；群組不改
function handleLine_(ev) {
  DM_REPLY_ = false;
  CURRENT_TG_CHAT_ = '';   // LINE 傳不了 Telegram 的檔案，案例圖片只列出數量
  LINE_MODE_ = true;       // 案例用卡片輪播顯示
  // LINE 沒收到回應時會重送同一個事件；做過的就略過，不會重複新增或重複花 AI 額度
  if (ev.webhookEventId) {
    const cache = CacheService.getScriptCache(), k = 'lne' + ev.webhookEventId;
    if (cache.get(k)) return;
    cache.put(k, '1', 21600);
  }
  const src = ev.source || {};
  if (src.type === 'group' || src.type === 'room') return handleLineGroup_(ev, src.groupId || src.roomId, src.type);
  const uid = ev.source && ev.source.userId;
  const owner = prop_('OWNER_USER_ID');
  DM_REPLY_ = !!owner && uid === owner;
  // 陌生人加好友、傳訊息一律不回應（不回提示，避免洩漏資訊）；只有主人本人的訊息才會進到指令
  if (ev.type === 'follow') return;
  if (ev.type !== 'message' || !ev.replyToken) return;
  if (ev.message.type === 'image' || ev.message.type === 'video') {
    if (!owner || uid !== owner) return;
    // 按了「📨 回覆留言」（💎 選單或文字）後傳截圖：讀出截圖裡的留言，照與神對話規則寫回覆
    if (ev.message.type === 'image' && rpActive_()) {
      ASK_BTNS_ = [];
      let rpr = '';
      try { rpr = rpPhoto_(lineImage_(ev.message.id)); } catch (err) { console.error(err); rpr = '讀截圖時出錯了：' + err.message; }
      return reply_(ev.replyToken, { text: rpr, buttons: ASK_BTNS_.length ? ASK_BTNS_ : [RP_CANCEL] }, null, true);
    }
    // 按了「➕ 新增見證」：圖片、影片存進案例庫；影片一律當案例存
    if (ev.message.type === 'video' || casePending_()) {
      let res;
      try { res = saveLineCase_(ev.message.id, ev.message.type); } catch (err) { console.error(err); res = '存檔失敗：' + err.message; }
      return reply_(ev.replyToken, res, null, true);
    }
    // 先按「📋 試算」再傳圖片才試算；沒按就先問這張要做什麼（圖片記著，按按鈕再處理）
    if (!(Number(prop_('QUOTE_UNTIL')) > Date.now())) {
      setProp_('LINE_LAST_IMG', ev.message.id + '|' + Date.now());
      return reply_(ev.replyToken, { text: '📷 收到圖片，要做什麼？\n（要試算也可以先按「📋 試算」再傳圖片）', buttons: LINE_IMG_BTNS.concat(QUICK) });
    }
    const ans = image_('', lineImage_(ev.message.id)); const rp = reportLine_(); reply_(ev.replyToken, rp.short || ans, rp.msgs, true);
    return;
  }
  if (ev.message.type === 'audio') {
    if (!owner || uid !== owner) return;
    let said = '';
    try { said = transcribe_(lineContent_(ev.message.id), 'voice.m4a'); } catch (err) { console.error(err); }
    if (!said) return reply_(ev.replyToken, '語音聽不清楚，再說一次或改打字看看。', null, true);
    VOICE_IN_ = true;   // 語音進來的指令：交易的買賣、確認不能直接觸發
    const ans = answer_(said);
    if (KIT_PENDING_) {
      reply_(ev.replyToken, '🎤 「' + said + '」\n\n' + ans, null, true);
      kitQueue_('line', uid);
      return;
    }
    const rp = reportLine_();
    const card = cardLine_();   // 智囊軍師的圖卡
    const wantVoice = !rp.short && !card.length && voiceMode_() !== 'off';   // 用講的就用講的回
    // 2026-12-22 使用者選「先回文字、語音另外送」：新語音做得慢，等做完 LINE 的回覆權杖會過期，整則都收不到
    // 2026-12-23：語音只念重點後做得快，語音跟文字放在同一則回覆（不用推播額度）；回覆逾時就改推播文字
    const extras = rp.msgs.concat(card, caseLine_());
    replyOrPush_(uid, ev.replyToken, rp.short ? '🎤 「' + said + '」\n\n' + rp.short : withVoice_(said, ans), (wantVoice ? lineVoice_(ans) : []).concat(extras).slice(0, 4), true);
    return;
  }
  if (ev.message.type !== 'text') {
    if (uid === owner) reply_(ev.replyToken, '小乖目前看得懂文字、圖片和語音，其他類型還不行喔。', null, true);
    return;
  }

  const text = ev.message.text.trim();
  const bind = text.match(/^綁定\s*(\S+)$/);
  if (bind) {
    if (owner && owner !== uid) return;   // 已經有主人：別人一律不回
    if (bind[1] !== prop_('SYNC_KEY')) return reply_(ev.replyToken, '同步密碼不對喔，再確認一次。');
    setProp_('OWNER_USER_ID', uid);
    return reply_(ev.replyToken, '綁定完成！之後直接跟我說話就好。傳「說明」可以看我會做什麼。', null, true);
  }
  if (!owner) return;          // 還沒綁定時也不回提示：主人直接傳「綁定 同步密碼」即可
  if (uid !== owner) return;   // 只回主人，其他人不回應

  const ytLine = ytsumUrl_(text);   // 貼 YouTube 連結：整理逐字稿＋重點（YtSummary.gs）
  if (ytLine) return ytsumLine_(ev.replyToken, uid, ytLine);

  const ans = answer_(text);
  if (KIT_PENDING_) {   // 7張＋PDF：先回「製作中」，做好用推播送
    reply_(ev.replyToken, ans, null, true);
    kitQueue_('line', uid);
    return;
  }
  const rp = reportLine_();
  const card = cardLine_();
  const media = caseLine_();   // 看見證／案例時的圖片、影片
  const wantVoice = !rp.short && !card.length && !media.length && voiceMode_() === 'always' && !/^語音回覆/.test(text);
  replyOrPush_(uid, ev.replyToken, rp.short || ans, (wantVoice ? lineVoice_(ans) : []).concat(rp.msgs, card, media).slice(0, 4), true);
}

function lineContent_(messageId) {
  const res = netFetch_('https://api-data.line.me/v2/bot/message/' + messageId + '/content', {
    headers: { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('LINE 檔案下載失敗');
  return res.getBlob();
}

// 下載 LINE 圖片，轉成 OpenAI 看得懂的 data URL
function lineImage_(messageId) {
  const res = netFetch_('https://api-data.line.me/v2/bot/message/' + messageId + '/content', {
    headers: { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('LINE 圖片下載失敗');
  return dataUrl_(res.getBlob());
}


// 版本數提醒：到 150 個就立即推給彥彬的 LINE（OWNER_USER_ID）與 Telegram（TG_OWNER_CHAT_ID），之後每多 20 個再提醒一次（150、170、190…）。
// 2027-01-02 彥彬：快滿時要立即通知；不受夜間暫停影響。同一級只提醒一次（指令碼屬性 VERSION_ALERT_LEVEL）。
function versionAlertPush_(n) {
  if (n < 150) return;
  const level = 150 + Math.floor((n - 150) / 20) * 20;
  if (Number(prop_('VERSION_ALERT_LEVEL') || 0) >= level) return;
  setProp_('VERSION_ALERT_LEVEL', String(level));
  const text = '⚠ 專案紀錄快滿 200\n小乖的更新紀錄已經有 ' + n + ' 份，滿 200 份就不能再更新。\n請用電腦刪掉舊的：\n1. 打開小乖的試算表，點上方「擴充功能」→「Apps Script」\n2. 點左邊時鐘圖示「專案歷程記錄」\n3. 從最舊的開始刪，先刪 50 份以上';
  const owner = prop_('OWNER_USER_ID');
  if (owner && prop_('LINE_CHANNEL_ACCESS_TOKEN')) push_(owner, text, 'nice');
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (tg && prop_('TELEGRAM_BOT_TOKEN')) tgSend_(tg, text);
}
// 一次性設定：在編輯器選「setVersionAlertKey」按「執行」，會產生一組金鑰存進指令碼屬性，並印在執行紀錄（「執行紀錄」裡複製「金鑰：」後面那一串）。
function setVersionAlertKey() {
  const k = Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('VERSION_ALERT_KEY', k);
  Logger.log('金鑰（存到 GitHub Secret「GAS_ALERT_KEY」）：' + k);
}

/* ============ YouTube 頻道：查頻道數據、依數據給改善建議（YouTube Data API v3，金鑰在指令碼屬性 YOUTUBE_API_KEY） ============ */
const CHAN_ID_DEFAULT = 'UCE4E-lnj5eEvFy2l-Ut-NHQ';
function chanReply_(t) {
  const flat = String(t || '').replace(/\s+/g, '');
  if (/^(🎵)?(TikTok|TK)$/i.test(flat)) return tkLink_();   // 全平台經營卡片的 🎵 TikTok：連結與狀態
  if (/^(📕)?小紅書$/.test(flat)) return { text: '📕 小紅書目前沒有自動上傳，請在小紅書 App 手動上傳影片。\n影片可以到雲端硬碟「全平台自動上傳」資料夾取得。', buttons: [[CHAN_BTN, MENU_BTN]] };   // 全平台經營卡片：只提醒，不自動發
  if (/^(查頻道數據|頻道數據|YT數據|YouTube數據|油管數據)$/i.test(flat)) return chanSafe_(chanData_);
  if (/^(改善建議|頻道改善建議|YT改善建議|頻道建議)$/.test(flat)) return chanSafe_(chanAdvice_);
  if (/^(金鑰狀態|權限查詢|YT金鑰|YT權限)$/.test(flat)) return chanSafe_(chanKeyStatus_);
  if (/^(頻道每日|每日頻道)(開|關)?$/.test(flat)) return chanSafe_(() => chanDailyCmd_(flat));
  const dm = flat.match(/^⏰?每日更新(?:：?已(開啟|關閉))?$/);   // 按鈕「⏰ 每日更新：已開啟」按一下就關，「已關閉」按一下就開，單獨「每日更新」看狀態
  if (dm) return chanSafe_(() => chanDailyCmd_(dm[1] === '開啟' ? '頻道每日關' : dm[1] === '關閉' ? '頻道每日開' : '頻道每日'));
  if (/^(傳送與?神對話劇本|與?神對話劇本)$/.test(flat)) return { text: '📜 與神對話劇本（最新版）\n' + SHEN_PAGE_URL, buttons: [[CHAN_BTN, MENU_BTN]] };
  if (/^(🧪頻道診斷|頻道診斷|YT診斷|診斷頻道)$/.test(flat)) return chanSafe_(chanDiag_);
  if (/^(🎵播放清單|播放清單)$/.test(flat)) return chanSafe_(chanPlaylists_);
  const tt = flat.replace(/^[^一-龥A-Za-z]+/u, '');   // 去掉按鈕前面的表情符號再比對
  const cmd = tt.replace(/[、，,]/g, '');   // 「更改全部 標題、說明」也認得
  if (/^(更改標題和說明)$/.test(cmd)) return chanSafe_(() => titlePreview_('both'));
  if (/^(更改全部標題|更改標題|標題更改|改全部標題|只改標題)$/.test(cmd)) return chanSafe_(() => titlePreview_('title'));
  if (/^(更改全部標記|只改標記|更改標記|標記更改)$/.test(cmd)) return chanSafe_(() => titlePreview_('tags'));
  if (/^(更改全部|全部更改|更改全部標題說明|更改全部標題和說明|更改全部說明標題|更改全部標題說明標記|更改全部標題說明和標記)$/.test(cmd)) return chanSafe_(() => titlePreview_('all'));   // 更改全部＝標題＋說明＋標記三項一起
  if (/^(更改全部說明|更改說明|說明更改|只改說明)$/.test(cmd)) return chanSafe_(() => titlePreview_('desc'));
  if (/^(頻道|頻道管理|YT頻道|全平台經營|全平台)$/i.test(cmd)) return chanSafe_(channelHub_);
  if (/^(確認修改|全部套用|全部套用標題|全部套用說明)$/.test(cmd)) return chanSafe_(titleApply_);
  if (/^(不要修改|取消更改標題)$/.test(cmd)) { setProp_('TITLE_PENDING', ''); return { text: '好，標題和說明都不改。', buttons: [[CHAN_BTN, MENU_BTN]] }; }
  if (/^還原標題$/.test(cmd)) return chanSafe_(titleRestore_);
  const sd = cmd.match(/^說明(EP\d{2,3}|一念之間)$/i);
  if (sd) return chanSafe_(() => titleShowDesc_(sd[1] === '一念之間' ? 'LONG' : sd[1].toUpperCase()));
  return null;
}
/* ============ 批次更改 YouTube 影片標題與影片說明：先出預覽卡片，按「確認修改」才會改；改前先備份原標題與原說明，可一鍵還原 ============ */
const TITLE_BTN = '📺 頻道管理', TITLE_APPLY = '確認修改', TITLE_CANCEL = '不要修改';
const TITLE_SHEET = '標題更改紀錄';
const TITLE_HEAD_ = ['批次', '影片ID', '原標題', '新標題', '結果', '原說明', '新說明', '原標記', '新標記'];
const TAG_PLAN_ = {"EP01": ["與神對話", "引果", "念頭", "覺察", "放下", "嗔念", "修行", "心靈成長"], "EP02": ["與神對話", "業力", "因果", "善念", "修行", "心靈成長", "人生感悟"], "EP03": ["與神對話", "許願", "願果", "因果", "慈悲", "修行", "心靈成長"], "EP04": ["與神對話", "輪迴", "放下", "選擇", "修行", "心靈成長", "人生感悟"], "EP05": ["與神對話", "覺察", "放下", "呼吸", "修行", "心靈成長"], "EP06": ["與神對話", "慈悲", "忍讓", "原諒", "修行", "心靈成長", "人際關係"], "EP07": ["與神對話", "持戒", "戒律", "界線", "修行", "心靈成長"], "EP08": ["與神對話", "布施", "不求回報", "慈悲", "修行", "心靈成長"], "EP09": ["與神對話", "忍辱", "情緒管理", "覺察", "修行", "心靈成長"], "EP10": ["與神對話", "精進", "堅持", "自我成長", "修行", "心靈成長"], "EP11": ["與神對話", "禪定", "安住", "打坐", "覺察", "修行", "心靈成長"], "EP12": ["與神對話", "六道輪迴", "口業", "志業", "修心", "修行", "心靈成長"], "EP13": ["與神對話", "般若", "智慧", "看清", "放下", "修行", "心靈成長"], "EP14": ["與神對話", "解脫", "覺察", "放下", "修行", "心靈成長"], "EP15": ["與神對話", "菩提心", "慈悲", "發願", "修行", "心靈成長"], "EP16": ["與神對話", "方便", "慈悲", "智慧", "幫助他人", "修行"], "EP17": ["與神對話", "隨喜", "善念", "讚歎", "慈悲", "修行", "心靈成長"], "EP18": ["與神對話", "無我", "放下", "自在", "智慧", "修行", "心靈成長"], "EP19": ["與神對話", "平等心", "慈悲", "智慧", "修心", "修行", "心靈成長"], "EP20": ["與神對話", "菩薩道", "慈悲", "利他", "修行", "心靈成長"], "EP21": ["與神對話", "無常", "珍惜", "放下", "修行", "心靈成長"], "EP22": ["與神對話", "迴向", "功德", "慈悲", "修行", "心靈成長"], "EP23": ["與神對話", "善知識", "修行", "智慧", "心靈成長"], "EP24": ["與神對話", "念頭", "放下", "無我", "修心", "修行", "心靈成長"], "EP25": ["與神對話", "菩提心", "布施", "慈悲", "善念", "修行", "心靈成長"], "EP26": ["與神對話", "無我", "忍辱", "念頭", "修心", "修行", "心靈成長"], "EP27": ["與神對話", "放下", "執著", "修心", "修行", "心靈成長"], "EP28": ["與神對話", "隨喜", "無我", "修心", "修行", "心靈成長"], "EP29": ["與神對話", "期待", "放下", "修心", "修行", "心靈成長"], "LONG": ["與神對話", "一念之間", "引果", "業力", "願果", "輪迴", "修行", "心靈成長"]};   // 標記（搜尋關鍵字）：依各集主題整理，不是 YouTube 的熱門搜尋數據
const TITLE_LONG_ID_ = '0BYMpfpwBtU';   // 一念之間第一集（長影片，不是 EP）
const TITLE_EP18_ID_ = 'D5ZXjv7SQ1A';   // EP18：觀看最高，預覽時提醒改動有風險
// 新標題（主文字連同標點最多九個字）：影片 ID 對應頻道上的影片
const TITLE_PLAN_ = [
  ['VSzo0ZPetiU', 'EP20｜學了這麼多還放不下 #與神對話 #給予 #慈悲'],
  ['LPNdqIIMHiM', 'EP19｜對我壞的人好討厭 #與神對話 #平等心 #慈悲 #智慧 #修心'],
  ['D5ZXjv7SQ1A', 'EP18｜功勞被搶我放不下 #與神對話 #無我 #放下 #自在 #智慧'],
  ['3OtihBMOxSQ', 'EP17｜別人有好事我不舒服 #與神對話 #隨喜 #善念 #慈悲'],
  ['1SMAOEdXnF8', 'EP16｜想幫人不知怎麼說 #與神對話 #方便 #慈悲 #智慧'],
  ['WyrrSYcLV3M', 'EP15｜我好了家人還在苦 #與神對話 #發願 #慈悲 #修心'],
  ['wTMHG8dX574', 'EP14｜看清了還是放不下 #與神對話 #解脫 #覺察 #修心'],
  ['RdrfGqT-lho', 'EP13｜道理都懂還是過不去 #與神對話 #般若 #智慧 #修心'],
  ['6TCStCM9Byo', 'EP12｜心靜了嘴還是傷人 #與神對話 #六道輪迴 #修心 #慈悲'],
  ['ERjFddrX_2M', 'EP11｜一躺下念頭吵不停 #與神對話 #禪定 #修行 #覺察'],
  ['sQ1VNRuutGE', 'EP10｜天天撐著做好累 #與神對話 #精進 #修行 #覺察'],
  ['GJJHD9enCWg', 'EP09｜被罵得好難聽好委屈 #與神對話 #忍辱 #修行 #覺察'],
  ['olr9xtTKs9w', 'EP08｜我給了他當作應該 #與神對話 #布施 #修行 #慈悲'],
  ['HVubQ7jPCzw', 'EP07｜規矩一多我就想逃 #與神對話 #持戒 #修行 #慈悲'],
  ['-fCpj5Cs7fU', 'EP06｜他傷了我還得忍 #與神對話 #慈悲 #忍讓 #修心'],
  ['x76o0MEKLKc', 'EP05｜放下了念頭還一直冒 #與神對話 #放下 #修心 #覺察'],
  ['g8AdLdwuEF4', 'EP04｜放不下的事纏著我 #與神對話 #輪迴 #選擇 #修心'],
  ['NR81_n8Qw7U', 'EP03｜天天許願還是落空 #與神對話 #許願 #願力 #修心'],
  ['fmlQBwqg6zk', 'EP02｜做錯的事要還一輩子 #與神對話 #業力 #因果 #修心'],
  ['0BYMpfpwBtU', '一念之間｜第一集｜一念怎麼開始？ #與神對話 #一念之間 #業力 #輪迴'],
  ['1tJwHJKjMVA', 'EP27｜最怕失去他好慌 #與神對話 #放下 #執著 #修心'],
];
// 清單沒有影片 ID 時，依標題的集數對應（頻道上找不到 ID 的集數，例如 EP01）
const TITLE_EP_PLAN_ = {
  'EP01': 'EP01｜火氣一冒就被拉走 #與神對話 #引果 #覺察 #放下',
  // 未上架的新集：標題與劇本一致（2026-11-19 改標題），上架後的改標題批次也會用這個標題
  'EP21': 'EP21｜最愛的總會消失 #與神對話 #無常 #珍惜 #放下',
  'EP22': 'EP22｜做了好事好像白做 #與神對話 #迴向 #功德 #慈悲',
  'EP23': 'EP23｜最傷我的人教會我 #與神對話 #善知識 #修行 #智慧',
  'EP24': 'EP24｜他沒回我是討厭我 #與神對話 #念頭 #放下 #無我 #修心',
  'EP25': 'EP25｜天天行善沒人知道 #與神對話 #付出 #布施 #慈悲 #善念',
  'EP26': 'EP26｜被誤會好委屈 #與神對話 #無我 #忍辱 #念頭 #修心',
  'EP28': 'EP28｜被誇反而越來越慌 #與神對話 #隨喜 #無我 #修心',
  'EP29': 'EP29｜都準備好了還落空 #與神對話 #期待 #放下 #修心',
};
const TITLE_KEEP_ = [];   // 目前沒有需要強制保留標題的影片
// 新影片說明：來自劇本（shen/9x16/EpNN 劇本.md 的「影片說明」，播放清單連結不帶 si；一念之間來自「YouTube 說明 一念之間 第一集」）
// 每有一集上架，就把該集的標題、說明、標記從劇本補進這裡（每日迭代會自動檢查）
const DESC_PLAN_ = {
  "EP01": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n念頭一冒出來，就拉著人走，怎麼辦？\n與神對話 EP01，這段對話想告訴你：很多時候，念頭一冒出來，人就跟著它衝出去，事後才後悔。引果是當下突然冒出來的念頭與行為；念頭本身不是罪，不跟著它走，新的因果就停住了。\n\n本集重點：\n・念頭本身不是罪\n・先覺察，再選擇怎麼回應\n・能放下嗔念，就能停住新的因果\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，生活裡最容易被哪一種念頭拉著走？留言告訴我。\n\n#與神對話 #引果 #覺察 #放下 #修行",
  "EP02": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n以為前世做過的事，今生都要還嗎？\n與神對話 EP02，這段對話想告訴你：總覺得過去做的事，今生一定要還，心裡一直被壓著。業力像一條走慣了的路，但路從來不只一條；善念與善行一次次做下去，就能慢慢換掉舊的習氣。\n\n本集重點：\n・業力不是判決書\n・善念善行，慢慢蓋過舊習氣\n・每天做一件為別人著想的小事\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你最想換掉的一個習慣是什麼？留言告訴我。\n\n#與神對話 #業力 #修行 #慈悲 #覺察",
  "EP03": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n許了願，為什麼有時候會落空？\n與神對話 EP03，這段對話想告訴你：許了願，卻一直等不到結果，難免懷疑自己是不是不夠好。願果是此生心念與行為結出的果；發願助人的慈悲心，才是那顆種子。\n\n本集重點：\n・許願不是許了就等\n・願要帶著慈悲，才能圓滿\n・每天做一件為別人著想的小事，願就會慢慢長出枝葉\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n留言告訴我，你心裡的那個願，是為了自己，還是為了別人？\n\n#與神對話 #願果 #慈悲 #許願 #修行",
  "EP04": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n心裡放不下的事，真的會一直跟著我們嗎？\n與神對話 EP04，這段對話想告訴你：明明已經想放下，心裡那件事卻一直拉著你繞圈子。輪迴是心在六道之間來回打轉；放下執念，心就輕了，才能跳出來。\n\n本集重點：\n・放下，不是忘記\n・先看見，再慢慢鬆開\n・不再為同一件事，加上新的怨\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你心裡最難放下的一件事，是什麼？留言告訴我。\n\n#與神對話 #輪迴 #放下 #慈悲 #修行",
  "EP05": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n放下了，念頭卻還是一直跑出來，該怎麼辦？\n與神對話 EP05，這段對話想告訴你：念頭壓下去，反而更吵；越想不去想，它越用力地跑出來。覺察不是把念頭壓住，而是先認出它、看見它，再慢慢回到呼吸。\n\n本集重點：\n・念頭跑出來，不代表你失敗了\n・先認出它，它就不再那麼用力\n・不急著反應，先呼吸一次\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你在生活裡，最常覺察到的一種情緒是什麼？留言告訴我。\n\n#與神對話 #覺察 #放下 #慈悲 #修行",
  "EP06": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n委屈了，是不是就該忍？\n與神對話 EP06，這段對話想告訴你：被委屈了，總覺得不忍就是不夠好，忍到最後心裡更苦。慈悲不是忍讓，是看見對方也有他的苦；慈悲，先從自己開始。\n\n本集重點：\n・慈悲不是忍讓\n・原諒是心裡放下，慈悲是願對方也離苦\n・界線可以保留，慈悲也可以有\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，慈悲和忍讓最大的不同是什麼？留言告訴我。\n\n#與神對話 #慈悲 #放下 #覺察 #修行",
  "EP07": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n守規矩，是不是就要把自己綁住？\n與神對話 EP07，這段對話想告訴你：守規矩久了，有時會覺得自己被綁住，喘不過氣。戒不是繩子，是提醒；提醒自己，哪一步會走向傷害。\n\n本集重點：\n・戒是提醒，不是綁住\n・守住戒，心才會安定\n・先守住不說傷人的話\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，生活裡最難守住的一條界線是什麼？留言告訴我。\n\n#與神對話 #持戒 #慈悲 #修行 #覺察",
  "EP08": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n給出去之後，心裡還會想著回報嗎？\n與神對話 EP08，這段對話想告訴你：給出去以後，心裡卻還惦記著有沒有回報，難免覺得委屈。布施有三種，重點是不求回報；看見需要，就願意給。\n\n本集重點：\n・財布施、法布施、無畏布施\n・布施不求回報，心裡要空\n・從一句好話、一次傾聽開始\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，生活裡最容易做到的布施是什麼？留言告訴我。\n\n#與神對話 #布施 #慈悲 #修行 #覺察",
  "EP09": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n被人說了難聽的話，你是硬忍，還是跟著反擊？\n與神對話 EP09，這段對話想告訴你：被人說了難聽的話，硬忍著心裡堵，反擊又怕傷了自己。忍辱不是忍讓，是心不被風吹動；先看清楚，再決定要不要回應。\n\n本集重點：\n・忍辱不是硬忍，也不是吞下委屈\n・風來了，知道它是風，但不跟著飄走\n・該說的清楚地說，說的時候心要靜\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，被刺痛的時候，你最難做到的是什麼？留言告訴我。\n\n#與神對話 #忍辱 #慈悲 #修行 #覺察",
  "EP10": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n你覺得自己做事常常半途而廢嗎？\n與神對話 EP10，這段對話想告訴你：做事常常做到一半就想放棄，覺得自己是不是不夠努力。精進不是拚命，是跌倒後還願意再起來。\n\n本集重點：\n・精進不是硬撐，是不間斷地走在對的路上\n・累了先休息，再回來\n・先做一件小事，就是今天的精進\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，最難堅持的一件事是什麼？留言告訴我。\n\n#與神對話 #精進 #慈悲 #修行 #覺察",
  "EP11": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n坐下來，念頭還是一直跑出來嗎？\n與神對話 EP11，這段對話想告訴你：坐下來想靜一靜，腦子卻停不下來，越想安靜越煩躁。禪定不是讓心空無一物，而是讓心安住在一處。\n\n本集重點：\n・念頭來了不必急著趕走，看見它，再回來安住\n・心安住在哪裡，哪裡就清楚起來\n・一次次回來，就是禪定\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，靜下來的時候，你的心會安住在哪裡？留言告訴我。\n\n#與神對話 #禪定 #慈悲 #修行 #覺察",
  "EP12": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n修了行，怎麼還會陷在輪迴裡？\n與神對話 EP12，這段對話想告訴你：每天忙著做很多形式，心裡卻還是亂的，覺得哪裡不對。修行的根本在修心，不在表面的形式。\n\n本集重點：\n・口業不改，善行也會被抵消\n・靜下心來，念頭自然沉澱\n・事業若以利益眾生為心，就是志業\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，最需要先修的是哪一件事？留言告訴我。\n\n#與神對話 #六道輪迴 #口業 #志業 #修心 #慈悲",
  "EP13": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n志業之後，還要看清念頭嗎？\n與神對話 EP13，這段對話想告訴你：遇到事情就情緒翻滾，事後才發現自己其實被念頭帶著跑。般若是智慧，看清念頭從哪裡來、要往哪裡去。\n\n本集重點：\n・念頭來了，先看它只是一陣風\n・看清因果，不執著，智慧自然生起\n・看清，放下，就是般若\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，最難看清的是哪一種念頭？留言告訴我。\n\n#與神對話 #般若 #智慧 #修心 #慈悲",
  "EP14": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n看清之後，就能解脫嗎？\n與神對話 EP14，這段對話想告訴你：想離開一段讓自己痛苦的關係或處境，卻發現心還是被綁著走不掉。解脫不是逃離，而是心不再被念頭綁住。\n\n本集重點：\n・念頭來了，不必強迫它停\n・覺察每一天，習慣慢慢鬆開\n・放下執著，不跟著念頭走，就是解脫的起點\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，什麼時候最難讓念頭停下來？留言告訴我。\n\n#與神對話 #解脫 #覺察 #修心 #慈悲",
  "EP15": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n解脫之後，就結束了嗎？\n與神對話 EP15，這段對話想告訴你：心慢慢自在了，卻又覺得自己只顧著舒服，好像少了什麼。心自在之後，更要發願，讓一切眾生都離苦。\n\n本集重點：\n・發願，是希望身邊的人都離苦\n・慈悲是情，發願也要有智慧\n・把自在分享出去，從身邊的人開始\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，修行之後最想分享的是什麼？留言告訴我。\n\n#與神對話 #發願 #慈悲 #修心 #智慧",
  "EP16": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n幫助別人，要怎麼說才對？\n與神對話 EP16，這段對話想告訴你：同樣的道理，對不同的人說，卻常常說不進去，讓人很挫折。方便是依對方的根器，變通方法；不變的是慈悲。\n\n本集重點：\n・每個人的根器不同，方法也要不同\n・先聽他說，再慢慢說\n・方便不離慈悲，智慧引路\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，幫助別人時，最難的是什麼？留言告訴我。\n\n#與神對話 #方便 #慈悲 #修心 #智慧",
  "EP17": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n看見別人好，為什麼心裡會不舒服？\n與神對話 EP17，這段對話想告訴你：看到別人過得好，心裡忍不住酸，連自己都討厭這樣的念頭。覺察嫉妒的念頭，為對方歡喜，就是隨喜。\n\n本集重點：\n・嫉妒的念頭來了，先覺察，不跟著走\n・為別人的好感到歡喜，善念會互相感染\n・隨喜之心，就是慈悲的回響\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你最近看見別人好，心裡第一個念頭是什麼？留言告訴我。\n\n#與神對話 #隨喜 #慈悲 #修心 #智慧",
  "EP18": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n心裡那個最重要的我，到底是誰？\n與神對話 EP18，這段對話想告訴你：一直覺得「我」很重要，事情一不順，就很難過、很生氣。那個我是念頭堆出來的；念頭一換，它就不見了。\n\n本集重點：\n・委屈是真的，但不必說它是我的\n・放下這個我，才看見更多人的辛苦\n・沒有我，才看得見你\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，放下哪一個念頭，會讓你最自在？留言告訴我。\n\n#與神對話 #無我 #慈悲 #修心 #智慧",
  "EP19": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n傷害我的人，也要平等看待嗎？\n與神對話 EP19，這段對話想告訴你：被人傷害，怨恨一直放不下，每次想起來都還是很痛。平等心不是讓傷害繼續，而是不因怨恨而起惡念。\n\n本集重點：\n・喜歡與討厭，都是念頭在搖擺\n・每個人都想平安，想被善待\n・對每一個人先存一分善意，心就不被分別綁住\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，最難平等看待的是哪一種人？留言告訴我。\n\n#與神對話 #平等心 #慈悲 #修心 #智慧",
  "EP20": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n學了這麼多，最後要怎麼走？\n與神對話 EP20，這段對話想告訴你：常聽人說要修行，卻不知道要從哪裡開始，好像離生活很遠。真正的修行，是把慈悲與智慧，落在每一天的生活裡。\n\n本集重點：\n・從一念開始，看清它，放下它，再用善意回應\n・每一念都是一步，一步步走，路就走出來了\n・一人帶一人，善念會一代一代傳下去\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你最想帶給身邊的人什麼？留言告訴我。\n\n#與神對話 #給予 #慈悲 #修心 #智慧",
  "EP21": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n一切都會消失，為什麼還要愛？\n與神對話 EP21，這段對話想告訴你：失去了、變了，心裡就慌，覺得一切都不對勁。無常不是懲罰，而是一切都在變；所以要好好珍惜當下。\n\n本集重點：\n・無常，是一切都在變，不是誰在罰你\n・正因為會變，才要好好愛，愛不是抓住\n・看清抓緊的念頭，手就會鬆一點\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你最怕失去什麼？留言告訴我。\n\n#與神對話 #無常 #珍惜 #放下 #修心",
  "EP22": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n做了好事，功德要留給誰？\n與神對話 EP22，這段對話想告訴你：做了善事，卻一直擔心功德有沒有算到自己頭上。功德不會消失；把它迴向給眾生，心才真正自在。\n\n本集重點：\n・功德放在自己身上，心就會計較\n・迴向給需要的人，也給讓你生氣的人\n・給出去的，反而讓心圓滿\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你想把功德給誰？留言告訴我。\n\n#與神對話 #迴向 #功德 #慈悲 #修心",
  "EP23": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n最讓你痛的人，可能是你的老師？\n與神對話 EP23，這段對話想告訴你：身邊總有人讓你不舒服，你卻不知道該怎麼面對。善知識不一定是好人，而是能讓你看見自己的人。\n\n本集重點：\n・善知識不一定對你好，卻能讓你醒來\n・不必感謝傷害，要感謝照見自己的那一刻\n・敢看見自己，才是真正的修行\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，誰讓你最痛？留言告訴我。\n\n#與神對話 #善知識 #修行 #慈悲 #智慧",
  "EP24": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n猜來猜去，最累的是你自己？\n與神對話 EP24，這段對話想告訴你：明明沒有發生什麼，腦中卻把各種可能都演了一遍，越想越累。最耗人的，不是別人的惡意，而是不斷猜測的念頭。\n\n本集重點：\n・猜測別人的善意與惡意，最消耗自己\n・善惡都是心畫出的影子，看清了就放下\n・覺察到在猜，就回到眼前這一刻\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你最常猜誰的心？留言告訴我。\n\n#與神對話 #念頭 #放下 #修心 #慈悲",
  "EP25": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n做了善，卻想被看見？\n與神對話 EP25，這段對話想告訴你：幫了人，心裡卻一直在等對方回報，沒有回應就失落。善若為了回報，就成了交易；不求人知，善才真正迴向。\n\n本集重點：\n・善若為了回報，心就開始算帳\n・不被看見，不代表白做了\n・做完就放下，心才真正空了\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你做善事時，最想被誰看見？留言告訴我。\n\n#與神對話 #善念 #放下 #修心",
  "EP26": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n被誤會，你急著解釋嗎？\n與神對話 EP26，這段對話想告訴你：被誤會的時候，忍不住急著解釋，越解釋越亂。急著辯解，是想贏的念頭；看清自己的心，清白自會顯現。\n\n本集重點：\n・被誤會時，急著解釋，心就在爭\n・被冤枉的痛是真的，但猜想會放大它\n・不急著辯，清白自然被看見\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你上次急著解釋，是為了什麼？留言告訴我。\n\n#與神對話 #無我 #忍辱 #念頭 #修心",
  "EP27": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n你最怕失去的，是人，還是那份安心？\n與神對話 EP27，這段對話想告訴你：越是在乎，就越抓得緊，卻也越怕失去，整個人很累。抓得越緊，越怕鬆手；看清怕從何來，心才能安住。\n\n本集重點：\n・抓住一個人或一份依靠，心就會慌\n・怕失去，常常是怕失去自己的安心\n・看見這份怕，它就不再替你做主\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你現在最不敢放手的是什麼？留言告訴我。\n\n#與神對話 #放下 #執著 #修心",
  "EP28": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n被誇的時候，你是開心，還是慌了？\n與神對話 EP28，這段對話想告訴你：被誇獎的時候很開心，但久了又開始在意別人的眼光。讚美來了念頭就起，做好事不為被誇，心就安穩。\n\n本集重點：\n・被誇時，心會跟著讚美起伏\n・怕不被誇，是想被看見的執著\n・做完就放手，不靠眼光來確認自己\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，上次被誇，你是開心還是慌？留言告訴我。\n\n#與神對話 #隨喜 #無我 #修心",
  "EP29": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n期待落空的時候，你是失落，還是放不下？\n與神對話 EP29，這段對話想告訴你：很努力，結果卻不如預期，心裡一直放不下，覺得不公平。痛來自把結果押在別人身上；結果交給緣，努力留給自己。\n\n本集重點：\n・努力之後落空，心會失落，是因為把結果押在別人身上\n・期待不是錯，是把快樂交給了別人\n・做完就放下，結果是緣，不是自己的債\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n看完這一集，你最近一次期待落空，心裡是什麼感覺？留言告訴我。\n\n#與神對話 #期待 #放下 #修心",
  "LONG": "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。\n\n念頭會互相感染。彥彬從一句火氣開始，在一段段對話裡看清引果、業力、願果與輪迴。\n\n本集內容：\n・什麼是引果：火氣上來時，先覺察，不急著說話\n・什麼是業力：業不是命，是每天的選擇\n・什麼是願果：許願要看心，出於慈悲，願果才圓滿\n・什麼是輪迴：放下執念，不再讓它決定你，才能跳出輪迴\n\n時間軸：\n0:00 片頭\n0:05 第 1 章 什麼是引果\n1:02 第 2 章 什麼是業力\n1:59 第 3 章 什麼是願果\n2:56 第 4 章 什麼是輪迴\n3:53 片尾\n\n心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM\n\n喜歡這一集，請訂閱並分享給需要的朋友。\n你覺得，念頭來了，你會先做什麼？留言告訴我。\n\n#與神對話 #一念之間 #引果 #業力 #輪迴"
};
// 標題、說明、標記的計畫表（2026-11-27）：優先用 GitHub 上最新的 shen-plans.json（由 tools/export_plans.py 從這份 Code.gs 的清單產生，
// 只是資料、不是程式），讀不到或格式不對就用這份程式裡的清單。每日迭代補上新集數後，不用重貼 Code.gs 也會生效。
let TITLE_PLANS_CACHE_ = null;
function titlePlans_() {
  if (TITLE_PLANS_CACHE_) return TITLE_PLANS_CACHE_;
  const local = { title: TITLE_PLAN_, ep: TITLE_EP_PLAN_, desc: DESC_PLAN_, tags: TAG_PLAN_, src: '程式內建清單' };
  try {
    const res = UrlFetchApp.fetch('https://raw.githubusercontent.com/yb131419/Tezhu/' + gitMainSha_() + '/shen-plans.json', { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      const j = JSON.parse(res.getContentText());
      if (titlePlansOk_(j)) {
        TITLE_PLANS_CACHE_ = { title: j.TITLE_PLAN_, ep: j.TITLE_EP_PLAN_, desc: j.DESC_PLAN_, tags: j.TAG_PLAN_, src: 'GitHub 最新清單' };
        return TITLE_PLANS_CACHE_;
      }
      console.error('shen-plans.json 格式不對，改用程式內建清單');
    }
  } catch (e) { console.error('讀取 shen-plans.json 失敗，改用程式內建清單：' + e); }
  TITLE_PLANS_CACHE_ = local;
  return local;
}
// 檢查下載的清單格式：只接受字串與字串陣列，EP 標題要以該集開頭
function titlePlansOk_(j) {
  const str = v => typeof v === 'string' && v.length > 0;
  if (!j || !Array.isArray(j.TITLE_PLAN_) || !j.TITLE_EP_PLAN_ || !j.DESC_PLAN_ || !j.TAG_PLAN_) return false;
  if (!j.TITLE_PLAN_.every(x => Array.isArray(x) && str(x[0]) && str(x[1]))) return false;
  if (!Object.keys(j.TITLE_EP_PLAN_).every(k => /^EP\d{2,3}$/.test(k) && str(j.TITLE_EP_PLAN_[k]) && j.TITLE_EP_PLAN_[k].indexOf(k + '｜') === 0)) return false;
  if (!Object.keys(j.DESC_PLAN_).every(k => str(j.DESC_PLAN_[k]))) return false;
  return Object.keys(j.TAG_PLAN_).every(k => Array.isArray(j.TAG_PLAN_[k]) && j.TAG_PLAN_[k].every(str));
}
// GitHub main 最新的 commit（固定版本，避免 /main/ 快取到舊檔）；查不到就用 main
function gitMainSha_() {
  // 2026-12-22：未登入的查詢每小時只有 60 次（Google 的出口 IP 共用，常常被別人用完），查到的結果記 45 秒，主頁也開得比較快
  const cache = CacheService.getScriptCache(), hit = cache.get('GH_MAIN_SHA');
  if (hit) return hit;
  const ask = tok => UrlFetchApp.fetch('https://api.github.com/repos/yb131419/Tezhu/commits/main', { muteHttpExceptions: true,
    headers: Object.assign({ Accept: 'application/vnd.github+json' }, tok ? { Authorization: 'Bearer ' + tok } : {}) });
  try {
    let r = ask('');
    if (r.getResponseCode() !== 200 && prop_('GITHUB_TOKEN')) r = ask(prop_('GITHUB_TOKEN'));   // 被限流才用自己的金鑰
    const sha = r.getResponseCode() === 200 ? netJson_(r).sha : '';
    if (sha) { cache.put('GH_MAIN_SHA', sha, 45); return sha; }
  } catch (e) { console.error('查 GitHub 最新版本失敗：' + netSafe_(e.message)); }
  return 'main';
}
// 影片屬於哪一集：一念之間是 LONG；其他依標題開頭的集數（EP01…EP20）
function titleKey_(vid, title) {
  if (vid === TITLE_LONG_ID_) return 'LONG';
  if (/#真誠同行/.test(String(title || ''))) return null;   // 2026-12-18 起真誠同行標題也從 EP 開始，用 #真誠同行 分辨，不當成與神對話
  const m = String(title || '').match(/^\s*(?:與神對話\s*)?(EP\d{2,3})\b/);
  return m ? m[1] : null;
}
// 與神對話 YouTube 標題（2026-12-18 使用者指示「上架的標題拿掉、只從 EP 開始」，取代 12-15 加「與神對話 」前綴的做法）：
// 標題一律「EPxx｜… #與神對話 …」；舊標題前面若還有「與神對話 」就拿掉（每日更新會把已上架影片改回從 EP 開始）
const SHEN_SERIES_ = '與神對話';
function shenTitle_(t) {
  return String(t || '').replace(/^\s*與?神對話\s*(?=EP\d{2,3}｜)/, '').slice(0, 100);
}
// 相關影片（2026-12-18 使用者指示「每集上架都要在 YouTube 掛上《『心經』古梵語》這支」）：
// YouTube API 沒有可以設定「相關影片」的欄位，改在每集與神對話說明的播放清單下面放這支影片的連結。
// 影片 ID 每次從頻道上傳清單依標題（含「心經」與「古梵」）找，找到記在指令碼屬性；找不到用頻道上已知的那支。
const SUTRA_VID_KEY_ = 'SHEN_SUTRA_VID';
const SUTRA_VID_DEFAULT_ = 'DQFXhtV9xRU';
const SUTRA_LABEL_ = '相關影片｜《心經》古梵語：';
function shenSutraFind_(snaps) {
  let best = '';
  Object.keys(snaps || {}).forEach(id => {
    const tt = String((snaps[id] || {}).title || '');
    if (/心經/.test(tt) && /古梵/.test(tt) && !/^\s*(?:與神對話\s*)?EP\d/.test(tt) && (!best || /古梵語/.test(tt))) best = id;
  });
  return best;
}
function shenSutraId_(snaps) {
  try {
    const f = shenSutraFind_(snaps || titleFetch_(titleAllIds_()));
    if (f) { if (f !== prop_(SUTRA_VID_KEY_)) setProp_(SUTRA_VID_KEY_, f); return f; }
  } catch (e) { console.error('找心經影片失敗：' + e); }
  return prop_(SUTRA_VID_KEY_) || SUTRA_VID_DEFAULT_;
}
function shenSutraDesc_(desc, vid) {
  desc = String(desc || '');
  if (!vid || desc.indexOf(vid) >= 0) return desc;
  const add = [SUTRA_LABEL_, 'https://youtu.be/' + vid];
  const L = desc.split('\n');
  const i = L.findIndex(l => /^https:\/\/(?:www\.)?youtube\.com\/playlist/.test(l.trim()));
  if (i >= 0) L.splice(i + 1, 0, ...add);
  else { let j = L.length - 1; while (j > 0 && !/^#/.test(L[j].trim())) j--; L.splice(j > 0 ? j : L.length, 0, ...add, ''); }
  return L.join('\n').slice(0, 4800);
}
// 頻道上全部影片的 ID（直接查上傳清單，分頁取完，不只最近 20 支）
function titleAllIds_() {
  const id = prop_('YOUTUBE_CHANNEL_ID') || CHAN_ID_DEFAULT;
  const ch = (chanGet_('channels', { part: 'contentDetails', id: id }).items || [])[0];
  if (!ch) throw new Error('NO_CHANNEL');
  const pl = ch.contentDetails.relatedPlaylists.uploads;
  const ids = []; let token = '';
  do {
    const p = { part: 'contentDetails', playlistId: pl, maxResults: 50 };
    if (token) p.pageToken = token;
    const r = chanGet_('playlistItems', p);
    (r.items || []).forEach(i => ids.push(i.contentDetails.videoId));
    token = r.nextPageToken || '';
  } while (token && ids.length < 500);
  return ids;
}
// 取得影片目前的 snippet（標題、說明、分類、標籤…），分批每批最多 50 支
function titleFetch_(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    (chanGet_('videos', { part: 'snippet', id: ids.slice(i, i + 50).join(',') }).items || []).forEach(v => { out[v.id] = v.snippet; });
  }
  return out;
}
// 寫入一支影片：每次都先讀回最新的 snippet；title 或 desc 是 null 的那一項照現在的值保留，兩項不會互相覆蓋
function titleWrite_(id, title, desc, tags) {
  const got = (chanGet_('videos', { part: 'snippet', id: id }).items || [])[0];
  const s = got && got.snippet;
  if (!s) throw new Error('找不到這支影片');
  const snip = { title: title != null ? title : s.title, categoryId: s.categoryId };
  const d = desc != null ? desc : s.description;
  if (d != null) snip.description = d;
  if (tags != null) snip.tags = tags;          // 標記：只有要改時才換，沒有就照原樣保留
  else if (s.tags) snip.tags = s.tags;
  if (s.defaultLanguage) snip.defaultLanguage = s.defaultLanguage;
  if (s.defaultAudioLanguage) snip.defaultAudioLanguage = s.defaultAudioLanguage;
  const res = netFetch_('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
    method: 'put', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ id: id, snippet: snip }),
  });
  const data = netJson_(res);
  if (res.getResponseCode() !== 200) throw new Error((data.error && data.error.message) || ('HTTP ' + res.getResponseCode()));
}
function titleSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(TITLE_SHEET);
  if (!sh) sh = ss.insertSheet(TITLE_SHEET);
  if (sh.getLastRow() === 0 || sh.getLastColumn() < TITLE_HEAD_.length) sh.getRange(1, 1, 1, TITLE_HEAD_.length).setValues([TITLE_HEAD_]);
  return sh;
}
// 說明的第一行，給卡片預覽用
function titleFirstLine_(t) {
  const line = String(t || '').split('\n').filter(x => x.trim())[0] || '';
  return line.length > 30 ? line.slice(0, 30) + '…' : line;
}
// 標記的總長度不能超過 YouTube 上限（約 500 字元），這裡留一點餘裕
function titleFitTags_(arr) {
  const out = []; let len = 0;
  for (const t of arr) {
    const add = String(t).length + (out.length ? 1 : 0);
    if (len + add > 450) break;
    out.push(t); len += add;
  }
  return out;
}
// 沒有規劃的影片：保留原標記，依標題的 #井號 補上（最多看前 10 個井號詞），並加上「修行」「心靈成長」
function titleMergeTags_(orig, title) {
  // 「神對話」與「與神對話」只留一個（2026-11-27 起統一用「與神對話」，觀眾最常搜尋這個詞）；
  // 原本有「神對話」的換成「與神對話」，沒有的不另外補上
  const had = (orig || []).indexOf('神對話') >= 0;
  const out = (orig || []).filter(t => t !== '神對話');
  if (had && out.indexOf('與神對話') < 0) out.unshift('與神對話');
  const add = (t) => { if (t && t !== '神對話' && t !== '與神對話' && out.indexOf(t) < 0) out.push(t); };
  ['修行', '心靈成長'].forEach(add);
  (String(title).match(/#[^\s#]+/g) || []).slice(0, 10).forEach(h => add(h.slice(1)));
  return out;
}
function titleSameTags_(a, b) { return JSON.stringify(a || []) === JSON.stringify(b || []); }
// 標記不用每天改（2026-12-18 使用者指示「標記不需要每天更改」）：每日自動更新時，每支影片的標記只在
// 「新上架」或「劇本裡這一集的標記有改」時套用一次；套用成功就把那份標記的指紋記在指令碼屬性 YT_TAGS_DONE，
// 之後指紋一樣就不再改（YouTube 讀回的標記和寫入的不完全相同時，也不會每天重改）。
const TAGS_DONE_KEY_ = 'YT_TAGS_DONE';
function tagsDoneState_() {
  let map = null;
  try { map = JSON.parse(prop_(TAGS_DONE_KEY_) || 'null'); } catch (e) { map = null; }
  // 第一次執行（還沒有紀錄）：現有影片的標記都已經套用過，只記下指紋、不改
  return map ? { map: map, seed: false, dirty: false } : { map: {}, seed: true, dirty: true };
}
function tagsGate_(st, vid, toTags, chg) {
  const h = titleHash_(JSON.stringify(toTags || []));
  if (st.seed || st.map[vid] === h) { st.map[vid] = h; return false; }
  if (!chg) { st.map[vid] = h; st.dirty = true; return false; }   // YouTube 上已經一樣，記下就好
  return true;                                                     // 新上架或劇本標記有改：套用一次
}
function tagsDoneSave_(st) { if (st && st.dirty) setProp_(TAGS_DONE_KEY_, JSON.stringify(st.map)); }
// 說明換成劇本版本時，保留上傳時加的「（本影片使用 AI 生成）」（2026-12-24 使用者按「確認修改」）。
// 之前每天自動更新會把這行蓋掉；「標題更改紀錄」的原說明有這行、現在卻沒有的，也一併補回來。上傳時就沒有這行的舊影片不動。
function titleKeepAi_(desc, now, vid) {
  return String(now || '').indexOf(SOC_AI_NOTE_) >= 0 || titleAiIds_()[vid] ? socAiAdd_({ auto: true }, desc, 4800) : desc;
}
let TITLE_AI_IDS_ = null;
function titleAiIds_() {
  if (TITLE_AI_IDS_) return TITLE_AI_IDS_;
  TITLE_AI_IDS_ = {};
  const sh = titleSheet_(), n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, 2, n, 5).getValues().forEach(r => { if (String(r[4]).indexOf(SOC_AI_NOTE_) >= 0) TITLE_AI_IDS_[String(r[0])] = true; });
  return TITLE_AI_IDS_;
}
// 算出這次要改的影片（預覽與套用共用；套用時會重新算一次，跟預覽時一樣才改）
// mode：both＝標題＋說明；title＝只改標題；desc＝只改說明；tags＝只改標記；all＝標題＋說明＋標記
function titleBuildItems_(mode) {
  mode = mode || 'both';
  // auto：每日自動更新，跟 all 一樣改標題、說明、標記，但只動有劇本規劃的集數（EP 與一念之間），其他影片不碰
  const auto = mode === 'auto';
  if (auto) mode = 'all';
  const all = titleAllIds_();
  const snaps = titleFetch_(all);
  const items = [];
  const tagSt = auto ? tagsDoneState_() : null;
  const P = titlePlans_();
  const Z = auto ? titleZhenchenPlans_() : {};
  const sutraId = shenSutraId_(snaps);
  all.forEach(vid => {
    const s = snaps[vid];
    if (!s) return;
    // 真誠同行（2026-12-07 使用者指示「關鍵字也要納入每日迭代，兩套劇本都是」）：每日自動更新時，
    // 已上架的真誠同行影片也依 recruit/plans.json 套用標題、說明、標記；沒有規劃的集數不碰
    // 2026-12-18 使用者指示「真誠同行也要拿掉」：真誠同行標題也從 EP 開始，用開頭的「真誠同行」或 #真誠同行 認
    const zt0 = String(s.title || '');
    const zm = auto && (/^\s*真誠同行/.test(zt0) || /#真誠同行/.test(zt0)) && zt0.match(/^\s*(?:真誠同行\s*)?(EP\d{2,3})\b/);
    // 2026-12-13 起真誠同行改成外星人版內容：已上架的若熙版影片（標題沒有「外星人」）不再依 plans.json 改，保留原樣
    if (zm && String(s.title || '').indexOf('外星人') < 0) return;
    if (zm) {
      const z = Z[zm[1]];
      if (!z || !z.title || !z.desc) return;
      const zt = String(z.title).slice(0, 100), zd = titleKeepAi_(String(z.desc).slice(0, 4800), s.description, vid), zg = titleFitTags_(z.tags || []);
      const tc = zt !== s.title, dc = titleNormDesc_(zd) !== titleNormDesc_(s.description || ''), gc = tagSt ? tagsGate_(tagSt, vid, zg, !titleSameTags_(zg, s.tags)) : !titleSameTags_(zg, s.tags);
      if (!tc && !dc && !gc) return;
      const zs = { t: titleHash_(s.title || ''), d: titleHash_(titleNormDesc_(s.description || '')), g: titleHash_(JSON.stringify(s.tags || [])) };
      items.push({ id: vid, key: '真誠同行 ' + zm[1], from: s.title, to: zt, toDesc: zd, toTags: zg, fromTags: s.tags || [], titleChg: tc, descChg: dc, tagsChg: gc, snap: zs });
      return;
    }
    const key = titleKey_(vid, s.title);
    let to = s.title;
    const planned = P.title.find(x => x[0] === vid);
    if (auto && !planned && !(key && (P.ep[key] || P.desc[key] != null || P.tags[key]))) return;
    if (planned) to = shenTitle_(planned[1]);
    else if (key && P.ep[key]) to = shenTitle_(P.ep[key]);
    if (TITLE_KEEP_.indexOf(vid) >= 0) to = s.title;
    let toDesc = key && P.desc[key] != null ? P.desc[key] : (s.description || '');
    if (key && key !== 'LONG' && P.desc[key] != null) toDesc = shenSutraDesc_(toDesc, sutraId);   // 每集說明掛《心經》古梵語
    if (key && P.desc[key] != null) toDesc = titleKeepAi_(toDesc, s.description, vid);
    let toTags = s.tags || [];
    if (mode === 'title') toDesc = s.description || '';                       // 只改標題
    if (mode === 'desc') to = s.title;                                        // 只改說明
    if (mode === 'tags') { to = s.title; toDesc = s.description || ''; }      // 只改標記
    // 標記：有劇本規劃的集數用規劃好的關鍵字；其他上架影片（沒有規劃）在「更改全部」「只改標記」時，
    // 保留原有標記，再從標題的 #井號 補上（不會刪掉原標記）
    if (mode === 'tags' || mode === 'all') {
      if (key && P.tags[key]) toTags = titleFitTags_(P.tags[key]);
      else toTags = titleFitTags_(titleMergeTags_(s.tags || [], s.title || ''));
    }
    if (mode === 'title' || mode === 'desc' || mode === 'both') { /* 標記不動 */ }
    // 說明比較前先統一換行與行尾空白，避免 YouTube 讀回時格式微調，就一直被當成「要改」
    const titleChg = to !== s.title, descChg = titleNormDesc_(toDesc) !== titleNormDesc_(s.description || ''), tagsChg = tagSt ? tagsGate_(tagSt, vid, toTags, !titleSameTags_(toTags, s.tags)) : !titleSameTags_(toTags, s.tags);
    if (!titleChg && !descChg && !tagsChg) return;
    const snap = { t: titleHash_(s.title || ''), d: titleHash_(titleNormDesc_(s.description || '')), g: titleHash_(JSON.stringify(s.tags || [])) };
    items.push({ id: vid, key: key || '', from: s.title, to: to, toDesc: toDesc, toTags: toTags, fromTags: s.tags || [], titleChg: titleChg, descChg: descChg, tagsChg: tagsChg, snap: snap });
  });
  if (tagSt) tagsDoneSave_(tagSt);
  return items;
}
// 真誠同行的計畫表：GitHub 上的 recruit/plans.json（由 tools/build_recruit.py 產生）；讀不到回傳空物件，當天就不改真誠同行
function titleZhenchenPlans_() {
  try {
    const res = UrlFetchApp.fetch('https://raw.githubusercontent.com/yb131419/Tezhu/' + gitMainSha_() + '/recruit/plans.json', { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return {};
    return JSON.parse(res.getContentText('UTF-8') || '{}') || {};
  } catch (e) { console.error('讀取真誠同行清單失敗：' + e); return {}; }
}
// 說明統一格式：換行改成 \n、去掉每行行尾空白與頭尾空白
function titleNormDesc_(t) {
  return String(t || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim();
}
// 短指紋（djb2）：只用來比對「預覽時的內容」與「套用時的內容」是否一樣
function titleHash_(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
// 預覽時記下每支影片「原本」的指紋（標題、說明、標記分開記），套用時逐支比對
function titleSnapMap_(items) {
  const m = {};
  items.forEach(x => { m[x.id] = x.snap; });
  return m;
}
function titleLabel_(mode) {
  return mode === 'title' ? '只改標題' : mode === 'desc' ? '只改說明' : mode === 'tags' ? '只改標記' : mode === 'all' ? '標題、說明和標記' : '標題和說明';
}
// 預覽：只列出會改的影片，存成待確認；不改任何東西
function titlePreview_(mode) {
  mode = mode || 'both';
  const label = titleLabel_(mode);
  const items = titleBuildItems_(mode);
  if (!items.length) return { text: '✏️ ' + label + '都已經是新的了，沒有要改的。', buttons: [[CHAN_BTN, MENU_BTN]] };
  setProp_('TITLE_PENDING', JSON.stringify({ at: Date.now(), mode: mode, n: items.length, snaps: titleSnapMap_(items) }));
  const tN = items.filter(x => x.titleChg).length, dN = items.filter(x => x.descChg).length, gN = items.filter(x => x.tagsChg).length;
  const warn = items.some(x => x.id === TITLE_EP18_ID_ && x.titleChg) ? '\n\n⚠️ EP18 是目前觀看最高的一支，標題改動有風險，按確認修改之前請再看一眼新標題。' : '';
  const lines = items.map(x => {
    const parts = [];
    parts.push(x.titleChg ? x.from + '\n　→ ' + x.to : '（標題不變）' + x.from);
    if (x.descChg) parts.push('　說明：更新，輸入「說明' + (x.key === 'LONG' ? '一念之間' : x.key) + '」看全文');
    if (x.tagsChg) parts.push('　標記：' + x.toTags.join('、'));
    return '・' + parts.join('\n');
  });
  const tagNote = gN ? '\n\n🔖 標記是依各集主題整理的搜尋關鍵字，不是 YouTube 的熱門搜尋數據。' : '';
  return { text: '✏️ 預覽（' + label + '）：標題要改 ' + tN + ' 支、說明要改 ' + dN + ' 支、標記要改 ' + gN + ' 支\n\n' + lines.join('\n\n') + warn + tagNote + '\n\n按「' + TITLE_APPLY + '」才會真的改，原內容會先存進「' + TITLE_SHEET + '」分頁。',
    flex: titleFlex_(items, label), alt: '✏️ ' + label + '預覽', buttons: [[TITLE_APPLY, TITLE_CANCEL]] };
}
// 預覽卡片：每支影片一格，標題由舊到新，說明與標記只顯示重點，完整內容用「說明EP05」看
function titleFlex_(items, label) {
  const rows = items.map(x => {
    const kids = [
      { type: 'text', text: x.from, size: 'xxs', color: CHCARD_.SOFT, wrap: true },
      { type: 'text', text: x.titleChg ? '→ ' + x.to : '（標題不變）', size: 'xs', weight: 'bold', color: x.titleChg ? CHCARD_.INK : CHCARD_.SOFT, wrap: true, margin: 'xs' },
    ];
    kids.push({ type: 'separator', margin: 'md', color: CHCARD_.LINE });
    kids.push(x.descChg
      ? { type: 'text', text: '說明：' + titleFirstLine_(x.toDesc), size: 'xxs', color: CHCARD_.GOLD, wrap: true, margin: 'md' }
      : { type: 'text', text: '說明：不變', size: 'xxs', color: CHCARD_.SOFT, margin: 'md' });
    if (x.descChg) kids.push({ type: 'text', text: '輸入「說明' + (x.key === 'LONG' ? '一念之間' : x.key) + '」看完整說明', size: 'xxs', color: CHCARD_.SOFT, margin: 'xs', wrap: true });
    if (x.tagsChg) kids.push({ type: 'text', text: '🔖 標記：' + titleFirstLine_(x.toTags.join('、')), size: 'xxs', color: CHCARD_.GOLD, wrap: true, margin: 'md' });
    return { type: 'box', layout: 'vertical', paddingAll: '12px', cornerRadius: '12px', backgroundColor: '#FFFFFF', borderWidth: '1px', borderColor: CHCARD_.LINE, spacing: 'xs', contents: kids };
  });
  const content = [{ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', spacing: 'sm', contents: rows }];
  const buttons = [
    { type: 'button', style: 'primary', color: '#A07C34', height: 'sm', action: { type: 'message', label: '確認修改', text: TITLE_APPLY } },
    { type: 'button', style: 'secondary', height: 'sm', action: { type: 'message', label: '不要修改', text: TITLE_CANCEL } },
  ];
  return chanBubble_(chanHead_('小乖 · TITLES', '預覽：' + label, items.length + ' 支影片要更新，按「確認修改」才會改'), content, buttons);
}
// 全部套用：內容跟預覽一樣才改；備份的原內容一律是這支影片最初的樣子，之後再改也不會被中間版本蓋掉
function titleApply_() {
  if (VOICE_IN_) return '更改只能按卡片上的「確認修改」按鈕，不能用語音直接改。';
  return withLock_(() => {
    const pend = igState_('TITLE_PENDING');
    setProp_('TITLE_PENDING', '');
    if (!pend || Date.now() - pend.at > 60 * 60 * 1000) return { text: '✏️ 預覽已經過期了（超過 1 小時），請重新打「更改全部」產生預覽。', buttons: [[TITLE_BTN, MENU_BTN]] };
    if (!pend.snaps) return { text: '✏️ 預覽格式已更新，請重新打「更改全部」產生預覽再按確認。', buttons: [[TITLE_BTN, MENU_BTN]] };
    // 逐支比對：只有「預覽時看到的內容」與「現在的內容」一樣的影片才會改；有變動的那支跳過並寫出差在哪，其他照改
    const now = titleBuildItems_(pend.mode);
    const items = [], skipped = [];
    now.forEach(x => {
      const was = pend.snaps[x.id];
      const name = x.key ? x.key + '｜' + x.from : x.from;
      if (!was) { skipped.push(name + '：預覽後才需要改，這次沒改，請重新預覽'); return; }
      const diff = [];
      if (was.t !== x.snap.t) diff.push('標題');
      if (was.d !== x.snap.d) diff.push('說明');
      if (was.g !== x.snap.g) diff.push('標記');
      if (diff.length) { skipped.push(name + '：預覽後' + diff.join('、') + '又被改過，這支沒改，請重新預覽'); return; }
      items.push(x);
    });
    if (!items.length) {
      const msg = skipped.length ? '✏️ 沒有改任何東西。\n' + skipped.join('\n') + '\n\n請重新產生預覽再按確認。' : '✏️ 都已經是新的了，沒有要改的。';
      return { text: msg, buttons: [[TITLE_BTN, MENU_BTN]] };
    }
    const { okT, okD, okG, bad } = titleCommit_(items);
    return { text: '✅ 改好了：標題 ' + okT + ' 支、說明 ' + okD + ' 支、標記 ' + okG + ' 支' + (bad.length ? '\n\n沒改成功的：\n' + bad.join('\n') : '') + (skipped.length ? '\n\n跳過的（內容有變動，沒有改）：\n' + skipped.join('\n') + '\n請重新預覽這幾支再按確認。' : ''),
      buttons: [[CHAN_BTN, MENU_BTN]] };
  });
}
// 把要改的影片寫上 YouTube：先把每支影片最初的原內容存進「標題更改紀錄」，再逐支改；回傳改了幾支與失敗的
function titleCommit_(items) {
  const batch = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmmss');
  const sh = titleSheet_();
  const hist = sh.getDataRange().getValues();
  const first = {};   // 每支影片最初的原內容（歷史紀錄裡最早的那一筆）
  for (let i = 1; i < hist.length; i++) {
    const id = String(hist[i][1] || '');
    if (!id) continue;
    if (!first[id]) first[id] = { t: String(hist[i][2] || ''), d: String(hist[i][5] || ''), g: String(hist[i][7] || '') };
    else {
      if (!first[id].d && hist[i][5]) first[id].d = String(hist[i][5]);
      if (!first[id].g && hist[i][7]) first[id].g = String(hist[i][7]);
    }
  }
  const cur = titleFetch_(items.map(x => x.id));
  const rows = items.map(x => {
    const c = cur[x.id] || {};
    const o = first[x.id] || { t: c.title != null ? c.title : x.from, d: c.description || '', g: JSON.stringify(c.tags || []) };
    return { id: x.id, from: o.t, fromDesc: o.d, fromTags: o.g || JSON.stringify(c.tags || []), to: x.to, toDesc: x.toDesc, toTags: x.toTags, titleChg: x.titleChg, descChg: x.descChg, tagsChg: x.tagsChg };
  });
  const start = sh.getLastRow() + 1;
  sh.getRange(start, 1, rows.length, TITLE_HEAD_.length).setValues(rows.map(r => [batch, r.id, r.from, r.to, '備份完成', r.fromDesc, r.toDesc, r.fromTags, JSON.stringify(r.toTags)]));
  setProp_('TITLE_LAST', batch);
  let okT = 0, okD = 0, okG = 0; const bad = [], okGIds = [];
  rows.forEach((r, i) => {
    let st;
    try {
      titleWrite_(r.id, r.titleChg ? r.to : null, r.descChg ? r.toDesc : null, r.tagsChg ? r.toTags : null);
      st = '已改'; if (r.titleChg) okT++; if (r.descChg) okD++; if (r.tagsChg) { okG++; okGIds.push(r.id); }
    } catch (e) { st = '失敗：' + String(e.message || e).slice(0, 80); bad.push(r.from + '：' + String(e.message || e).slice(0, 60)); }
    sh.getRange(start + i, 5).setValue(st);
  });
  return { okT: okT, okD: okD, okG: okG, bad: bad, okGIds: okGIds };
}
// 每日自動更新（2026-11-27 使用者指示「改成每日迭代後自動全部更新標題、說明、標記，只要回報給我就好」）：
// 由每日回報（ShenDaily.gs，約 9:30）呼叫，不用按確認；原內容一樣先存進「標題更改紀錄」分頁。回傳要放進每日回報的文字。
function titleAutoApply_() {
  return withLock_(() => {
    const items = titleBuildItems_('auto');
    if (!items.length) return { n: 0, text: '📺 YouTube 自動更新：標題、說明、標記都是最新的，今天沒有要改。' };
    const r = titleCommit_(items);
    // 標記套用成功的影片記下指紋，之後不再每天改
    const st = tagsDoneState_();
    if (!st.seed) {
      items.forEach(x => { if (r.okGIds.indexOf(x.id) >= 0) { st.map[x.id] = titleHash_(JSON.stringify(x.toTags || [])); st.dirty = true; } });
      tagsDoneSave_(st);
    }
    const names = items.map(x => (x.key === 'LONG' ? '一念之間' : (x.key || String(x.from).slice(0, 14))) + '（' +
      [x.titleChg ? '標題' : '', x.descChg ? '說明' : '', x.tagsChg ? '標記' : ''].filter(Boolean).join('、') + '）');
    return { n: items.length, text: '📺 YouTube 自動更新：標題 ' + r.okT + ' 支、說明 ' + r.okD + ' 支、標記 ' + r.okG + ' 支\n' +
      names.join('、') + (r.bad.length ? '\n沒改成功：' + r.bad.join('；') : '') };
  });
}
// 還原：把最近一次批次的內容寫回每支影片最初的樣子（原說明或原標記是空的就不動那一項）
function titleRestore_() {
  if (VOICE_IN_) return '還原也只能按按鈕，不能用語音。';
  const batch = prop_('TITLE_LAST');
  if (!batch) return { text: '還沒有可以還原的更改。', buttons: [[TITLE_BTN, MENU_BTN]] };
  const sh = titleSheet_();
  const vals = sh.getDataRange().getValues();
  const first = {};
  for (let i = 1; i < vals.length; i++) {
    const id = String(vals[i][1] || '');
    if (!id) continue;
    if (!first[id]) first[id] = { t: String(vals[i][2] || ''), d: String(vals[i][5] || ''), g: String(vals[i][7] || '') };
    else {
      if (!first[id].d && vals[i][5]) first[id].d = String(vals[i][5]);
      if (!first[id].g && vals[i][7]) first[id].g = String(vals[i][7]);
    }
  }
  let ok = 0; const bad = [];
  for (let i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) !== batch) continue;
    const id = String(vals[i][1]);
    const o = first[id] || { t: String(vals[i][2]), d: '', g: '' };
    let tags = null;
    try { if (o.g) tags = JSON.parse(o.g); } catch (e) { tags = null; }
    try { titleWrite_(id, o.t, o.d ? o.d : null, tags); sh.getRange(i + 1, 5).setValue('已還原'); ok++; }
    catch (e) { bad.push(o.t.slice(0, 30) + '：' + String(e.message || e).slice(0, 60)); }
  }
  setProp_('TITLE_LAST', '');
  return { text: '↩️ 已還原 ' + ok + ' 支，回到最初的樣子' + (bad.length ? '\n\n沒還原成功的：\n' + bad.join('\n') : ''), buttons: [[CHAN_BTN, MENU_BTN]] };
}
// 看完整說明：輸入「說明EP05」或「說明一念之間」
function titleShowDesc_(key) {
  const d = titlePlans_().desc[key];
  if (!d) return { text: '這一集還沒有新的影片說明。', buttons: [[TITLE_BTN, MENU_BTN]] };
  return { text: '📝 ' + (key === 'LONG' ? '一念之間' : key) + ' 新的影片說明\n\n' + d, buttons: [[TITLE_BTN, MENU_BTN]] };
}
// 頻道管理卡片：三種改法與頻道數據都在這裡（還原用文字「還原標題」）；輸入「頻道」或按選單叫出來
function channelHub_() {
  const pend = igState_('TITLE_PENDING');
  const live = !!pend && Date.now() - pend.at < 60 * 60 * 1000;
  const note = live ? '有待確認的更改：' + pend.n + ' 支（按「確認修改」才會改）' : '目前沒有待確認的更改';
  const menu = [
    ['✏️ 更改全部', '標題、說明、標記一起改，先看預覽再確認'],
    ['🏷️ 只改標題', '只改影片標題，說明保持不變'],
    ['📝 只改說明', '只改影片說明，標題保持不變'],
    ['🔖 只改標記', '只改影片標記（觀眾看不到的搜尋關鍵字）'],
    ['📺 頻道數據', '訂閱、觀看與各集表現'],
    ['💡 改善建議', '依數據給出改善方向'],
    ['🧪 頻道診斷', '檢查分析數據為什麼沒有出來'],
    ['⏰ 每日更新', '每天早上 9:15 自動更新數據，9:30 併入與神對話訊息傳給你'],
  ];
  const rows = menu.map(m => ({ type: 'box', layout: 'vertical', paddingAll: '12px', cornerRadius: '12px', backgroundColor: '#FFFFFF', borderWidth: '1px', borderColor: CHCARD_.LINE, spacing: 'xs', contents: [
    { type: 'text', text: m[0], size: 'sm', weight: 'bold', color: CHCARD_.INK, wrap: true },
    { type: 'text', text: m[1], size: 'xxs', color: CHCARD_.SOFT, wrap: true } ] }));
  const content = [{ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', spacing: 'sm', contents:
    [{ type: 'text', text: note, size: 'xxs', color: live ? CHCARD_.GOLD : CHCARD_.SOFT, wrap: true, margin: 'xs' }].concat(rows) }];
  const btn = (label, text, primary) => ({ type: 'button', style: primary ? 'primary' : 'secondary', color: primary ? '#A07C34' : undefined, height: 'sm', action: { type: 'message', label: label, text: text } });
  const buttons = [
    btn('✏️ 更改全部', '更改全部', true),
    btn('🏷️ 只改標題（單項）', '只改標題', false),
    btn('📝 只改說明（單項）', '只改說明', false),
    btn('🔖 只改標記（單項）', '只改標記', false),
    btn('📺 頻道數據', CHAN_BTN, false),
    btn('📜 傳送與神對話劇本', SHEN_SCRIPT_CMD, false),
  ];
  return { text: '🌐 全平台經營\n' + note + '\n\n' + menu.map(m => m[0] + '：' + m[1]).join('\n'),
    flex: chanPair_(chanHead_('小乖 · PLATFORMS', '全平台經營', 'YouTube 改標題說明、查數據；社群發文與 TikTok、小紅書狀態'), content, buttons.concat([chanDailyBtn_()])),
    alt: '🌐 全平台經營',
    buttons: [['更改全部'], ['只改標題', '只改說明', '只改標記'], [CHAN_BTN, CHAN_ADV_BTN, CHAN_DIAG_BTN], [SHEN_SCRIPT_CMD, chanDailyTxt_()], [MENU_BTN]] };
}
// 只為了讓使用者在編輯器執行一次，跳出「管理 YouTube 帳號」的授權（改標題與說明要用到這個權限）
function 授權YouTube改標題() {
  UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true', { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  Logger.log('授權完成');
}

// 程式版本：回報「頻道診斷」時顯示，確認使用者貼的是哪一版
// 版本字串：每次合併都要更新（日期＋這次的主要功能），看截圖就知道是不是最新版
// 神對話劇本（最新版）的網址：LINE／Telegram 傳出、每日更新與「傳送神對話劇本」一律用神劇本頁（免登入、會自動更新）
const SHEN_PAGE_URL = 'https://yb131419.github.io/Tezhu/ShenScripts.html';
const SHEN_SCRIPT_CMD = '傳送與神對話劇本';
const CHAN_VERSION = 'platform-1｜2026-12-19｜YT頻道卡片改為全平台經營（YouTube、IG、Threads、FB、TikTok、小紅書）';
// 低調的版本小字（只做標示）：取版本字串前兩段，例如「版本 version-tag-1｜2026-11-19」
function verTag_() { return '版本 ' + String(CHAN_VERSION).split('｜').slice(0, 2).join('｜'); }
function verLine_() { return { type: 'text', text: verTag_(), size: 'xxs', color: CHCARD_.SOFT, align: 'end', margin: 'lg' }; }
function chanSec_(s) { return s == null || isNaN(s) ? '—' : Math.round(s) + ' 秒'; }
// 頻道診斷：列出程式版本、授權帳號看得到的頻道、分析介面的原始回應，讓使用者不用猜原因
// 診斷卡片只顯示目前版本（例如 shen-page-1｜2026-11-17），前一版的歷史留在程式碼裡
function chanVerShort_() { return CHAN_VERSION.split('｜').slice(0, 2).join('｜'); }
function chanDiag_() {
  let ok = false, views = null, hint = '', raw = '';
  try {
    const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    const qs = 'ids=' + encodeURIComponent('channel==MINE') + '&startDate=2005-01-01&endDate=' + today + '&metrics=views';
    const r = netFetch_('https://youtubeanalytics.googleapis.com/v2/reports?' + qs, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
    const code = r.getResponseCode();
    const data = netJson_(r);
    if (code === 200 && data.rows && data.rows.length) { ok = true; views = Number(data.rows[0][0]); }
    else if (code === 200) hint = chanAnaHint_('ANALYTICS_EMPTY');
    else { raw = String((data.error && data.error.message) || ('HTTP ' + code)).slice(0, 120); hint = chanAnaHint_(raw); }
  } catch (e) { raw = String(e.message || e).slice(0, 120); hint = chanAnaHint_(raw); }
  const head = ok ? '分析數據連線正常 ✅' : '分析數據還沒有出來';
  const detail = ok ? '頻道總觀看：' + chanNum_(views) + ' 次\n想看各集的數據，按「📺 頻道數據」。' : hint;
  const text = '🧪 頻道診斷\n' + head + '\n\n' + detail + (raw && !ok ? '\n\n（原始訊息：' + raw + '）' : '') + '\n\n程式版本：' + chanVerShort_();
  return { text: text, flex: chanDiagFlex_(ok, head, detail, ok ? '' : raw), alt: '🧪 頻道診斷', buttons: [[CHAN_BTN, CHAN_ADV_BTN], [TITLE_BTN, MENU_BTN]] };
}
// 診斷卡片：白話結論；只有出錯時才顯示原始訊息（小字）；可以回到頻道管理
function chanDiagFlex_(ok, head, detail, raw) {
  const body = [
    { type: 'text', text: head, size: 'md', weight: 'bold', color: ok ? '#3D7A4F' : '#A0522D', wrap: true },
    { type: 'text', text: detail, size: 'sm', color: CHCARD_.INK, wrap: true, margin: 'md' },
  ];
  if (raw && !ok) body.push({ type: 'text', text: '原始訊息：' + raw, size: 'xxs', color: CHCARD_.SOFT, wrap: true, margin: 'lg' });
  body.push(verLine_());
  const buttons = [
    { type: 'button', style: 'primary', color: '#A07C34', height: 'sm', action: { type: 'message', label: '📺 頻道數據', text: CHAN_BTN } },
    { type: 'button', style: 'secondary', height: 'sm', action: { type: 'message', label: '💡 改善建議', text: CHAN_ADV_BTN } },
    { type: 'button', style: 'secondary', height: 'sm', action: { type: 'message', label: '🔙 回到YT頻道', text: TITLE_BTN } },
  ];
  return chanBubble_(chanHead_('小乖 · DIAGNOSIS', '頻道診斷', '程式版本：' + chanVerShort_()), [{ type: 'box', layout: 'vertical', paddingAll: '22px', contents: body }], buttons);
}
// 每日頻道數據：每天早上 9:15 自動更新、寫進試算表；9:30 與神對話每日迭代合併成一則，傳到小乖對話（LINE 與 Telegram）
const CHAN_DAILY_FN = 'chanDailyJob';
function chanDailyTriggers_() { return ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === CHAN_DAILY_FN); }
const CHAN_DAILY_ON_TXT = '⏰ 每日更新：已開啟', CHAN_DAILY_OFF_TXT = '⏰ 每日更新：已關閉';
function chanDailyOn_() { return chanDailyTriggers_().length > 0; }
function chanDailyTxt_() { return chanDailyOn_() ? CHAN_DAILY_ON_TXT : CHAN_DAILY_OFF_TXT; }
// 每日更新的開關按鈕：顯示目前狀態，按一下就切換（已開啟 → 關閉；已關閉 → 開啟）
function chanDailyBtn_() {
  const on = chanDailyOn_(), t = on ? CHAN_DAILY_ON_TXT : CHAN_DAILY_OFF_TXT;
  return { type: 'button', style: on ? 'primary' : 'secondary', color: on ? '#A07C34' : undefined, height: 'sm', flex: 1, action: { type: 'message', label: t, text: t } };
}
// 內容與按鈕分成兩張卡片：兩欄的按鈕在 LINE 上文字太長會被縮成「...」，所以按鈕改成每顆整排、文字完整顯示
function chanPair_(head, content, buttons) {
  const info = chanBubble_(head, content, []);
  delete info.footer;   // 內容卡片不放按鈕
  // 按鈕接在標題下面（不用 footer），避免 LINE 把按鈕推到卡片底部、中間留一大段空白
  const acts = { type: 'bubble', size: 'mega', styles: { body: { backgroundColor: CHCARD_.BG } },
    body: { type: 'box', layout: 'vertical', paddingAll: '0px', contents: [
      chanHead_('小乖 · ACTIONS', '操作', '按一下就執行，不會改動內容卡片'),
      { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', contents: buttons.map(chanBtnLeft_) },
      { type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', paddingBottom: '10px', contents: [verLine_()] } ] } };
  return { type: 'carousel', contents: [info, acts] };
}
function chanDailyCmd_(flat) {
  const turnOn = /開$/.test(flat), turnOff = /關$/.test(flat);
  if (turnOn) {
    chanDailyTriggers_().forEach(x => ScriptApp.deleteTrigger(x));
    ScriptApp.newTrigger(CHAN_DAILY_FN).timeBased().everyDays(1).atHour(9).nearMinute(15).inTimezone('Asia/Taipei').create();
    setProp_('CHAN_DAILY', 'on');
    return { text: '📺 每日頻道數據：已開啟\n時間：每天早上 9:15 左右（Apps Script 前後 15 分鐘內）\n會更新數據、寫進試算表「頻道數據紀錄」，9:30 左右與神對話每日迭代合併，傳到小乖對話。', buttons: [[chanDailyTxt_(), CHAN_BTN, MENU_BTN]] };
  }
  if (turnOff) {
    chanDailyTriggers_().forEach(x => ScriptApp.deleteTrigger(x));
    setProp_('CHAN_DAILY', 'off');
    return { text: '📺 每日頻道數據：已關閉', buttons: [[chanDailyTxt_(), CHAN_BTN, MENU_BTN]] };
  }
  const running = chanDailyOn_();
  return { text: '📺 每日頻道數據：' + (running ? '已開啟（每天早上 9:15 左右）' : '已關閉') + '\n按下面的按鈕就能切換。', buttons: [[chanDailyTxt_(), CHAN_BTN, MENU_BTN]] };
}
// 由時間觸發器執行：更新數據、寫進紀錄，再把結果傳給使用者
function chanDailyJob_body() {
  let text, d = null;
  try {
    d = chanFetch_();
    try { chanLog_(d); } catch (e) { console.error('寫入頻道數據紀錄失敗：' + e); }
    text = '☀️ 早安，今日頻道數據（自動更新）\n\n' + chanText_(d) + '\n\n（已寫進試算表「頻道數據紀錄」）';
  } catch (e) {
    text = '☀️ 今天的頻道數據沒有更新成功：' + chanErr_(e);
  }
  const kwLine = chanDailyKeywords_();
  if (kwLine) text += '\n\n' + kwLine;
  text += '\n\n📜 與神對話劇本（最新版）：' + SHEN_PAGE_URL + '\n' + verTag_();
  // 9:15 先不傳：9:30 由 shenDailyPush（ShenDaily.gs）把這段和神對話每日迭代合併成一則訊息傳出
  setProp_('CHAN_DAILY_MSG', JSON.stringify({ d: Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'), t: text, st: d ? chanStats_(d) : null }));
}
// 按了沒反應最常見的原因是中途出錯，LINE 這邊只會看到已讀；這裡一律回一句話，讓使用者知道發生什麼事
// 🎵 播放清單：檢查並建立各分類的 YouTube 播放清單（外星人版等），結果寫在試算表「YT播放清單」分頁
function chanPlaylists_() {
  const msg = ytSetupPlaylists();   // YtUpload.gs
  return { text: '🎵 播放清單\n' + msg, buttons: [[CHAN_BTN, MENU_BTN]] };
}
function chanSafe_(fn) {
  try { return fn(); }
  catch (e) { console.error('頻道功能出錯：' + e); return { text: '頻道數據沒有出來：' + e.message + '\n（可到 Apps Script 的「執行」看詳細紀錄）', buttons: MENU }; }
}
function chanGet_(path, params) {
  const key = prop_('YOUTUBE_API_KEY');
  if (!key) throw new Error('NO_KEY');
  const qs = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const res = netFetch_('https://www.googleapis.com/youtube/v3/' + path + '?' + qs, {
    muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
  });
  const data = netJson_(res);
  if (res.getResponseCode() !== 200) throw new Error('YT ' + res.getResponseCode() + ' ' + ((data.error && data.error.message) || ''));
  return data;
}
function chanFetch_() {
  const id = prop_('YOUTUBE_CHANNEL_ID') || CHAN_ID_DEFAULT;
  const ch = (chanGet_('channels', { part: 'snippet,statistics,contentDetails', id: id }).items || [])[0];
  if (!ch) throw new Error('NO_CHANNEL');
  const recent = chanGet_('playlistItems', { part: 'contentDetails', playlistId: ch.contentDetails.relatedPlaylists.uploads, maxResults: 20 }).items || [];
  const ids = recent.map(i => i.contentDetails.videoId).join(',');
  const vids = ids ? (chanGet_('videos', { part: 'snippet,statistics', id: ids }).items || []) : [];
  vids.sort((a, b) => (a.snippet.publishedAt < b.snippet.publishedAt ? 1 : -1));
  // 分析數據（平均觀看時長、平均看了幾％）要使用者授權一次；失敗時不影響公開數字，只記下原因
  let an = {}, anErr = '';
  try { an = chanAnalytics_(vids.map(v => v.id)); } catch (e) { anErr = chanAnaHint_(e.message); console.error('分析數據失敗：' + e); }
  return {
    title: ch.snippet.title,
    url: 'https://www.youtube.com/channel/' + id,
    subs: ch.statistics.hiddenSubscriberCount ? null : Number(ch.statistics.subscriberCount),
    views: Number(ch.statistics.viewCount || 0),
    videoCount: Number(ch.statistics.videoCount || 0),
    anErr: anErr,
    videos: vids.map(v => ({
      id: v.id, title: v.snippet.title, date: v.snippet.publishedAt.slice(0, 10), url: 'https://www.youtube.com/watch?v=' + v.id,
      at: chanAt_(v.snippet.publishedAt),
      views: Number(v.statistics.viewCount || 0), likes: Number(v.statistics.likeCount || 0), comments: Number(v.statistics.commentCount || 0),
      avgSec: an[v.id] ? an[v.id].avgSec : null, avgPct: an[v.id] ? an[v.id].avgPct : null,
    })),
  };
}
// YouTube Analytics：各影片的平均觀看時長（秒）與平均看了幾％（完播率的近似值）。用指令碼的 Google 授權（不用金鑰）
function chanAnalytics_(ids) {
  const out = {};
  if (!ids.length) return out;
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const params = { ids: 'channel==MINE', startDate: '2005-01-01', endDate: today,
    metrics: 'views,averageViewDuration,averageViewPercentage', dimensions: 'video',
    filters: 'video==' + ids.join(','), maxResults: String(ids.length) };
  const qs = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const res = netFetch_('https://youtubeanalytics.googleapis.com/v2/reports?' + qs, {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  });
  const code = res.getResponseCode();
  const data = netJson_(res);
  if (code !== 200) throw new Error('ANALYTICS ' + code + ' ' + ((data.error && data.error.message) || ''));
  // 回傳 200 但沒有任何列：通常是授權的 Google 帳號不是頻道擁有者（品牌帳戶、切換帳號），或分析資料還沒產生
  if (!data.rows || !data.rows.length) throw new Error('ANALYTICS_EMPTY 分析介面回傳 0 列（請確認授權的是頻道擁有者帳號，或稍後再試）');
  data.rows.forEach(r => { out[r[0]] = { avgSec: Number(r[2]), avgPct: Number(r[3]) }; });
  return out;
}
// 搜尋字詞紀錄的分頁名稱（chanSearchWrite_ 累積寫入）
const CHAN_SEARCH_SHEET = '搜尋字詞紀錄';
// 查詢 YouTube Analytics 報表：opts.terms=true 時查搜尋字詞（維度 insightTrafficSourceDetail + 篩選 YT_SEARCH），false 時只查流量來源類型（診斷用）
// opts.max：maxResults 的值（字串）或 null；opts.sort：是否帶 sort=-views
function chanSearchQuery_(startDate, endDate, opts) {
  const params = { ids: 'channel==MINE', startDate: startDate, endDate: endDate, metrics: 'views' };
  if (opts.sort) params.sort = '-views';
  if (opts.terms) {
    params.dimensions = 'insightTrafficSourceDetail';
    params.filters = 'insightTrafficSourceType==YT_SEARCH';
  } else {
    params.dimensions = 'insightTrafficSourceType';
  }
  if (opts.max) params.maxResults = String(opts.max);
  const qs = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const res = netFetch_('https://youtubeanalytics.googleapis.com/v2/reports?' + qs, {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  });
  return { code: res.getResponseCode(), data: netJson_(res) };
}
// 與劇本內容相關的字詞：搜尋字詞只保留包含這些字的（略過音樂、人名、新聞等無關詞）
const SEARCH_KEEP_ =['神對話', '與神對話', '修行', '菩提', '無我', '斷捨離', '地藏', '念頭', '放下', '慈悲', '布施', '忍辱', '善知識', '輪迴', '業力', '因果', '覺察', '禪定', '般若', '解脫', '發願', '隨喜', '平等', '菩薩', '方便', '利他', '持戒', '精進', '善念', '冥想', '感恩', '阿彌陀', '阿弥陀', '念佛', '心經', '佛法', '佛陀', '佛祖'];
const CHAN_KEYWORD_SHEET = '劇本關鍵字';
function chanSearchRelevant_(rows) {
  return rows.filter(r => SEARCH_KEEP_.some(k => String(r[0]).indexOf(k) >= 0));
}
// 抓取搜尋字詞（同一支查詢依序試四種寫法）；失敗就丟出錯誤
function chanSearchFetch_() {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const tries = [
    { terms: true, max: '25', sort: true },
    { terms: true, max: '10', sort: true },
    { terms: true, max: '25', sort: false },
    { terms: true, max: null, sort: true },
  ];
  const log = [];
  for (const o of tries) {
    const r = chanSearchQuery_('2005-01-01', today, o);
    if (r.code === 200) return (r.data.rows || []).slice().sort((a, b) => Number(b[1]) - Number(a[1]));
    log.push('maxResults ' + (o.max || '無') + '、sort ' + (o.sort ? '-views' : '無') + '：HTTP ' + r.code + ' ' + ((r.data.error && r.data.error.message) || ''));
  }
  throw new Error('ANALYTICS 搜尋字詞查詢全部失敗：' + log.join('；'));
}
// 把這次的搜尋字詞寫進「搜尋字詞紀錄」（累積），並更新「劇本關鍵字」（只留相關字詞，每次覆蓋為最新數據）
function chanSearchWrite_(rows) {
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  const ss = ss_();
  let sh = ss.getSheetByName(CHAN_SEARCH_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CHAN_SEARCH_SHEET);
    sh.appendRow(['紀錄時間', '搜尋字詞', '觀看次數']);
    sh.setFrozenRows(1);
  }
  sheetAppend_(sh, rows.map(r => [now, r[0], Number(r[1])]));
  let kw = ss.getSheetByName(CHAN_KEYWORD_SHEET);
  if (!kw) {
    kw = ss.insertSheet(CHAN_KEYWORD_SHEET);
    kw.setFrozenRows(1);
  }
  kw.clearContents();
  const rel = chanSearchRelevant_(rows);
  const out = [['更新時間', '搜尋字詞', '觀看次數']].concat(rel.map(r => [now, r[0], Number(r[1])]));
  kw.getRange(1, 1, out.length, 3).setValues(out);
  return rel;
}
// 手動執行（編輯器選 chanSearchTerms → 執行）：抓搜尋字詞，寫進「搜尋字詞紀錄」與「劇本關鍵字」，前 30 名印在執行紀錄裡。不會改動 YouTube 上的任何內容。
function chanSearchTerms() {
  const rows = chanSearchFetch_();
  if (!rows.length) throw new Error('SEARCH_EMPTY 沒有搜尋字詞資料');
  const rel = chanSearchWrite_(rows);
  const top = rows.slice(0, 30).map((r, i) => (i + 1) + '. ' + r[0] + '（' + r[1] + ' 次）').join('\n');
  const msg = '搜尋字詞（共 ' + rows.length + ' 個，與劇本相關 ' + rel.length + ' 個，已寫進「' + CHAN_SEARCH_SHEET + '」與「' + CHAN_KEYWORD_SHEET + '」）：\n' + top;
  console.log(msg);
  return msg;
}
// 每天 9:15 由 chanDailyJob 呼叫：更新搜尋字詞並回傳與劇本相關的前五名（一行文字）；失敗不影響頻道數據
function chanDailyKeywords_() {
  try {
    const rows = chanSearchFetch_();
    const rel = chanSearchWrite_(rows);
    const top = rel.slice(0, 5);
    return top.length ? '🔎 與劇本相關的搜尋字詞（YouTube 搜尋進來）：' + top.map(r => r[0] + ' ' + r[1] + ' 次').join('、') : '';
  } catch (e) {
    console.error('搜尋字詞更新失敗：' + e);
    return '';
  }
}
// 只讀取：查流量來源類型的明細（例如 EXT_URL 的網域、YT_OTHER_PAGE 的頁面），寫進「流量來源明細」分頁並印出前 25 名。不會改動 YouTube 上的任何內容。
const CHAN_TRAFFIC_SHEET = '流量來源明細';
function chanTrafficQuery_(type) {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const params = { ids: 'channel==MINE', startDate: '2005-01-01', endDate: today, metrics: 'views',
    dimensions: 'insightTrafficSourceDetail', filters: 'insightTrafficSourceType==' + type, sort: '-views', maxResults: '25' };
  const qs = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const res = netFetch_('https://youtubeanalytics.googleapis.com/v2/reports?' + qs, {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  });
  return { code: res.getResponseCode(), data: netJson_(res) };
}
function chanTrafficDetail() {
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  const out = [];
  const lines = [];
  ['EXT_URL', 'YT_OTHER_PAGE'].forEach(type => {
    const r = chanTrafficQuery_(type);
    if (r.code !== 200) {
      const err = 'HTTP ' + r.code + ' ' + ((r.data.error && r.data.error.message) || '');
      console.log(type + ' 明細查詢失敗：' + err);
      lines.push('【' + type + '】查詢失敗：' + err);
      return;
    }
    const rows = r.data.rows || [];
    console.log(type + ' 明細：' + rows.length + ' 列');
    lines.push('【' + type + '】共 ' + rows.length + ' 列');
    rows.forEach(x => {
      out.push([now, type, x[0], Number(x[1])]);
      lines.push('  ' + x[0] + '（' + x[1] + ' 次）');
    });
  });
  if (out.length) {
    const ss = ss_();
    let sh = ss.getSheetByName(CHAN_TRAFFIC_SHEET);
    if (!sh) {
      sh = ss.insertSheet(CHAN_TRAFFIC_SHEET);
      sh.appendRow(['紀錄時間', '來源類型', '明細', '觀看次數']);
      sh.setFrozenRows(1);
    }
    sheetAppend_(sh, out);
  }
  const msg = lines.join('\n');
  console.log(msg);
  return msg;
}
// 每次查詢都把各集數據累積到使用者的試算表「頻道數據紀錄」分頁，方便之後比較神對話各集的表現
const CHAN_LOG_SHEET = '頻道數據紀錄';
function chanLog_(d) {
  const ss = ss_();
  let sh = ss.getSheetByName(CHAN_LOG_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CHAN_LOG_SHEET);
    sh.appendRow(['紀錄時間', '影片ID', '影片標題', '上架時間', '觀看數', '按讚', '留言', '平均觀看時長(秒)', '平均看了(%)', '訂閱數', '頻道總觀看']);
    sh.setFrozenRows(1);
  }
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  const rows = d.videos.map(v => [now, v.id, v.title, v.at, v.views, v.likes, v.comments,
    v.avgSec == null ? '' : Math.round(v.avgSec), v.avgPct == null ? '' : Math.round(v.avgPct * 10) / 10, d.subs == null ? '' : d.subs, d.views]);
  if (!rows.length) return;
  // 2026-12-07：分頁列數用完（1001 列）時 getRange 會超出範圍、整批寫不進去；先補足列數再寫
  sheetAppend_(sh, rows);
}
// 金鑰狀態：只回報金鑰有沒有設定、實際呼叫一次能不能用，失敗時說可能的原因；金鑰內容一律不顯示
function chanKeyStatus_() {
  const key = prop_('YOUTUBE_API_KEY');
  const L = ['🔑 YouTube 金鑰狀態', ''];
  if (!key) {
    L.push('金鑰：未設定');
    L.push('', '到 Apps Script 的「專案設定」→「指令碼屬性」新增 YOUTUBE_API_KEY，再傳一次「金鑰狀態」。');
    return { text: L.join('\n'), buttons: [[CHAN_BTN, MENU_BTN]] };
  }
  L.push('金鑰：已設定（長度 ' + key.length + '）');
  try {
    chanGet_('channels', { part: 'id', id: CHAN_ID_DEFAULT });
    L.push('測試呼叫：成功，金鑰可以用。');
  } catch (e) {
    const m = String((e && e.message) || e).split(key).join('（金鑰已隱藏）');
    L.push('測試呼叫：失敗（' + m + '）');
    L.push('', '可能原因：' + chanKeyHint_(m));
  }
  return { text: L.join('\n'), buttons: [[CHAN_BTN, MENU_BTN]] };
}
// 分析數據失敗的原因（給卡片與文字用）：把 Google 的錯誤翻成看得懂的話
function chanAnaHint_(m) {
  const s = String(m || '');
  if (/ANALYTICS_EMPTY/.test(s)) return '分析介面回傳 0 列（請確認授權帳號與頻道一致，或稍後再試）';
  if (/insufficient|scope/i.test(s)) return '授權範圍不足：到 Apps Script 重新授權一次（在編輯器執行任一函式並允許）';
  if (/not been used|disabled|not been enabled|has not been/i.test(s)) return 'YouTube Analytics API 還沒在這個 Apps Script 連結的 Google Cloud 專案啟用';
  if (/quota/i.test(s)) return '分析介面今天的配額用完了，隔天會重設';
  if (/401|invalid credentials/i.test(s)) return '授權過期，請重新授權一次';
  return '分析介面回傳錯誤：' + s.slice(0, 120);
}
function chanKeyHint_(m) {
  if (/quota/i.test(m)) return 'YouTube API 今天的配額用完了，隔天會重設。';
  if (/not been used|disabled|not been enabled/i.test(m)) return 'YouTube Data API v3 還沒啟用，到 Google Cloud 專案裡啟用它。';
  if (/API key not valid|invalid|expired/i.test(m)) return '金鑰不正確或已過期，請到 Google Cloud 重新複製金鑰，貼到 YOUTUBE_API_KEY。';
  if (/referer|ip address|restrict/i.test(m)) return '金鑰的應用程式或 API 限制擋住了，請確認金鑰有包含 YouTube Data API v3。';
  return '請到 Apps Script 的「執行」看詳細紀錄，或確認金鑰與 API 設定。';
}
function chanErr_(e) {
  const m = String((e && e.message) || e);
  if (m === 'NO_KEY') return '還沒設定 YouTube 金鑰，請到 Apps Script 的指令碼屬性新增 YOUTUBE_API_KEY。';
  if (m === 'NO_CHANNEL') return '找不到這個 YouTube 頻道，請確認頻道 ID 是否正確。';
  return '查 YouTube 時出了點問題：' + m + '\n請確認已啟用 YouTube Data API v3，且金鑰的 API 限制有包含它。';
}
// 上架時間用台北時間，例如「2026-10-20 20:30 週二」
function chanAt_(iso) {
  const d = new Date(iso);
  return Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd HH:mm') + ' 週' + '日一二三四五六'.charAt(Number(Utilities.formatDate(d, 'Asia/Taipei', 'u')) % 7);
}
function chanNum_(x) { return x == null ? '（隱藏）' : String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function chanText_(d) {
  const lines = ['📺 ' + d.title, '', '訂閱：' + chanNum_(d.subs), '總觀看：' + chanNum_(d.views), '影片數：' + chanNum_(d.videoCount)];
  if (d.videos.length) {
    const avg = Math.round(d.videos.reduce((s, v) => s + v.views, 0) / d.videos.length);
    lines.push('', '最近 ' + d.videos.length + ' 支影片平均觀看：' + chanNum_(avg));
    if (!d.anErr) {
      const pv = d.videos.filter(v => v.avgPct != null);
      if (pv.length) lines.push('平均看了：' + Math.round(pv.reduce((s, v) => s + v.avgPct, 0) / pv.length) + '%');
    }
    lines.push('', '最近影片：');
    d.videos.slice(0, 5).forEach(v => lines.push('・' + v.at + '　' + v.title + '（' + chanNum_(v.views) + ' 次' + (v.avgPct != null ? '，看了 ' + Math.round(v.avgPct) + '%' : '') + '）'));
    if (d.anErr) lines.push('', '（分析數據沒有出來：' + d.anErr + '。到 Apps Script 重新授權一次即可。）');
  }
  return lines.join('\n');
}
// 卡片式回覆：象牙白＋香檳金，和「💎 選單」卡片同一套配色（text 留給 Telegram、對話頁用）
const CHCARD_ = { GOLD: '#B08D57', INK: '#2A2118', SOFT: '#9A8B74', LINE: '#E8DCC4', BG: '#FBF8F2' };
function chanHead_(label, title, sub) {
  return { type: 'box', layout: 'vertical', paddingAll: '22px', paddingBottom: '18px',
    background: { type: 'linearGradient', angle: '180deg', startColor: '#F4EAD6', endColor: '#FBF8F2' }, contents: [
      { type: 'text', text: label, size: 'xxs', weight: 'bold', color: CHCARD_.GOLD },
      { type: 'text', text: title, size: 'xl', weight: 'bold', color: CHCARD_.INK, wrap: true, margin: 'sm' },
      { type: 'box', layout: 'vertical', width: '28px', height: '2px', backgroundColor: '#C9A56A', margin: 'md', contents: [{ type: 'filler' }] },
      { type: 'text', text: sub, size: 'xs', color: '#7D6F5B', wrap: true, margin: 'md' },
    ] };
}
// 按鈕文字靠左：LINE 的按鈕文字一律置中，所以卡片上的按鈕改用可點的方塊，文字靠左排
// 按鈕配色分三種：①「更改全部」金色實心（主要）②單項更新象牙底金字（次要）③取消、還原等不可逆動作深酒紅（危險）；其餘維持白底
function chanBtnTone_(b) {
  const t = String(b.action.text || ''), lab = String(b.action.label || '');
  if (t === '更改全部' || t === '更改全部標題和說明') return { bg: '#A07C34', border: '#C9A56A', ink: '#FFFFFF' };
  if (/^只改(標題|說明|標記)$/.test(t)) return { bg: '#F5EEDF', border: '#A07C34', ink: '#6B4E1F' };
  if (/取消|還原|刪除|清空/.test(t + lab)) return { bg: '#9E3B32', border: '#7A2A24', ink: '#FFFFFF' };
  return null;
}
function chanBtnLeft_(b) {
  if (!b || b.type !== 'button' || !b.action) return b;
  const primary = b.style === 'primary';
  const tone = chanBtnTone_(b);
  const bg = tone ? tone.bg : (primary ? (b.color || '#A07C34') : '#FFFFFF');
  const border = tone ? tone.border : (primary ? '#C9A56A' : CHCARD_.LINE);
  const ink = tone ? tone.ink : (primary ? '#FFFFFF' : CHCARD_.INK);
  return { type: 'box', layout: 'vertical', paddingAll: '13px', cornerRadius: '12px', borderWidth: '1px',
    borderColor: border, backgroundColor: bg, action: b.action,
    contents: [{ type: 'text', text: b.action.label, size: 'sm', weight: 'bold', align: 'start', wrap: true, color: ink }] };
}
function chanBubble_(head, content, buttons) {
  return { type: 'bubble', size: 'mega', styles: { body: { backgroundColor: CHCARD_.BG }, footer: { backgroundColor: CHCARD_.BG } },
    body: { type: 'box', layout: 'vertical', paddingAll: '0px', contents: [head].concat(content).concat([{ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', paddingBottom: '10px', contents: [verLine_()] }]) },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', contents: buttons.map(chanBtnLeft_) } };
}
function chanStat_(label, value) {
  return { type: 'box', layout: 'vertical', flex: 1, paddingAll: '12px', cornerRadius: '12px', backgroundColor: '#FFFFFF',
    borderWidth: '1px', borderColor: CHCARD_.LINE, contents: [
      { type: 'text', text: label, size: 'xxs', color: CHCARD_.SOFT, align: 'center' },
      { type: 'text', text: value, size: 'md', weight: 'bold', color: CHCARD_.INK, align: 'center', margin: 'sm', wrap: true },
    ] };
}
function chanVideo_(v) {
  return { type: 'box', layout: 'horizontal', alignItems: 'center', paddingAll: '12px', cornerRadius: '12px', backgroundColor: '#FFFFFF',
    borderWidth: '1px', borderColor: CHCARD_.LINE, action: { type: 'uri', label: '看影片', uri: v.url }, contents: [
      { type: 'box', layout: 'vertical', flex: 1, contents: [
        { type: 'text', text: v.title || '（無標題）', size: 'sm', weight: 'bold', color: CHCARD_.INK, wrap: true, maxLines: 2 },
        { type: 'text', size: 'xxs', color: CHCARD_.SOFT, margin: 'sm', wrap: true, text: v.at + '・' + chanNum_(v.views) + ' 次觀看',
          contents: [{ type: 'span', text: v.at + '・' }, { type: 'span', text: chanNum_(v.views), color: '#B8362B', weight: 'bold' }, { type: 'span', text: ' 次觀看' }] },
      ] },
      { type: 'text', text: '›', size: 'md', weight: 'bold', color: CHCARD_.GOLD, flex: 0, margin: 'md' },
    ] };
}
function chanDataFlex_(d) {
  const content = [{ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', spacing: 'sm', contents: [
    { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
      chanStat_('訂閱', chanNum_(d.subs)), chanStat_('總觀看', chanNum_(d.views)), chanStat_('影片數', chanNum_(d.videoCount))] },
  ] }];
  if (d.videos.length) {
    const avg = Math.round(d.videos.reduce((s, v) => s + v.views, 0) / d.videos.length);
    content[0].contents.push(chanStat_('最近 ' + d.videos.length + ' 支影片平均觀看', chanNum_(avg)));
    // 分析數據：有資料就顯示平均看了幾％；沒有就把原因直接放在卡片上（之前只寫在純文字裡，卡片上看不到）
    const pv = d.videos.filter(v => v.avgPct != null);
    if (pv.length) {
      const pct = Math.round(pv.reduce((s, v) => s + v.avgPct, 0) / pv.length);
      content.push({ type: 'box', layout: 'horizontal', paddingStart: '22px', paddingEnd: '22px', spacing: 'sm', margin: 'sm', contents: [
        chanStat_('平均看了', pct + '%'), chanStat_('平均觀看時長', chanSec_(pv.reduce((s, v) => s + v.avgSec, 0) / pv.length))] });
    } else {
      content.push({ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', margin: 'md', contents: [
        { type: 'text', text: '分析數據（平均看了、觀看時長）還沒有出來', size: 'xs', weight: 'bold', color: CHCARD_.GOLD, wrap: true },
        { type: 'text', text: d.anErr ? '原因：' + d.anErr : '原因：分析介面沒有回傳資料，請傳「頻道診斷」看詳細原因', size: 'xxs', color: CHCARD_.SOFT, wrap: true, margin: 'sm' }] });
    }
    content.push({ type: 'box', layout: 'vertical', paddingStart: '22px', margin: 'xl', contents: [{ type: 'text', text: '最近影片', size: 'xxs', weight: 'bold', color: CHCARD_.GOLD }] });
    content.push({ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', spacing: 'sm', contents: d.videos.slice(0, 5).map(chanVideo_) });
  }
  // 按鈕區整齊排列：兩欄一組、等寬、每顆都有圖示
  const pb = (label, text, primary) => ({ type: 'button', style: primary ? 'primary' : 'secondary', color: primary ? '#A07C34' : undefined, height: 'sm', flex: 1, action: { type: 'message', label: label, text: text } });
  const row = arr => arr;   // 一行一個：每組按鈕展開成單獨一行（LINE 上兩欄會縮成「...」）
  const pb_uri_ = uri => ({ type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: '🔗 開啟頻道', uri: uri } });
  const buttons = [
    row([pb('💡 改善建議', CHAN_ADV_BTN, true), pb('🧪 頻道診斷', CHAN_DIAG_BTN, false)]),
    pb('✏️ 更改全部', '更改全部', false),
    row([pb('🏷️ 只改標題', '只改標題', false), pb('📝 只改說明', '只改說明', false)]),
    row([pb('🔖 只改標記', '只改標記', false)]),
    pb_uri_(d.url),
  ];
  const pbShen = { type: 'button', style: 'secondary', height: 'sm', action: { type: 'message', label: '📜 傳送與神對話劇本', text: SHEN_SCRIPT_CMD } };
  return chanPair_(chanHead_('小乖 · CHANNEL', d.title, 'YouTube 頻道數據'), content, buttons.flat().concat([chanDailyBtn_(), pbShen]));
}
// 改善建議：GPT 回的「1. 結論」「2. …」切成一點一張小卡；切不出來就整段放進卡片，不會掉字
function chanPoints_(text) {
  const items = [];
  String(text || '').replace(/\*\*|^#+\s*/gm, '').split('\n').forEach(line => {
    const t = line.trim();
    const m = t.match(/^(\d{1,2})[.、)）]\s*(.*)$/);
    if (m) items.push({ head: m[2], body: [] });
    else if (t && items.length) items[items.length - 1].body.push(t);
  });
  return items.filter(x => x.head).slice(0, 8);
}
function chanAdviceFlex_(d, text) {
  const pts = chanPoints_(text);
  // 第一點之前的那句結論也要放上卡片（以前會不見）
  const plain = String(text || '').replace(/\*\*|^#+\s*/gm, '').split('\n').map(x => x.trim()).filter(Boolean);
  const first = plain.findIndex(x => /^\d{1,2}[.、)）]/.test(x));
  const lead = pts.length && first > 0 ? plain.slice(0, first).join('\n') : '';
  const box = pts.length
    ? { type: 'box', layout: 'vertical', spacing: 'lg', paddingAll: '16px', backgroundColor: '#FFFFFF', cornerRadius: '14px',
        borderWidth: '1px', borderColor: CHCARD_.LINE, contents: pts.map((p, i) => ({ type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'flex-start', contents: [
          { type: 'box', layout: 'vertical', width: '26px', height: '26px', cornerRadius: '13px', justifyContent: 'center', alignItems: 'center', flex: 0,
            background: { type: 'linearGradient', angle: '120deg', startColor: '#E9D3A2', endColor: '#C9A56A' }, contents: [
              { type: 'text', text: String(i + 1), size: 'xs', weight: 'bold', color: CHCARD_.INK, align: 'center' }] },
          { type: 'box', layout: 'vertical', flex: 1, contents: [{ type: 'text', text: p.head, size: 'sm', weight: 'bold', color: CHCARD_.INK, wrap: true }]
            .concat(p.body.map(b => ({ type: 'text', text: b, size: 'xs', color: '#5C4E3C', wrap: true, margin: 'sm' }))) },
        ] })) }
    : { type: 'text', text: String(text || '').replace(/\*\*/g, ''), size: 'sm', color: CHCARD_.INK, wrap: true };
  // 一張卡：上面是頻道數據（訂閱、總觀看、影片數），下面是改善建議
  const stats = { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [chanStat_('訂閱', chanNum_(d.subs)), chanStat_('總觀看', chanNum_(d.views)), chanStat_('影片數', chanNum_(d.videoCount))] };
  const content = [{ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', paddingTop: '18px', spacing: 'lg',
    contents: [stats].concat(lead ? [{ type: 'text', text: lead, size: 'sm', weight: 'bold', color: CHCARD_.INK, wrap: true }] : [], [box]) }];
  const buttons = [{ type: 'button', style: 'primary', color: '#A07C34', height: 'sm', action: { type: 'message', label: '📺 頻道數據', text: CHAN_BTN } },
    { type: 'button', style: 'secondary', height: 'sm', action: { type: 'message', label: '🧪 頻道診斷', text: CHAN_DIAG_BTN } },
    { type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: '開啟頻道', uri: d.url } }];
  return chanPair_(chanHead_('小乖 · ADVICE', '頻道改善建議', d.title + '・依最近的數據整理'), content, buttons.concat([chanDailyBtn_()]));
}
function chanData_() {
  try {
    const d = chanFetch_();
    try { chanLog_(d); } catch (e) { console.error('寫入頻道數據紀錄失敗：' + e); }
    return { text: chanText_(d), flex: chanDataFlex_(d), alt: '📺 ' + d.title + ' 頻道數據', buttons: [[CHAN_ADV_BTN, CHAN_DIAG_BTN], [chanDailyTxt_(), TITLE_BTN, MENU_BTN]] };
  } catch (e) { return { text: chanErr_(e), buttons: MENU }; }
}
// 改善建議：每次按下都重新抓最新數據（含分析），和「頻道數據紀錄」的歷史比較，並參考上次的建議；結果存進「改善建議紀錄」分頁
const CHAN_ADV_LOG = '改善建議紀錄';
const CHAN_ADV_MIN_AGE_MS = 24 * 3600 * 1000;   // 上架未滿一天的影片不納入分析（使用者規則）
function chanDateMs_(ymd) { const t = Date.parse(String(ymd || '') + 'T00:00:00+08:00'); return isNaN(t) ? 0 : t; }
function chanMedian_(arr) {
  const a = arr.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return Math.round((a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) * 10) / 10;
}
// 歷史：從「頻道數據紀錄」讀出每支影片的紀錄次數、最近一次，以及第一次有分析數據的那次
function chanHistory_(ids) {
  const out = {};
  const sh = ss_().getSheetByName(CHAN_LOG_SHEET);
  if (!sh || sh.getLastRow() < 2 || !ids.length) return out;
  const want = {};
  ids.forEach(id => { want[id] = true; });
  sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues().forEach(r => {
    const id = String(r[1]);
    if (!want[id]) return;
    const rec = { at: r[0] instanceof Date ? Utilities.formatDate(r[0], 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : String(r[0]),
      views: Number(r[4]) || 0, avgWatchSec: r[7] === '' ? null : Math.round(Number(r[7])), avgViewedPct: r[8] === '' ? null : Number(r[8]) };
    const h = out[id] || (out[id] = { snapshots: 0, firstWithAnalytics: null, latest: null });
    h.snapshots++;
    h.latest = rec;
    if (rec.avgViewedPct != null && !h.firstWithAnalytics) h.firstWithAnalytics = rec;
  });
  return out;
}
// 上次的改善建議（最近三次）：讓下一次能檢查上次的做法有沒有反映在數據上
function chanAdvHistory_() {
  const sh = ss_().getSheetByName(CHAN_ADV_LOG);
  if (!sh || sh.getLastRow() < 2) return [];
  const n = Math.min(3, sh.getLastRow() - 1);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, 2).getValues().map(r => ({
    at: r[0] instanceof Date ? Utilities.formatDate(r[0], 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : String(r[0]),
    advice: String(r[1]).slice(0, 900) }));
}
function chanAdvLog_(text) {
  const ss = ss_();
  let sh = ss.getSheetByName(CHAN_ADV_LOG);
  if (!sh) {
    sh = ss.insertSheet(CHAN_ADV_LOG);
    sh.appendRow(['紀錄時間', '改善建議']);
    sh.setFrozenRows(1);
    sh.setColumnWidth(2, 600);
  }
  sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), String(text)]);
}
function chanAdvice_() {
  if (!prop_('OPENAI_API_KEY')) return { text: '還沒設定 OpenAI 金鑰，沒辦法寫改善建議。', buttons: MENU };
  let d;
  try { d = chanFetch_(); } catch (e) { return { text: chanErr_(e), buttons: MENU }; }
  try { chanLog_(d); } catch (e) { console.error('寫入頻道數據紀錄失敗：' + e); }
  const now = Date.now();
  const isOld = v => now - chanDateMs_(v.date) >= CHAN_ADV_MIN_AGE_MS;
  const young = d.videos.filter(v => !isOld(v)).map(v => v.title);
  const noData = d.videos.filter(v => isOld(v) && v.avgPct == null).map(v => v.title);
  const ready = d.videos.filter(v => isOld(v) && v.avgPct != null);
  const medPct = chanMedian_(ready.map(v => v.avgPct));
  const medViews = chanMedian_(ready.map(v => v.views));
  const hist = chanHistory_(ready.map(v => v.id));
  const flags = {
    觀看高但留存普通: ready.filter(v => v.views >= medViews && v.avgPct < medPct).map(v => v.title),
    留存高但觀看低: ready.filter(v => v.views < medViews && v.avgPct >= medPct).map(v => v.title),
  };
  const basis = '📊 依 ' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm') + ' 抓到的最新數據，分析 ' + ready.length + ' 支影片'
    + '（上架未滿一天的 ' + young.length + ' 支不納入）' + (ready.length < 5 ? '。樣本還少，結論只供參考' : '');
  const payload = {
    asOf: Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'),
    channel: d.title, subscribers: d.subs, channelTotalViews: d.views,
    sampleSize: ready.length, excludedTooNew: young, noAnalyticsYet: noData,
    medianAvgViewedPct: medPct, medianViews: medViews, flags: flags,
    videos: ready.map(v => ({ title: v.title, publishedAt: v.at, views: v.views, likes: v.likes, comments: v.comments,
      avgWatchSec: v.avgSec == null ? null : Math.round(v.avgSec), avgViewedPct: Math.round(v.avgPct * 10) / 10,
      logHistory: hist[v.id] || null })),
    previousAdvice: chanAdvHistory_(),
  };
  const sys = [
    '你是 YouTube 頻道顧問，服務對象是彥彬（短影片「與神對話」系列）。下面的 JSON 是頻道的最新數據，請只根據裡面的數字與事實分析，用繁體中文（台灣用語）回覆。',
    '規則：',
    '1. 只分析 videos。excludedTooNew 是上架未滿一天的影片，不納入；noAnalyticsYet 是分析數據還沒出來的影片，也不納入。sampleSize 少於 5 時要明說樣本太少，結論只是方向，不要下肯定的結論。',
    '2. 第一行先寫一句結論，之後用「1.」「2.」…給 4 到 6 點具體建議，每點換行寫依據（引用影片標題與數字）。',
    '3. avgViewedPct（平均看了幾％）要跟 medianAvgViewedPct 比；views 要跟 medianViews 比。flags 列出「觀看高但留存普通」與「留存高但觀看低」的影片，優先針對這些給建議（例如：觀看高但留存低，可能是標題或封面吸引點擊，但開場或中段沒有留住人）。',
    '4. 若 logHistory 有記錄，比較 firstWithAnalytics 到 latest 的觀看與留存變化，說明哪些有進步或退步；歷史不足就直接說還無法比較。',
    '5. 若 previousAdvice 有上次的建議，先檢查上次的做法有沒有反映在數據上（有進步就說，沒有就老實說），再提新的建議；不要重複上次一樣的話。',
    '6. 建議要具體可執行（標題寫法、開場前幾秒、結尾循環、發布時段等）。不要編造 JSON 裡沒有的數據，不要保證成效。',
  ].join('\n');
  let text;
  try { text = callOpenAI_(sys, [{ role: 'user', content: JSON.stringify(payload) }], false, null, { maxTokens: 1800 }); }
  catch (e) { return { text: '改善建議沒有寫成功：' + e.message, buttons: MENU }; }
  try { chanAdvLog_(text); } catch (e) { console.error('寫入改善建議紀錄失敗：' + e); }
  const out = basis + '\n\n' + text;
  // 頻道數據卡在上、改善建議卡在下，一次滑過兩張
  return { text: '💡 頻道改善建議（' + d.title + '）\n\n' + out, flex: chanAdviceFlex_(d, text), alt: '💡 ' + d.title + ' 頻道改善建議', buttons: [[CHAN_BTN, MENU_BTN]] };
}

// 把貼上來的「頻道改善建議」四段（標題、內容、結尾引導、留言）當成軍師的題目：寫出升級後的短影片腳本，並給分步提升方案
function isChanAdvice_(t) { return /【標題】/.test(t) && /【內容】/.test(t) && /【結尾引導】/.test(t) && /【留言】/.test(t); }
function chanUpgrade_(t) {
  if (!prop_('OPENAI_API_KEY')) return { text: '還沒設定 OpenAI 金鑰，沒辦法寫升級腳本。', buttons: MENU };
  const sys = [
    '你是「智囊軍師」，彥彬的短影片腳本高手。使用者會貼上一份 YouTube 頻道改善建議（四段：【標題】【內容】【結尾引導】【留言】）。請把這些問題納進去思考，寫出升級後的短影片腳本，並給一份分步的提升方案。',
    WRITE_STYLE_,
    RETENTION_RULES_,
    STRAT_HOOK,
    '【腳本規則】約 55 秒，口語、像朋友分享，一段只講一件事；開頭 5 秒用反骨鉤子（同上面的規則），不要暖場；中段給一個具體做法，每段一句；結尾引導要自然，可以請大家訂閱或分享，不索取個人資料；留言提問要具體，請觀眾說說自己的經驗。',
    '【不可以寫】具體金額、收入或成效保證；療效、治療、改善疾病；個人資料。',
    '只輸出 JSON：{"problems":["這次要改的問題，最多 3 點"],"titles":["升級標題，3 個備選，每個 20 字內"],"script":{"hook":"開頭 5 秒","body":["中段，每段一句，依順序"],"closing":"結尾引導","comment":"留言提問，20 到 60 字"},"plan":[{"step":"步驟名稱","how":"具體怎麼做","when":"什麼時候做"}]}',
  ].join('\n');
  let c;
  try {
    const out = callOpenAI_(sys, [{ role: 'user', content: t }], true, null, { maxTokens: 2000 });
    c = JSON.parse(String(out).slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  } catch (e) { return { text: '升級腳本沒有寫成功：' + e.message, buttons: MENU }; }
  const s = c.script || {};
  const L = ['🧭 頻道升級方案', '', '【這次要改的問題】'];
  (c.problems || []).forEach(x => L.push('・' + x));
  L.push('', '【升級標題（三選一）】');
  (c.titles || []).forEach((x, i) => L.push((i + 1) + '. ' + x));
  L.push('', '【升級腳本（約 55 秒）】', '開頭：' + (s.hook || ''));
  (s.body || []).forEach(x => L.push(x));
  L.push('結尾：' + (s.closing || ''), '留言提問：' + (s.comment || ''));
  L.push('', '【提升方案】');
  (c.plan || []).forEach((x, i) => L.push((i + 1) + '. ' + x.step + '：' + x.how + '（' + x.when + '）'));
  return { text: L.join('\n').slice(0, 4800), buttons: [[CHAN_BTN, MENU_BTN]] };
}

// 一次性清理：刪掉已經用完的暫時狀態，騰出指令碼屬性空間（上限 50 筆）。在 Apps Script 編輯器選「清理暫時狀態」按「執行」即可，不用重新部署。
function 清理暫時狀態() {
  const STALE = ['YT_STATE', 'YT_ARTICLE', 'YT_UNTIL', 'SEARCH_UNTIL', 'SEARCH_MODE', 'CASE_PENDING', 'CASE_UNTIL', 'CASE_FIND_UNTIL', 'CASE_EDIT_UNTIL', 'QUOTE_UNTIL', 'HERO_UNTIL', 'HERO_STEP', 'HERO_DRAFT', 'HERO_SLOT', 'ADD_PENDING', 'ADD_UNTIL', 'PASTE_UNTIL', 'SET_PENDING', 'SET_UNTIL', 'EV_UNDO', 'EV_LAST', 'KIT_RUN', 'KIT_JOB', 'LINE_LAST_IMG'];
  const p = PropertiesService.getScriptProperties();
  STALE.forEach(k => p.deleteProperty(k));
  Logger.log('已清理 ' + STALE.length + ' 筆，目前剩 ' + Object.keys(p.getProperties()).length + ' 筆');
}

// 檢查指令碼屬性：在編輯器選「檢查YouTube金鑰」按「執行」，看執行記錄。只記筆數、大小與名稱，不顯示任何值。
function 檢查YouTube金鑰() {
  const all = PropertiesService.getScriptProperties().getProperties();
  const names = Object.keys(all).map(k => ({ k: k, n: (all[k] || '').length })).sort((a, b) => b.n - a.n);
  const total = names.reduce((s, x) => s + x.n, 0);
  Logger.log('YOUTUBE_API_KEY ' + (all.YOUTUBE_API_KEY ? '有值，長度 ' + all.YOUTUBE_API_KEY.length : '沒有值（找不到）'));
  Logger.log('共 ' + names.length + ' 筆，總字數約 ' + total);
  names.forEach(x => Logger.log(x.k + '　' + x.n));
}

// LINE 與 Telegram 共用：說明、清除對話，其餘交給 AI
function answer_(text) {
  if (/^\s*(用量|耗損|用量查詢)\s*$/.test(String(text || ''))) return usageReport_();
  const raw = String(text || '').trim();   // 原文（「改標題」後打的新標題可能用表情符號開頭）
  if (ytsumUrl_(raw)) return ytsumWeb_(ytsumUrl_(raw));   // 網頁貼 YouTube 連結：整理逐字稿＋重點（YtSummary.gs）
  text = String(text || '').replace(/^[^\p{L}\p{N}]+/u, '').trim();   // 按鈕前面的圖示去掉
  if (text === '說明' || /^\/?(help|start)$/i.test(text)) return { text: HELP_TEXT, buttons: [MENU[0], MENU[1], ['📖 更多說明']] };
  if (/^語音快捷指令$/.test(text.replace(/\s+/g, ''))) return { text: '🎙️ 語音快捷指令\n到對話頁按「🎙️ 語音快捷指令」，照一步一步的說明做，就能一鍵複製網址。\n做好後到「設定 → 輔助使用 → 語音快捷指令」綁定「嘿 小乖」。', buttons: QUICK };
  if (text === '更多說明') return { text: HELP_MORE, buttons: MENU };
  if (/^(選單|功能選單|功能|主選單|menu)$/i.test(text.replace(/\s+/g, ''))) return menuCard_();
  const yn = ynAsk_(text);   // 「公開一念之間第N部」按鈕（YinianLong.gs）；放在貼文字的流程前面，才不會被當成內容存起來
  if (yn) return yn;
  if (/^(對話頁|對話頁面|對話介面|小乖對話|語音頁|🐾小乖|🐾對話頁)$/.test(String(text).replace(/\s+/g, ''))) return talkLink_();
  if (/^(🔎)?(見證庫|見證庫網頁|見證網頁)$/.test(String(text).replace(/\s+/g, ''))) return wallLink_();
  const vm = String(text).replace(/\s+/g, '').match(/^(?:語音回覆|語音對話|用語音回)(開|關|開啟|關閉|自動)?$/);
  if (vm) return voiceSwitch_(vm[1] || '');
  // 換真人語音：「換聲音」列出可選的聲音按鈕；按「🎤 柔和 shimmer」或打「換聲音 coral」「換回原本的聲音」就換
  const t2 = String(text).replace(/\s+/g, ' ').trim();
  if (/^試聽(全部)?(的)?(聲音|語音)$/.test(t2.replace(/ /g, ''))) return voiceSample_();   // 2026-12-22：每個女聲各念一句（VoiceSample.gs）
  if (/^(換回)?原本(的)?(聲音|語音)$/.test(t2.replace(/ /g, ''))) return voicePick_('nova');
  const vb = t2.match(/^(?:原本|柔和|溫暖|沉穩|男聲) ([a-z]+)$/i);
  if (vb) return voicePick_(vb[1]);
  const vc = t2.match(/^(?:換聲音|聲音|語音聲音|換語音|真人語音) ?([a-zA-Z]+)?$/);
  if (vc) return voicePick_(vc[1] || '');
  const sm = settingsMenu_(t2, raw);   // 「⚙️ 圖卡設定」按鈕：改圖卡署名、文案標題
  if (sm) return sm;
  const ce = caseEdit_(t2, raw);   // 「✏️ 改說明」：改某一則圖片／影片的說明
  if (ce) return ce;
  const cf = caseFind_(t2, raw);   // 「🔍 查詢案例」：打關鍵字找見證
  if (cf) return cf;
  const cd = caseDel_(t2);   // 「🗑️ 刪除見證」：問過確定才刪
  if (cd) return cd;
  const pe = pasteEv_(t2, raw);   // 「📋 貼上行程」按了之後，下一段貼上的文字自動加進行程
  if (pe) return pe;
  const ef = evFlow_(t2, raw);   // 「🗑️ 10/20 15:00 開會」點一下就刪；復原、刪掉剛剛這筆
  if (ef) return ef;
  const ad = addPending_(t2, raw);   // 「✍️ 新增筆記」按下後的下一句
  if (ad && ad.rewrite) return answer_(ad.rewrite);
  if (ad) return ad;
  const rwr = rwAsk_(t2, raw);   // 「✍️ 貼文案改寫」：貼上文案 → 選智囊軍師主題 → 照模板改寫
  if (rwr) return rwr;
  const rpl = rpAsk_(t2, raw);   // 「📨 回覆留言」：貼上別人的留言 → 照與神對話的角度寫回覆
  if (rpl) return rpl;
  const ths = thSearchAsk_(t2);   // 「Threads 搜尋 關鍵字」：搜別人的公開貼文（審核通過後才啟用）
  if (ths) return ths;
  const ytr = ytAsk_(t2, raw);   // 「🎬 貼文改寫YT」：貼文章 → 選模板 → 回 YouTube 標題與說明
  if (ytr) return ytr;
  if (isChanAdvice_(raw)) return chanUpgrade_(raw);   // 貼上「頻道改善建議」的四段：寫升級腳本與提升方案
  const chn = chanReply_(t2);   // 「📺 頻道數據」「💡 改善建議」：查 YouTube 頻道數據、依數據給建議
  if (chn) return chn;
  const ap = autoAsk_(t2);   // 「自動發文 開／關」：每天晚上自動發智囊軍師 7 張圖卡
  if (ap) return ap;
  const oa = oaAsk_(t2, raw);   // 「官方LINE」：接官方 LINE、關鍵字自動給 PDF、「官回 3 內容」回朋友
  if (oa) return oa;
  const la = leadAsk_(t2, raw);   // 「💬 留言回覆」：IG／FB 留言關鍵字 → 小乖私訊官方 LINE 連結
  if (la) return la;
  const ia = igAsk_(t2, raw);   // 「📤 發社群」：預覽 → 確定才發
  if (ia) return ia;
  const rl = reelsAsk_(t2);   // 「🎬 剪 Reels」：接下來 10 分鐘內傳的影片拿去剪
  if (rl) return rl;
  if (/^見證(案例)?$/.test(t2.replace(/\s+/g, ''))) return browseCat_(caseCats_().indexOf('見證案例') >= 0 ? '見證案例' : '其他');
  if (/^新增見證$/.test(t2.replace(/\s+/g, ''))) {
    setProp_('CASE_PENDING', caseCats_().indexOf('見證案例') >= 0 ? '見證案例' : '其他');
    setProp_('CASE_UNTIL', String(Date.now() + 10 * 60 * 1000));
    return { text: '➕ 新增見證\n\n' + caseGuide_(), buttons: [PHOTO_BTNS, ['✅ 存好了']] };
  }
  const lp = lineImgPick_(t2.replace(/\s+/g, ''));   // LINE 傳圖片後按「試算這張／存成見證／看圖說明」
  if (lp) return lp;
  if (casePending_() && /^(存好了|完成|好了|結束)$/.test(t2.replace(/\s+/g, ''))) {
    setProp_('CASE_UNTIL', '0');
    return { text: '✅ 見證收好了。按「💬 見證案例」可以看、轉傳分享。', buttons: [['💬 見證案例']].concat(QUICK) };
  }
  const cs = stratSetting_(t2);   // 「設定署名 …」「設定標題 …」
  if (cs) return cs;
  const hw = heroWizard_(t2, raw);   // 「👤 設定主角」按鈕：一步步問名字、性別、年齡、外型
  if (hw) return hw;
  const hs = reelHeroSetting_(t2);   // 「設定主角 …」「查看主角」（短劇的主角，使用者自訂）
  if (hs) return hs;
  // 智囊軍師：選主題就寫文案（圖卡由 LINE／Telegram／對話頁各自畫好送出）
  const kp = kitPick_(raw);   // 「📕 7張＋PDF」：選主題後要做 1～2 分鐘，先回「製作中」，做好再傳
  if (kp === 'menu') return kitMenu_();
  if (kp && kp.style) return kitStyleMenu_(kp.style);
  if (kp) {
    if (busy_('KIT_BUSY', 8 * 60 * 1000)) return '⏳ 上一組 7張＋PDF 還在做，好了就傳給你，不用再按喔。';
    KIT_PENDING_ = kp;
    return '⏳ 收到！正在寫貼文、畫 7 張圖卡、做 PDF，大約 1～2 分鐘，好了就傳給你。';
  }
  if (raw.replace(/\s+/g, '') === '🧘修行') return pairMenu_('practice');   // 快速回覆的「🧘修行」（不加空格）
  const pp = stratPairPick_(raw);   // 「👥 修行・彥彬與佛祖的對話」：主題＋對話都選好了，直接寫
  if (pp) return strategist_(pp.k, pp.pair);
  const sp = stratPick_(raw) || stratPick_(t2);   // 先用原文對主題按鈕（「🌿 健康」要帶圖示才算按鈕）
  if (sp === 'firstcmt') return firstCmtText_();
  if (sp === 'reel') return VOICE_ONLY_ ? reelOnly_('auto') : reelMenu_();
  if (sp && sp.indexOf('reel:') === 0) return reelOnly_(sp.slice(5));
  if (sp) return sp === 'menu' ? (VOICE_ONLY_ ? strategist_('auto') : stratMenu_()) : pairMenu_(sp);   // 只用聲音（嘿 小乖）沒按鈕可選，就讓軍師判定
  // 專案：列出你的各個專案，或問某一個專案（只讀，不會改任何資料）
  const pj = text.replace(/\s+/g, '').match(/^(?:我的)?專案(?:清單|列表)?(.*)$/);
  if (pj) return projectInfo_(pj[1]);
  // 案例分類：列分類、看某一類、改剛存那筆的分類
  if (/^(案例分類|分類|案例庫)$/.test(text)) return caseCatsMenu_();
  const bc = text.match(/^(?:看分類\s*)?(.+?)（\d+）$/) || text.match(/^看分類\s*(.+)$/);
  if (bc && (caseCats_().indexOf(bc[1].trim()) >= 0 || bc[1].trim() === TEXT_CAT)) return browseCat_(bc[1].trim());
  const sc = text.match(/^分享案例\s*(\w+)$/); if (sc) return shareCase_(sc[1]);
  const np = text.match(/^(.+?)\s*第(\d+)頁$/);
  if (np && (caseCats_().indexOf(np[1].trim()) >= 0 || np[1].trim() === TEXT_CAT)) return browseCat_(np[1].trim(), np[2]);
  const ac = text.match(/^新增分類\s*(\S+)$/); if (ac) return editCaseCat_('add', ac[1]);
  const mc = text.match(/^(?:分類改名|改分類名稱?)\s*(\S+)\s*(?:改成|→|->)?\s*(\S+)$/); if (mc) return editCaseCat_('rename', mc[1], mc[2]);
  const dc = text.match(/^(?:刪除分類|刪分類)\s*(\S+)$/); if (dc) return editCaseCat_('delete', dc[1]);
  const rc = text.match(/^改分類\s*(.+)$/);
  if (rc) return recatCase_(rc[1].trim());
  // 找資料分兩種：本機（案例庫、待辦、筆記）和網路。只按按鈕沒給關鍵字，就等下一句（或語音）
  const wq = text.match(/^(?:上網找|上網查|網路找|網路查|上網搜尋)[\s：:]*([\s\S]*)$/);
  const lq = wq ? null : text.match(/^(?:本機找|本機查|找本機|找案例|查案例|找資料|查資料|搜尋|幫我查|幫我找|查(?=[\s：:])|找(?=[\s：:]))[\s：:]*([\s\S]*)$/);
  if (wq || lq) {
    const kw = (wq || lq)[1].trim(), mode = wq ? 'web' : 'local';
    if (kw) return search_(kw, mode);
    setProp_('SEARCH_UNTIL', String(Date.now() + 5 * 60 * 1000));
    setProp_('SEARCH_MODE', mode);
    return (mode === 'web' ? '🌐 要上網找什麼？' : '📁 要在本機找什麼？') + '打關鍵字或傳一段語音給我';
  }
  if (Number(prop_('SEARCH_UNTIL')) > Date.now() && !quoteState_()) {
    setProp_('SEARCH_UNTIL', '0');
    return search_(text, prop_('SEARCH_MODE') || 'local');
  }
  const flat = String(text).replace(/\s+/g, '');
  if (/^(邀請小乖|邀小乖|小乖邀請)$/.test(flat)) return groupSwitch_('開');
  const gm = flat.match(/^(?:群組|加入群組|開放群組)(開|關|開啟|關閉|狀態)?$/);
  if (gm) return groupSwitch_(gm[1] || '狀態');
  if (text === '清除對話') {
    const sh = sheet_('chat');
    if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
    return '好，聊天內容我忘掉了，你的待辦和筆記都還在。';
  }
  // 明細表試算進行中：回答「現金／刷卡」「買多少」
  const st = quoteState_();
  if (st) {
    if (/^取消/.test(text)) { clearQuoteState_(); return '好，這次試算先取消。'; }
    if (sheetEdit_(st, text)) {
      logChat_('user', text);
      st.asked = false;   // 改完重新列出看到的內容
      return askOrQuote_(prices_(), st);
    }
    const o = quoteOpts_(text);
    if (o.targetImplied && st.opts.target) { delete o.target; }
    delete o.targetImplied;
    if (st.opts.target !== undefined && st.opts.months === undefined && /^不指定$/.test(text.trim())) { o.months = 'sheet'; delete o.target; }   // 問買幾個月時按「不指定」：照明細表的數量
    if (o.card !== undefined || o.target || o.months || (text.length <= 6 && (o.gender || o.newMember === false))) {
      logChat_('user', text);
      Object.assign(st.opts, o);
      return askOrQuote_(prices_(), st);
    }
  }
  const q = text.match(/^試算[\s：:]*([\s\S]*)$/);
  if (q) {
    if (q[1].trim()) return quote_(q[1].trim());
    setProp_('QUOTE_UNTIL', String(Date.now() + 10 * 60 * 1000));
    return { text: '好，請傳訂單圖片給我，我來算數量、金額和 PV。', buttons: [PHOTO_BTNS] };
  }
  if (/^(刪除行程|刪行程|刪掉行程)$/.test(flat)) return listDelEvents_();   // 「🗑️ 刪除行程」按鈕：列出接下來的行程，按一下就刪
  const dn = delByName_(text);   // 「刪除 開會」「🗑️ 刪 開會」：照名稱直接刪，不經過 AI
  if (dn) return dn;
  if (/^(今天行程|今日行程|今天的行程|今天有什麼行程[？?]?)$/.test(flat)) return listToday_();
  const da = dayAsk_(flat);
  if (da) {   // 記進聊天紀錄，接著問「那後天呢」AI 才接得上
    const ls = listDays_(da[0], da[1], da[2]);
    logChat_('user', text); logChat_('assistant', String(ls.text || ls));
    return ls;
  }
  if (/^(我的待辦|待辦|待辦清單|我的待辦事項)$/.test(flat)) return listTodos_();
  if (/^(我的筆記|筆記)$/.test(flat)) return listNotes_();
  if (/^(選照片|拍照)$/.test(text)) return '請按左下角的迴紋針 📎 選明細表照片傳給我，我會自動試算。';
  return chat_(text);
}

/* ============ 智囊軍師：一鍵選主題，寫文案＋圖卡 ============ */
// 主題對齊「智囊軍師」(asset/Work.html) 的資料收集分類，另加「修行」（使用者 2026-10-25 指定，排在第一位）；按主題按鈕就寫一篇文案，並畫成圖卡（跟試算報表一樣用簡報畫成圖片）
const STRAT_BTN = '🪶 智囊軍師';
// 反骨開頭（使用者 2026-10-17：停留率跟轉換率很低，開頭要改反骨）：軍師貼文、封面、7 張名單包共用
const STRAT_HOOK = '【反骨開頭】第一句決定別人會不會停下來。貼文第一行、封面主標和鉤子都要用反骨句：直接推翻大家以為對的常識，讓人一看就想「蛤？為什麼？」。句型例如「別再⋯⋯了」「你越⋯⋯，越⋯⋯」「⋯⋯不是你的錯，是⋯⋯」「大家都說⋯⋯，我偏不」「90% 的人都做反了」。只翻轉觀念，不罵人、不恐嚇，不用療效、收入或成效保證當反骨點；第一句 20 字內、單獨一行，第二句馬上接一個讓人對號入座的生活場景，不要用「你好」「今天想跟大家聊」這類暖場開頭。';
const STRAT_THEMES = [   // 順序（2026-10-16 使用者指定）：修行（2026-10-25 排第一）、軍師、觀念、健康、草本、經營、行銷
  { k: 'practice', btn: '🧘 修行', kit: '🪷', name: '修行主題',
    guide: '【修行分享】談日常的修行，重點放在兩件事：日常覺察（注意到自己被情緒拉走的那一刻，先停一下看見它）、慈悲回應（對方說話帶刺時，先想「他也有他的難處」，再用平和的語氣回應）。用一個具體的生活場景切入，寫怎麼做、怎麼練，語氣溫和平實，不講玄、不講神通或開悟。不要把數息或呼吸練習當成重點或標題，最多順帶一句。不寫療效、療癒保證，不宣稱能改善失眠、焦慮等身心狀況。' },
  { k: 'auto', btn: '🪶 軍師', kit: '🎯', name: '智囊軍師判定',
    guide: '請你（智囊軍師）先在五大分類中判斷今天最適合發文的方向：觀念、健康、火山草本、經營、網路行銷，cat 填所選分類，再依該分類的規則寫：觀念只談觀念與生活道理，不寫身體、毒素、排毒；健康用大健康原理的比喻切入，案例只說個人感受、不寫療效；火山草本一次只介紹一種火山植物（薑黃、山奈、穿心蓮、雷公根、山竹果其中一種），寫它的樣子、產地、傳統用法和小知識，不寫功效、不寫成喝茶；經營寫給新手能照著做的方向，不提收入或成效保證；網路行銷只寫經營技巧，不寫業績。' },
  { k: 'concept', btn: '💡 觀念', kit: '🧠', name: '觀念主題',
    guide: '【觀念分享】只講觀念與道理（財富觀、經營觀、人生觀、自律、選擇等），用對比與反問帶出思考。嚴禁出現身體、毒素、排毒、保健、療效等字眼，不寫成健康文章。' },
  { k: 'health', btn: '🌿 健康', kit: '💪', name: '健康主題',
    guide: '【健康分享】以大健康原理與生活比喻（例如鍋子、水管、警察、蒼蠅）解釋身體的道理；案例只說個人感受，遵守合規，不寫療效、不寫治療或改善疾病、不做前後對比。' },
  { k: 'herb', btn: '🌱 草本', kit: '🌋', name: '火山草本',
    guide: '【火山草本】介紹一種火山植物（這次是哪一種寫在下面），整篇只講這一種，不要扯到其他植物，也不要寫成喝茶、泡茶的生活小品。可以寫：它長什麼樣子、生長在哪裡（火山土壤、陽光、氣候）、名字的由來、各地傳統上怎麼用在料理或生活、採收與保存、一個讓人想多認識它的小知識。不寫功效、成分的療效描述，不使用治療、改善疾病、藥效、保證等字眼，不做前後對比。' },
  { k: 'biz', btn: '🧭 經營', kit: '📈', name: '經營主題',
    guide: '【經營方向】寫給完全新手看、能照著做的經營方向與心法（例如專屬邀約訊息、第一次面談、把你會的事拆成步驟、每天的節奏），用一個具體的生活場景切入。只給方向與做法，不提收入或成效保證。' },
  { k: 'net', btn: '📣 行銷', kit: '📱', name: '網路行銷',
    guide: '【網路行銷】只寫經營技巧，例如如何讓人停留（開頭的鉤子、前三秒、段落節奏）、如何回留言（回覆的語氣與引導互動的方式）等實用做法。不寫業績、收入、獲利或任何成效保證，不提具體金額。' },
];
// 火山草本（使用者 2026-10-18：內容都在喝茶，不對）：每次只講一種火山植物，五種輪流（這五種不能少，要加就加在後面）
const HERB_PLANTS = ['薑黃', '山奈', '穿心蓮', '雷公根', '山竹果'];
function herbNext_() {
  const i = (Number(prop_('HERB_NEXT')) || 0) % HERB_PLANTS.length;
  setProp_('HERB_NEXT', String((i + 1) % HERB_PLANTS.length));
  return HERB_PLANTS[i];
}
// 本次主題的寫作規則；草本會換上這次輪到的植物
// 修行要三種因果都講到（使用者 2026-10-26 指定，不要只講引果）；講法照「因果與業力的由來」參考圖卡，但不宿命、不貶低人、不寫療效或自傷暴力的細節
const PRACTICE_CAUSE_RULE_ = '\n【三種因果都要講到】（不要只講引果）各用一小段、日常的例子帶出來：業力（前世因果）：現在的際遇有過去的因，但不講成宿命，不說誰「活該」，也不評價任何人；願果（今世因果）：此刻的心念與行為會結成果，發願助人、以慈悲做事，願果才圓滿，若只為業績與利益，功德會打折扣；引果（即世因果）：突然生起的念頭（例如怒氣、怨念），先放下嗔念、用慈悲心回應，才不會延伸新的因果。';
function stratGuide_(th) {
  if (th.k === 'practice') return th.guide + PRACTICE_CAUSE_RULE_;
  if (th.k !== 'herb') return th.guide;
  const p = herbNext_();
  return th.guide + '\n【這次的植物】' + p + '。標題、封面、內文、PDF 都只講' + p + '；系列名用「認識' + p + '的三件事」這類說法，7 張的 action 三張 step 寫「第一件事／第二件事／第三件事」，分別講三個不同面向（例如樣子與產地、傳統用法、小知識）。';
}
// 文案開頭只寫分類兩個字（使用者 2026-10-16）：選哪個主題就寫哪個；選「軍師」照 AI 判斷的五大主題填
const STRAT_CAT2 = { practice: '修行', concept: '觀念', health: '健康', herb: '草本', biz: '經營', net: '行銷' };
function stratCat2_(k, cat) {
  if (STRAT_CAT2[k]) return STRAT_CAT2[k];
  const c = String(cat || '');
  for (const x in STRAT_CAT2) if (c.indexOf(STRAT_CAT2[x]) >= 0) return STRAT_CAT2[x];
  return c.replace(/主題$/, '').slice(0, 2) || '軍師';
}
const STRAT_AGAIN = '🔁 再寫一篇', STRAT_SWITCH = '🪶 換主題';
// 首次留言模板（使用者 2026-10-26 指定）：影片「引果」的首次留言，三種版本；直接給文字，不叫 AI、不發到任何平台
const FIRST_CMT_BTN = '💬 首次留言';
const FIRST_CMT_VERSIONS = [
  { name: '引導式提問', text: '看完這支影片，想問大家一個問題：平常生氣的時候，你最先察覺到的是身體的感覺，還是心裡冒出的那個念頭？說說看你的經驗吧。' },
  { name: '分享式', text: '引果讓我想到，今天心裡冒出的每一個念頭，都是一顆種子。我還在練習的是：先停一下、看見它，再決定要不要跟著走。' },
  { name: '邀請互動式', text: '很喜歡影片裡「因果不只在過去」這句話。想邀請大家分享：最近一次你用慈悲心回應別人，是怎麼做到的？很想聽聽你的故事。' },
];
function firstCmtText_() {
  const list = FIRST_CMT_VERSIONS.map((v, i) => (i + 1) + '｜' + v.name + '\n' + v.text).join('\n\n');
  return { text: '💬 首次留言（三種版本）\n\n' + list + '\n\n挑一句複製到影片的留言區就好，想換語氣再按一次。', buttons: [[FIRST_CMT_BTN, STRAT_SWITCH]].concat(MENU) };
}
// AI 55 秒短劇腳本（2026-10-22 使用者：要拿去生成 AI 短劇）：軍師寫文案時同步附一份；也可以按「🎭 短劇腳本」單獨寫
const REEL_BTN = '🎭 短劇腳本';
const STRAT_FOLDER = '小乖軍師圖卡';
const STRAT_NO_TAG = /康園道|分享|大健康/;   // 使用者指定：標籤不要出現這些字
let LAST_CARD_ = null;   // 剛寫好的文案；LINE／Telegram／對話頁各自把它畫成圖卡送出

// 對話組合（使用者 2026-10-26 指定）：選主題後先問要寫哪一種對話；「不指定」就照主題自己安排
const STRAT_PAIRS = { practice: ['彥彬與佛祖的對話'] };
const STRAT_PAIRS_DEFAULT = ['彥彬與若熙', '彥彬與小孩的對話'];
const STRAT_PAIR_NONE = '不指定';
function pairsOf_(k) { return [STRAT_PAIR_NONE].concat(STRAT_PAIRS[k] || STRAT_PAIRS_DEFAULT); }
function pairMenu_(k) {
  const th = STRAT_THEMES.filter(t => t.k === k)[0];
  if (!th) return stratMenu_();
  const word = th.btn.replace(/^[^\p{L}\p{N}]+/u, '');
  const b = pairsOf_(k).map(p => '👥 ' + word + '・' + p);
  return { text: '👥 ' + th.name.replace(/主題$/, '') + '：要寫哪一種對話？\n\n選「' + STRAT_PAIR_NONE + '」就照主題自己安排。', buttons: [b.slice(0, 2)].concat(b.length > 2 ? [b.slice(2)] : [], [[STRAT_SWITCH]]) };
}
// 「👥 修行・彥彬與佛祖的對話」→ { k, pair }；不是就回 null
function stratPairPick_(text) {
  const m = String(text || '').replace(/\s+/g, ' ').trim().match(/^👥 (\S+?)・(.+)$/);
  if (!m) return null;
  const th = STRAT_THEMES.filter(x => x.btn.replace(/^[^\p{L}\p{N}]+/u, '') === m[1])[0];
  if (!th || pairsOf_(th.k).indexOf(m[2]) < 0) return null;
  return { k: th.k, pair: m[2] === STRAT_PAIR_NONE ? '' : m[2] };
}
// 對話組合的另一方（佛祖、若熙、小孩）與口吻；主角一定是彥彬
function pairWho_(pair) { return pair.indexOf('佛祖') >= 0 ? '佛祖' : pair.indexOf('若熙') >= 0 ? '若熙' : '小孩'; }
const PAIR_TONE_ = { 佛祖: '佛祖溫和、慈悲、話少，一句點到為止；只講觀念與覺察，不講神通、不講開悟、不宣稱任何療效。', 若熙: '若熙的口吻自然、生活化，不編造她的職業、年紀或經歷。', 小孩: '小孩的口吻天真直接，不寫具體年齡、姓名或學校，不寫孩子的隱私或身體狀況。' };
// 寫給 AI 的文案對話規則
function stratPairRule_(pair) {
  const who = pairWho_(pair);
  return '【對話組合】本篇寫「' + pair + '」：主角是彥彬（用「我」或彥彬的口吻），另一方是' + who + '。用兩人的對話或對話片段來寫，一問一答的感覺，每一段讓對話往前推一步。' + PAIR_TONE_[who] + '對話內容仍要守【不可以寫】的規則。';
}
const CHAN_ADV_TXT = '頻道建議';   // 軍師卡片最後一排：照 chanAdvice_ 給頻道改善方向（按鈕文字要跟 chanReply_ 比對的字一樣，不加表情符號）
function stratMenu_() {
  const b = STRAT_THEMES.map(t => t.btn);
  const auto = prop_('AUTO_POST') === 'on' ? '開著' : '關著';
  return { text: '🪶 智囊軍師\n\n選一個主題，我幫你寫一篇文案（附 55 秒短劇腳本），再做成 3 張圖卡：\n（要把別人的文章改成 YouTube 標題和說明，按「' + YT_BTN + '」）\n（想收名單就按「📕 7張＋PDF」；只要短劇腳本就按「' + REEL_BTN + '」）\n\n🕗 自動發文：' + auto + (prop_('AUTO_POST') === 'on' ? '（' + autoSlot_().label + '）' : ''), buttons: [b.slice(0, 2), b.slice(2, 4), b.slice(4, 6), b.slice(6).concat([FIRST_CMT_BTN]), [KIT_BTN, REEL_BTN], [AUTO_BTN, YT_BTN], [RW_BTN], [CHAN_ADV_TXT]] };
}
// 短劇腳本選主題：按鈕是「🎭 觀念短劇」這類（跟文案的主題按鈕分開，不會誤觸）
function reelMenu_() {
  const b = STRAT_THEMES.map(t => '🎭 ' + (STRAT_CAT2[t.k] || '軍師') + '短劇');
  return { text: '🎭 55 秒短劇腳本\n\n選一個主題，我寫一支 55 秒的 AI 短劇腳本：角色外型、每一段的畫面和台詞都寫好，可以直接貼到 AI 影片工具生成。\n\n想自訂主角，按「' + HERO_BTN + '」一步步設定（名字、性別、年齡、外型），或直接打「設定主角 小美，女生，25 歲，短髮、穿白襯衫」。\n要再加一位（一男一女）按「' + HERO2_BTN + '」。', buttons: [b.slice(0, 2), b.slice(2, 4), b.slice(4, 6), b.slice(6), [HERO_BTN, HERO2_BTN, STRAT_SWITCH]] };
}

/* ============ 貼文改寫 YT：貼一篇文章，照選的主題模板改寫成 YouTube 的標題和說明 ============ */
// 流程：按「🎬 貼文改寫YT」→ 貼文章 → 選模板（就是智囊軍師的主題）→ 回標題與說明；可以再換模板重寫
const YT_BTN = '🎬 貼文改寫YT', YT_CANCEL = '取消';
const YT_WAIT_MS = 10 * 60 * 1000;
function ytBare_(s) { return String(s || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ''); }
// 使用者按的是按鈕（選單，或卡片上的「分享案例 代號」「刪除見證 代號」「見證案例（5）」「10/20 15:00 開會」這類），不是在回答上一個問題。
// 等內容的步驟（改說明、貼上行程、記筆記…）都先用這個判斷，免得把按鈕上的字存成內容（2026-12-22 修正）
const TAP_RE_ = /^(分享案例\w+|(刪除|確定刪除)(見證|案例|這則)?\d{9,}\w*|刪除見證|不刪了?|改說明\w*|查詢案例|新增見證|存好了|見證案例|案例分類|改分類\S{1,12}|試算這張|存成見證|看圖說明|刪好了|復原|刪掉剛剛這筆|\S{1,12}（\d+）|\S{1,12}第\d+頁)$/;
function tapWord_(flat, extra) {
  const f = String(flat || '').replace(/^[^\p{L}\p{N}]+/u, '');
  return TAP_RE_.test(f) || [].concat.apply([], MENU.concat(MENU_GROUPS, QUICK, extra || []))
    .some(b => b.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, '') === f);
}
function ytMenuWord_(flat) {
  if (TAP_RE_.test(flat)) return true;
  const words = [].concat.apply([], MENU.concat(MENU_GROUPS, QUICK, [[YT_BTN, YT_CANCEL]], [STRAT_THEMES.map(x => x.btn)]));
  return words.some(b => ytBare_(b) === flat);
}
function ytPickButtons_() {
  const b = STRAT_THEMES.map(t => t.btn);
  return [b.slice(0, 2), b.slice(2, 4), b.slice(4, 6), b.slice(6), [YT_CANCEL]];
}
function ytTheme_(flat) {
  const hit = STRAT_THEMES.filter(x => ytBare_(x.btn) === flat)[0];
  if (hit) return hit;
  const k = flat.length <= 10 ? stratKey_(flat) : null;   // 很長的一段（貼上的文章）不當成主題名
  return STRAT_THEMES.filter(x => x.k === k)[0] || null;
}
function ytEnd_(text) { setProp_('YT_STATE', ''); return { text: text, buttons: MENU }; }
function ytPick_(article) {
  const body = String(article || '').trim().slice(0, 6000);
  setProp_('YT_STATE', 'pick');
  setProp_('YT_ARTICLE', body);
  setProp_('YT_UNTIL', String(Date.now() + YT_WAIT_MS));
  return { text: '好，文章收到了（' + body.length + ' 字）。\n要用哪個主題的模板改寫？選一個按鈕，我回你 YouTube 的標題和說明。', buttons: ytPickButtons_() };
}
// 「🎬 貼文改寫YT」的下一步：等文章 → 等模板；按了別的功能就不再等
// 貼文案改寫（2026-11-02）：貼上一段文案 → 選智囊軍師主題 → 照該主題的寫作規則改寫成貼文＋3 張圖卡
const RW_BTN = '✍️ 貼文案改寫', RW_CANCEL = '取消', RW_WAIT_MS = 10 * 60 * 1000;
const RW_RULE_ = '【原文至上】這次是改寫使用者貼上的文案：主題模板只決定語氣與切入角度；內容只能來自原文，保留原文的觀點、用字與專有名詞，不加原文沒有的情節、人物、數字、療效或設定。分類照原文內容判斷。';
function rwPickButtons_() {
  const b = STRAT_THEMES.map(t => t.btn);
  return [b.slice(0, 2), b.slice(2, 4), b.slice(4, 6), b.slice(6), [RW_CANCEL]];
}
function rwEnd_(text) { setProp_('RW_STATE', ''); return { text: text, buttons: MENU }; }
function rwAsk_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  if (/^(貼文案改寫|改寫文案|文案改寫|改寫文章)$/.test(flat)) {
    setProp_('RW_STATE', 'article');
    setProp_('RW_ARTICLE', '');
    setProp_('RW_UNTIL', String(Date.now() + RW_WAIT_MS));
    return { text: '✍️ 貼文案改寫\n\n把要改寫的文案整段貼給我。\n接著選一個智囊軍師主題，我照那個主題的寫法改寫成貼文與 3 張圖卡。\n\n（打「取消」就不改）', buttons: [[RW_CANCEL]] };
  }
  const st = Number(prop_('RW_UNTIL')) > Date.now() ? prop_('RW_STATE') : '';
  if (!st) return null;
  if (/^(取消|不用|算了)$/.test(flat)) return rwEnd_('好，不改寫。');
  const th = flat.length <= 12 ? ytTheme_(flat) : null;   // 短字才當成主題按鈕
  if (th) {
    if (prop_('RW_ARTICLE')) return rwWrite_(th);
    return { text: '先把要改寫的文案貼給我，再選主題。', buttons: [[RW_CANCEL]] };
  }
  if (flat.length <= 12 || ytMenuWord_(flat)) { setProp_('RW_STATE', ''); return null; }   // 其他短字（像是點了別的選單）：結束改寫，交給別的功能
  return rwPick_(raw || t);
}
function rwPick_(article) {
  const body = String(article || '').trim().slice(0, 6000);
  if (body.length < 20) return { text: '文案太短了，再貼一段完整的給我。', buttons: [[RW_CANCEL]] };
  setProp_('RW_STATE', 'pick');
  setProp_('RW_ARTICLE', body);
  setProp_('RW_UNTIL', String(Date.now() + RW_WAIT_MS));
  return { text: '好，文案收到了（' + body.length + ' 字）。\n要用哪個主題的寫法改寫？選一個按鈕。', buttons: rwPickButtons_() };
}
function rwWrite_(th) {
  if (!prop_('OPENAI_API_KEY')) return rwEnd_('還沒設定 OpenAI 金鑰，沒辦法改寫。');
  if (busy_('RW_BUSY', 3 * 60 * 1000)) return '✍️ 上一篇還在改寫，寫好就傳給你，不用再按喔。';
  try {
    const card = stratCard_(th.k, th, '', prop_('RW_ARTICLE') || '');
    if (!card) return { text: '這次沒改寫出來，再按一次主題試試看。', buttons: rwPickButtons_() };
    LAST_CARD_ = card;   // 圖卡照一般智囊軍師的流程畫出來
    setProp_('RW_UNTIL', String(Date.now() + RW_WAIT_MS));
    // 同一篇原文再照「貼文改寫YT」的規則產出 YouTube 標題與說明（失敗不影響前面的貼文與圖卡）
    let yt = null;
    try { yt = ytRewrite_(th, prop_('RW_ARTICLE') || ''); } catch (err) { console.error('貼文案改寫的 YouTube 版本失敗：' + err.message); }
    const ytPart = yt
      ? '\n\n【🎬 YouTube 標題】\n' + yt.title + '\n\n【YouTube 說明】\n' + yt.desc
      : '\n\n（YouTube 標題與說明這次沒改寫出來，再按一次主題試試看。）';
    return { text: '✍️ 貼文案改寫（' + th.name + '）\n\n' + stratReply_(card) + ytPart, buttons: [[RW_BTN, STRAT_SWITCH]].concat(MENU) };
  } finally { busyEnd_('RW_BUSY'); }
}

/* ============ 回覆留言（2026-11-14）：貼上別人的留言 → 照與神對話的角度寫回覆 ============ */
// 角度沿用神對話的規則：佛祖（二十五歲女相，溫和、話少）、台詞不提術語、不做療效與成效保證、不寫免責聲明
const RP_BTN = '📨 回覆留言', RP_AGAIN = '🔄 換一版', RP_CANCEL = '取消', RP_SHOT = '📷 上傳截圖', RP_WAIT_MS = 10 * 60 * 1000;
const RP_RULE_ = '你是「佛祖」的口吻：二十五歲女相，溫和、慈悲、話少，一句點到為止。請用這個角度回覆一則留言：只說一個覺察（例如「念頭會互相感染」「心與心會互相感應」），不解釋、不安撫、不重複對方的話。\n' +
  '規則：\n' +
  '1. 只用繁體中文（台灣用語），回覆 1 到 2 句，總長不超過 30 字；像佛祖說話，字少、語速慢、點到為止，不鋪陳、不解釋。\n' +
  '2. 不爭辯、不說教、不罵人、不嘲諷留言者；對方質疑或抱怨時，直接回應他說的內容。\n' +
  '2-1. 全文都不要用「我理解你的感受」「我能感受到…」「我懂你的…」「我能理解…」「感同身受」這類說法，不管放在開頭或中間；直接回應留言的內容。\n' +
  '3. 不提「鏡像神經元」等專業術語；不講神通、不講開悟；不做療效、收入或成效保證；不提任何產品的功效。\n' +
  '4. 不寫免責聲明、不寫「本回覆僅供參考」；不叫對方私訊、不索取個資。\n' +
  '5. 只輸出回覆內容本身，不加引號、標題或說明。';
function rpEnd_(text) { setProp_('RP_STATE', ''); return { text: text, buttons: MENU }; }
function rpAsk_(t, raw) {
  // 去掉按鈕上的表情符號再比對（例如「📨 回覆留言」→「回覆留言」）
  const flat = String(t || '').replace(/\s+/g, '').replace(/^[^一-鿿A-Za-z0-9]+/, '');
  if (/^(回覆留言|回留言|寫回覆)$/.test(flat)) {
    setProp_('RP_STATE', 'await');
    setProp_('RP_LAST', '');
    setProp_('RP_UNTIL', String(Date.now() + RP_WAIT_MS));
    return { text: '📨 回覆留言\n\n把對方的留言整段貼給我，我照與神對話的角度，寫一段溫和的回覆。\n\n📷 留言是截圖也可以：按下面的「📷 上傳截圖」，再直接傳截圖給我（在 LINE 按 ＋ 選相片），我會讀出截圖裡的留言再回覆。\n\n（打「取消」就結束；寫好一則後，下一則留言直接貼上來就好）', buttons: [[RP_SHOT, RP_CANCEL]] };
  }
  if (/^上傳截圖$/.test(flat)) {   // 按「📷 上傳截圖」：進入回覆流程，等下一張截圖
    setProp_('RP_STATE', 'await');
    setProp_('RP_LAST', '');
    setProp_('RP_UNTIL', String(Date.now() + RP_WAIT_MS));
    return { text: '📷 上傳截圖\n\n請直接傳留言的截圖給我（在 LINE 按 ＋ 選相片）。我會讀出截圖裡的留言，照與神對話的角度寫一段溫和的回覆。\n\n（打「取消」就結束）', buttons: [[RP_CANCEL]] };
  }
  const st = Number(prop_('RP_UNTIL')) > Date.now() ? prop_('RP_STATE') : '';
  if (!st) return null;
  if (/^(取消|不用|算了)$/.test(flat)) return rpEnd_('好，不回覆了。');
  if (/^換一版$/.test(flat)) {
    const last = prop_('RP_LAST');
    return last ? rpWrite_(last) : { text: '先貼一則留言給我，再換版。', buttons: [[RP_CANCEL]] };
  }
  if (ytMenuWord_(flat)) { setProp_('RP_STATE', ''); return null; }   // 點了別的選單：結束回覆，交給別的功能
  const body = String(raw || t || '').trim().slice(0, 1000);
  if (body.length < 2) return { text: '留言太短了，整段貼給我。', buttons: [[RP_CANCEL]] };
  return rpWrite_(body);
}
function rpWrite_(comment) {
  if (!prop_('OPENAI_API_KEY')) return rpEnd_('還沒設定 OpenAI 金鑰，沒辦法寫回覆。');
  if (busy_('RP_BUSY', 2 * 60 * 1000)) return '上一則回覆還在寫，寫好就傳給你，不用再貼喔。';
  try {
    const out = callOpenAI_(RP_RULE_, [{ role: 'user', content: '對方的留言：\n' + comment }], false, null, { maxTokens: 400, temperature: 0.8 });
    // 模型還是寫了套話開頭（例如「我能感受到你的無奈與不公。」），就直接拿掉，只留後面的內容
    const clean = String(out || '').replace(/^["「『]+|["」』]+$/g, '').trim();
    // 把含套話的句子整句拿掉（不管在開頭或中間）；整段都是套話就保留原文，不留空
    const kept = clean.split(/(?<=[。！？])/).filter(s => !/我理解|我懂你|我能感受|我能理解|感同身受/.test(s)).join('').trim();
    const reply = kept || clean;
    if (!reply) return { text: '這次沒寫出來，再貼一次留言試試看。', buttons: [[RP_AGAIN, RP_CANCEL]] };
    setProp_('RP_LAST', comment);
    setProp_('RP_UNTIL', String(Date.now() + RP_WAIT_MS));
    return { text: '📨 回覆留言\n\n【對方的留言】\n' + comment + '\n\n【回覆】\n' + reply + '\n\n（不滿意就按「🔄 換一版」；要看下一則截圖就按「📷 上傳截圖」；下一則留言直接貼給我）', buttons: [[RP_AGAIN, RP_SHOT], [RP_CANCEL]] };
  } catch (err) {
    return { text: '寫回覆時出錯了：' + err.message, buttons: [[RP_CANCEL]] };
  } finally { busyEnd_('RP_BUSY'); }
}

// 截圖回覆（2026-11-14）：「📨 回覆留言」等待中，上傳截圖 → 先讀出截圖裡的留言 → 照同一套規則寫回覆
function rpActive_() { return !!prop_('RP_STATE') && Number(prop_('RP_UNTIL')) > Date.now(); }
function rpRead_(image) {
  const sys = '你是讀截圖的助手。請找出這張截圖裡「別人留言」的文字，只輸出留言內容本身；有多則留言就用換行分開，不要寫時間、按鈕、用戶名稱或說明。如果完全看不到留言，只輸出「無」。';
  // 看圖一定要用看圖的模型（同明細表辨識，預設 gpt-6-luna）；一般對話的 MODEL 可能不收圖，會回 400
  const out = callOpenAI_(sys, [{ role: 'user', content: [{ type: 'text', text: '請讀出截圖中的留言' }, { type: 'image_url', image_url: { url: image, detail: 'high' } }] }], false, prop_('QUOTE_MODEL') || AI_MODEL_, { maxTokens: 800, temperature: 0 });
  return String(out || '').trim().slice(0, 1000);
}
function rpPhoto_(image) {
  if (!rpActive_()) return null;
  if (!prop_('OPENAI_API_KEY')) return rpEnd_('還沒設定 OpenAI 金鑰，沒辦法讀截圖。').text;
  // 網頁送來的是「純 base64」（沒有 data: 開頭），LINE 送來的是完整 data URL；統一補成 data URL，OpenAI 才收得進去（同 askPhoto_）
  const s = String(image || '');
  const raw = s.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (raw.length < 100) return '截圖沒有收到，再傳一次看看。';
  const mm = s.match(/^data:([^;,]+)/);
  const mime = mm ? mm[1] : (raw.indexOf('iVBOR') === 0 ? 'image/png' : 'image/jpeg');
  let comment = '';
  try { comment = rpRead_('data:' + mime + ';base64,' + raw); } catch (err) { return '讀截圖時出錯了：' + err.message; }
  if (!comment || comment === '無') { ASK_BTNS_ = [RP_CANCEL]; return '這張截圖裡看不到留言，換一張清楚一點的截圖，或直接把留言打給我。'; }
  const r = rpWrite_(comment);
  if (typeof r === 'string') return r;   // 上一則還在寫
  ASK_BTNS_ = [].concat.apply([], r.buttons || []);
  return r.text;
}

// 🔎 Threads 關鍵字搜尋（2026-11-15）：搜別人的公開貼文，列出結果（不做讚數篩選，有回傳讚數就一併顯示）。
// 需要 Meta 審核通過 threads_keyword_search。審核前這個功能是關的；通過後傳「Threads 搜尋開」才會啟用（TH_SEARCH 記在指令碼屬性）。
// 只列出結果，不草擬、不發文。
const TH_SEARCH_BTN = '🔎 Threads 搜尋';
const TH_SEARCH_MAX = 10, TH_SEARCH_WAIT_MS = 5 * 60 * 1000;
function thSearchAsk_(t) {
  const raw = String(t || '').replace(/\s+/g, ' ').trim();
  const flat = raw.replace(/\s+/g, '').replace(/^[^一-鿿A-Za-z0-9]+/, '');
  if (/^threads搜尋開$/i.test(flat)) { setProp_('TH_SEARCH', 'on'); return { text: '🔎 Threads 搜尋已開啟。點「🔎 Threads 搜尋」，再直接打關鍵字，例如「減脂」。', buttons: [[TH_SEARCH_BTN]] }; }
  if (/^threads搜尋關$/i.test(flat)) { setProp_('TH_SEARCH', ''); setProp_('TH_SEARCH_WAIT', ''); return { text: '🔎 Threads 搜尋已關閉。', buttons: [[TH_SEARCH_BTN]] }; }
  const bare = raw.replace(/^[^一-鿿A-Za-z0-9]+/, '');
  const m = bare.match(/^(?:threads|th)\s*(?:搜尋|海巡)\s*(.*)$/i);
  if (m) {
    if (m[1].trim()) { setProp_('TH_SEARCH_WAIT', ''); return thSearch_(m[1].trim()); }   // 一次打完：「Threads 搜尋 減脂」
    setProp_('TH_SEARCH_WAIT', String(Date.now() + TH_SEARCH_WAIT_MS));   // 只按按鈕：等下一句當關鍵字
    return { text: '🔎 Threads 搜尋\n\n直接打關鍵字就能搜尋，例如「減脂」。\n（5 分鐘內有效，打「取消」就結束）', buttons: [[TH_SEARCH_BTN]] };
  }
  if (Number(prop_('TH_SEARCH_WAIT')) > Date.now()) {
    if (/^(取消|不用|算了)$/.test(flat)) { setProp_('TH_SEARCH_WAIT', ''); return { text: '好，不搜尋了。', buttons: [[TH_SEARCH_BTN]] }; }
    setProp_('TH_SEARCH_WAIT', '');
    if (ytMenuWord_(flat)) return null;   // 點了別的選單：結束搜尋，交給別的功能
    return thSearch_(bare);
  }
  return null;
}
function thSearch_(kw) {
  if (!SOC.th.ok()) return { text: '🧵 還沒設定 Threads。先傳「設定 Threads金鑰 權杖」。', buttons: [[TH_SEARCH_BTN]] };
  if (prop_('TH_SEARCH') !== 'on') return { text: '🔎 Threads 關鍵字搜尋還沒啟用。\n等 Meta 審核通過「threads_keyword_search」後，傳「Threads 搜尋開」就能用。', buttons: [[TH_SEARCH_BTN]] };
  const q = kw.slice(0, 50);
  try {
    let data = [], noLikes = false;
    const base = { q: q, search_type: 'TOP' };
    try { data = thCall_('get', 'keyword_search', Object.assign({ fields: 'id,text,username,timestamp,permalink,like_count' }, base)).data || []; }
    catch (err) {
      if (!/nonexisting|unsupported|field/i.test(err.message)) throw err;   // 不是欄位問題（例如權限）：照實說
      data = thCall_('get', 'keyword_search', Object.assign({ fields: 'id,text,username,timestamp,permalink' }, base)).data || [];
      noLikes = true;   // 平台沒有回傳讚數：沒辦法篩選，列前幾則並說明
    }
    const clip = (x, n) => x.length > n ? x.slice(0, n) + '…' : x;
    const sep = '──────────────';
    const items = data.slice(0, TH_SEARCH_MAX);
    const lines = ['🔎 Threads 搜尋「' + q + '」', '共 ' + items.length + ' 則' + (data.length > items.length ? '（前 ' + items.length + ' 則）' : ''), sep];
    if (noLikes) lines.push('（Threads 這次沒有回傳讚數，下面依搜尋順序列出。）', sep);
    if (!items.length) lines.push('沒有找到公開貼文。');
    items.forEach((x, i) => {
      const who = '@' + (x.username || '有人');
      const likes = noLikes ? '' : '👍 ' + Number(x.like_count || 0).toLocaleString('en-US') + '　';
      const body = clip(String(x.text || '').replace(/\s+/g, ' ').trim(), 80);
      lines.push(String(i + 1) + '｜' + likes + who, '   ' + (body || '（無文字）'));
      if (x.permalink) lines.push('   ' + x.permalink);
      lines.push(sep);
    });
    lines.push('只列出結果，不會自動回覆或發文。');
    return { text: lines.join('\n'), buttons: [[TH_SEARCH_BTN]] };
  } catch (err) {
    return { text: '🔎 搜尋出錯了：' + noTok_(err.message), buttons: [[TH_SEARCH_BTN]] };
  }
}

function ytAsk_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  const st = Number(prop_('YT_UNTIL')) > Date.now() ? prop_('YT_STATE') : '';
  if (st && flat !== YT_CANCEL && !(st === 'pick' && ytTheme_(flat)) && ytMenuWord_(flat)) {
    setProp_('YT_STATE', '');
  } else if (st) {
    if (/^(取消|不用|算了)$/.test(flat)) return ytEnd_('好，不改寫。');
    if (st === 'article') return ytPick_(raw || t);
    const th = ytTheme_(flat);
    if (th) return ytWrite_(th);
    return ytPick_(raw || t);   // 選模板時又貼了一段，就換成這篇
  }
  if (/^(貼文改寫(YT|yt)?|YT改寫|改寫YT)$/.test(flat)) {
    setProp_('YT_STATE', 'article');
    setProp_('YT_UNTIL', String(Date.now() + YT_WAIT_MS));
    return { text: '🎬 貼文改寫 YT\n\n把要改寫的文章貼給我（整段複製貼上就好）。\n接著請你選一個模板，我回你 YouTube 的標題和說明。\n\n（打「取消」就不改）', buttons: [[YT_CANCEL]] };
  }
  return null;
}
function ytWrite_(th) {
  if (!prop_('OPENAI_API_KEY')) return ytEnd_('還沒設定 OpenAI 金鑰，沒辦法改寫。');
  if (busy_('YT_BUSY', 3 * 60 * 1000)) return '✍️ 上一篇還在改寫，寫好就傳給你，不用再按喔。';
  try {
    const yt = ytRewrite_(th, prop_('YT_ARTICLE') || '');
    if (!yt) return { text: '這次沒改寫出來，再按一次模板試試看。', buttons: ytPickButtons_() };
    setProp_('YT_UNTIL', String(Date.now() + YT_WAIT_MS));
    return { text: ['🎬 YouTube 標題與說明（' + th.name + '）', '', '【標題】', yt.title, '', '【說明】', yt.desc, '', '想換模板就按下面的主題，再改寫一次。'].join('\n'), buttons: ytPickButtons_() };
  } finally { busyEnd_('YT_BUSY'); }
}
// 照主題模板改寫：標題適合 YouTube 的長度與點擊感，說明含摘要與適度的關鍵字，語氣跟模板一致
function ytRewrite_(th, article) {
  const sys = [
    '你是「智囊軍師」，彥彬的 YouTube 文案高手。請把使用者貼上的文章，照下面的主題模板改寫成 YouTube 影片的「標題」和「說明」。',
    '【本次模板】' + th.guide + '（若模板要你判斷分類，照判斷的方向寫就好，不用輸出分類）',
    '【原文至上】模板只決定語氣與切入角度。標題和說明的內容只能來自原文，用原文的用字；不加原文沒有的情節、人物、場景、數字或設定。原文的專有名詞（例如「引果」）照原樣保留，不改字、不翻譯、不換成別的說法。',
    '【標題】繁體台灣用語，28 字內（手機上只會顯示前面一段，重點字放前面）；有點擊感但不誇大、不講假消息，不用「震驚」「必看」這類空話；可以用數字、反問或反骨句。',
    '【說明】分成 2 到 3 段，每段 1 到 2 句、只講一件事，全部約 150 到 260 字：第一段講這支影片講什麼，後面講觀眾會得到什麼；關鍵字取自原文的用字，不堆砌；不附時間軸，不叫人留言或私訊。',
    '【標籤】給 5 個合適的 YouTube 標籤：每個 2 到 6 個字，不加 # 符號，不含空白，依內容挑，不要用「康園道」「分享」「大健康」這些字。',
    '【不可以寫】具體金額、收入、業績或任何成效保證；療效、治療、改善疾病、前後對比；電話、地址等個人資料。',
    '只輸出 JSON：{"title":"標題","summary":["第一段","第二段"],"tags":["標籤1","標籤2","標籤3","標籤4","標籤5"]}',
  ].join('\n');
  try {
    const out = callOpenAI_(sys, [{ role: 'user', content: '請改寫這篇文章：\n\n' + String(article).slice(0, 6000) }]);
    const c = JSON.parse(String(out).slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    const title = String(c.title || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    // 說明排版：每段一行、段落之間空一行，標籤獨立一行（不跟文字黏在一起）
    const paras = (Array.isArray(c.summary) ? c.summary : String(c.summary || c.desc || '').split(/\n+/))
      .map(s => String(s).replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 3);
    const tags = (Array.isArray(c.tags) ? c.tags : String(c.tags || '').split(/[\s,，、]+/))
      .map(s => String(s).replace(/^#+/, '').replace(/\s+/g, '').trim())
      .filter(s => s && !STRAT_NO_TAG.test(s))
      .filter((s, i, a) => a.indexOf(s) === i).slice(0, 5).map(s => '#' + s);
    if (!title || !paras.length) return null;
    return { title: title, desc: paras.join('\n\n') + (tags.length ? '\n\n' + tags.join(' ') : '') };
  } catch (err) {
    console.error('貼文改寫YT失敗：' + err.message);
    return null;
  }
}

// 主題的說法對到主題代號（文案、短劇共用）；對不到回 null
function stratKey_(w) {
  if (/判定|軍師|隨便|你決定|你選/.test(w)) return 'auto';
  if (/修行/.test(w)) return 'practice';
  if (/火山|草本/.test(w)) return 'herb';
  if (/健康/.test(w)) return 'health';
  if (/觀念/.test(w)) return 'concept';
  if (/經營|新手/.test(w)) return 'biz';
  if (/網路|行銷|網銷/.test(w)) return 'net';
  return null;
}
// 認得「健康主題」「智囊軍師 健康」「軍師判定」「再寫一篇」這些說法；不是就回 null
function stratPick_(text) {
  // 主題按鈕（兩個字，前面有圖示）：照按鈕文字對應；單打「健康」「經營」這類字不會誤觸
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (/首次留言/.test(raw)) return 'firstcmt';
  const hit = STRAT_THEMES.filter(x => x.btn === raw)[0];
  if (hit) return hit.k;
  // 語音聽寫會帶標點，也常說「小乖寫文案」「幫我寫一篇火山草本的文案」：先去掉標點和稱呼
  const t = String(text || '').replace(/[\s，,。.！!？?、：:「」]+/g, '').replace(/^(嘿|欸|哈囉)?小乖/, '').replace(/^(幫我|請|請你|麻煩)/, '');
  // 短劇腳本：「🎭 短劇腳本」「短影片 觀念」「寫一個健康短劇」「🎭 觀念短劇」→ 'reel' 或 'reel:主題'
  const rt = t.replace(/^🎭/, '').replace(/^(?:來|寫|生|產生|生成|出)?(?:一支|一個|一部|一篇|個)?/, '').replace(/^(?:AI|ai)?(?:一分鐘)?/, '');
  const rm = rt.match(/^(?:短劇|短影片|短影音)(?:腳本)?(?:的)?(.*)$/) || rt.match(/^(.+?)(?:主題)?(?:的)?(?:AI|ai)?(?:一分鐘)?(?:短劇|短影片|短影音)(?:腳本)?$/);
  if (rm) {
    const w = rm[1].replace(/主題$/, '');
    if (!w) return 'reel';
    const rk = stratKey_(w);
    return rk ? 'reel:' + rk : 'reel';
  }
  if (/^(來|寫|生|產生|生成|出)?(一篇|一則|個)?(文案|貼文)(吧)?$/.test(t)) return 'menu';
  const fw = t.match(/^(?:來|寫|生|產生|生成|出)(?:一篇|一則|個)?(?:關於|有關)?(.*?)(?:主題)?(?:的)?(?:文案|貼文)(?:吧)?$/);
  if (fw) return stratKey_(fw[1]) || 'menu';   // 「寫一篇健康的文案」「寫火山草本文案」
  if (/^(智囊軍師|軍師|智囊|換主題|寫文案|軍師文案)$/.test(t)) return 'menu';
  if (/^(再寫一篇|再一篇|換一篇)$/.test(t)) return prop_('STRAT_LAST') || 'menu';
  let r = t.replace(/^(智囊軍師|軍師)(?=.)/, '');
  const pre = r !== t;
  r = r.replace(/文案$/, '');
  const map = { 修行: 'practice', 修行主題: 'practice', 軍師判定: 'auto', 智囊軍師判定: 'auto', 健康主題: 'health', 火山草本: 'herb', 觀念主題: 'concept', 經營主題: 'biz', 網路行銷: 'net', 草本主題: 'herb', 行銷主題: 'net' };
  if (map[r]) return map[r];
  if (pre) return { 判定: 'auto', 健康: 'health', 觀念: 'concept', 經營: 'biz' }[r] || null;
  return null;
}

// 四種寫作技巧（2026-10-18 使用者指定）：節奏、非共識、文風、場景化；安全底線一定要保留
const WRITE_STYLE_ = [
  '【寫作節奏】約一半句子 10 字以內，一半句子較長（最長 25 字）交錯排列，避免每句長度相仿；段落之間空一行。',
  '【非共識視角】不寫大家都知道的常識性建議；改從反直覺的角度切入，只用能說清楚來源的具體案例或生活情境，不編造數據、不引用不存在的研究。',
  '【文風】冷靜、觀察式的專欄口吻，像科技雜誌的專題記者寫生活：不激勵、不喊口號、不用感嘆號；可以有一點乾燥的諷刺，但只針對現象，不嘲諷人。',
  '【場景化】禁止抽象形容詞與空泛結論，例如「效率極高」「革命性」「非常便利」「神奇」「奇蹟」「完美」「超級」「頂級」；改用具體畫面或工作、生活情境，寫「看到什麼、做了什麼」，不寫「所以很好」。',
  '【九大寫作技巧】01 不用「起承轉合」的公式，直接講重點；02 善用逗號串起相關的想法，句號留給真正的停頓；03 把話說簡單，能用一句講清楚就不講兩句；04 能寫短就寫短，不為了篇幅拉長；05 字數取決於內容，該說的說完就停；06 善用破折號、頓號、冒號增加節奏，不濫用表情符號；07 段落簡短，每段只留一個重點；08 不推銷，不用「快來」「千萬不要錯過」這類催促語，讓內容自己說服人；09 價值為王，每一句都要給讀者一個觀察、資訊或可以今天就做的事，沒有就刪掉。',
  '【禁止廢話與雞湯】不寫勵志口號和道理式結尾，禁用的說法包括：「相信自己」「你值得」「只要願意就一定」「人生就是」「勇敢面對」「給自己一個機會」「加油」「每一步都是」「學會放下就是」「你已經很棒了」；也不寫沒有資訊量的開場與鋪墊，例如「其實」「說真的」「你有沒有想過」後面接空話；心得只寫一個具體觀察或做法，不寫人生大道理；每一句都要讓讀者多知道一件事或多想到一件具體的事，寫不出來就刪掉。',
  '【讓人有感覺】讀者會滑過大部分貼文，只有讓人停下來的才會看完。每篇都要做到：開場寫一個讀者自己也遇過的具體時刻（一個動作、一句話、一個場景），不寫抽象的處境；點出一種很具體的感覺（例如「明明很累還是打開手機」而不是「壓力很大」），讓讀者覺得「這說的就是我」；只講一個重點，不把好幾個觀念塞在同一篇；如果用問句結尾，要具體到讀者能用一句話回答（例如「上一次這樣，你在做什麼？」），不寫「你覺得呢？」「大家怎麼看？」這類無法回答的問題；寫不出讓人有感覺的內容，就不要發。',
  '【真實感寫法】要用到的元素：① 一個具體場景（有時段、地點、物品或價格，讓人能想像畫面）；② 一個過去的具體例子（用數字或物品說明，不寫「我常常這樣」）；③ 一個改變的做法，只寫一個；④ 一句觀察，不寫道理；⑤ 今天就能做的動作，用具體動詞開頭（幾個、怎麼寫依【本篇寫法】）；⑥ 收尾（問句、動作或畫面，依【本篇寫法】）。元素的順序以【本篇寫法】為準，不要照固定順序寫。不寫具體日期或星期幾（例如「週三」「10 月 18 日」），時段可以用「晚上」「凌晨」「午休」。段落長短不一，不要每段都是整齊的三句；不要用警句收尾。',
  '【禁用的固定句型】不要用這些說法開頭或收尾：「今天就可以試試」「今天就從一件小事開始」「你最近一次…是什麼時候」「真正的成長是」「水是重要的，但」「你是不是也曾經」「完美從來不存在」「值得在意的是」「我先是…接著…後來…」「這改變了我的…」「讓我不再感到…」；三個動作不要每次都是「先…」「想一想…」「隔天再…」的排法，也不要每次都是三點條列；有時用一段話交代、有時只給一個動作；結尾有時是問句，有時是一個畫面或一個動作，不要每篇都用問句收尾。',
  '【安全底線】以上技巧不得用來誇大療效、承諾收入、勸人停止治療或取代醫療；非共識只能用在可查證、可負責的內容上。',
].join('\n');
// 輪播留存設計（2026-10-20）：依「滑動率、停留時間」的內容結構設計，封面要留懸念、內頁要短、結尾要能互動；健康與草本主題另加安全鉤子規則
const RETENTION_RULES_ = [
  '【輪播留存設計】第 1 張只給一半答案，讓人非看下一張不可（例如「多數人沒注意到的一件事」「它為什麼很少出現在市場」），不直接寫結論。',
  '【輪播留存設計】第 2 張只講一個事實或一個做法，正文最多 3 行、每行最多 10 字，整張最多 36 字。',
  '【輪播留存設計】最後一張給一個今天就能做的動作，結尾可以是一個能用一句話回答的留言問題；不引導私訊、不索取。',
  '【健康與草本的安全鉤子】標題與鉤子不可暗示療效或用途，禁用詞包括「用途」「功效」「療效」「治」「改善」「排毒」「調理身體」「你可能想不到的好處」；改談植物本身的樣子、產地、傳統用法、料理方式，或它為什麼少見。',
].join('\n');
// 本篇寫法：每次隨機組合四個維度（元素順序、開場方式、動作寫法、結尾方式），避免每篇看起來都是同一個模板（2026-10-18）
const STRUCTURE_VARIANTS_ = [
  '場景 → 過去的例子 → 改變的做法 → 觀察 → 三個動作 → 問題',
  '觀察 → 場景 → 過去的例子 → 三個動作 → 改變的做法 → 問題',
  '場景 → 改變的做法 → 過去的例子當對照 → 觀察 → 三個動作 → 問題',
  '過去的例子 → 場景 → 觀察 → 改變的做法 → 三個動作 → 問題',
  '場景 → 觀察 → 過去的例子 → 三個動作 → 改變的做法 → 問題',
  '三個動作（先給做法） → 場景 → 過去的例子 → 觀察 → 問題',
  '一句反直覺的觀察 → 場景 → 改變的做法 → 過去的例子 → 問題',
  '場景（對話或自言自語） → 觀察 → 三個動作 → 過去的例子 → 畫面收尾',
];
const OPENING_STYLES_ = [
  '從一句對話或自言自語開始，讓人直接進入場景',
  '從一個具體的物件或數字開始（例如一個價格、一個時間、一張收據）',
  '從一個反直覺的結論開始，再用場景證明它',
  '從一個正在做的動作開始，不交代前因後果',
];
const ACTION_STYLES_ = [
  '三個動作，每個一行，條列',
  '兩個動作，用一段話串起來，不條列',
  '一個動作，寫得很具體（包含時間、數量或位置）',
  '三個動作，其中一個用反向的說法（例如「先不要…」）',
];
const ENDING_STYLES_ = [
  '一個能用一件事回答的問題',
  '一個動作，不用問句',
  '一個畫面，不下結論，不用問句',
  '一句觀察，語氣平淡，不用問句',
];
function pickStructure_() {
  const pick = a => a[Math.floor(Math.random() * a.length)];
  return '【本篇寫法】' + '元素順序：' + pick(STRUCTURE_VARIANTS_)
    + '；開場：' + pick(OPENING_STYLES_)
    + '；動作：' + pick(ACTION_STYLES_)
    + '；結尾：' + pick(ENDING_STYLES_)
    + '。照這些寫法寫，不要改成其他寫法；每個元素寫進內容裡，不要標出元素名稱。';
}
function strategist_(k, pair) {
  const th = STRAT_THEMES.filter(t => t.k === k)[0];
  if (!th) return stratMenu_();
  if (!prop_('OPENAI_API_KEY')) return '還沒設定 OpenAI 金鑰，沒辦法寫文案。';
  if (busy_('STRAT_BUSY', 3 * 60 * 1000)) return '✍️ 上一篇還在寫，寫好就傳給你，不用再按喔。';
  try { return stratWrite_(k, th, pair); } finally { busyEnd_('STRAT_BUSY'); }
}
function stratWrite_(k, th, pair) {
  setProp_('STRAT_LAST', k);
  const card = stratCard_(k, th, pair);
  if (!card) return { text: '文案這次沒寫出來，再按一次試試看。', buttons: [[STRAT_AGAIN, STRAT_SWITCH]] };
  LAST_CARD_ = card;
  // 同步附 55 秒短劇腳本（照這篇文案改編）；腳本沒寫出來也不影響文案和圖卡
  let reel = '';
  try { reel = reelText_(reelWrite_(k, th, card, pair)); } catch (err) { console.error('短劇腳本失敗：' + err.message); }
  return { text: stratReply_(card) + (reel ? '\n\n' + reel : ''), buttons: [[STRAT_AGAIN, STRAT_SWITCH, KIT_BTN], [REEL_BTN, HERO_BTN, HERO2_BTN]].concat(igReady_() ? [[IG_BTN]] : [], MENU) };
}
// 寫一篇文案（貼文＋3 張圖卡內容），不畫圖、不附短劇；軍師的寫作規則都在這裡，短劇也用同一份
function stratCard_(k, th, pair, src) {
  let hist = [];
  try { hist = JSON.parse(prop_('STRAT_HIST') || '[]'); } catch (e) { hist = []; }
  const sys = [
    '你是「智囊軍師」，彥彬的社群文案高手，用《康園道》風格寫一篇可以直接貼到 Facebook、Instagram、LINE 的文案。',
    '【康園道寫作風格】斷句長短交錯（約一半 10 字以內，其餘最長 25 字），一行一個意思；段落要清楚：每段 2 到 3 句、一段只講一件事，段落之間空一行；重點要先講：第一段就點出結論或反骨觀念，後面才解釋原因和做法；不說廢話、不繞圈；像朋友分享，不說教、不推銷；繁體台灣用語。',
    WRITE_STYLE_,
    pickStructure_(),
    RETENTION_RULES_,
    '【本次主題】' + stratGuide_(th),
    pair ? stratPairRule_(pair) : '',
    STRAT_HOOK,
    '【要寫兩個版本，內容不能一樣】',
    '①文字貼文（post）：直接貼在 FB／IG／LINE 的完整文案，包含下面這些元素，順序以【本篇寫法】為準：標題（post_title，15 字內，也要反骨）；一個具體場景（不寫抽象的處境）；一個改變的做法（只寫做法與觀念，不指向任何產品、草本或療法）；今天就能做的動作（幾個、怎麼寫依【本篇寫法】）；一句觀察；收尾（依【本篇寫法】）；全文 160 到 240 字，段落間空一行，長短句交錯；不要叫人留言或私訊（使用者 2026-10-16：圖卡文案不用引導留言）。',
    '②圖卡（cards）：要 3 張，放在圖片上的精簡版，不是貼文的節錄；固定順序：第 1 張封面（點出現象）→ 第 2 張翻轉觀念 → 第 3 張給一個做法，標題和內容都不能重複。',
    '每張圖卡只分三層：主標（title）只講一個重點；正文用短句；必要的條件或提醒才放補充。',
    '第 1 張封面：title 主標每行最多四字、最多三行（用 \\n 分行），跟貼文標題不同；主標要是反骨句；hook 一句鉤子 16 字內，接著反骨點製造懸念（例如「問題不在你，在順序」），讓人想往下滑；封面不寫 body、gold。',
    '第 2、3 張：title 主標每行最多四字、最多三行，只講一個重點；body 正文 2 到 3 行、每行一句短句 10 字內（整張最多 36 字）；gold 反骨金句一句 20 字內：先順著大家以為的常識說，再用「真正的⋯⋯，從不⋯⋯」反轉，不加解釋。',
    '兩個版本共用 5 個主題標籤（標籤不可以出現「康園道」「分享」「大健康」這些字）。',
    '【不可以寫】具體金額、收入、業績或任何成效保證；療效、治療、改善疾病、前後對比；電話、地址等個人資料；不要叫人留言、私訊或索取東西。',
    hist.length ? '【避免重複】最近寫過的標題：' + hist.join('、') + '，這次換一個不同的切角。' : '',
    src ? RW_RULE_ : '',
    '只輸出 JSON：{"cat":"這篇的分類（觀念、健康、火山草本、經營、網路行銷其中之一）","post_title":"貼文標題","post":"貼文內文，句子之間換行，段落之間空一行","cards":[{"title":"封面主標","hook":"一句鉤子"},{"title":"主標","body":"正文，每行一句短句","gold":"反骨金句"},{...第三張}],"tags":["#詞","#詞","#詞","#詞","#詞"]}',
  ].filter(Boolean).join('\n');
  let c = null;
  try {
    const ask = src
      ? '請把下面這段文案改寫成「' + th.name + '」的文案（貼文＋圖卡），照上面的規則寫，內容只能取自原文：\n\n' + String(src).slice(0, 6000)
      : '請寫一篇「' + th.name + '」的文案。今天是 ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd') + '。';
    const out = callOpenAI_(sys, [{ role: 'user', content: ask }]);
    c = JSON.parse(String(out).slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  } catch (err) {
    console.error('智囊軍師失敗：' + err.message);
    return null;
  }
  // 3 張圖卡（舊格式只有一張也接受）
  const cards = (Array.isArray(c.cards) && c.cards.length ? c.cards : [c]).slice(0, 3).map((x, i) => ({
    title: String(x.title || th.name).trim(),
    body: String(x.body || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim(),
    gold: String(x.gold || '').replace(/^【?反骨金句】?[：:]?/, '').trim(),
    hook: i === 0 ? String(x.hook || '').replace(/\r/g, '').trim() : '',
  })).filter(x => x.body || x.gold || x.hook);
  if (!cards.length) cards.push({ title: th.name, body: '', gold: '' });
  const card = {
    theme: th.name, cat: String(c.cat || '').replace(/主題$/, ''), cards: cards, pair: pair || '',
    title: cards[0].title, body: cards[0].body, gold: cards[0].gold,
    ptitle: String(c.post_title || c.title || th.name).trim(),
    post: noAsk_(String(c.post || '').replace(/\r/g, '')).replace(/\n{3,}/g, '\n\n').trim(),
    tags: (Array.isArray(c.tags) ? c.tags : String(c.tags || '').split(/\s+/)).map(s => String(s).trim()).filter(Boolean)
      .filter(s => !STRAT_NO_TAG.test(s))
      .map(s => s.charAt(0) === '#' ? s : '#' + s).slice(0, 5),
  };
  // 火山草本（含軍師判定成火山草本）：結尾一定要附「以上是個人感受」
  card.note = k === 'herb' || /火山草本/.test(card.cat) ? '以上是個人感受' : '';
  // 圖卡上方寫「生活筆記「主題」」（軍師判定就寫它選的分類）
  card.topic = k === 'auto' ? (card.cat || '生活') : th.name.replace(/主題$/, '');
  card.label = k === 'auto' ? '智囊軍師判定' + (card.cat ? '・' + card.cat : '') : th.name;
  card.cat2 = stratCat2_(k, card.cat);
  hist.unshift(card.title);
  setProp_('STRAT_HIST', JSON.stringify(hist.slice(0, 10)));
  return card;
}

// 只寫短劇腳本：短劇前面先放一篇發文內容（同一套軍師規則），短劇照這篇改編（不畫圖卡）
function reelOnly_(k) {
  const th = STRAT_THEMES.filter(t => t.k === k)[0];
  if (!th) return reelMenu_();
  if (!prop_('OPENAI_API_KEY')) return '還沒設定 OpenAI 金鑰，沒辦法寫腳本。';
  if (busy_('STRAT_BUSY', 3 * 60 * 1000)) return '✍️ 上一篇還在寫，寫好就傳給你，不用再按喔。';
  try {
    const card = stratCard_(k, th);
    if (!card) return { text: '文案和短劇這次沒寫出來，再按一次試試看。', buttons: [[REEL_BTN, STRAT_SWITCH]] };
    let reel = '';
    try { reel = reelText_(reelWrite_(k, th, card)); } catch (err) { console.error('短劇腳本失敗：' + err.message); }
    return { text: stratReply_(card) + '\n\n' + (reel || '短劇腳本這次沒寫出來，再按一次試試看。'), buttons: [['🎭 ' + (STRAT_CAT2[k] || '軍師') + '短劇', REEL_BTN], [HERO_BTN, HERO2_BTN, STRAT_SWITCH]].concat(MENU) };
  } catch (err) {
    console.error('短劇腳本失敗：' + err.message);
    return { text: '短劇腳本這次沒寫出來，再按一次試試看。', buttons: [[REEL_BTN, STRAT_SWITCH]] };
  } finally { busyEnd_('STRAT_BUSY'); }
}
// 短劇主角（使用者自訂，存在指令碼屬性；沒設定就由軍師照主題自己安排）
// 最多兩位主角，且一男一女：第一位存 REEL_HERO，第二位存 REEL_HERO2
const REEL_HERO_KEY = 'REEL_HERO';
const REEL_HERO2_KEY = 'REEL_HERO2';
function reelHero_() { return prop_(REEL_HERO_KEY); }
function reelHero2_() { return prop_(REEL_HERO2_KEY); }
// 描述裡的性別：找到一段只寫「男生／女生」之類的就回「男」或「女」，找不到回空字串
function heroGender_(t) {
  const segs = String(t || '').split(/[，,、\s]+/);
  for (const s of segs) {
    if (/^女(生|性|孩子|孩|人|的)?$/.test(s)) return '女';
    if (/^男(生|性|孩子|孩|人|的)?$/.test(s)) return '男';
  }
  return '';
}
// 存主角前檢查：有第二位（或要存第二位）時，兩位都要寫明性別，而且不能同性別；回 null 表示可以存
function heroPairCheck_(slot, v) {
  if (slot === 2 && !reelHero_()) return '請先設定第一位主角（打「設定主角 名字、性別、年齡、外型」），再設定第二位。';
  const other = slot === 2 ? reelHero_() : reelHero2_();
  if (!other) return null;
  const g = heroGender_(v), og = heroGender_(other);
  const otherNo = slot === 2 ? '第一位' : '第二位';
  if (!g || !og) return '兩位主角要一男一女，請在描述裡寫明男生或女生，再設定一次。';
  if (g === og) return '兩位主角不能都是' + g + '生（' + otherNo + '已經是' + og + '生），請重新設定：這一位改成' + (g === '男' ? '女生' : '男生') + '，或打「設定主角 預設」清掉兩位重來。';
  return null;
}
// 佛祖外型（使用者 2026-10-26：角色不對，要能自訂）：存在指令碼屬性；沒設定就不指定具體造型
const BUDDHA_KEY = 'BUDDHA_LOOK';
// 修行版彥彬的服裝（使用者 2026-11-05 指定：套用最新 EP11 模板）；蓋過主角設定裡的服裝，「設定修行服裝 …」可改
const PRACTICE_OUTFIT_KEY = 'PRACTICE_OUTFIT';
const PRACTICE_OUTFIT_DEFAULT = '白色高級長袍，淡金色織錦披肩，腰間淡金絲帶，圓框銀色細框眼鏡，左手腕戴紅棕木雕佛珠手串';
function practiceOutfit_() { return prop_(PRACTICE_OUTFIT_KEY) || PRACTICE_OUTFIT_DEFAULT; }
// 預設是使用者截圖的「大準提佛（女相）」（2026-10-26 指定）；男相之後由使用者另外設定
const BUDDHA_DEFAULT = '佛祖，二十五歲年輕女相，膚色白皙細緻，臉型圓潤，小巧嘴唇，神情慈悲溫和、寧靜莊嚴，慈眼半垂，佛耳福相厚實，耳朵完全裸露，無耳環、無耳墜、無任何耳飾，額頭淡金色閉合天目標記，頭戴淡金色寶冠，寶冠覆白色薄紗，黑髮垂落於肩前，身穿白色素面長袍，腰間淡金絲帶與流蘇垂落，外搭淡金暗紋披帛，右手執楊枝，左手捧白色淨瓶於腹前，雙足隱於長袍下，盤坐於白色蓮花座上（花瓣邊緣淡粉，層層展開），身後有固定的圓形柔和金色佛光。';
function buddhaLook_() { return prop_(BUDDHA_KEY) || BUDDHA_DEFAULT; }
function buddhaRule_() { return '佛祖的外型照這段寫（必須照寫）：' + buddhaLook_() + '。'; }
// 查看：兩位都列出來
function heroView_() {
  const lines = ['第一位：' + (reelHero_() || '（還沒設定，由軍師照主題自己安排）')];
  if (reelHero2_()) lines.push('第二位：' + reelHero2_());
  lines.push('佛祖：' + (prop_(BUDDHA_KEY) || '大準提佛（女相，預設）'));
  lines.push('修行版彥彬的服裝：' + practiceOutfit_());
  return '目前的短劇主角：\n' + lines.join('\n') + '\n\n要改請打「設定主角 名字、性別、年齡、外型」，例如：\n設定主角 小美，女生，25 歲，短髮、穿白襯衫，個性開朗\n\n要加第二位（需一男一女）請打「設定第二主角 …」，例如：\n設定第二主角 阿凱，男生，28 歲，短髮、穿黑外套\n\n要改佛祖的外型請打「設定佛祖 …」，例如：\n設定佛祖 女相，白色素面長袍，淡金披帛，髮髻高束\n\n要恢復預設請打「設定主角 預設」（兩位都清除）。';
}
// 「設定主角 小美，女生，25 歲，短髮、白襯衫」→ 存第一位；「設定第二主角 …」存第二位；「設定主角 預設」兩位都清掉，「設定第二主角 預設」只清第二位；「查看主角」看目前的（單打「設定主角」或按「👤 設定主角」走一步步問的流程）
function reelHeroSetting_(t) {
  const s = String(t || '').trim();
  const om = s.match(/^(?:設定|修改|更改|改)修行(?:服裝|衣服|穿著)[\s：:]*(.*)$/);
  if (om) {
    const ov = om[1].trim().slice(0, 100);
    if (!ov || /^(預設|恢復預設|改回預設|清除|取消)$/.test(ov)) {
      PropertiesService.getScriptProperties().deleteProperty(PRACTICE_OUTFIT_KEY);
      return '好，修行版彥彬的服裝改回預設：' + practiceOutfit_();
    }
    setProp_(PRACTICE_OUTFIT_KEY, ov);
    return '好，修行版彥彬的服裝設定好了：' + ov + '\n\n之後寫修行的短劇，彥彬都穿這個。';
  }
  const bm = s.match(/^(?:設定|修改|更改|改)佛祖(?:外型)?[\s：:]*(.*)$/);
  if (bm) {
    const bv = bm[1].trim().slice(0, 300);
    if (!bv || /^(預設|恢復預設|改回預設|清除|取消)$/.test(bv)) {
      PropertiesService.getScriptProperties().deleteProperty(BUDDHA_KEY);
      return '好，佛祖的外型改回預設（大準提佛女相）。';
    }
    setProp_(BUDDHA_KEY, bv);
    return '好，佛祖的外型設定好了：\n' + bv + '\n\n之後寫「彥彬與佛祖的對話」的短劇，佛祖都照這樣畫。';
  }
  const m = s.match(/^(?:設定|修改|更改|改)(第二|第2)?主角[\s：:]*(.*)$/);
  if (!m && !/^(?:查看|看|目前)主角$/.test(s)) return null;
  const slot = m && m[1] ? 2 : 1;
  const v = m ? m[2].trim().slice(0, 300) : '';
  if (!v) return heroView_();
  if (/^(預設|恢復預設|改回預設|清除|取消)$/.test(v)) {
    if (slot === 2) { PropertiesService.getScriptProperties().deleteProperty(REEL_HERO2_KEY); return '好，第二位主角清掉了。\n\n' + heroView_(); }
    PropertiesService.getScriptProperties().deleteProperty(REEL_HERO_KEY);
    PropertiesService.getScriptProperties().deleteProperty(REEL_HERO2_KEY);
    return '好，短劇主角兩位都改回預設（由軍師照主題自己安排）。';
  }
  const err = heroPairCheck_(slot, v);
  if (err) return err;
  setProp_(slot === 2 ? REEL_HERO2_KEY : REEL_HERO_KEY, v);
  return heroSavedText_(slot, v);
}
function heroSavedText_(slot, v) {
  const head = slot === 2 ? '好，第二位主角設定好了：\n' : '好，短劇主角設定好了：\n';
  const tail = reelHero2_() ? '\n\n現在兩位主角一男一女，之後寫的短劇腳本，兩位都照這樣寫，不會換性別或年齡。' : '\n\n之後寫的短劇腳本，主角都照這樣寫，不會換性別或年齡。';
  return head + v + tail;
}
// 按鈕流程：「👤 設定主角」一步步問名字、性別、年齡、外型（每一步都有按鈕，也可以直接打字）；做到哪一步存在 HERO_STEP
const HERO_ORDER = ['name', 'gender', 'age', 'look'];
const HERO_STEPS = {
  name: { q: '請打主角的名字，例如：小美。\n（不想取名就按「略過」，由軍師取名）', btn: [['略過', '取消']] },
  gender: { q: '主角是男生還是女生？', btn: [['👩 女生', '👨 男生'], ['🙂 不指定', '取消']] },
  age: { q: '主角大約幾歲？', btn: [['18～24 歲', '25～34 歲'], ['35～44 歲', '45 歲以上'], ['略過', '取消']] },
  look: { q: '描述一下外型和個性，例如：短髮、穿白襯衫、戴眼鏡、個性開朗。\n（可以一句話，或按「略過」）', btn: [['略過', '取消']] },
};
function heroAsk_(step) {
  setProp_('HERO_STEP', step);
  setProp_('HERO_UNTIL', String(Date.now() + 10 * 60 * 1000));
  const no = Number(prop_('HERO_SLOT')) === 2 ? '第二位' : '';
  return { text: '👤 設定' + no + '短劇主角（' + (HERO_ORDER.indexOf(step) + 1) + '／4）\n' + HERO_STEPS[step].q, buttons: HERO_STEPS[step].btn };
}
function heroClear_() {
  ['HERO_STEP', 'HERO_DRAFT', 'HERO_UNTIL', 'HERO_SLOT'].forEach(k => setProp_(k, ''));
}
// 回 null 表示不是這個流程的話，照常往下處理
function heroWizard_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  const start = flat.match(/^(👤)?(設定|修改|更改|改)(第二)?主角$/);
  if (start) {
    const slot = start[3] ? 2 : 1;
    if (slot === 2 && !reelHero_()) return { text: '請先設定第一位主角（按「' + HERO_BTN + '」），再設定第二位。', buttons: [[HERO_BTN]].concat(MENU) };
    setProp_('HERO_SLOT', String(slot));
    setProp_('HERO_DRAFT', '{}');
    return heroAsk_('name');
  }
  const step = prop_('HERO_STEP');
  if (!step) return null;
  const menuWord = tapWord_(flat);
  if (Number(prop_('HERO_UNTIL')) < Date.now() || menuWord) { heroClear_(); return null; }
  if (flat === '取消') { heroClear_(); return { text: '好，不設定主角了。', buttons: [[REEL_BTN, HERO_BTN, HERO2_BTN]].concat(MENU) }; }
  const v = String(raw || t).trim().replace(/^[^\p{L}\p{N}]+/u, '').trim();   // 按鈕的圖示去掉：「👩 女生」→「女生」
  let draft = {};
  try { draft = JSON.parse(prop_('HERO_DRAFT') || '{}') || {}; } catch (e) { draft = {}; }
  if (v && v !== '略過' && v !== '不指定') draft[step] = v.slice(0, step === 'look' ? 200 : 20);
  const i = HERO_ORDER.indexOf(step);
  if (i < HERO_ORDER.length - 1) {
    setProp_('HERO_DRAFT', JSON.stringify(draft));
    return heroAsk_(HERO_ORDER[i + 1]);
  }
  const slot = Number(prop_('HERO_SLOT')) === 2 ? 2 : 1;
  heroClear_();
  const txt = HERO_ORDER.map(k => draft[k]).filter(Boolean).join('，');
  const back = [[REEL_BTN, HERO_BTN, HERO2_BTN]].concat(MENU);
  if (!txt) return { text: '都沒有填，主角還是照原來的設定：\n' + heroView_(), buttons: back };
  const err = heroPairCheck_(slot, txt);
  if (err) return { text: err, buttons: back };
  setProp_(slot === 2 ? REEL_HERO2_KEY : REEL_HERO_KEY, txt.slice(0, 300));
  return { text: heroSavedText_(slot, txt.slice(0, 300)), buttons: back };
}
// 寫一支 55 秒 AI 短劇腳本；base 是剛寫好的文案（有就照它改編，沒有就照主題自己發想）
// 段落秒數：取 sec（例如 "0-4"）的結束秒減開始秒；算不出來就當 0
function reelSecs_(x) {
  const m = String(x && x.sec || '').match(/(\d+)\D+(\d+)/);
  return m ? Math.max(0, Number(m[2]) - Number(m[1])) : 0;
}
// 台詞字數：去掉「角色名：」前綴，只算說的話的中文字、英數字
function reelLineChars_(x) {
  const t = String(x && x.line || '').replace(/^[^：:]{1,12}[：:]/, '');
  return Array.from(t.replace(/\s+/g, '')).length;
}
function reelWrite_(k, th, base, pair) {
  // 有對話組合：角色只有彥彬（主角設定）和組合的另一方，不加第二主角
  const heroes = pair ? [reelHero_()].filter(Boolean) : [reelHero_(), reelHero2_()].filter(Boolean);
  const sys = [
    '你是短影音編劇，幫彥彬寫一支「AI 生成的 55 秒短劇」腳本，之後會把每一段的畫面描述貼到 AI 影片工具生成，再剪成 55 秒直式短片（9:16）。',
    base ? '【改編來源】照這篇文案的觀念改編成劇情，不要照念文案；文案裡人物的性別和年紀照原文寫，不可以對調：\n標題：' + base.ptitle + '\n' + base.post
      : '【本次主題】' + stratGuide_(th),
    heroes.length === 2 ? '【兩位主角（使用者指定，一男一女，必須照寫）】\n主角一：' + heroes[0] + '\n主角二：' + heroes[1] + '\n兩位主角的名字、性別、年齡、外型都照這段寫，不可以換成別的性別或年齡；兩位都要出現在劇情裡，characters 也要列出這兩位，每段畫面都用同一段外型描述，AI 生成時才會像同一個人；其他角色再自己設計。' : null,
    heroes.length === 1 ? '【主角（使用者指定，必須照寫）】' + heroes[0] + '\n主角的名字、性別、年齡、外型都照這段寫，不可以換成別的性別或年齡；其他角色再自己設計。' : null,
    pair ? '【對話組合（必須照寫）】本支短劇是「' + pair + '」：兩位角色就是「彥彬」和「' + pairWho_(pair) + '」，劇情和台詞都是這兩人的對話（一問一答），characters 只列這兩位，每一段的台詞都由其中一位說，不要加其他有台詞的角色（旁白可以有）。' + (heroes.length ? '彥彬的名字、性別、年齡、髮型照上面的主角設定；' : '彥彬的外型自己設計一段固定描述；') + (pairWho_(pair) === '佛祖' ? '但彥彬的服裝一律是「' + practiceOutfit_() + '」（修行版），蓋過主角設定裡的服裝，每一段都穿這個；' : '') + (pairWho_(pair) === '佛祖' ? buddhaRule_() : '') + PAIR_TONE_[pairWho_(pair)] : null,
    '【劇情結構（反過來設計）】總長約 55 秒，分 8 到 12 段，每一段至少 4 秒，秒數加起來約 55。先設計前三秒：第 0 到 3 秒的畫面和台詞要立刻抓住注意力，用衝突、懸念或反差（例如一個反常的動作、一句讓人想追問的話、一個正在發生的誤會），第一個畫面就要看得出問題；前三秒定好後，再依序排後面的劇情：第 3 秒之後接上這個懸念，中間是一個日常生活場景裡的小誤會或小反轉，把前三秒的懸念一步步解開；最後 10 秒給一個觀念上的翻轉，用一句台詞或一個畫面收尾，不說教。',
    '【角色】最多 2 到 3 個角色，每個角色寫一段固定的外型描述（年紀、性別、髮型、衣服顏色），每一段都用同一段描述，AI 生成時才會像同一個人；不用真實名人。',
    '【畫面描述】每段寫給 AI 影片工具看：場景、角色動作、表情、鏡頭（特寫／中景／全景、推近、跟拍）、光線；一段只寫一個動作，具體、看得到，不寫心理活動。',
    '【台詞】每一個畫面都一定要有台詞，要有人在說話，不可以空白（使用者 2026-10-22 規定）；台詞寫成「角色名：說的話」，口語、短句；每段台詞的字數（中文字）不可以超過該段秒數的 3 倍，例如 4 秒最多 12 字、6 秒最多 18 字；台詞不可以出現佛學或修行的術語（例如禪定、業力、因果、引果、願果、慈悲心、覺察），改用日常的說法；沒有人對話的畫面就用角色的自言自語或旁白，寫成「小雅（自言自語）：…」「旁白：…」。',
    '【畫面】每一段的畫面描述都要寫「無字幕、無文字、無對白字幕、無水印」；不需要字幕欄位。固定場景與光線：先在 style 寫一次，之後每段的 visual 都要完整重複同一段場景與光線描述，全片相同。',
    '【循環收尾】最後一段的畫面要回到開頭第一段的同一個畫面（同樣的位置、姿勢與場景），讓影片可以循環播放。',
    '【不可以寫】療效、治療、改善疾病、前後對比；具體金額、收入、業績或成效保證；不指向任何產品；電話、地址等個人資料；不要叫人留言、私訊。',
    '【全部繁體】所有欄位（標題、劇情、畫面風格、角色、畫面描述、台詞、貼文、配樂、片尾字幕）都必須是繁體中文（台灣用語），不可以出現任何簡體字，例如「这、们、说、时、会」要寫成「這、們、說、時、會」。只輸出 JSON，hook 要先寫（前三秒的鉤子設計完才寫後面的 scenes）：{"hook":"前三秒的衝突、懸念或反差（一句）","title":"短劇標題（12 字內）","post_title":"貼文標題（15 字內，不含 hashtag，要反骨，像一句讓人停下來看的話）","post":"貼文說明：2 到 3 段，段落之間空一行，像朋友分享，一段只講一件事；說明裡不得出現任何主角名稱（例如彥彬、若熙、小雅等角色名字），改用「我們」「兩位朋友」或「你」；不叫人留言或私訊，不寫療效、收入保證；最後一行是 3 到 5 個 hashtag（不可以有「康園道」「分享」「大健康」）","logline":"一句話劇情（30 字內）","style":"整體畫面風格（例如：寫實、暖色調、日系生活感）","characters":[{"name":"角色名","look":"固定外型描述"}],"scenes":[{"sec":"0-4","shot":"鏡頭","visual":"畫面描述（含無字幕、無文字、無水印）","line":"角色名：台詞（每段都要有，字數不超過秒數的 3 倍）"}],"music":"配樂建議","end":"片尾字幕一句"}',
  ].filter(Boolean).join('\n');
  // 每一段都要有台詞：缺的話告訴 AI 是哪幾段，請它重寫（最多寫 3 次）
  const msgs = [{ role: 'user', content: '請寫一支「' + th.name + '」的 55 秒 AI 短劇腳本' + (pair ? '，對話是「' + pair + '」' : '') + '。' }];
  let r = null;
  for (let i = 0; i < 3; i++) {
    const out = callOpenAI_(sys, msgs, true, null, { maxTokens: 2000, temperature: 0.8 });
    try { r = JSON.parse(String(out).slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch (e) { r = null; continue; }
    if (!r || !Array.isArray(r.scenes) || !r.scenes.length) continue;
    const miss = r.scenes.map((x, j) => String(x && x.line || '').trim() ? 0 : j + 1).filter(Boolean);
    const short = r.scenes.map((x, j) => reelSecs_(x) < 4 ? j + 1 : 0).filter(Boolean);
    const long = r.scenes.map((x, j) => reelLineChars_(x) > 3 * reelSecs_(x) ? j + 1 : 0).filter(Boolean);
    if (!miss.length && !short.length && !long.length) return reelTrad_(r);
    const fix = [];
    if (miss.length) fix.push('第 ' + miss.join('、') + ' 段沒有台詞，每一段都要有台詞（角色名：說的話；沒人對話就用自言自語或旁白）');
    if (short.length) fix.push('第 ' + short.join('、') + ' 段不到 4 秒，每段至少 4 秒');
    if (long.length) fix.push('第 ' + long.join('、') + ' 段台詞字數超過秒數的 3 倍，請縮短台詞');
    msgs.push({ role: 'assistant', content: out },
      { role: 'user', content: fix.join('；') + '。其他照原本的寫，整份 JSON 重新輸出。' });
  }
  if (!r || !Array.isArray(r.scenes) || !r.scenes.length) throw new Error('腳本沒有分段');
  // 重寫 3 次還是有段落沒台詞：用那段的畫面當旁白補上，保證每段都有台詞
  r.scenes.forEach(x => { if (x && !String(x.line || '').trim()) x.line = '旁白：' + (String(x.visual || '').trim() || '……'); });
  return reelTrad_(r);
}
// 簡體轉繁體（保險用）：AI 偶爾還是會漏出簡體字，這裡把常見的簡體字換成繁體，遞迴處理整份腳本
const REEL_S2T = {'这':'這','说':'說','们':'們','个':'個','来':'來','时':'時','会':'會','对':'對','没':'沒','还':'還','让':'讓','给':'給','过':'過','为':'為','与':'與','从':'從','经':'經','发':'發','现':'現','见':'見','样':'樣','问':'問','间':'間','进':'進','动':'動','办':'辦','长':'長','门':'門','气':'氣','边':'邊','应':'應','无':'無','爱':'愛','声':'聲','车':'車','书':'書','东':'東','务':'務','学':'學','开':'開','关':'關','听':'聽','画':'畫','乐':'樂','灿':'燦','烂':'爛','钱':'錢','买':'買','卖':'賣','读':'讀','写':'寫','历':'歷','运':'運','远':'遠','连':'連','图':'圖','头':'頭','脸':'臉','视':'視','观':'觀','变':'變','讲':'講','话':'話','语':'語','请':'請','谁':'誰','贵':'貴','实':'實','带':'帶','当':'當','点':'點','满':'滿','种':'種','维':'維','烦':'煩','显':'顯','体':'體','习':'習','决':'決','处':'處','数':'數','团':'團','围':'圍','电':'電','紧':'緊','锁':'鎖','钟':'鐘','阳':'陽','阴':'陰','险':'險','颜':'顏','饭':'飯','龙':'龍','备':'備','产':'產','启':'啟','将':'將','层':'層','态':'態','线':'線','设':'設','计':'計','报':'報','确':'確','认':'認','资':'資','质':'質','专':'專','业':'業','举':'舉','厂':'廠','张':'張','陈':'陳','刘':'劉','师':'師','亲':'親','妈':'媽','爷':'爺','孙':'孫','岁':'歲','饿':'餓','泪':'淚','惊':'驚','叹':'嘆','坏':'壞','怀':'懷','忆':'憶','愿':'願','梦':'夢','愤':'憤','恼':'惱','静':'靜','转':'轉','轻':'輕','换':'換','响':'響','园':'園','圆':'圓','场':'場','墙':'牆','楼':'樓','桥':'橋','树':'樹','灯':'燈','闪':'閃','闭':'閉','闹':'鬧','顿':'頓','顺':'順','须':'須','预':'預','领':'領','题':'題','额':'額','风':'風','飞':'飛','马':'馬','鱼':'魚','鸟':'鳥','单':'單','双':'雙','号':'號','员':'員','导':'導','寻':'尋','尽':'盡','岛':'島','帅':'帥','库':'庫','废':'廢','弹':'彈','归':'歸','录':'錄','忧':'憂','怜':'憐','总':'總','戏':'戲','战':'戰','户':'戶','扑':'撲','执':'執','扩':'擴','扫':'掃','扬':'揚','扰':'擾','抚':'撫','抢':'搶','护':'護','拥':'擁','择':'擇','挂':'掛','挤':'擠','挥':'揮','损':'損','断':'斷','旧':'舊','晓':'曉','暂':'暫','杂':'雜','权':'權','条':'條','极':'極','构':'構','标':'標','栏':'欄','检':'檢','毕':'畢','汤':'湯','沟':'溝','泽':'澤','洁':'潔','浅':'淺','测':'測','浓':'濃','涌':'湧','润':'潤','渐':'漸','温':'溫','湿':'濕','灵':'靈','烧':'燒','热':'熱','牵':'牽','犹':'猶','独':'獨','狭':'狹','猫':'貓','环':'環','畅':'暢','疗':'療','皱':'皺','盖':'蓋','盘':'盤','着':'著','礼':'禮','离':'離','积':'積','称':'稱','稳':'穩','窝':'窩','竞':'競','笔':'筆','笼':'籠','签':'簽','简':'簡','类':'類','红':'紅','级':'級','纪':'紀','纯':'純','纸':'紙','细':'細','终':'終','绍':'紹','结':'結','绕':'繞','绝':'絕','统':'統','继':'繼','续':'續','绿':'綠','缓':'緩','编':'編','缘':'緣','缝':'縫','网':'網','联':'聯','聪':'聰','肤':'膚','胜':'勝','脑':'腦','脚':'腳','腾':'騰','节':'節','荣':'榮','药':'藥','营':'營','蓝':'藍','虑':'慮','虽':'雖','补':'補','衬':'襯','装':'裝','规':'規','觉':'覺','触':'觸','证':'證','评':'評','识':'識','诉':'訴','词':'詞','试':'試','诚':'誠','误':'誤','诺':'諾','课':'課','调':'調','谈':'談','谎':'謊','谢':'謝','贝':'貝','负':'負','责':'責','败':'敗','货':'貨','购':'購','费':'費','贴':'貼','赏':'賞','赖':'賴','赢':'贏','赶':'趕','跃':'躍','踪':'蹤','软':'軟','较':'較','辆':'輛','辈':'輩','辉':'輝','输':'輸','达':'達','迟':'遲','选':'選','递':'遞','遗':'遺','邮':'郵','邻':'鄰','释':'釋','针':'針','铁':'鐵','铃':'鈴','银':'銀','链':'鏈','错':'錯','镜':'鏡','闻':'聞','队':'隊','际':'際','陆':'陸','随':'隨','隐':'隱','难':'難','雾':'霧','项':'項','顾':'顧','飘':'飄','饮':'飲','饰':'飾','饱':'飽','馆':'館','驾':'駕','骂':'罵','骗':'騙','齐':'齊','齿':'齒','吗':'嗎','哑':'啞','喷':'噴','严':'嚴','丽':'麗','义':'義','亏':'虧','仅':'僅','仪':'儀','优':'優','伟':'偉','传':'傳','伤':'傷','债':'債','偿':'償','儿':'兒','兴':'興','养':'養','内':'內','净':'淨','凉':'涼','减':'減','击':'擊','创':'創','别':'別','剧':'劇','劝':'勸','励':'勵','势':'勢','华':'華','协':'協','卫':'衛','却':'卻','县':'縣','参':'參','叶':'葉','吓':'嚇','坚':'堅','块':'塊','坠':'墜','垫':'墊','壮':'壯','妇':'婦','娱':'娛','婴':'嬰','宝':'寶','宠':'寵','审':'審','宽':'寬','宾':'賓','属':'屬','岂':'豈','帮':'幫','帘':'簾','庆':'慶','广':'廣','强':'強','彻':'徹','恋':'戀','恶':'惡','悬':'懸','惯':'慣','拟':'擬','拦':'攔','拨':'撥','挡':'擋','携':'攜','摆':'擺','摇':'搖','摊':'攤','撑':'撐','敌':'敵','晕':'暈','术':'術','机':'機','杀':'殺','欢':'歡','残':'殘','泼':'潑','济':'濟','涂':'塗','涨':'漲','滚':'滾','滩':'灘','炉':'爐','炼':'煉','烟':'煙'};
function reelTrad_(v) {
  if (typeof v === 'string') return v.replace(/[一-鿿]/g, ch => REEL_S2T[ch] || ch);
  if (Array.isArray(v)) return v.map(reelTrad_);
  if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(k => { o[k] = reelTrad_(v[k]); }); return o; }
  return v;
}
// 腳本排成好複製的文字
function reelText_(r) {
  const n = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫';
  const s = v => String(v || '').trim();
  // 最上面先放貼文的標題與說明（標題不含 hashtag；說明的最後一行是 hashtag）
  const hash = /#[^\s#]+/g;
  const pt = s(r.post_title).replace(hash, '').replace(/\s+/g, ' ').trim();
  const pb = s(r.post).replace(hash, '').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  const tags = (s(r.post).match(hash) || []).filter(t => !STRAT_NO_TAG.test(t)).slice(0, 5).join(' ');
  const out = [];
  if (pt) out.push('📌 標題', pt, '');
  if (pb) out.push('📝 說明', pb + (tags ? '\n\n' + tags : ''), '');
  if (pt || pb) out.push('━━━━━━━━', '');
  out.push('🎭 55 秒短劇腳本｜' + s(r.title));
  if (s(r.logline)) out.push('🎯 劇情：' + s(r.logline));
  if (s(r.style)) out.push('🎨 畫面風格：' + s(r.style) + '（直式 9:16）');
  const ch = (Array.isArray(r.characters) ? r.characters : []).filter(c => c && s(c.name));
  if (ch.length) {
    out.push('', '👥 角色（每段都貼同一段外型描述，AI 生成才會像同一個人）：');
    ch.forEach(c => out.push('・' + s(c.name) + '：' + s(c.look)));
  }
  out.push('', '━━━━━━━━');
  r.scenes.slice(0, 12).forEach((x, i) => {   // 腳本是 8 到 12 段，最後一段是循環收尾，不能切掉
    out.push('', (n[i] || (i + 1) + '.') + ' ' + s(x.sec).replace(/-/g, '–') + ' 秒' + (s(x.shot) ? '｜' + s(x.shot) : ''));
    if (s(x.visual)) out.push('畫面：' + s(x.visual));
    if (s(x.line)) out.push('台詞：' + s(x.line));
  });
  out.push('', '━━━━━━━━');
  if (s(r.music)) out.push('🎵 配樂：' + s(r.music));
  if (s(r.end)) out.push('🎬 片尾字幕：' + s(r.end));
  return out.join('\n');
}

// 使用者自訂：圖卡底部署名、文案最上面的標題（存在指令碼屬性，沒設定就用預設）
function cardBy_() { return prop_('CARD_BY') || CARD_BY; }
function stratHead_() { return prop_('STRAT_HEAD') || '🪶 智囊軍師'; }
function stratSetting_(t) {
  const m = String(t || '').trim().match(/^(?:設定|修改|更改|改)(圖卡署名|底部署名|署名|文案標題|軍師標題|標題)[\s：:]*(.*)$/);
  if (!m) return null;
  const by = /署名/.test(m[1]), key = by ? 'CARD_BY' : 'STRAT_HEAD', name = by ? '圖卡底部署名' : '文案標題';
  const v = m[2].trim().slice(0, 40), now = by ? cardBy_() : stratHead_() + '｜主題';
  if (!v) return '目前的' + name + '是：\n' + now + '\n\n要改請打「設定' + (by ? '署名' : '標題') + ' 新的字」，例如：\n設定' + (by ? '署名 彥彬｜生活筆記 @248zwwwu' : '標題 🪶 彥彬的文案');
  if (/^(預設|恢復預設|改回預設|原本|改回原本)$/.test(v)) {
    PropertiesService.getScriptProperties().deleteProperty(key);
    return '好，' + name + '改回預設：\n' + (by ? cardBy_() : stratHead_() + '｜主題');
  }
  setProp_(key, v);
  return '好，' + name + '改成：\n' + (by ? v : v + '｜主題') + '\n\n之後寫的文案都會用這個。' + (by ? '' : '（「｜主題」會自動換成那篇的主題）');
}

// 「⚙️ 設定」：列出目前的署名、標題，按「改署名／改標題」後下一句話就是新的內容
const SET_BTNS = [['✍️ 改署名', '🪶 改標題'], ['↩️ 署名預設', '↩️ 標題預設'], ['📝 改見證說明', '↩️ 見證說明預設'], ['💬 自動留言']];   // 最後一列同 LEAD_BTN
// 「➕ 新增見證」的說明文字，可以在「⚙️ 設定」改（存在指令碼屬性 CASE_GUIDE）
const CASE_GUIDE = '接下來 10 分鐘傳的圖片、影片，都會存成【見證案例】（可以一次選好幾張）。\n傳完按「✅ 存好了」。\n\n存好後按「💬 見證案例」就能看、轉傳分享。';
function caseGuide_() { return prop_('CASE_GUIDE') || CASE_GUIDE; }
// 「➕ 新增行程」「✍️ 新增筆記」：按了先問內容，5 分鐘內的下一句就照這個新增（回傳改寫後的句子交給 AI）
function addPending_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  const pend = prop_('ADD_PENDING');
  if (pend) {
    setProp_('ADD_PENDING', '');
    const menuWord = tapWord_(flat);
    if (Number(prop_('ADD_UNTIL')) > Date.now() && !menuWord) {
      if (/^(取消|不用|算了)$/.test(flat)) return { text: '好，不新增。', buttons: MENU };
      return { rewrite: (pend === 'event' ? '新增行程：' : '幫我記下筆記：') + (raw || t) };
    }
  }
  const m = flat.match(/^新增(筆記)$/);
  if (!m) return null;
  setProp_('ADD_PENDING', m[1] === '行程' ? 'event' : 'note');
  setProp_('ADD_UNTIL', String(Date.now() + 5 * 60 * 1000));
  return { buttons: [['取消']], text: m[1] === '行程'
    ? '➕ 要新增什麼行程？直接打或用語音說，例如：\n明天下午3點 跟王姐喝咖啡\n10月20日 早上9點 開會\n\n（打「取消」就不新增）'
    : '✍️ 要記什麼？直接打或用語音說，例如：\n車位在 B2-35\n\n（打「取消」就不新增）' };
}
/* ============ 貼上行程：貼一段文字（可以好幾行），AI 整理成日期、時間、事情，直接加進行程 ============ */
// 按「📋 貼上行程」後 5 分鐘內的下一段文字就是要整理的行程；按了別的功能或打「取消」就不加
function pasteEv_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  let pending = Number(prop_('PASTE_UNTIL')) > Date.now();
  // 一次貼好：整段行程文字最後一行是「新增行程」（或開頭是「貼上行程」）也直接整理，不必先按按鈕
  let pastedBody = '';
  const trail = /^([\s\S]*\S)\s*(?:📋|➕)?\s*(?:新增行程|加行程)$/u.exec(String(raw || t || '').trim());
  const head = /^(?:📋|➕)?\s*(?:貼上行程|新增行程|加行程)\s*\n([\s\S]+)$/u.exec(String(raw || t || '').trim());
  if (!pending && trail && /\d/.test(trail[1]) && trail[1].length >= 6) { pending = true; pastedBody = trail[1]; }
  else if (!pending && head && /\d/.test(head[1])) { pending = true; pastedBody = head[1]; }
  if (/^(📋|➕)?(貼上行程|新增行程|加行程|再加一筆)$/u.test(flat)) {
    setProp_('PASTE_UNTIL', String(Date.now() + 5 * 60 * 1000));
    return { text: '📋 好，直接打或貼上行程（可以一次貼好幾行，語音也可以）。\n例如：\n明天下午3點 跟王姐喝咖啡\n10/25 早上9點 開會\n\n小乖會自動加進行程。（打「取消」就不加）', buttons: [['取消']] };
  }
  if (!pending) return null;
  setProp_('PASTE_UNTIL', '');
  const menuWord = tapWord_(flat);
  if (menuWord || /^🗑/u.test(String(raw || '').trim())) return null;   // 按的是「🗑️ 10/20 15:00 開會」就交給刪除，不要又加一筆
  if (/^(取消|不用|算了)$/.test(flat)) return { text: '好，不加行程。', buttons: MENU };
  const text = pastedBody ? pastedBody.trim() : String(raw || t || '').trim();
  let evs = [];
  try { evs = pasteEvParse_(text); } catch (err) {
    console.error('貼上行程失敗：' + err.message);
    setProp_('PASTE_UNTIL', String(Date.now() + 5 * 60 * 1000));
    return { text: '這次沒整理出行程，再貼一次看看（每一筆要有日期或「明天」「後天」這類說法）。', buttons: [['取消']] };
  }
  if (!evs.length) return { text: '沒有找到可以加的行程，再貼一次看看（每一筆要有日期或「明天」「後天」這類說法）。', buttons: [['取消']] };
  const now = Date.now();
  const added = withLock_(() => {
    const d = readAll_();
    evs.forEach(x => {
      const ev = { id: uid_(), title: x.title, date: x.date, time: x.time, place: x.place, time0: now, u: now };
      d.events.push(ev); evRemind_(d, ev);
    });
    writeAll_(d);
    return evs;
  });
  logChat_('user', '貼上行程：' + added.length + ' 筆'); logChat_('assistant', '🗓️ 已加入 ' + added.length + ' 筆行程');
  const lines = added.slice().sort((a, b) => (a.date + (a.time || '00:00')).localeCompare(b.date + (b.time || '00:00')))
    .map(x => '・' + evMd_(x.date) + evWk_(x.date) + ' ' + (x.time || '整天') + '　' + x.title + (x.place ? '（' + x.place + '）' : ''));
  return { text: '✅ 加好了 ' + added.length + ' 筆行程\n\n' + lines.join('\n'), buttons: [[PASTE_EV_BTN]].concat(MENU) };
}
// 交給 AI 整理成 [{date, time, title, place}]；日期、時間格式不對的丟掉，最多 30 筆
function pasteEvParse_(text) {
  const today = evDay_(0);
  const sys = [
    '你是行程整理助理。使用者貼上一段行程文字（可能是訊息、清單或語音轉文字），請整理成行程清單。',
    '今天是 ' + today + '（' + evWk_(today) + '），時區 Asia/Taipei。「明天」「後天」「週三」「下週一」等都以今天為準換算成正確日期；沒有年份就用最近的未來日期。',
    '規則：',
    '・date 必須是 YYYY-MM-DD；time 是 24 小時制 HH:MM，沒有寫時間就空字串（會變成整天）；下午 3 點是 15:00，晚上 8 點是 20:00。',
    '・民國年要加 1911（115年 = 2026年）；「(週六)」之類的星期只當參考，日期以月日為準；「上午10點」是 10:00，「9點30分」是 09:30。',
    '・一段文字可能有多筆（例如公告、通知的條列），每一筆各自一個行程；地點寫在 place，不要混進 title。',
    '・title 是要做的事，保留原文的字，不要改寫或加字，最多 40 字；place 是地點，沒有就空字串。',
    '・完全不是行程的文字（例如問句、閒聊）就不要列出來；不要編造沒寫的行程。',
    '只輸出 JSON：{"events":[{"date":"2026-10-25","time":"09:00","title":"開會","place":""}]}',
  ].join('\n');
  const out = callOpenAI_(sys, [{ role: 'user', content: text.slice(0, 4000) }], true, null, { maxTokens: 2000, temperature: 0 });
  const j = JSON.parse(String(out).slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  return (Array.isArray(j.events) ? j.events : []).map(x => ({
    date: String(x && x.date || '').trim(),
    time: (String(x && x.time || '').trim().match(/^(\d{1,2}):(\d{2})$/) || []).slice(1).map((v, i) => i ? v : ('0' + v).slice(-2)).join(':'),
    title: String(x && x.title || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    place: String(x && x.place || '').replace(/\s+/g, ' ').trim().slice(0, 40),
  })).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.title && !isNaN(new Date(x.date + 'T12:00:00+08:00').getTime()))
    .slice(0, 30);
}
/* ============ 行程：用點的新增、刪除（不經過 AI，照你點的存，不會多加字） ============ */
const WEEK_ = '日一二三四五六';
function evMd_(ds) { return Number(ds.slice(5, 7)) + '/' + Number(ds.slice(8, 10)); }
function evWk_(ds) { return '（' + WEEK_[new Date(ds + 'T12:00:00+08:00').getUTCDay()] + '）'; }
function evDelLabel_(e) { return '🗑️ ' + evMd_(e.date) + ' ' + (hm_(e.time) || '整天') + ' ' + e.title; }
function futureEvents_() {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  return readAll_().events.filter(e => e.date >= today).sort(evCmp_);
}
function evDay_(k) { return Utilities.formatDate(new Date(Date.now() + k * 86400000), TZ, 'yyyy-MM-dd'); }
// 有時間的行程開始前 1 小時也提醒一次（2026-10-24 使用者要求）；id 固定成 h1_＋行程 id，
// 之後補舊行程時不會重複加，使用者刪掉的提醒也不會再加回來
function hourRemind_(d, ev) {
  const id = 'h1_' + ev.id;
  if (!ev.time || d.deleted[id] || d.reminders.some(r => r.id === id)) return false;
  const t = parseAt_(ev.date + 'T' + hm_(ev.time));
  if (!t || t - 60 * 6e4 <= Date.now()) return false;
  d.reminders.push({ id: id, text: ev.title + (ev.place ? '（' + ev.place + '）' : ''), at: fmtAt_(t - 60 * 6e4),
    repeat: 'none', fired: false, src: ev.id, u: Date.now() });
  return true;
}
// 有時間的行程只在開始前 1 小時提醒（2026-12-05 使用者：「提前30分鐘改成提前一小時就好」，原本的 30 分鐘提醒拿掉）
function evRemind_(d, ev) {
  return hourRemind_(d, ev);
}
// 舊行程還沒發出的「30 分鐘前」提醒：行程自動加的（有 src、不是 h1_、時間剛好是行程前 30 分鐘）一併移除，只留 1 小時前
function drop30Remind_(d) {
  const now = Date.now(); let n = 0;
  d.reminders = d.reminders.filter(r => {
    if (r.fired || !r.src || String(r.id).indexOf('h1_') === 0) return true;
    const ev = d.events.find(e => e.id === r.src);
    if (!ev || !hm_(ev.time)) return true;
    const t = parseAt_(ev.date + 'T' + hm_(ev.time));
    if (!t || parseAt_(r.at) !== t - 30 * 6e4) return true;
    d.deleted[r.id] = now; n++; return false;
  });
  return n;
}
function evFlow_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  const rawS = String(raw || '').trim();
  // 刪除：按「🗑️ 10/20 15:00 開會」
  const dm = rawS.match(/^🗑️?\s*(\d{1,2})\/(\d{1,2}) (\d{2}:\d{2}|整天) (.+)$/);
  if (dm) {
    const md = ('0' + dm[1]).slice(-2) + '-' + ('0' + dm[2]).slice(-2), tm = dm[3] === '整天' ? '' : dm[3], title = dm[4].trim();
    const gone = withLock_(() => {
      const d = readAll_(), today = evDay_(0);
      const x = d.events.filter(e => e.date >= today && e.date.slice(5) === md && hm_(e.time) === tm && e.title === title).sort(evCmp_)[0];
      if (!x) return null;
      const now = Date.now();
      d.events = d.events.filter(e => e.id !== x.id); d.deleted[x.id] = now;
      d.reminders = d.reminders.filter(r => { if (r.src === x.id) { d.deleted[r.id] = now; return false; } return true; });
      writeAll_(d);
      return x;
    });
    if (!gone) return listDelEvents_('找不到這筆，可能已經刪掉了。');
    setProp_('EV_UNDO', JSON.stringify(gone));
    logChat_('user', rawS); logChat_('assistant', '🗑️ 已刪除行程：' + gone.title);
    return listDelEvents_('🗑️ 已刪除：' + evMd_(gone.date) + evWk_(gone.date) + ' ' + (gone.time || '整天') + '　' + gone.title);
  }
  if (/^(復原|復原行程)$/.test(flat) && prop_('EV_UNDO')) {
    const x = JSON.parse(prop_('EV_UNDO')); setProp_('EV_UNDO', '');
    withLock_(() => { const d = readAll_(); x.id = uid_(); x.u = Date.now(); d.events.push(x); evRemind_(d, x); writeAll_(d); });
    return listDelEvents_('↩️ 已經放回去了：' + evMd_(x.date) + ' ' + (x.time || '整天') + '　' + x.title);
  }
  if (flat === '刪好了') { setProp_('EV_UNDO', ''); return { text: '好，行程整理好了。', buttons: [['⏰ 今天行程']].concat(MENU) }; }
  if (flat === '刪掉剛剛這筆') {
    const id = prop_('EV_LAST'); setProp_('EV_LAST', '');
    const x = id && readAll_().events.find(e => e.id === id);
    return x ? evFlow_('', evDelLabel_(x)) : { text: '剛剛那筆已經不在了。', buttons: MENU };
  }
  return null;
}
function settingsMenu_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  const pend = prop_('SET_PENDING');
  if (pend) {
    setProp_('SET_PENDING', '');
    const menuWord = tapWord_(flat, SET_BTNS);
    if (Number(prop_('SET_UNTIL')) > Date.now() && !menuWord) {
      if (/^(取消|不改|算了)$/.test(flat)) return { text: '好，不改。', buttons: MENU };
      if (pend === 'case') {
        setProp_('CASE_GUIDE', String(raw || t).trim().slice(0, 500));
        return { text: '好，「➕ 新增見證」的說明改成：\n\n' + caseGuide_(), buttons: MENU };
      }
      return { text: stratSetting_('設定' + (pend === 'by' ? '署名 ' : '標題 ') + (raw || t)), buttons: MENU };
    }
  }
  if (flat === '設定' || flat === '圖卡設定') {
    return { text: ['⚙️ 圖卡設定', '', '✍️ 圖卡署名：' + cardBy_(), '🪶 文案標題：' + stratHead_() + '｜主題',
      '📝 見證說明：' + caseGuide_().replace(/\s+/g, ' ').slice(0, 30) + '…', '💬 自動留言（IG／FB 留言回官方 LINE）：' + (prop_('LEAD_ON') === '1' ? '開著' : '關著'), '',
      '按「改署名」「改標題」或「改見證說明」，再打新的字給我就好。'].join('\n'), buttons: SET_BTNS.concat(MENU) };
  }
  const ask = flat.match(/^改(署名|標題)$/);
  if (ask) {
    const by = ask[1] === '署名';
    setProp_('SET_PENDING', by ? 'by' : 'head');
    setProp_('SET_UNTIL', String(Date.now() + 5 * 60 * 1000));
    return by ? '請打新的圖卡署名，例如：\n彥彬｜生活筆記 @248zwwwu\n\n（打「取消」就不改）'
      : '請打新的文案標題，例如：\n🪶 彥彬的文案\n後面會自動接「｜主題」\n\n（打「取消」就不改）';
  }
  if (flat === '改見證說明') {
    setProp_('SET_PENDING', 'case');
    setProp_('SET_UNTIL', String(Date.now() + 5 * 60 * 1000));
    return '請打新的「➕ 新增見證」說明（可以分好幾行）。\n\n目前是：\n' + caseGuide_() + '\n\n（打「取消」就不改）';
  }
  if (flat === '見證說明預設') {
    PropertiesService.getScriptProperties().deleteProperty('CASE_GUIDE');
    return { text: '好，見證說明改回預設：\n\n' + caseGuide_(), buttons: MENU };
  }
  const rs = flat.match(/^(署名|標題)預設$/);
  if (rs) return { text: stratSetting_('設定' + rs[1] + ' 預設'), buttons: MENU };
  return null;
}

// 文案全文（可以直接複製貼上）
// 文字貼文跟圖卡分開寫：文字用貼文版（post），圖卡用精簡版（title／body／gold）
function postText_(c) {
  return [c.ptitle, '', c.post || c.body, '', c.post ? '' : c.gold, c.note, '', c.tags.join(' ')]
    .filter((s, i, a) => s !== '' || (a[i - 1] !== '' && i > 0)).join('\n').trim();
}
function stratText_(c) {
  return [stratHead_() + '｜' + (c.cat2 || c.label), '', postText_(c)]
    .filter((s, i, a) => s !== '' || (a[i - 1] !== '' && i > 0)).join('\n').trim();
}
// 給對話的回覆：文案＋留言建議（留言建議是貼在貼文下面的第一則留言，不進發社群的內文）
// 回覆照區塊排列（2026-10-28 比照神對話 EP03 的結構）：基本資料在上、複製貼上專區在下；發社群用的 stratText_ 不加區塊標題
function stratReply_(c) {
  const info = ['【基本資料】', '主題：' + c.theme, '分類：' + (c.cat2 || c.label), c.pair ? '對話：' + c.pair : '', '圖卡：' + (c.cards || []).length + ' 張（圖卡另外傳）'].filter(Boolean);
  return info.join('\n') + '\n\n【複製貼上專區】\n' + stratText_(c);
}

// 圖卡版面（直式 4:5）；2026-10-22 使用者：軍師圖卡都改淺色系、要有質感 → 用該主題配套款的暖光淺色底（kit/<款式>/card3_bg.jpg，沒有桌面）＋雙層金框，字用該款深色
// 智囊軍師 3 張圖卡（2026-10-18 重排）：標題固定在上方、正文接在標題下面、金句固定在底部上方，三張版面位置一致
function cardLayout_(c, minH) {
  const W = 540, X = 64, TW = 412;
  const units = l => Array.from(l).reduce((u, ch) => u + (/[\x20-\x7e]/.test(ch) ? 0.55 : 1), 0);
  const lines = (s, size, w) => String(s || '').split('\n')
    .reduce((n, l) => n + Math.max(1, Math.ceil(units(l) / Math.floor((w - 14) / size))), 0);
  const cover = c.idx === 1 && !!c.hook;
  // 逐行平均斷行：每一行若超過版面寬，平均分成兩行，避免只剩一兩個字（2026-10-18）
  const balanceEach_ = (t, maxU) => String(t || '').split('\n').map(l => balanceLines_(l, maxU)).join('\n');
  const body = balanceEach_(c.body, 13), gold = balanceEach_(c.gold, 13), hook = balanceEach_(c.hook, 12);
  // 主標每行最多四字（2026-10-18）；太長排不進三行時，改成平均分三行，字級再往下縮
  let title = balanceEach_(c.title, 4);
  if (title.split('\n').length > 3) title = balanceLines_(c.title, Math.ceil(units(String(c.title).replace(/\n/g, '')) / 3));
  const H = Math.max(675, minH || 0);
  const FOOT = H - 72, NOTE_Y = H - 106;
  const LIMIT = (c.note ? NOTE_Y : FOOT) - 26;   // 內容的下界
  // 標題：固定從上方開始，字級放不下才縮
  let tf = cover ? 64 : 60;
  while (tf > 40 && lines(title, tf, TW) > 3) tf -= 2;

  const TITLE_Y = 104;
  const titleHOf = f => lines(title, f, TW) * f * 1.45;
  // 正文與金句：金句貼底，正文接在標題下，兩者都放不下才縮字
  let bf = 30;
  // 行高依 2026-10-25 截圖校正（正文 ls150 實際約 1.55 倍字級、金句 ls130 約 1.35 倍），原本估得太高，正文與金句會疊在一起
  const bodyH = f => (body ? lines(body, f, TW) * f * 1.6 : 0);
  const goldH = f => (gold ? lines(gold, f, TW) * f * 1.4 : 0);
  // 標題底到正文頂：金線 22＋間距 30；正文底到金句頂：30
  const stackEnd = (t, f) => TITLE_Y + titleHOf(t) + 52 + bodyH(f) + (gold ? 30 + goldH(f) : 0);
  // 先縮正文，正文最小 26：手機上字太小會直接滑過，寧可減字也不要縮到看不清（2026-10-20）
  // 正文縮到底仍放不下，再縮標題（最小 40），確保正文與金句不重疊（2026-10-25）
  if (!cover) {
    while (bf > 26 && stackEnd(tf, bf) > LIMIT) bf--;
    while (tf > 40 && stackEnd(tf, bf) > LIMIT) tf -= 2;
  }
  const titleH = titleHOf(tf);
  const RULE_Y = TITLE_Y + titleH + 22;
  const BODY_Y = RULE_Y + 30;
  // 金句貼底；若仍放不下，金句至少排在正文底下，不與正文疊字
  const GOLD_Y = Math.max(LIMIT - goldH(bf), BODY_Y + bodyH(bf) + 30);
  // 封面鉤子：字級固定，放在標題下方
  const hs = 32, hookH = cover ? lines(hook, hs, TW) * hs * 1.7 : 0;
  const HOOK_Y = BODY_Y + Math.max(0, ((LIMIT - 40) - BODY_Y - hookH) / 2);   // 封面鉤子置中於標題與底部之間

  const ck = Object.keys(STRAT_CAT2).filter(x => STRAT_CAT2[x] === c.cat2)[0];
  const S = kitThemeStyle_(ck), C = S.c;   // 主題配套款（觀念暖米白、健康奶茶駝、草本鼠尾草、經營霧藍、行銷玫瑰）
  const build = slide => {
    const req = [];
    let k = 0;
    const bgUrl = kitUrl_(S.d + 'card3_bg.jpg');
    // 底圖讀不到就用純色底，不讓整組圖卡失敗（跟 7 張圖卡同樣做法）
    if (!kitReachable_(bgUrl)) req.push({ updatePageProperties: { objectId: slide, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb_('#F4EEE2') } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
    else req.push({ createImage: { objectId: 'xg_cb_' + slide, url: bgUrl, elementProperties: { pageObjectId: slide,
      size: { width: { magnitude: W, unit: 'PT' }, height: { magnitude: H, unit: 'PT' } },
      transform: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0, unit: 'PT' } } } });
    const place = (w, h, x, yy) => ({ pageObjectId: slide,
      size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
      transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: yy, unit: 'PT' } });
    const shape = (type, x, yy, w, h, fill, outline) => {
      const id = 'xg_cs_' + slide + '_' + (k++);
      req.push({ createShape: { objectId: id, shapeType: type, elementProperties: place(w, h, x, yy) } });
      req.push({ updateShapeProperties: { objectId: id, fields: 'shapeBackgroundFill,outline', shapeProperties: {
        shapeBackgroundFill: fill ? { solidFill: { color: { rgbColor: rgb_(fill) } } } : { propertyState: 'NOT_RENDERED' },
        outline: outline ? { outlineFill: { solidFill: { color: { rgbColor: rgb_(outline) } } }, weight: { magnitude: 0.75, unit: 'PT' } } : { propertyState: 'NOT_RENDERED' } } } });
    };
    const text = (str, x, yy, w, h, size, color, o) => {
      o = o || {};
      const id = 'xg_ct_' + slide + '_' + (k++);
      req.push({ createShape: { objectId: id, shapeType: 'TEXT_BOX', elementProperties: place(w, h, x, yy) } });
      req.push({ insertText: { objectId: id, text: String(str) } });
      req.push({ updateTextStyle: { objectId: id, textRange: { type: 'ALL' }, fields: 'fontSize,bold,foregroundColor,fontFamily', style: {
        fontSize: { magnitude: size, unit: 'PT' }, bold: !!o.bold, fontFamily: o.serif ? 'Noto Serif TC' : 'Noto Sans TC',
        foregroundColor: { opaqueColor: { rgbColor: rgb_(color) } } } } });
      req.push({ updateParagraphStyle: { objectId: id, textRange: { type: 'ALL' }, fields: 'alignment,lineSpacing',
        style: { alignment: o.align || 'CENTER', lineSpacing: o.ls || 100 } } });
      req.push({ updateShapeProperties: { objectId: id, shapeProperties: { contentAlignment: o.valign || 'TOP' }, fields: 'contentAlignment' } });
    };
    shape('RECTANGLE', 16, 16, W - 32, H - 32, null, C.gold);
    shape('RECTANGLE', 22, 22, W - 44, H - 44, null, C.rule);
    text('生活筆記「' + (c.topic || c.label) + '」', X, 36, TW, 30, 16, C.gold, { bold: true, valign: 'MIDDLE' });   // 頂部標籤
    text(title, X, TITLE_Y, TW, titleH, tf, C.ink, { bold: true, serif: true, ls: 120 });   // 標題
    shape('RECTANGLE', W / 2 - 30, RULE_Y, 60, 1, C.gold, null);               // 金線
    if (cover) {
      text(hook, X, HOOK_Y, TW, hookH, hs, C.soft, { ls: 140 });            // 封面鉤子
      text('往右滑 →', X, LIMIT - 28, TW, 28, 18, C.gold, { valign: 'MIDDLE' });
    } else {
      if (body) text(body, X, BODY_Y, TW, bodyH(bf), bf, C.soft, { ls: 150 });   // 正文
      if (gold) text(gold, X, GOLD_Y, TW, goldH(bf), bf, C.gold, { bold: true, serif: true, ls: 130 });   // 金句貼底
    }
    if (c.note) text(c.note, X, NOTE_Y, TW, 26, 16, C.mute, { valign: 'MIDDLE' });   // 補充
    shape('RECTANGLE', W / 2 - 70, FOOT, 140, 0.8, C.gold, null);             // 底部細線
    text(cardBy_(), X, FOOT + 6, TW, 30, 18, C.ink, { bold: true, valign: 'MIDDLE' });   // 署名
    if (c.total > 1) text(c.idx + ' / ' + c.total, W - 120, H - 60, 82, 26, 16, C.gold, { serif: true, align: 'END', valign: 'MIDDLE' });
    return req;
  };
  return { W: W, H: H, build: build };
}

// 3 張圖卡：同一份簡報畫 3 頁，一次輸出（比一張一張開簡報快很多）
function cardPngs_(c) {
  const all = c.cards && c.cards.length ? c.cards : [c];
  const list = all.map((x, i) => Object.assign({}, c, x, { idx: i + 1, total: all.length }));
  const H = Math.max.apply(null, list.map(x => cardLayout_(x).H));
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm');
  return layoutPngs_(list.map(x => cardLayout_(x, H)),
    list.map((x, i) => '智囊軍師_' + c.theme + '_' + stamp + (list.length > 1 ? '_' + (i + 1) : '') + '.png'));
}

function saveCard_(png) {
  const it = DriveApp.getFoldersByName(STRAT_FOLDER);
  return (it.hasNext() ? it.next() : DriveApp.createFolder(STRAT_FOLDER)).createFile(png.copyBlob().setName(png.getName()));
}

function cardErrText_() {
  return '圖卡這次沒畫出來（文案在下面）。原因：' + reportErrText_().replace(/^報表圖片沒產生（文字試算如下）。原因：/, '');
}

// Telegram：先傳圖卡，再傳文案全文
function sendCardTg_(chatId) {
  const c = LAST_CARD_; LAST_CARD_ = null;
  if (!c) return false;
  REPORT_ERR_ = '';
  const pngs = cardPngs_(c);
  if (!pngs.length) { tgSend_(chatId, cardErrText_()); return false; }
  const files = [];
  let bad = 0;
  pngs.forEach((png, i) => {
    try { files.push(saveCard_(png)); } catch (e) { console.error(e); }
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendPhoto', {
      method: 'post', muteHttpExceptions: true,
      payload: { chat_id: String(chatId), photo: png, caption: stratHead_() + '｜' + ((c.cards || [])[i] || c).title + (pngs.length > 1 ? '（' + (i + 1) + '/' + pngs.length + '）' : '') },
    });
    if (res.getResponseCode() !== 200) { bad++; console.error('Telegram 圖卡傳送失敗：' + res.getContentText()); }
  });
  if (bad) tgSend_(chatId, '有 ' + bad + ' 張圖卡沒傳成功' + (files.length ? '，圖卡已存在雲端硬碟「' + STRAT_FOLDER + '」。' : '，再按一次主題試試看。'));
  igRemember_(files, stratText_(c));   // 按「📤 發社群」就發這組
  return true;
}

// LINE：圖卡存雲端硬碟、設成知道連結的人都能看（跟試算報表一樣），回傳要一起送出的圖片訊息
function cardLine_() {
  const c = LAST_CARD_; LAST_CARD_ = null;
  if (!c) return [];
  REPORT_ERR_ = '';
  const pngs = cardPngs_(c);
  try {
    if (!pngs.length) throw new Error(REPORT_ERR_);
    const files = pngs.map(png => saveCard_(png));
    igRemember_(files, stratText_(c));
    return files.map(file => {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const url = 'https://lh3.googleusercontent.com/d/' + file.getId();
      return { type: 'image', originalContentUrl: url, previewImageUrl: url };
    });
  } catch (err) {
    REPORT_ERR_ = REPORT_ERR_ || err.message;
    console.error('LINE 圖卡失敗：' + REPORT_ERR_);
    return [{ type: 'text', text: cardErrText_() }];
  }
}

// 捷徑用：寫好文案並畫好圖卡，一次回給捷徑（文案拷貝到剪貼簿、圖卡存到相簿）
function cardApi_(ask) {
  const a = ask.replace(/\s+/g, '');
  let k = stratPick_(a) || stratPick_(a.replace(/主題$/, '')) || stratPick_(a + '主題');
  if (k === 'menu' || (!k && !a)) k = 'auto';   // 沒指定主題就讓軍師判定
  if (!k) return { ok: false, text: '請說主題：' + STRAT_THEMES.map(t => t.name.replace(/主題$/, '')).join('、'), img: '' };
  const ans = strategist_(k);
  const c = LAST_CARD_; LAST_CARD_ = null;
  if (!c) return { ok: false, text: String(ans && ans.text || ans), img: '' };
  REPORT_ERR_ = '';
  const pngs = cardPngs_(c);
  const files = [];
  pngs.forEach(png => { try { files.push(saveCard_(png)); } catch (e) { console.error(e); } });
  igRemember_(files, stratText_(c));
  const b64 = pngs.map(png => Utilities.base64Encode(png.getBytes()));
  return { ok: true, title: c.title, text: postText_(c),
    img: b64[0] || '', imgs: b64, err: b64.length ? '' : cardErrText_() };
}

// 對話頁：圖卡直接用 data URL 放進回覆，畫面上就看得到
function cardData_() {
  const c = LAST_CARD_; LAST_CARD_ = null;
  if (!c) return '';
  REPORT_ERR_ = '';
  const pngs = cardPngs_(c);
  if (!pngs.length) { ASK_SHOW_ = cardErrText_() + '\n\n' + ASK_SHOW_; return ''; }
  const files = [];
  pngs.forEach(png => { try { files.push(saveCard_(png)); } catch (e) { console.error(e); } });
  igRemember_(files, stratText_(c));
  ASK_IMGS_ = pngs.map(png => 'data:image/png;base64,' + Utilities.base64Encode(png.getBytes()));
  return ASK_IMGS_[0];
}

/* ============ 智囊軍師「📕 7張＋PDF」：7 張輪播圖卡＋這 7 張做成的 PDF（絲絨厚卡燙金風格） ============ */
// 2026-10-16 使用者選「兩種都留」：平常照樣 3 張；想收名單時按這個，留言關鍵字的人可以拿到 PDF
const KIT_BTN = '📕 7張＋PDF';
const KIT_FOLDER = '小乖軍師PDF';
const KIT_BG = 'https://yb131419.github.io/Tezhu/line-bot/kit/';   // 底圖（絲絨＋厚卡＋燙金框＋YB 印記），字由簡報疊上去
// 圖片網址加上內容指紋（?v=…）：圖一換（最多 2 分鐘），網址就跟著換，LINE／Telegram／簡報才不會拿到舊圖（使用者 2026-10-16：款式要同步更新）
function kitUrl_(path) {
  const url = KIT_BG + path;
  try {
    const cache = typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null, k = 'kv_' + path;
    let v = cache && cache.get(k);
    if (!v) {
      const r = UrlFetchApp.fetch(url + '?t=' + Date.now(), { muteHttpExceptions: true });   // 帶時間跳過網站快取，才算得到最新的圖
      if (r.getResponseCode() !== 200) return url;
      v = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, r.getContent()).slice(0, 5)
        .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
      if (cache) cache.put(k, v, 120);
    }
    return url + '?v=' + v;
  } catch (e) { return url; }
}
let LAST_KIT_ = null, KIT_PENDING_ = '';   // 剛寫好的 7 張＋PDF 內容；LINE／Telegram／對話頁各自畫好送出
// 款式（2026-10-16 使用者要「能選擇款式」）：底圖放在 line-bot/kit/<d>，字的顏色跟著換
const KIT_LIGHT = { ink: '#2A221A', soft: '#5B4F40', gold: '#A07C34', mute: '#8D7F6C', top: '#9C7A3E', lab: '#7C6B55', orn: '#B8914A', sub: '#6E604E', strike: '#A39A8C', rule: '#C9AE7A' };
const KIT_DARK = (soft, lab, mute) => ({ ink: '#F3EBDD', soft: soft, gold: '#D9B867', mute: mute, top: '#C9A65A', lab: lab, orn: '#C9A65A', sub: lab, strike: mute, rule: '#8C7440' });
// 2026-10-17 使用者：五款各配一個主題（t＝主題），自動發文照主題用對應款式；同日改成五款都是淺色萬元風格（淺色絲絨底＋象牙卡＋燙金框，字用該款深色）
const KIT_PALE = (ink, gold, sub) => ({ cv: { ink: ink, gold: gold, top: gold, sub: sub, series: ink, by: ink },
  c: Object.assign({}, KIT_LIGHT, { ink: ink, soft: sub, gold: gold, top: gold, orn: gold, sub: sub, lab: sub }) });
// 2026-10-18 使用者給圖一（暖光牆面＋葉影＋桌面、金色細線小標、大字標題）：五款都改成暖光風格，各主題自己的顏色；en＝封面小標下方的英文
const KIT_STYLES = [   // 舊按鈕名稱（old）也認得
  Object.assign({ n: '暖米白', old: ['暖灰', '淺綠'], t: 'concept', d: 'mint/', en: 'LIFE NOTES', tip: '暖米白：暖光牆面、葉影、木桌，金色細線' }, KIT_PALE('#2B241D', '#9C7638', '#4A4036')),
  Object.assign({ n: '奶茶駝', old: ['駝色'], t: 'health', d: 'camel/', en: 'WELL-BEING', tip: '奶茶駝：奶茶色暖光、葉影、木桌，琥珀金字' }, KIT_PALE('#3A2A1C', '#A0703A', '#5A4634')),
  Object.assign({ n: '鼠尾草', old: ['綠底'], t: 'herb', d: 'emerald/', en: 'HERBAL NOTES', tip: '鼠尾草綠：淡綠暖光、綠色葉影、木桌，墨綠字' }, KIT_PALE('#22362B', '#8C7A3C', '#3F5246')),
  Object.assign({ n: '霧藍', old: ['藏青'], t: 'biz', d: 'navy/', en: 'BUSINESS NOTES', tip: '霧藍灰：霧藍晨光、葉影、木桌，藏青字' }, KIT_PALE('#1E2C48', '#9A7A3C', '#3E4A62')),
  Object.assign({ n: '玫瑰', old: ['酒紅'], t: 'net', d: 'wine/', en: 'MARKETING NOTES', tip: '玫瑰粉：玫瑰暖光、葉影、木桌，酒紅字' }, KIT_PALE('#4A1A24', '#A0645A', '#6A454A'))];
const kitIs_ = (x, n) => x.n === n || [].concat(x.old || []).indexOf(n) >= 0;
let KIT_S_ = KIT_STYLES[2];   // 預設鼠尾草（原綠底）；這次畫圖用的款式（kitMake_ 依 kit.style 設定）
const kitStyle_ = n => KIT_STYLES.filter(x => kitIs_(x, n))[0] || KIT_STYLES[2];   // 沒指定用鼠尾草（原綠底）；舊按鈕名稱也認得
const kitThemeStyle_ = k => KIT_STYLES.filter(x => x.t === k)[0] || KIT_STYLES[2];   // 主題配套款式（軍師判定沒有固定款，用鼠尾草）

function kitMenu_() {
  const b = STRAT_THEMES.map(t => t.kit + ' ' + t.btn.replace(/^[^\p{L}\p{N}]+/u, ''));   // 每個主題用自己的圖示（使用者 2026-10-17：不要全部用書）
  return { text: '📕 7張＋PDF\n\n選一個主題：我寫一篇貼文、7 張輪播圖卡，再做一份同關鍵字的 PDF。\n最後一張圖卡會請大家留言關鍵字，你把 PDF 傳給他就好。\n（要做 1～2 分鐘）', buttons: [b.slice(0, 3), b.slice(3, 6), b.slice(6)] };
}
// 「📕 7張＋PDF」→ 'menu'；「💪 健康」（舊的「📕 健康」也認得）→ 'health'；不是就回 null
function kitPick_(raw) {
  const t = String(raw || '').replace(/\s+/g, ' ').trim();
  if (t === KIT_BTN || /^(7張|七張)[＋+]?PDF$|^名單包$/i.test(t.replace(/^📕 ?|\s/g, ''))) return 'menu';
  const th = name => STRAT_THEMES.filter(x => x.btn.replace(/^[^\p{L}\p{N}]+/u, '') === name)[0];
  const st = t.match(/^🎨 ?(\S+?)・(\S+)$/);   // 「🎨 健康・綠底」：主題＋款式都選好了
  if (st) { const hit = th(st[1]); const sy = KIT_STYLES.filter(x => kitIs_(x, st[2]))[0]; return hit && sy ? hit.k + '|' + sy.n : null; }
  const m = t.match(/^(\S+?) ?([\p{L}]+)$/u);
  if (!m) return null;
  const hit = th(m[2]);
  return hit && (m[1] === '📕' || m[1] === hit.kit) ? { style: hit } : null;
}
// 選好主題後問款式
function kitStyleMenu_(th) {
  const name = th.btn.replace(/^[^\p{L}\p{N}]+/u, '');
  const mine = kitThemeStyle_(th.k), list = [mine].concat(KIT_STYLES.filter(x => x !== mine));   // 這個主題的配套款式排第一
  const tip = x => x.tip + (x === mine && x.t === th.k ? '（' + name + '配套）' : '');
  const b = list.map(x => '🎨 ' + name + '・' + x.n);
  const imgs = list.map(x => kitUrl_(x.d + 'preview.jpg'));
  if (TALK_MODE_) ASK_IMGS_ = imgs;   // 對話頁直接顯示預覽圖
  return { text: '📕 ' + name + '：選一個款式（第一個是' + name + '的配套款）\n\n' + list.map(x => '・' + x.n + '：' + tip(x)).join('\n'), buttons: [b.slice(0, 3), b.slice(3)],
    flex: kitStyleFlex_(name, imgs, list, tip), alt: '🎨 選一個款式', imgs: imgs, caps: list.map(x => x.n + '｜' + tip(x)) };
}
// LINE：每款一張預覽卡，點「用這款」就開始做
function kitStyleFlex_(name, imgs, list, tip) {
  list = list || KIT_STYLES; tip = tip || (x => x.tip);
  return { type: 'carousel', contents: list.map((x, i) => ({ type: 'bubble', size: 'kilo',
    hero: { type: 'image', url: imgs ? imgs[i] : kitUrl_(x.d + 'preview.jpg'), size: 'full', aspectRatio: '4:5', aspectMode: 'cover',
      action: { type: 'message', label: x.n, text: '🎨 ' + name + '・' + x.n } },
    body: { type: 'box', layout: 'vertical', paddingAll: '12px', backgroundColor: '#FBF8F2', spacing: 'xs', contents: [
      { type: 'text', text: x.n, size: 'md', weight: 'bold', color: '#2A2118', align: 'center' },
      { type: 'text', text: tip(x), size: 'xxs', color: '#8D7F6C', align: 'center', wrap: true }] },
    footer: { type: 'box', layout: 'vertical', paddingAll: '10px', backgroundColor: '#FBF8F2', contents: [
      { type: 'button', style: 'primary', color: '#A07C34', height: 'sm',
        action: { type: 'message', label: '用這款', text: '🎨 ' + name + '・' + x.n } }] } })) };
}

// AI 一次寫好：7 張輪播和短貼文（只回 JSON）
function kitWrite_(k) {
  const th = STRAT_THEMES.filter(t => t.k === k)[0];
  if (!th) return kitMenu_();
  if (!prop_('OPENAI_API_KEY')) return '還沒設定 OpenAI 金鑰，沒辦法寫文案。';
  let hist = [];
  try { hist = JSON.parse(prop_('KIT_HIST') || '[]'); } catch (e) { hist = []; }
  let kws = [];   // 最近用過的留言關鍵字（使用者 2026-10-16：草本一直是「火山草本／草本」，留言都一樣）
  try { kws = JSON.parse(prop_('KIT_KW_HIST') || '[]'); } catch (e) { kws = []; }
  const base = [
    '你是「智囊軍師」，彥彬的社群文案高手。這次要做一組「名單包」：一篇短貼文＋7 張 IG 輪播圖卡＋一份 PDF 實作手冊，講同一個主題。',
    '【三份內容不能一樣】（使用者 2026-10-16）貼文用一個生活故事帶出主題；圖卡只放重點和金句；PDF 是更完整的實作手冊（說明、示範句、練習、自我檢查）。三份不可以用同樣的句子，也不要互相照抄。',
    '寫法：斷句長短交錯（約一半 10 字以內，其餘最長 25 字，一行一個意思）；段落要清楚（每段 2 到 3 句，只講一件事，段落間空一行）；重點要先講（第一句就是結論或反骨觀念，原因和做法放後面）；像朋友分享，不說教、不推銷；繁體台灣用語。',
    WRITE_STYLE_,
    pickStructure_(),
    RETENTION_RULES_,
    '【七張內容規則】第 1 張鉤子只給一半答案；動作頁每張正文最多 3 行、每行約 10 字，整張不超過 36 字；只談植物的樣子、產地、逛市場的觀察，不提用途、療效或功效；留言關鍵字用 2 個字的具體動作或特徵（例如「認葉」「看苞」），不用「草本」「火山」這類主題大詞；最後一張用一個留言問題收尾，不引導私訊。',
    '【本次主題】' + stratGuide_(th),
    '用 **字** 標出要強調的字，每段最多一處；換行用 \\n。',
    '【不可以寫】具體金額、收入、業績或任何成效保證；療效、治療、改善疾病、前後對比；電話、地址等個人資料；「私訊」一律改說「留言」。',
    STRAT_HOOK,
    '【留言引導】只放在最後一張圖卡（cta）；貼文和其他圖卡都不要叫人留言、私訊或索取（使用者 2026-10-16）。',
  ];
  // 第一段：7 張輪播＋貼文
  const sysA = base.concat([
    '【結構】主題是「○○的三個動作」這種能照著做的三步驟（series，10 字內，例如「邀約的三個動作」；火山草本改成「認識○○的三件事」，○○是這次的植物）；關鍵字 keyword 是 2 個字（例如「邀約」），讓人在最後一張留言索取 PDF。',
    '【關鍵字】keyword 要從這次的具體內容取（例如「熬夜」「早餐」「排便」「開口」），不可以用主題或分類名稱（火山草本、草本、健康、觀念、經營、行銷這類大詞），每次都要不一樣。' + (kws.length ? '最近用過：' + kws.join('、') + '，這次不可以再用。' : ''),
    '【7 張輪播 slides】剛好 7 張，依序 kind 為：cover、action、action、action、reason、last、cta。',
    'cover：head 是一句反骨金句，字數要少：整體 8 字內，分 1 到 2 行，每行 4 字內（例如「不會說。」「先動，才清楚。」「不是懶，是怕。」），要大字一眼看完；sub 副標一句 12 字內（點出三個動作，例如「三個動作，今天就用」）。',
    'action ×3：step 寫「動作一／動作二／動作三」，head 兩行標題（每行 8 字內），body 3 到 5 行示範，可以用「~~錯誤說法~~」對比「**好的說法**」，全部 45 字內。',
    'reason：label 寫「○○，真正的原因」，head 四行內，點出真正的原因。',
    'last：pre 兩行鋪陳，head 兩行收尾金句。',
    'cta：最後一張（第 7 張），要讓人想留言拿資料：head 三行、每行 6 字內，直接寫讀者拿到的好處，不寫書名，不寫「三個動作加上練習句型」這種說明文（例如「三個動作\\n三句練習句\\n今天就用得上」或「照著做\\n不用再猜」）；cta 寫「留言「**關鍵字**」」；sub 一句 20 字內，點出能拿到什麼（例如「留言關鍵字，PDF 整理好傳給你。」）；不用「快來」「千萬不要錯過」等催促語；整組只有這張引導留言。',
    '【貼文 post】post_title 15 字內；post 包含：具體場景、一個過去的例子、一個改變的做法（不指向任何產品、草本或療法）、一句觀察、今天就能做的事（幾件、怎麼寫依【本篇寫法】）、收尾（依【本篇寫法】），順序以【本篇寫法】為準；全文 120 到 180 字，段落間空一行，長短句交錯；不叫人留言、私訊或索取；tags 5 個主題標籤（不可以有「康園道」「分享」「大健康」）。',
    hist.length ? '【避免重複】最近做過：' + hist.join('、') + '，這次換一個不同的主題。' : '',
    '只輸出 JSON：{"cat":"分類","series":"","keyword":"","slides":[{"kind":"cover","label":"","head":"","sub":""},{"kind":"action","step":"動作一","head":"","body":""},{"kind":"action","step":"動作二","head":"","body":""},{"kind":"action","step":"動作三","head":"","body":""},{"kind":"reason","label":"","head":""},{"kind":"last","pre":"","head":""},{"kind":"cta","head":"","cta":"","sub":""}],"post_title":"","post":"","tags":[]}',
  ]).filter(Boolean).join('\n');
  // 第二段：PDF 實作手冊（照第一段的主題和三個動作寫，句子不能跟圖卡、貼文一樣）
  const sysB = base.concat([
    '這一次只寫「PDF 實作手冊」，主題和三個動作已經定好（會給你，還有圖卡和貼文已經用過的句子，PDF 不可以再用）。',
    '【PDF pdf】kicker 一句話（20 字內）；title 兩行（例如「邀約的\\n三個動作」）；intro 三行開場；',
    'before：title、lead（50 字內）、points 3 點（h 一句、p 30 到 45 字）、note {h:"用法", p:"一句說明怎麼用這份手冊"}；',
    'actions 剛好 3 個（對應三個動作）：step、title、lead（40 字內）、demo 2 句（可以用 ✗／✓ 開頭對比）、demoNote、why（50 字內）、practice（40 字內）、warn {h:"注意" 或 "原則", p:"40 字內"}；',
    'check：title、lead、items 5 個自我檢查問句、note {h, p}；final：title「今天就開始的三步」、steps 3 個 {h, p}、close 三行收尾（用 ** 標一個重點字）。PDF 裡不要叫人留言、私訊或索取。',
    '只輸出 JSON：{"pdf":{"kicker":"","title":"","intro":"","before":{"title":"","lead":"","points":[{"h":"","p":""}],"note":{"h":"","p":""}},"actions":[{"step":"動作一","title":"","lead":"","demo":["",""],"demoNote":"","why":"","practice":"","warn":{"h":"","p":""}}],"check":{"title":"","lead":"","items":[""],"note":{"h":"","p":""}},"final":{"title":"今天就開始的三步","steps":[{"h":"","p":""}],"close":""}}}',
  ]).join('\n');
  // 先寫 7 張圖卡＋短貼文，再寫 PDF；格式不對最多重寫，整段寫作最多 2 分鐘，留時間畫圖
  const model = prop_('KIT_MODEL') || AI_MODEL_;   // 寫長 JSON 又快又穩的模型（可在指令碼屬性 KIT_MODEL 改）
  const t0 = Date.now();
  let why = '';
  const ask = (sys, user, ok, fix) => {
    let msg = user;
    for (let i = 0; i < 3 && (i === 0 || Date.now() - t0 < 120000); i++) {
      try {
        const out = String(callOpenAI_(sys, [{ role: 'user', content: msg }], true, model, { maxTokens: 4000, temperature: 0.7 }));
        const c = kitUnwrap_(JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)));
        const bad = ok(c);
        if (!bad) return c;
        why = '格式不對（' + bad + '）';
        msg = user + '\n上一次的 JSON 不完整：' + bad + '。' + fix;
      } catch (err) {
        why = /Timeout|逾時/i.test(err.message) ? 'AI 回覆太慢（逾時）' : err.message;
        if (/金鑰|429/.test(why)) break;
      }
      console.error('7張＋PDF 第 ' + (i + 1) + ' 次失敗：' + why);
    }
    return null;
  };
  const today = '今天是 ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd') + '。';
  const a = ask(sysA, '請做一組「' + th.name + '」的名單包。' + today,
    c => { const n = kitSlides_(c.slides).length; return n < 7 ? 'slides 只有 ' + n + ' 張' : ''; },
    '這次一定要有 slides 剛好 7 張（cover、action×3、reason、last、cta）。');
  const used = a ? kitSlides_(a.slides).map(x => [x.head, x.body, x.sub, x.pre].filter(Boolean).join(' ')).join('\n') + '\n' + (a.post || '') : '';
  const b = a && ask(sysB, '主題：' + (a.series || th.name) + '\n關鍵字：' + (a.keyword || '') + '\n三個動作：\n'
      + kitSlides_(a.slides).filter(x => x.kind === 'action').map(x => (x.step || '') + '：' + String(x.head || '').replace(/\*\*|\\n|\n/g, '')).join('\n')
      + '\n\n圖卡和貼文已經用過的句子（PDF 不可以再用）：\n' + used.replace(/\*\*|~~/g, '').slice(0, 1500),
    c => { const n = c.pdf && Array.isArray(c.pdf.actions) ? c.pdf.actions.length : 0; return n < 3 ? 'pdf.actions 只有 ' + n + ' 個' : ''; },
    '這次一定要有 pdf.actions 剛好 3 個。');
  if (a && !b) console.error('7張＋PDF：PDF 手冊沒寫出來，PDF 改用 7 張圖卡');
  const kit = a ? kitClean_(Object.assign({}, a, { slides: kitSlides_(a.slides), pdf: b ? b.pdf : null }), th, k, kws) : null;
  if (!kit) {
    if (a) why = why || '內容不完整';
    return { text: /金鑰/.test(why) ? 'OpenAI 金鑰無效，沒辦法寫文案，請檢查 OPENAI_API_KEY。'
      : /429/.test(why) ? 'OpenAI 額度或速度上限到了（429），等一下再按一次；一直這樣請到 OpenAI 網站確認帳戶餘額。'
      : '這次沒寫出來（原因：' + String(why || '不明').slice(0, 120) + '），再按一次試試看。', buttons: [[KIT_BTN]] };
  }
  hist.unshift(kit.series);
  setProp_('KIT_HIST', JSON.stringify(hist.slice(0, 10)));
  setProp_('KIT_KW_HIST', JSON.stringify([kit.keyword].concat(kws.filter(x => x !== kit.keyword)).slice(0, 15)));
  LAST_KIT_ = kit;
  return { text: stratHead_() + '｜' + kit.cat2 + '\n\n' + postText_(kit), buttons: [[KIT_BTN, STRAT_SWITCH]].concat(igReady_() ? [[IG_BTN]] : [], MENU) };
}

// 7 張輪播：AI 偶爾漏寫 kind 或順序錯，照位置補上（cover、action×3、reason、last、cta）
const KIT_KINDS = ['cover', 'action', 'action', 'action', 'reason', 'last', 'cta'];
function kitSlides_(s) {
  const arr = (Array.isArray(s) ? s : s && typeof s === 'object' ? Object.keys(s).map(x => s[x]) : []).filter(x => x && typeof x === 'object');
  if (arr.length !== 7) return arr.filter(x => x.kind);
  return arr.map((x, i) => Object.assign({}, x, { kind: KIT_KINDS.indexOf(x.kind) >= 0 ? x.kind : KIT_KINDS[i] }));
}

// 整理 AI 回來的內容：補齊欄位、拿掉禁字（私訊→留言）；缺太多就回 null
// 有時 AI 會多包一層（{"kit":{…}}、{"名單包":{…}}）
function kitUnwrap_(c) {
  c = c || {};
  if (!c.slides && !c.pdf) {
    const inner = Object.keys(c).map(x => c[x]).filter(v => v && typeof v === 'object' && (v.slides || v.pdf))[0];
    if (inner) return inner;
  }
  if (c.slides && !Array.isArray(c.slides) && typeof c.slides === 'object') c.slides = Object.keys(c.slides).map(x => c.slides[x]);
  return c;
}
// 拿掉叫人留言／私訊／索取的句子（使用者 2026-10-16：圖卡文案不用引導留言）
const NO_ASK = /(歡迎|請|記得|快|來|一起|在)?[^\n。！？]{0,6}(留言|私訊|敲我|索取|領取)[^\n。！？]{0,14}(「|關鍵字|PDF|給你|我|喔|哦|吧|！)/;
function noAsk_(t) {
  return String(t || '').split('\n').map(l => l.split(/(?<=[。！？])/).filter(x => !NO_ASK.test(x)).join('')).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}
// 留言關鍵字：不能是主題大詞、不能跟最近重複；AI 給的不行就從系列名稱挑兩個字
const KIT_KW_BAN = /修行|草本|火山|健康|觀念|經營|行銷|網路|保健|養生|分享|康園/;
function kitKeyword_(kw, series, recent) {
  const used = (recent || []).map(String);
  const good = w => w && w.length >= 2 && !KIT_KW_BAN.test(w) && used.indexOf(w) < 0;
  if (good(kw)) return kw;
  const t = String(series || '').replace(/的?[三3]個動作$|[《》，、。\s]/g, '').replace(new RegExp(KIT_KW_BAN.source, 'g'), '｜');
  const ws = t.split(/[｜的]/).filter(Boolean);   // 先挑完整的詞（兩個字一組），再退而求其次
  for (const p of ws) for (let i = 0; i + 2 <= p.length; i += 2) if (good(p.slice(i, i + 2))) return p.slice(i, i + 2);
  for (const p of ws) for (let i = 1; i + 2 <= p.length; i += 2) if (good(p.slice(i, i + 2))) return p.slice(i, i + 2);
  return kw || t.slice(0, 2);
}
function kitClean_(c, th, k, recent) {
  c = kitUnwrap_(c);
  const fix = v => typeof v === 'string' ? v.replace(/私訊/g, '留言').replace(/\r/g, '').trim()
    : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.keys(v).reduce((o, x) => (o[x] = fix(v[x]), o), {}) : v;
  c = fix(c || {});
  const S = v => String(v == null ? '' : v);
  const slides = Array.isArray(c.slides) ? c.slides.filter(x => x && x.kind).slice(0, 7) : [];
  if (slides.length < 7) return null;
  const series = S(c.series).replace(/[《》]/g, '') || th.name;
  const keyword = kitKeyword_(S(c.keyword).replace(/[「」\s]/g, '').slice(0, 4), series, recent);
  const kit = {
    theme: th.name, k: k, series: series, keyword: keyword, cat: S(c.cat).replace(/主題$/, ''),
    slides: slides.map(x => ({ kind: S(x.kind), label: S(x.label), step: S(x.step), head: S(x.head), body: S(x.body),
      sub: x.kind === 'cta' ? S(x.sub) : noAsk_(S(x.sub)), pre: S(x.pre), cta: x.kind === 'cta' ? S(x.cta) || '留言「**' + keyword + '**」' : '' })),
    ptitle: S(c.post_title) || series, post: noAsk_(S(c.post)).replace(/\n{3,}/g, '\n\n'), gold: '', body: '', note: '',
    tags: (Array.isArray(c.tags) ? c.tags : S(c.tags).split(/\s+/)).map(s => S(s).trim()).filter(Boolean)
      .filter(s => !STRAT_NO_TAG.test(s)).map(s => s.charAt(0) === '#' ? s : '#' + s).slice(0, 5),
  };
  const A = v => Array.isArray(v) ? v : v == null || v === '' ? [] : typeof v === 'string' ? v.split('\n').filter(Boolean) : [v];   // AI 有時把清單寫成一段字，不能讓整份失敗
  const P = c.pdf;   // PDF 手冊（沒寫出來就用 7 張圖卡做 PDF）
  kit.pdf = P && Array.isArray(P.actions) && P.actions.length >= 3 ? {
    kicker: S(P.kicker), title: S(P.title) || series, intro: S(P.intro),
    before: Object.assign({ title: '', lead: '', note: null }, P.before || {}, { points: A((P.before || {}).points) }),
    actions: P.actions.slice(0, 3).map(a => Object.assign({ step: '', title: '', lead: '', demo: [], demoNote: '', why: '', practice: '', warn: null }, a, { demo: A((a || {}).demo) })),
    check: Object.assign({ title: '你最常卡在哪一個', lead: '', note: null }, P.check || {}, { items: A((P.check || {}).items) }),
    final: Object.assign({ title: '今天就開始的三步', close: '' }, P.final || {}, { steps: A((P.final || {}).steps) }),
  } : null;
  kit.label = '《' + series + '》（留言「' + keyword + '」）';
  kit.cat2 = stratCat2_(k, kit.cat);
  return kit;
}

// 一段字（**強調**、~~劃掉~~）→ 純文字＋樣式範圍；簡報 API 用 UTF-16 位置，跟 JS 字串一樣
function kitRuns_(s) {
  const out = { text: '', marks: [] };
  const re = /\*\*(.+?)\*\*|~~(.+?)~~/g;
  let last = 0, m;
  const str = String(s || '');
  while ((m = re.exec(str))) {
    out.text += str.slice(last, m.index);
    const a = out.text.length;
    out.text += m[1] || m[2];
    out.marks.push({ a: a, b: out.text.length, em: !!m[1] });
    last = re.lastIndex;
  }
  out.text += str.slice(last);
  return out;
}
// 一個文字框放好幾段，每段自己的字級、顏色、對齊、段前距；強調字用 o.em（顏色）＋粗體
function kitText_(req, slide, id, box, paras, valign) {
  req.push({ createShape: { objectId: id, shapeType: 'TEXT_BOX', elementProperties: { pageObjectId: slide,
    size: { width: { magnitude: box[2], unit: 'PT' }, height: { magnitude: box[3], unit: 'PT' } },
    transform: { scaleX: 1, scaleY: 1, translateX: box[0], translateY: box[1], unit: 'PT' } } } });
  let text = '', at = [];
  // 段內換行拆成好幾段（同樣式，只有第一行有段前距）
  paras = [].concat.apply([], paras.filter(p => p && String(p.t || '') !== '')
    .map(p => String(p.t).split('\n').map((l, j) => Object.assign({}, p, { t: l || ' ', above: j ? 0 : p.above }))));
  paras.forEach((p, i) => {
    const r = kitRuns_(p.t);
    const a = text.length;
    text += r.text + (i < paras.length - 1 ? '\n' : '');
    at.push({ p: p, a: a, b: a + r.text.length, marks: r.marks.map(x => ({ a: a + x.a, b: a + x.b, em: x.em })) });
  });
  if (!text) return;
  req.push({ insertText: { objectId: id, text: text } });
  at.forEach(x => {
    const p = x.p, rng = { type: 'FIXED_RANGE', startIndex: x.a, endIndex: Math.max(x.b, x.a + 1) };
    if (x.b > x.a) req.push({ updateTextStyle: { objectId: id, textRange: { type: 'FIXED_RANGE', startIndex: x.a, endIndex: x.b }, fields: 'fontSize,bold,foregroundColor,fontFamily', style: {
      fontSize: { magnitude: p.size, unit: 'PT' }, bold: !!p.bold, fontFamily: p.font || 'Noto Serif TC',
      foregroundColor: { opaqueColor: { rgbColor: rgb_(p.color || KIT_S_.c.ink) } } } } });
    req.push({ updateParagraphStyle: { objectId: id, textRange: rng, fields: 'alignment,lineSpacing,spaceAbove,indentStart,indentFirstLine', style: {
      alignment: p.align || 'CENTER', lineSpacing: p.ls || 140, spaceAbove: { magnitude: p.above || 0, unit: 'PT' },
      indentStart: { magnitude: p.indent || 0, unit: 'PT' }, indentFirstLine: { magnitude: p.indent || 0, unit: 'PT' } } } });
    x.marks.forEach(m => req.push({ updateTextStyle: { objectId: id, textRange: { type: 'FIXED_RANGE', startIndex: m.a, endIndex: m.b },
      fields: m.em ? 'bold,foregroundColor' : 'strikethrough,foregroundColor',
      style: m.em ? { bold: true, foregroundColor: { opaqueColor: { rgbColor: rgb_(p.em || KIT_S_.c.gold) } } }
        : { strikethrough: true, foregroundColor: { opaqueColor: { rgbColor: rgb_(KIT_S_.c.strike) } } } } }));
  });
  req.push({ updateShapeProperties: { objectId: id, shapeProperties: { contentAlignment: valign || 'MIDDLE' }, fields: 'contentAlignment' } });
}
// 底圖：網址讀不到（例如還沒上傳到 GitHub Pages，回 404）時改用純色底，不讓整組圖卡失敗
function kitBg_(req, slide, file, W, H) {
  // 2026-10-25 封面不要圖片：file 為空就直接用純白底
  if (!file) { req.push({ updatePageProperties: { objectId: slide, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb_('#FFFFFF') } } } }, fields: 'pageBackgroundFill.solidFill.color' } }); return; }
  const url = kitUrl_(KIT_S_.d + file);
  if (!kitReachable_(url)) {
    console.error('底圖讀不到，改用純色底：' + url);
    req.push({ updatePageProperties: { objectId: slide, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb_('#F4EEE2') } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
    return;
  }
  req.push({ createImage: { objectId: slide + '_bg', url: url, elementProperties: { pageObjectId: slide,
    size: { width: { magnitude: W, unit: 'PT' }, height: { magnitude: H, unit: 'PT' } },
    transform: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0, unit: 'PT' } } } });
}
// 檢查底圖網址能不能讀（結果快取 5 分鐘）
function kitReachable_(url) {
  try {
    const cache = CacheService.getScriptCache(), k = 'rch_' + url.replace(/[^A-Za-z0-9]/g, '').slice(-200);
    const hit = cache.get(k);
    if (hit) return hit === '1';
    const ok = UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getResponseCode() === 200;
    cache.put(k, ok ? '1' : '0', 300);
    return ok;
  } catch (e) { return false; }
}
const KIT_ORN = '───────　◆　───────';

// 實心色塊（金色直條、細線）
function kitRect_(req, slide, id, x, y, w, h, color) {
  req.push({ createShape: { objectId: id, shapeType: 'RECTANGLE', elementProperties: { pageObjectId: slide,
    size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
    transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: y, unit: 'PT' } } } });
  req.push({ updateShapeProperties: { objectId: id, fields: 'shapeBackgroundFill,outline', shapeProperties: {
    shapeBackgroundFill: { solidFill: { color: { rgbColor: rgb_(color) } } }, outline: { propertyState: 'NOT_RENDERED' } } } });
}
// 大標字級：最長一行要放得下 width，整塊（含換行）不超過 maxH；回傳字級和估計高度（給左邊金色直條用）
// 2026-10-18 修正：中文字寬 1.05、英數字寬 0.55 分開計算（原本一律用字數，封面字數多時會超出）
function kitFit_(t, width, max, min, maxH) {
  const lines = String(t || '').replace(/\*\*|~~/g, '').split('\n');
  const units = l => Array.from(l).reduce((u, ch) => u + (/[\x20-\x7e]/.test(ch) ? 0.55 : 1.05), 0);
  const rows = sz => lines.reduce((n, l) => n + Math.max(1, Math.ceil(units(l) * sz / width)), 0);
  const widest = Math.max.apply(null, lines.map(units)) || 1;
  let size = Math.max(min, Math.min(max, Math.floor(width / widest)));
  while (size > min && rows(size) * size * 1.5 > maxH) size -= 2;   // 行距 150%
  return { size: size, h: rows(size) * size * 1.5 };
}
const KIT_EN = ['ONE', 'TWO', 'THREE'];

// 固定字級（2026-10-18 使用者指定：字體固定，不再依字數自動縮放）
function kitFixed_(size) { return { size: size, h: size * 1.5 * 2 }; }
// 暖光生活筆記版面（2026-10-18 依參考圖 IMG_0208／0209 重排）：雙層框、左上標籤＋短金線、右上頁碼與 SWIPE、字體固定、全部置左
function kitWarm_(kit, s, i, N, W, H, lab, en, right, main, bg) {
  const C = KIT_S_.c, num = ('0' + (i + 1)).slice(-2) + ' — ' + ('0' + N).slice(-2);
  const sp = t => String(t).replace(/\s+/g, '').split('').join(' ');   // 標籤一律拉開字距
  return { W: W, H: H, build: slide => {
    const req = [];
    kitBg_(req, slide, bg === undefined ? 'card_bg.jpg' : bg, W, H);
    kitFrame_(req, slide, slide + '_fo', 28, 28, W - 56, H - 56, C.gold, 1);     // 外框
    kitFrame_(req, slide, slide + '_fi', 35, 35, W - 70, H - 70, C.gold, 0.5);   // 內框（細）
    kitText_(req, slide, slide + '_lab', [82, 78, 320, 24], [
      { t: sp(lab), size: 15, bold: true, color: C.gold, font: 'Noto Sans TC', align: 'START' }], 'MIDDLE');
    kitRect_(req, slide, slide + '_ls', 75, 118, 60, 1, C.gold);                 // 標籤下短金線
    kitText_(req, slide, slide + '_no', [328, 82, 130, 24], [
      { t: num, size: 18, color: C.gold, font: 'Cormorant Garamond', align: 'END' }], 'MIDDLE');
    main(req, slide);
    kitRect_(req, slide, slide + '_fr', 75, 520, 390, 1, C.gold);               // 底部細線
    kitText_(req, slide, slide + '_ser', [75, 531, 260, 28], [
      { t: kit.series, size: 17, bold: true, color: C.ink, font: 'Noto Sans TC', align: 'START' }], 'MIDDLE');
    kitText_(req, slide, slide + '_sw', [328, 531, 130, 28], [
      { t: right, size: 17, color: C.gold, font: 'Cormorant Garamond', align: 'END' }], 'MIDDLE');
    kitText_(req, slide, slide + '_by', [75, 586, 390, 24], [
      { t: cardBy_(), size: 14, bold: true, color: C.ink, font: 'Noto Sans TC', align: 'START' }], 'MIDDLE');
    return req;
  } };
}
// 圖片（封面插圖）：讀不到就不放，不影響其他文字
function kitImg_(req, slide, id, file, x, y, w, h) {
  const url = kitUrl_(file);
  if (!kitReachable_(url)) { console.error('插圖讀不到，略過：' + url); return; }
  req.push({ createImage: { objectId: id, url: url, elementProperties: { pageObjectId: slide,
    size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
    transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: y, unit: 'PT' } } } });
}
// 細框（2026-10-18 依參考圖：外框金色、內框細線；weight 可調）
function kitFrame_(req, slide, id, x, y, w, h, color, weight) {
  req.push({ createShape: { objectId: id, shapeType: 'RECTANGLE', elementProperties: { pageObjectId: slide,
    size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
    transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: y, unit: 'PT' } } } });
  req.push({ updateShapeProperties: { objectId: id, fields: 'shapeBackgroundFill,outline', shapeProperties: {
    shapeBackgroundFill: { propertyState: 'NOT_RENDERED' },
    outline: { outlineFill: { solidFill: { color: { rgbColor: rgb_(color) } } }, weight: { magnitude: weight || 0.8, unit: 'PT' } } } } });
}
// 大標與下面幾段：置左；top 起排，底部以 498 為界（底線在 520）
function kitHeadBlock_(req, slide, head, fit, top, rest) {
  const C = KIT_S_.c;
  kitText_(req, slide, slide + '_main', [75, top, 420, 498 - top], [
    { t: head, size: fit.size, bold: true, color: C.ink, em: C.gold, ls: 125, align: 'START' }].concat(rest || []), 'TOP');
}

// 一張輪播圖卡（540×675，跟 3 張圖卡同尺寸）
function kitCardLayout_(kit, i) {
  const W = 540, H = 675, s = kit.slides[i], N = kit.slides.length, C = KIT_S_.c;
  const body = (t, o) => Object.assign({ t: t, size: 21, color: C.sub, ls: 145, above: 24, align: 'START', em: C.gold }, o || {});
  if (s.kind === 'cover') return kitCoverLayout_(kit, s, ('01 — ') + ('0' + N).slice(-2), W, H);
  if (s.kind === 'action') {
    const n = Math.max(0, '一二三'.indexOf(String(s.step || '').slice(-1)));
    // 2026-10-22 使用者：內頁文字跑版 → 字級不再固定，依字數縮到放得下（上限 46）
    const fit = kitFit_(s.head, 400, 46, 30, 170);
    return kitWarm_(kit, s, i, N, W, H, s.step || '動作', 'STEP ' + KIT_EN[n], 'NEXT  →', (req, slide) =>
      kitHeadBlock_(req, slide, s.head, fit, 128, [body(s.body)]));
  }
  if (s.kind === 'reason') {
    const fit = kitFit_(s.head, 400, 44, 28, 330);
    return kitWarm_(kit, s, i, N, W, H, s.label || '真正的原因', 'THE REASON', 'NEXT  →', (req, slide) =>
      kitHeadBlock_(req, slide, s.head, fit, 136, []));
  }
  if (s.kind === 'last') {
    const fit = kitFit_(s.head, 400, 46, 30, 210);
    return kitWarm_(kit, s, i, N, W, H, '寫在最後', 'TAKEAWAY', 'NEXT  →', (req, slide) => {
      kitText_(req, slide, slide + '_pre', [75, 128, 420, 110], [body(s.pre, { above: 0 })], 'TOP');
      kitHeadBlock_(req, slide, s.head, fit, 250, []);
    });
  }
  // 最後一張：整組只有這張引導留言（使用者 2026-10-16）
  const fit = kitFixed_(40);
  return kitWarm_(kit, s, i, N, W, H, '送你一份 PDF', 'FREE GUIDE', 'END', (req, slide) =>
    kitHeadBlock_(req, slide, s.head, fit, 128, [
      { t: '留 言 關 鍵 字', size: 16, bold: true, color: C.sub, font: 'Noto Sans TC', align: 'START', above: 24 },
      { t: kit.keyword.split('').join(' '), size: 64, bold: true, color: C.gold, align: 'START', above: 0, ls: 120 },
      body(s.sub, { size: 18, above: 6 })]));
}

// 自動平均斷行：避免最後一行只剩一兩個字（例如「舒適」），每行約 maxU 個中文字寬；逗號、句號等標點不放在行首
function balanceLines_(t, maxU) {
  const chars = Array.from(String(t || '').replace(/\n/g, ''));
  const w = ch => (/[\x20-\x7e]/.test(ch) ? 0.55 : 1);
  const total = chars.reduce((a, ch) => a + w(ch), 0);
  const n = Math.ceil(total / maxU);
  if (n <= 1) return chars.join('');
  const target = total / n;
  const out = []; let cur = '', acc = 0;
  chars.forEach(ch => {
    cur += ch; acc += w(ch);
    if (out.length < n - 1 && acc >= target * (out.length + 1)) { out.push(cur); cur = ''; }
  });
  out.push(cur);
  for (let i = 1; i < out.length; i++) {
    const m = out[i].match(/^[，。、！？；：,.!?;:」』）)》〉…—]+/);
    if (m) { out[i - 1] += m[0]; out[i] = out[i].slice(m[0].length); }
  }
  return out.filter(l => l).join('\n');
}
// 封面（2026-10-18 依參考圖）：標題固定 72、副標 21；只有標題加副標會壓到底線時，標題才往下縮（最小 52）
function kitCoverLayout_(kit, s, num, W, H) {
  // 2026-10-25 使用者：封面不要圖片，字要大，字數少的反骨金句；底色白
  const cat = String(kit.cat || kit.theme || '').replace(/分享|主題/g, '').trim(), C = KIT_S_.c;
  // 標題留在 140～380，副標接在下面，不碰到底部金線（y 520）
  const fit = kitFit_(s.head, 420, 96, 56, 240);
  const SUB = 20;
  return kitWarm_(kit, s, 0, Number(num.slice(-2)) || 7, W, H, '生活筆記・' + cat, KIT_S_.en || 'LIFE NOTES', 'SWIPE  →', (req, slide) => {
    kitHeadBlock_(req, slide, s.head, fit, 140, [{ t: balanceLines_(s.sub, 18), size: SUB, color: C.sub, ls: 150, above: 24, align: 'START', em: C.gold }]);
  }, null);
}

// 內文估算高度超過 maxH 時，字級與段距一起等比縮小（最小七成），不要壓到頁尾
function kitShrink_(paras, width, maxH) {
  const units = l => Array.from(l).reduce((u, ch) => u + (/[\x20-\x7e]/.test(ch) ? 0.55 : 1), 0);
  const list = paras.filter(p => p && String(p.t || '') !== '');
  const high = k => list.reduce((h, p) => h + (p.above || 0) * k + String(p.t).replace(/\*\*|~~/g, '').split('\n')
    .reduce((n, l) => n + Math.max(1, Math.ceil(units(l) * p.size * k / width)), 0) * p.size * k * (p.ls || 140) / 100 * 1.04, 0);
  let k = 1;
  while (k > 0.7 && high(k) > maxH) k -= 0.03;
  return k === 1 ? list : list.map(p => Object.assign({}, p, { size: Math.round(p.size * k * 10) / 10, above: (p.above || 0) * k }));
}
// PDF 實作手冊（A4 直式 595×842）
// 2026-10-18 重排：封面字體放大、整體置中；內頁所有文字置中，標題與段落對齊同一中線
function kitPdfLayouts_(kit) {
  const W = 595.28, H = 841.89, P = kit.pdf, X = 60, TW = 475, MID = W / 2, C = KIT_S_.c;
  const lbl = t => ({ t: '— ' + t, size: 16, bold: true, color: C.gold, font: 'Noto Sans TC', align: 'CENTER', above: 26 });
  const txt = (t, o) => Object.assign({ t: t, size: 19, color: C.soft, align: 'CENTER', ls: 165, above: 6, em: C.gold }, o || {});
  const lead = t => txt(t, { size: 21, color: C.ink, ls: 160, above: 0 });
  const note = n => n && (n.h || n.p) ? [lbl(n.h || '注意'), txt(n.p, { color: C.ink })] : [];
  const page = (n, small, title, paras) => ({ W: W, H: H, build: slide => {
    const req = [];
    kitBg_(req, slide, 'pdf_page.jpg', W, H);
    kitText_(req, slide, slide + '_sm', [X, 54, TW, 26], [{ t: small, size: 16, bold: true, color: C.gold, font: 'Noto Sans TC', align: 'CENTER' }], 'MIDDLE');
    kitText_(req, slide, slide + '_hd', [X, 84, TW, 84], [{ t: title, size: 36, bold: true, color: C.ink, align: 'CENTER', ls: 120 }], 'MIDDLE');
    kitRect_(req, slide, slide + '_rule', MID - 45, 176, 90, 1.5, C.gold);
    kitText_(req, slide, slide + '_bd', [X, 196, TW, 586], kitShrink_(paras, TW - 15, 572), 'TOP');
    kitText_(req, slide, slide + '_ft', [X, 788, TW, 24], [{ t: cardBy_() + '　　' + ('0' + n).slice(-2), size: 11, color: C.mute, font: 'Noto Sans TC', align: 'CENTER' }], 'MIDDLE');
    return req;
  } });
  const pts = list => [].concat.apply([], (list || []).map((x, i) => [
    { t: '0' + (i + 1) + '　' + (typeof x === 'string' ? x : x.h || ''), size: 21, bold: true, color: C.ink, align: 'CENTER', above: 20 }, txt(x.p, { ls: 155, above: 4 })]));
  const L = [];
  // 封面：字體放大（標題最大 92），整頁置中
  L.push({ W: W, H: H, build: slide => {
    const req = [];
    kitBg_(req, slide, 'pdf_cover.jpg', W, H);
    const fit = kitFit_(P.title + '。', 470, 92, 48, 380);
    kitText_(req, slide, slide + '_kick', [X, 150, TW, 34], [{ t: P.kicker, size: 20, bold: true, color: C.gold, font: 'Noto Sans TC', align: 'CENTER' }], 'MIDDLE');
    kitRect_(req, slide, slide + '_rule', MID - 45, 196, 90, 1.5, C.gold);
    kitText_(req, slide, slide + '_main', [X, 218, TW, 380], [
      { t: P.title + '。', size: fit.size, bold: true, color: C.ink, ls: 125, align: 'CENTER' }], 'MIDDLE');
    kitText_(req, slide, slide + '_intro', [X, 606, TW, 90], [{ t: P.intro, size: 22, color: C.soft, ls: 170, align: 'CENTER' }], 'TOP');
    kitText_(req, slide, slide + '_ft', [X, 740, TW, 26], [{ t: cardBy_(), size: 14, color: C.soft, font: 'Noto Sans TC', align: 'CENTER' }], 'MIDDLE');
    return req;
  } });
  const B = P.before;
  L.push(page(2, '開始之前', B.title || '真正的原因', [lead(B.lead)].concat(pts(B.points), note(B.note))));
  P.actions.forEach((a, i) => L.push(page(3 + i, a.step || ('動作' + '一二三'[i]), a.title, [lead(a.lead),
    lbl('示範'), txt((a.demo || []).join('\n'), { color: C.ink, size: 19 }), txt(a.demoNote),
    lbl('為什麼有用'), txt(a.why), lbl('練習'), txt(a.practice)].concat(note(a.warn)))));
  const CK = P.check;
  L.push(page(6, '自查', CK.title, [lead(CK.lead)].concat((CK.items || []).slice(0, 6).map((t, i) =>
    ({ t: '☐　' + t, size: 20, bold: true, color: C.ink, align: 'CENTER', above: 22, ls: 155 })), note(CK.note))));
  const F = P.final;
  L.push(page(7, '最後', F.title, pts(F.steps).concat([{ t: '──────', size: 12, color: C.gold, align: 'CENTER', above: 34 },
    { t: F.close, size: 30, bold: true, color: C.ink, ls: 150, above: 14, align: 'CENTER' }])));
  return L;
}

// 畫 7 張圖卡＋PDF，存到雲端硬碟（PDF 設成知道連結的人都能看，才能轉給留言的人）
function kitMake_(kit) {
  REPORT_ERR_ = '';
  KIT_S_ = kitStyle_(kit.style);
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm');
  const names = kit.slides.map((x, i) => '名單包_' + kit.series + '_' + stamp + '_' + (i + 1) + '.png');
  const pdfName = '《' + kit.series + '》（' + kit.keyword + '）.pdf';
  // 有 PDF 手冊：圖卡和 PDF 各畫一份；沒有：同一份簡報畫 7 張，整份匯出成 PDF
  const out = kit.pdf ? { pngs: layoutPngs_(kit.slides.map((x, i) => kitCardLayout_(kit, i)), names), pdf: null } : layoutDeck_(kit.slides.map((x, i) => kitCardLayout_(kit, i)), (pid, slides) => ({
    pngs: slides.map((id, i) => {
      const th = slidesApi_('get', '/' + pid + '/pages/' + id + '/thumbnail?thumbnailProperties.mimeType=PNG&thumbnailProperties.thumbnailSize=LARGE');
      return netFetch_(th.contentUrl).getBlob().setName('名單包_' + kit.series + '_' + stamp + '_' + (i + 1) + '.png');
    }),
    pdf: netFetch_('https://docs.google.com/presentation/d/' + pid + '/export/pdf', {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName('《' + kit.series + '》（' + kit.keyword + '）.pdf'),
  })) || { pngs: [], pdf: null };
  if (kit.pdf) out.pdf = layoutPdf_(kitPdfLayouts_(kit), pdfName) || null;
  const pngs = out.pngs, pdf = out.pdf;
  let pdfUrl = '', files = [];
  try {
    const it = DriveApp.getFoldersByName(KIT_FOLDER);
    const dir = it.hasNext() ? it.next() : DriveApp.createFolder(KIT_FOLDER);
    files = pngs.map(png => dir.createFile(png.copyBlob().setName(png.getName())));
    if (pdf) {
      const f = dir.createFile(pdf);
      f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      pdfUrl = 'https://drive.google.com/file/d/' + f.getId() + '/view';
      try { oaRemember_(kit.keyword, pdfUrl, kit.series); } catch (e) { console.error(e); }   // 官方 LINE 傳這個關鍵字就自動回 PDF
    }
  } catch (e) { console.error('名單包存檔失敗：' + e.message); }
  igRemember_(files, stratHead_() + '｜' + kit.cat2 + '\n\n' + postText_(kit));
  return { pngs: pngs, files: files, pdf: pdf, pdfUrl: pdfUrl, err: pngs.length && pdf ? '' : REPORT_ERR_ || '簡報畫圖失敗' };
}
function kitDoneText_(kit, r) {
  return ['📕 《' + kit.series + '》', '',
    r.pngs.length ? '🖼️ 7 張圖卡在下面，長按存到相簿。' : '🖼️ 圖卡這次沒畫出來：' + r.err, '',
    r.pdfUrl ? '📄 PDF 資料連結：' + r.pdfUrl + '\n有人留言「' + kit.keyword + '」，就傳這個連結給他。' : '📄 PDF 這次沒做出來：' + r.err].join('\n');
}

// 按了主題後真正開始做：寫內容（AI）→ 交給各平台畫圖、送出；寫失敗就回錯誤訊息
function kitRun_(deliver) {
  const k = KIT_PENDING_.split('|'); KIT_PENDING_ = '';
  if (!k[0]) return null;
  try {
    const w = kitWrite_(k[0]);
    if (!LAST_KIT_) return w;
    LAST_KIT_.style = k[1] || '';
    logChat_('assistant', String(w.text || w).slice(0, 2000));
    deliver();
    return null;
  } finally { busyEnd_('KIT_BUSY'); }
}
// LINE／Telegram：按了主題先回「製作中」，真正的製作交給另一次執行（觸發條件），
// 不跟收訊息擠同一次執行的 6 分鐘上限；被中斷時，每 5 分鐘的提醒檢查會補發通知
function kitQueue_(platform, to) {
  const job = { k: KIT_PENDING_, p: platform, to: String(to), at: Date.now() };
  KIT_PENDING_ = '';
  if (!job.k) return;
  setProp_('KIT_JOB', JSON.stringify(job));
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'kitJob').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('kitJob').timeBased().after(1000).create();
}
function kitJob_body() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'kitJob').forEach(t => ScriptApp.deleteTrigger(t));
  let job = null;
  try { job = JSON.parse(prop_('KIT_JOB') || 'null'); } catch (e) { job = null; }
  setProp_('KIT_JOB', '');
  if (!job || !job.k) return;
  setProp_('KIT_RUN', JSON.stringify({ p: job.p, to: job.to, at: Date.now() }));
  const tell = (text, buttons) => job.p === 'line'
    ? lineApi_('push', { to: job.to, messages: withQuick_([{ type: 'text', text: text }], buttons || [[KIT_BTN]]) }, { allow: true })
    : tgSend_(job.to, { text: text, buttons: buttons || [[KIT_BTN]] });
  try {
    if (job.p === 'line') { LINE_MODE_ = true; CURRENT_TG_CHAT_ = ''; } else { LINE_MODE_ = false; CURRENT_TG_CHAT_ = job.to; }
    KIT_PENDING_ = job.k;
    const fail = kitRun_(() => job.p === 'line' ? kitLine_(job.to) : kitTg_(job.to));
    if (fail) tell(String(fail.text || fail), fail.buttons);
  } catch (err) {
    console.error('7張＋PDF 失敗：' + err.message);
    tell('📕 這次沒做出來（' + String(err.message).slice(0, 120) + '），再按一次試試看。');
  } finally {
    setProp_('KIT_RUN', '');
  }
}
// 做到一半被系統中斷（超過 6 分鐘）就不會有任何回覆：提醒檢查時發現就補一則通知
function kitWatch_() {
  let run = null;
  try { run = JSON.parse(prop_('KIT_RUN') || 'null'); } catch (e) { run = null; }
  if (!run || Date.now() - run.at < 7 * 60 * 1000) return;
  setProp_('KIT_RUN', '');
  const text = '📕 剛剛的 7張＋PDF 做太久被系統中斷了，沒有做出來。請再按一次主題試試看。';
  if (run.p === 'line') lineApi_('push', { to: run.to, messages: withQuick_([{ type: 'text', text: text }]) }, { allow: true });
  else tgSend_(run.to, text);
}
// LINE：按下去先回「製作中」，做好再推播（圖卡、文案、PDF 連結），避免回覆逾時
function kitLine_(to) {
  const kit = LAST_KIT_; LAST_KIT_ = null;
  if (!kit) return;
  const r = kitMake_(kit);
  const imgs = r.files.map(f => {
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const url = 'https://lh3.googleusercontent.com/d/' + f.getId();
    return { type: 'image', originalContentUrl: url, previewImageUrl: url };
  });
  const send = msgs => lineApi_('push', { to: to, messages: msgs }, { allow: true, noFallback: true });   // 失敗時下面會把整組改傳 Telegram，不要重複送
  let code = imgs.length ? send(imgs.slice(0, 5)) : 200;
  if (code === 200) code = send(withQuick_(imgs.slice(5).concat([{ type: 'text', text: (stratHead_() + '｜' + kit.cat2 + '\n\n' + postText_(kit)).slice(0, 5000) },
    { type: 'text', text: kitDoneText_(kit, r) }]).slice(0, 5), [[KIT_BTN, STRAT_SWITCH]].concat(igReady_() ? [[IG_BTN]] : [], MENU)));
  if (code !== 200) kitLineFallback_(kit, r, code);
}
// LINE 推播送不出去（最常見是免費方案每月推播則數用完，LINE 回 429）：改傳到 Telegram，並說明原因
function kitLineFallback_(kit, r, code) {
  const why = code === 429 ? 'LINE 這個月的推播則數用完了' : 'LINE 推播失敗（' + code + '）';
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (!tg) return;
  LINE_MODE_ = false; CURRENT_TG_CHAT_ = tg;
  tgSend_(tg, '📕 ' + why + '，名單包改傳到這裡。');
  kitTgSend_(tg, kit, r);
}
// Telegram：7 張一組相簿＋PDF 檔
function kitTg_(chatId) {
  const kit = LAST_KIT_; LAST_KIT_ = null;
  if (!kit) return false;
  tgApi_('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
  kitTgSend_(chatId, kit, kitMake_(kit));
  return true;
}
function kitTgSend_(chatId, kit, r) {
  if (r.pngs.length) {
    const payload = { chat_id: String(chatId), media: JSON.stringify(r.pngs.map((p, i) => ({ type: 'photo', media: 'attach://p' + i, caption: i ? '' : '📕 《' + kit.series + '》' }))) };
    r.pngs.forEach((p, i) => { payload['p' + i] = p; });
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendMediaGroup', { method: 'post', muteHttpExceptions: true, payload: payload });
    if (res.getResponseCode() !== 200) { console.error('Telegram 7 張圖卡失敗：' + res.getContentText()); tgSend_(chatId, '7 張圖卡沒傳成功' + (r.files.length ? '，已存在雲端硬碟「' + KIT_FOLDER + '」。' : '，再按一次主題試試看。')); }
  }
  if (r.pdf) {
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendDocument', { method: 'post', muteHttpExceptions: true,
      payload: { chat_id: String(chatId), document: r.pdf, caption: '有人留言「' + kit.keyword + '」，把這份 PDF 轉給他。' } });
    if (res.getResponseCode() !== 200) console.error('Telegram PDF 失敗：' + res.getContentText());
  }
  tgSend_(chatId, { text: (stratHead_() + '｜' + kit.cat2 + '\n\n' + postText_(kit)).slice(0, 4000) });
  tgSend_(chatId, { text: kitDoneText_(kit, r), buttons: [[KIT_BTN, STRAT_SWITCH]].concat(igReady_() ? [[IG_BTN]] : [], MENU) });
}
// 對話頁：7 張圖直接顯示，PDF 給連結
function kitTalk_() {
  const kit = LAST_KIT_; LAST_KIT_ = null;
  if (!kit) return '';
  const r = kitMake_(kit);
  ASK_IMGS_ = r.pngs.map(png => 'data:image/png;base64,' + Utilities.base64Encode(png.getBytes()));
  ASK_SHOW_ = stratHead_() + '｜' + kit.cat2 + '\n\n' + postText_(kit) + '\n\n' + kitDoneText_(kit, r);
  return ASK_IMGS_[0] || '';
}

/* ============ 案例庫（Telegram 圖片／影片／文字） ============ */
// Telegram 機器人看不到你以前的聊天紀錄，所以案例要「轉傳給小乖」才會進案例庫；
// 存的是 Telegram 的 file_id（檔案還是在 Telegram 上），找到時小乖直接把原圖／原影片再傳給你
const CASE_SHEET = '案例庫';
const CASE_CAT_SHEET = '案例分類';
// 預設分類；之後可以直接改試算表「案例分類」分頁（一列一個），或打「改分類 新名字」新增
const CASE_CATS = ['見證案例', '使用前後對比', '產品介紹', '試算報表', '課程活動', '其他'];
const CASE_HEAD = ['時間', '分類', '類型', '產品', '人物', '說明文字', 'AI 摘要', '關鍵字', '來源', 'file_id', '雲端硬碟'];
const CASE_ICON = { photo: '🖼️', video: '🎬', animation: '🎞️', document: '📄', text: '📝' };
let CURRENT_TG_CHAT_ = '';
let IMG_NOT_ORDER_ = false;   // 沒寫說明的圖片看起來不是訂單／明細表

function caseSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(CASE_SHEET);
  if (sh && sh.getLastRow() >= 1 && sh.getRange(1, 2).getValue() !== '分類') {
    sh.setName(CASE_SHEET + '（舊）');   // 舊格式先改名保留，資料下面會搬過來
    sh = null;
  }
  if (!sh) {
    sh = ss.insertSheet(CASE_SHEET);
    sh.appendRow(CASE_HEAD);
    sh.setFrozenRows(1);
  }
  if (sh.getRange(1, 11).getValue() !== '雲端硬碟') sh.getRange(1, 11).setValue('雲端硬碟');   // 舊表補上欄位
  migrateOldCases_(ss, sh);
  newestFirst_(sh, CASE_HEAD.length);
  return sh;
}

// 舊版案例庫（時間｜類型｜file_id｜說明文字｜AI 描述｜來源）搬進新的案例庫，只搬一次
function migrateOldCases_(ss, sh) {
  if (prop_('CASE_OLD_MIGRATED')) return;
  const old = ss.getSheetByName(CASE_SHEET + '（舊）');
  if (old && old.getLastRow() > 1) {
    const have = {};
    if (sh.getLastRow() > 1) sh.getRange(2, 10, sh.getLastRow() - 1, 1).getValues().forEach(r => { if (r[0]) have[r[0]] = 1; });
    const rows = old.getRange(2, 1, old.getLastRow() - 1, 6).getValues()
      .filter(r => (r[2] || r[3]) && !(r[2] && have[r[2]]))
      .map(r => [r[0], '其他', String(r[1] || 'photo'), '', '', String(r[3] || ''), String(r[4] || '').slice(0, 300), '', String(r[5] || ''), String(r[2] || ''), ''])   // 要跟 CASE_HEAD 一樣 11 欄，少一欄會整批寫不進去
      .sort((a, b) => (b[0] instanceof Date ? b[0].getTime() : 0) - (a[0] instanceof Date ? a[0].getTime() : 0));
    if (rows.length) {
      const last = sh.getLastRow();
      sh.getRange(last + 1, 1, rows.length, CASE_HEAD.length).setValues(rows);   // 舊的接在最下面
    }
  }
  setProp_('CASE_OLD_MIGRATED', '1');
}

function caseCats_() {
  const ss = ss_();
  let sh = ss.getSheetByName(CASE_CAT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CASE_CAT_SHEET);
    sh.appendRow(['分類（一列一個，可以自己改）']);
    CASE_CATS.forEach(c => sh.appendRow([c]));
  }
  const n = sh.getLastRow() - 1;
  const cats = [];
  (n > 0 ? sh.getRange(2, 1, n, 1).getValues() : []).forEach(r => {
    const c = String(r[0]).replace(/^🗂️\s*/, '').trim();
    if (c && cats.indexOf(c) < 0) cats.push(c);   // 重複的只算一次
  });
  if (!cats.length) CASE_CATS.forEach(c => cats.push(c));
  if (cats.indexOf('其他') < 0) cats.push('其他');   // 一定留「其他」接沒地方放的案例
  syncCaseCats_(cats);
  return cats;
}

// 「案例分類」分頁改過時，案例跟著改：同一列換了名字＝改名；被刪掉的分類，裡面的案例移到「其他」
function syncCaseCats_(cats) {
  const key = JSON.stringify(cats);
  const prevRaw = prop_('CASE_CATS_PREV');
  if (prevRaw === key) return;
  let prev = [];
  try { prev = JSON.parse(prevRaw || '[]'); } catch (e) { prev = []; }
  const map = {};
  prev.forEach((p, i) => {
    if (cats.indexOf(p) >= 0) return;
    map[p] = (i < cats.length && prev.indexOf(cats[i]) < 0) ? cats[i] : '其他';
  });
  const sh = ss_().getSheetByName(CASE_SHEET);
  if (sh && sh.getLastRow() > 1 && sh.getRange(1, 2).getValue() === '分類') {
    const rng = sh.getRange(2, 2, sh.getLastRow() - 1, 1);
    let changed = false;
    const vals = rng.getValues().map(r => {
      const c = String(r[0] || '').trim();
      const to = c === TEXT_CAT ? c : map[c] || (cats.indexOf(c) < 0 ? '其他' : c);
      if (to !== r[0]) changed = true;
      return [to];
    });
    if (changed) rng.setValues(vals);
  }
  setProp_('CASE_CATS_PREV', key);
}

function writeCaseCats_(cats) {
  const sh = ss_().getSheetByName(CASE_CAT_SHEET);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 1).clearContent();
  sh.getRange(2, 1, cats.length, 1).setValues(cats.map(c => [c]));
}

// 「新增分類 X」「分類改名 舊 新」「刪除分類 X」：分類表和案例一起改，不會留下舊的
function editCaseCat_(op, a, b) {
  const cats = caseCats_();
  if (op === 'add') {
    if (cats.indexOf(a) >= 0) return '【' + a + '】已經有了。';
    cats.splice(Math.max(0, cats.indexOf('其他')), 0, a);
    writeCaseCats_(cats); syncCaseCats_(cats);
    return '✅ 已新增分類【' + a + '】';
  }
  if (cats.indexOf(a) < 0) return '沒有【' + a + '】這個分類。現在的分類：' + cats.join('、');
  if (op === 'rename') {
    if (cats.indexOf(b) >= 0) return mergeCaseCat_(cats, a, b);
    cats[cats.indexOf(a)] = b;
    writeCaseCats_(cats); syncCaseCats_(cats);
    return '✅ 【' + a + '】已改名成【' + b + '】，裡面的案例也一起改了。';
  }
  if (a === '其他') return '「其他」要留著放沒分到的案例，不能刪喔。';
  return mergeCaseCat_(cats, a, '其他', '🗑️ 已刪除分類【' + a + '】，裡面的案例移到【其他】。');
}

function mergeCaseCat_(cats, from, to, msg) {
  const rest = cats.filter(c => c !== from);
  const sh = ss_().getSheetByName(CASE_SHEET);
  if (sh && sh.getLastRow() > 1) {
    const rng = sh.getRange(2, 2, sh.getLastRow() - 1, 1);
    rng.setValues(rng.getValues().map(r => [String(r[0]).trim() === from ? to : r[0]]));
  }
  writeCaseCats_(rest);
  setProp_('CASE_CATS_PREV', JSON.stringify(rest));
  return msg || '✅ 【' + from + '】已併進【' + to + '】。';
}

// 請 AI 分類並整理：分類、產品編號、人物、一句摘要、關鍵字（圖片用 low 解析度，便宜）
function classifyCase_(type, text, imageUrl, cats) {
  const sys = '你幫使用者整理「案例庫」，讓資料多了也好找。只輸出 JSON：'
    + '{"category":"","products":[],"people":[],"summary":"","keywords":[]}。'
    + 'category 只能從這些挑一個：' + cats.join('、') + '。'
    + 'products 是看得到的產品編號或品名（例如 211、777Q、2711AB、火山甘露）；people 是人名或稱呼（例如 張小姐）；'
    + 'summary 用繁體中文一句話（30 字內）說這是什麼；keywords 5～8 個，方便日後搜尋。看不出來的留空，不要編。';
  const parts = [{ type: 'text', text: '類型：' + type + (text ? '\n內容／說明：' + text : '') }];
  if (imageUrl) parts.push({ type: 'image_url', image_url: { url: imageUrl, detail: 'low' } });
  const raw = callOpenAI_(sys, [{ role: 'user', content: parts }], true);
  let j;
  try { j = JSON.parse(String(raw).replace(/^```(?:json)?\s*|\s*```$/g, '')); }
  catch (e) { j = { summary: String(raw).slice(0, 60) }; }
  if (cats.indexOf(j.category) < 0) j.category = '其他';
  ['products', 'people', 'keywords'].forEach(k => { if (!Array.isArray(j[k])) j[k] = []; });
  j.summary = String(j.summary || '');
  return j;
}

function saveTgCase_(msg, photoId, video, doc, caption) {
  let type = 'text', fid = '', thumb = '';
  if (video) { type = msg.video ? 'video' : msg.animation ? 'animation' : 'document'; fid = video.file_id; thumb = (video.thumbnail || video.thumb || {}).file_id || ''; }
  else if (photoId) { type = doc ? 'document' : 'photo'; fid = photoId; thumb = photoId; }
  let text = String(caption || (type === 'text' ? msg.text || '' : '')).trim();
  const fname = video && video.file_name ? String(video.file_name).replace(/\.[^.]+$/, '') : '';
  if (fname && text.indexOf(fname) < 0) text = (text ? text + ' ' : '') + '〔' + fname + '〕';
  if (type === 'text' && !text) return '這則沒有內容可以存。';
  const o = msg.forward_origin || {};
  const src = (o.chat && o.chat.title) || (o.sender_user && o.sender_user.first_name) || o.sender_user_name
    || (msg.forward_from_chat && msg.forward_from_chat.title) || (msg.forward_from && msg.forward_from.first_name) || '';
  return storeCase_(type, text, fid, () => thumb ? tgImage_(thumb) : '', src);
}

// 存一筆案例：說明有「#分類」或按了「➕ 新增見證」就用那個分類，否則讓 AI 分類
function storeCase_(type, text, fid, imgFn, src, force) {
  const cats = caseCats_();
  // 說明裡寫「#見證案例」就直接用這個分類
  let forced = force || casePending_();
  const tag = text.match(/#(\S+)/);
  if (tag && cats.indexOf(tag[1]) >= 0) { forced = tag[1]; text = text.replace(tag[0], '').trim(); }
  let info = { category: forced || '其他', products: [], people: [], summary: '', keywords: [] };
  try {
    info = classifyCase_(type, text, imgFn() || '', cats);
    if (forced) info.category = forced;
  } catch (e) { console.error('案例分類失敗：' + e.message); }
  const join = a => (Array.isArray(a) ? a : []).map(String).filter(Boolean).join('、');
  if (type === 'text') info.category = TEXT_CAT;
  const row = withLock_(() => {
    const sh = caseSheet_();
    const now = new Date();
    prependRow_(sh, [now, info.category, type, join(info.products), join(info.people), text, String(info.summary || ''), join(info.keywords), src, fid]);
    return now.getTime();
  });
  setProp_('CASE_LAST_TIME', String(row));
  if (type === 'video') setProp_('TK_LAST_VIDEO', JSON.stringify({ fid: fid, at: Date.now() }));   // 「TK影片」用：最近一支影片
  const NAME = { photo: '圖片', video: '影片', animation: '動圖', document: '檔案', text: '文字' };
  const tags = [join(info.products), join(info.people)].filter(Boolean).join('｜');
  if (type === 'text') return {   // 純文字固定放【文字】，不給改分類按鈕
    text: '📁 已存進【' + TEXT_CAT + '】' + (info.summary || text ? '\n' + String(info.summary || text).replace(/\s+/g, ' ').slice(0, 60) : '')
      + (tags ? '\n🏷️ ' + tags : '') + '\n要改說明按「✏️ 改說明」；不要了按「🗑️ 刪除見證」',
    buttons: [['✏️ 改說明', '🗑️ 刪除見證']],
  };
  return {
    text: '📁 已存進【' + info.category + '】（' + NAME[type] + '）'
      + (info.summary || text ? '\n' + String(info.summary || text).replace(/\s+/g, ' ').slice(0, 60) : '')
      + (tags ? '\n🏷️ ' + tags : '')
      + '\n要改說明按「✏️ 改說明」；不要了按「🗑️ 刪除見證」；分錯了按下面的分類就能改',
    buttons: [['✏️ 改說明', '🗑️ 刪除見證']].concat(chunk_(cats.filter(c => c !== info.category).map(c => '改分類 ' + c), 2).slice(0, 4)),
  };
}

function chunk_(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }

// 「改分類 見證案例」：改最近存的那一筆；分類不存在就新增
function recatCase_(name) {
  const t = Number(prop_('CASE_LAST_TIME'));
  const sh = ss_().getSheetByName(CASE_SHEET);
  const n = sh ? Math.min(sh.getLastRow() - 1, 50) : 0;
  const idx = n > 0 && t ? sh.getRange(2, 1, n, 1).getValues().findIndex(r => r[0] instanceof Date && r[0].getTime() === t) : -1;
  if (idx < 0) return '找不到剛剛存的案例。';
  const cats = caseCats_();
  if (cats.indexOf(name) < 0) return { text: '沒有【' + name + '】這個分類，選一個現有的；要新的分類請打「新增分類 ' + name + '」。', buttons: chunk_(cats.map(c => '改分類 ' + c), 2).slice(0, 5) };
  sh.getRange(idx + 2, 2).setValue(name);
  return '✅ 已改成【' + name + '】';
}

// 「➕ 新增見證」按下後 10 分鐘內傳的圖片、影片都存成這個分類
// LINE 沒按試算就傳的圖片：給這三個選擇
const LINE_IMG_BTNS = [['📋 試算這張', '💬 存成見證'], ['🖼️ 看圖說明']];
function lineImgPick_(flat) {
  const m = flat.match(/^(試算這張|存成見證|看圖說明)$/);
  if (!m) return null;
  const v = String(prop_('LINE_LAST_IMG') || '').split('|');
  if (!v[0] || Date.now() - Number(v[1]) > 30 * 60 * 1000) return '找不到剛剛的圖片了，請再傳一次。';
  setProp_('LINE_LAST_IMG', '');
  try {
    if (m[1] === '存成見證') return saveLineCase_(v[0], 'image', caseCats_().indexOf('見證案例') >= 0 ? '見證案例' : '其他');
    return image_(m[1] === '試算這張' ? '試算' : '幫我看這張圖，說明內容', lineImage_(v[0]));
  } catch (e) { console.error(e); return '圖片讀取失敗（LINE 的圖片放太久會拿不到），請再傳一次。'; }
}

function casePending_() {
  return Number(prop_('CASE_UNTIL')) > Date.now() ? prop_('CASE_PENDING') || '' : '';
}

// LINE 傳來的案例圖片／影片存雲端硬碟「小乖案例庫」，設成知道連結的人都能看，LINE 才能再傳出來分享
// file_id 欄存「drive:檔案ID」（影片是「drive:影片ID|預覽圖ID」）
const CASE_FOLDER = '小乖案例庫';
function caseFolder_() {
  const it = DriveApp.getFoldersByName(CASE_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CASE_FOLDER);
}
function saveLineCase_(messageId, type, forced) {
  const folder = caseFolder_();
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss');
  const put = (blob, name) => {
    const f = folder.createFile(blob.setName(name));
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return f.getId();
  };
  const blob = lineContent_(messageId);
  let fid = 'drive:' + put(blob, '案例_' + stamp + (type === 'video' ? '.mp4' : '.jpg')), img = null;
  if (type === 'video') {
    try {
      const res = netFetch_('https://api-data.line.me/v2/bot/message/' + messageId + '/content/preview', {
        headers: { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') }, muteHttpExceptions: true });
      if (res.getResponseCode() === 200) { img = res.getBlob(); fid += '|' + put(img.copyBlob(), '案例_' + stamp + '_預覽.jpg'); }
    } catch (e) { console.error('影片預覽圖失敗：' + e.message); }
  } else img = blob;
  return storeCase_(type === 'video' ? 'video' : 'photo', '', fid, () => img ? dataUrl_(img) : '', 'LINE', forced);
}
// Telegram 存的圖片／影片：第一次在 LINE 看時從 Telegram 下載一份放雲端硬碟（記在「雲端硬碟」欄），之後兩邊共用
function caseDrive_(c) {
  if (/^drive:/.test(c.fid)) return c.fid;
  if (c.drive) return c.drive;
  if (!c.fid || ['photo', 'video', 'animation'].indexOf(c.type) < 0) return '';
  try {
    const info = JSON.parse(tgApi_('getFile', { file_id: c.fid }));
    if (!info.ok) return '';   // Telegram 只能下載 20MB 以內的檔案
    const res = netFetch_('https://api.telegram.org/file/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + info.result.file_path, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return '';
    const ext = c.type === 'photo' ? '.jpg' : '.mp4';
    const f = caseFolder_().createFile(res.getBlob().setName('案例_TG_' + Utilities.formatDate(new Date(c.time || Date.now()), TZ, 'yyyyMMdd_HHmmss') + ext));
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    c.drive = 'drive:' + f.getId();
    setCaseCol_(c, 11, c.drive);
    return c.drive;
  } catch (e) { console.error('Telegram 案例複製到雲端硬碟失敗：' + e.message); return ''; }
}
const driveIds_ = fid => String(fid).slice(6).split('|');
const driveImg_ = id => 'https://lh3.googleusercontent.com/d/' + id;
const driveFile_ = id => 'https://drive.usercontent.google.com/download?id=' + id + '&export=download';
// 瀏覽案例時，雲端硬碟裡的圖片／影片在 LINE 直接傳出來（一次最多 4 個）
let CASE_LINE_ = [];
// 對話頁：案例做成卡片（縮圖可點開原檔＋說明＋分享到 LINE），不要只丟一串點不了的網址（使用者 2026-10-16）
let TALK_CASES_ = [];
function talkCase_(c, d) {
  const ids = d ? driveIds_(d) : [];
  const KIND = { photo: '圖片', video: '影片', animation: '動圖', document: '檔案', text: '文字' };
  return { k: caseKey_(c), type: c.type, kind: KIND[c.type] || '', cat: c.type === 'text' ? TEXT_CAT : c.cat,
    day: c.time instanceof Date ? Utilities.formatDate(c.time, TZ, 'M/d') : '',
    cap: String(c.summary || c.text || '').replace(/\s+/g, ' ').slice(0, 120), text: String(c.text || c.summary || '').trim().slice(0, 500),
    tags: [c.products, c.people].filter(Boolean).join('｜'),
    thumb: !ids.length ? '' : c.type === 'photo' ? driveImg_(ids[0]) : ids[1] ? driveImg_(ids[1]) : 'https://drive.google.com/thumbnail?id=' + ids[0] + '&sz=w480',
    link: ids.length ? 'https://drive.google.com/file/d/' + ids[0] + '/view' : '' };
}
function caseStars_() { try { return JSON.parse(prop_('CASE_STARS') || '[]'); } catch (e) { return []; } }
function wallApi_(b) {
  if (b.action === 'caseStar') {
    const st = caseStars_().filter(k => k !== String(b.k));
    if (b.on) st.unshift(String(b.k));
    setProp_('CASE_STARS', JSON.stringify(st.slice(0, 200)));
    return { ok: true };
  }
  const list = allCases_(), stars = caseStars_();
  if (b.action === 'caseDel') {   // 見證庫打勾多筆刪除（頁面上先確認過）
    const ks = [].concat(b.ks || []).map(String);
    const pick = list.filter(c => ks.indexOf(String(caseKey_(c))) >= 0).sort((x, y) => y.row - x.row);   // 從下面刪，列號才不會亂
    const n = withLock_(() => {
      const sh = ss_().getSheetByName(CASE_SHEET);
      let k = 0;
      pick.forEach(c => {
        const cell = sh && c.row && sh.getRange(c.row, 1).getValue();
        if (cell instanceof Date && c.time instanceof Date && cell.getTime() === c.time.getTime()) { sh.deleteRow(c.row); k++; }
      });
      return k;
    });
    pick.forEach(c => [c.fid, c.drive].filter(x => /^drive:/.test(x)).forEach(d => driveIds_(d).forEach(id => {
      try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {}   // 30 天內還能從垃圾桶救回
    })));
    const gone = pick.map(c => String(caseKey_(c)));
    setProp_('CASE_STARS', JSON.stringify(stars.filter(k => gone.indexOf(k) < 0)));
    return { ok: true, n: n };
  }
  if (b.action === 'caseLink') {   // 還沒放進雲端硬碟的 Telegram 檔案：現在複製；超過 20MB 就改傳到主人的 Telegram
    const c = list.find(x => String(caseKey_(x)) === String(b.k));
    if (!c) return { ok: false, error: '找不到這一則了，可能已經刪掉。' };
    const d = caseDrive_(c);
    if (d) return { ok: true, item: talkCase_(c, d) };
    const tg = prop_('TG_OWNER_CHAT_ID');
    if (tg && prop_('TELEGRAM_BOT_TOKEN')) {
      try { if (JSON.parse(sendTgCase_(tg, c) || '{}').ok) return { ok: true, tg: true }; } catch (e) { console.error(e.message); }
    }
    return { ok: false, error: '這個檔案超過 20MB，沒辦法做成連結，Telegram 也沒送成功。' };
  }
  const items = list.map(c => {
    const media = ['photo', 'video', 'animation'].indexOf(c.type) >= 0, d = /^drive:/.test(c.fid) ? c.fid : c.drive;
    const it = talkCase_(c, media && d ? d : '');
    it.star = stars.indexOf(String(it.k)) >= 0;
    it.t = c.time instanceof Date ? c.time.getTime() : 0;
    it.products = c.products; it.people = c.people; it.kw = c.keywords;
    it.need = media && !d;   // 要先按一下才產生連結
    return it;
  });
  return { ok: true, items: items, cats: caseCats_() };
}
function caseLine_() { const m = CASE_LINE_; CASE_LINE_ = []; return m; }
function lineCaseMsg_(c, d) {
  const ids = driveIds_(d);
  if (c.type !== 'photo') return { type: 'video', originalContentUrl: driveFile_(ids[0]),
    previewImageUrl: ids[1] ? driveImg_(ids[1]) : 'https://yb131419.github.io/Tezhu/xiaoguai.jpg' };   // 沒有預覽圖就用小乖頭像
  return { type: 'image', originalContentUrl: driveImg_(ids[0]), previewImageUrl: driveImg_(ids[0]) };
}

function allCases_() {
  caseCats_();               // 分類表改過的話，案例的分類先跟著改
  const sh = caseSheet_();   // 會順便把舊版案例搬過來
  if (!sh || sh.getLastRow() < 2 || sh.getRange(1, 2).getValue() !== '分類') return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, CASE_HEAD.length).getValues().map((r, i) => ({ row: i + 2, drive: String(r[10] || ''),
    time: r[0], cat: String(r[1] || '其他'), type: String(r[2]), products: String(r[3] || ''), people: String(r[4] || ''),
    text: String(r[5] || ''), summary: String(r[6] || ''), keywords: String(r[7] || ''), src: String(r[8] || ''), fid: String(r[9] || ''),
  }));   // 工作表本來就是新的在上面
}

function findCases_(words) {
  const all = allCases_().map(c => ({ c: c, s: [c.cat, c.products, c.people, c.text, c.summary, c.keywords, c.src].join(' ').toLowerCase() }));
  const exact = all.filter(x => words.every(w => x.s.indexOf(w) >= 0)).map(x => x.c);
  if (exact.length) return exact;
  // 找不到完全一樣的：把關鍵字拆成兩個字一組（中文）或整個字（英文數字），符合一半以上就算，符合越多排越前面
  const parts = [];
  words.forEach(w => {
    const segs = w.match(/[a-z0-9]+|[^a-z0-9\s]+/g) || [];
    segs.forEach(g => {
      if (/^[a-z0-9]+$/.test(g) || g.length <= 2) parts.push(g);
      else for (let i = 0; i < g.length - 1; i++) parts.push(g.slice(i, i + 2));
    });
  });
  if (!parts.length) return [];
  const need = Math.max(1, Math.ceil(parts.length / 2));
  return all.map(x => ({ c: x.c, n: parts.filter(p => x.s.indexOf(p) >= 0).length }))
    .filter(x => x.n >= need)
    .sort((a, b) => b.n - a.n)
    .map(x => x.c);
}

// 你的專案（給語音和文字問）：這裡是寫死的清單，小乖只讀不寫；要增減請改這個陣列再部署
const PROJECTS_ = [
  { name: 'Tezhu', title: '小乖', repo: 'yb131419/Tezhu', sum: '小乖的程式與網頁：Assistant.html（主頁，含對話與行程）、line-bot/（LINE、Telegram、Apps Script）。' },
];

// 「專案」列出全部；「專案 名稱」看一個（名稱或中文都可以）
function projectInfo_(key) {
  const k = String(key || '').replace(/^[\s的：:]+/, '').toLowerCase();
  if (!k) {
    return '📂 你的專案（共 ' + PROJECTS_.length + ' 個）\n\n' + PROJECTS_.map(p => '・' + p.title + '（' + p.name + '）').join('\n')
      + '\n\n想問哪一個就說「專案 小乖」。';
  }
  const p = PROJECTS_.filter(x => x.name.toLowerCase() === k || x.title === k || x.title.indexOf(k) >= 0)[0];
  if (!p) return '找不到「' + key + '」這個專案。打「專案」可以看全部。';
  return '📂 ' + p.title + '（' + p.name + '）\n' + p.sum + '\nGitHub：https://github.com/' + p.repo;
}

// 「案例分類」：列出每個分類有幾筆，按了就看那個分類
function caseCatsMenu_() {
  const cats = caseCats_(), cases = allCases_();   // 先整理分類，再數
  const count = {};
  cases.forEach(c => { const k = c.type === 'text' ? TEXT_CAT : c.cat; count[k] = (count[k] || 0) + 1; });   // 純文字自己一類「文字」（使用者 2026-10-17）
  if (cats.indexOf(TEXT_CAT) < 0) cats.push(TEXT_CAT);
  const used = cats.filter(c => count[c]);   // 沒有案例的分類不出按鈕，畫面比較乾淨
  return {
    text: '🗂️ 案例分類（共 ' + cases.length + ' 筆）\n\n' + cats.map(c => '・' + c + '：' + (count[c] || 0) + ' 筆').join('\n')
      + '\n\n按下面的分類看案例。\n整理分類：「新增分類 名稱」「分類改名 舊 新」「刪除分類 名稱」',
    buttons: chunk_(used.map(c => '🗂️ ' + c + '（' + count[c] + '）'), 2).slice(0, 5),
  };
}

// 「🔍 查詢案例」：按了問關鍵字，5 分鐘內的下一句就拿來找；也可以直接打「查詢案例 王太太」
function caseFind_(t, raw) {
  const flat = String(t || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, '');
  let q = '';
  const pend = prop_('CASE_FIND');
  if (pend) {
    setProp_('CASE_FIND', '');
    const menuWord = tapWord_(flat);
    if (Number(prop_('CASE_FIND_UNTIL')) > Date.now() && !menuWord && !/^查詢案例/.test(flat)) {
      if (/^(取消|不用|算了)$/.test(flat)) return { text: '好，不找了。', buttons: MENU };
      q = String(raw || t).trim();
    }
  }
  if (!q) {
    const m = String(t || '').replace(/^[^\p{L}\p{N}]+/u, '').trim().match(/^(?:查詢案例|查案例|找案例|找見證|查見證)\s*(.*)$/);
    if (!m) return null;
    q = m[1].trim();
  }
  if (!q) {
    setProp_('CASE_FIND', '1');
    setProp_('CASE_FIND_UNTIL', String(Date.now() + 5 * 60 * 1000));
    return { text: '🔍 要找什麼見證？打關鍵字就好，例如：\n王太太\n211 皮膚\n\n（產品、人名、說明裡的字都找得到；打「取消」就不找）', buttons: [['取消']] };
  }
  const words = q.toLowerCase().split(/[\s,，、]+/).filter(Boolean);
  const list = allCases_().filter(c => {
    const hay = [c.cat, c.products, c.people, c.text, c.summary, c.keywords].join(' ').toLowerCase();
    return words.every(w => hay.indexOf(w) >= 0);
  });
  if (!list.length) return { text: '🔍 找不到跟「' + q + '」有關的見證。\n換個關鍵字，或少打幾個字再試試。', buttons: [['🔍 查詢案例', '💬 見證案例']].concat(MENU) };
  return browseList_('🔍「' + q + '」', list, 1, '');
}

const TEXT_CAT = '文字';   // 純文字的見證一律放這一類，不跟圖片影片的分類混在一起
function browseCat_(cat, page) {
  const list = allCases_().filter(c => cat === TEXT_CAT ? c.type === 'text' : c.cat === cat && c.type !== 'text');
  if (!list.length) return { text: '【' + cat + '】還沒有案例。轉傳圖片、影片或文字給小乖就會存進來。', buttons: MENU };
  return browseList_('【' + cat + '】', list, page, cat);
}
// 一串案例：LINE 用卡片輪播（一頁 10 張），Telegram 列文字＋傳原檔；cat 有給才有「下一頁」
function browseList_(title, list, page, cat) {
  if (!LINE_MODE_) return { text: caseLines_(title + '共 ' + list.length + ' 筆，最新的：', list), buttons: MENU };
  // LINE：一筆一張卡片，左右滑；按「📤 分享」才把那一則的圖片／影片傳出來，畫面不會一長串
  const pages = Math.ceil(list.length / CASE_PAGE), p = Math.min(Math.max(Number(page) || 1, 1), pages);
  const part = list.slice((p - 1) * CASE_PAGE, p * CASE_PAGE);
  CASE_LINE_ = [{ type: 'flex', altText: title + '共 ' + list.length + ' 筆', contents: { type: 'carousel', contents: part.map(caseBubble_) } }];
  const next = p < pages && cat ? [['➡️ ' + cat + ' 第' + (p + 1) + '頁']] : [];
  return { text: title + '共 ' + list.length + ' 筆' + (pages > 1 ? (cat ? '（第 ' + p + '／' + pages + ' 頁）' : '，先列最新的 ' + CASE_PAGE + ' 筆，多打幾個關鍵字可以縮小範圍') : '')
    + '\n左右滑看，按「📤 分享」就會把那一則傳出來，長按就能轉傳。', buttons: next.concat(MENU) };
}

// LINE 案例卡片：上面縮圖、中間摘要、下面「📤 分享」
const CASE_PAGE = 10;
let LINE_MODE_ = false;
const caseKey_ = c => (c.time instanceof Date ? c.time.getTime() : 0) + String(c.fid || '').replace(/[^\w]/g, '').slice(-6);   // 同一毫秒存的也分得開
function caseBubble_(c) {
  const d = ['photo', 'video', 'animation'].indexOf(c.type) >= 0 ? caseDrive_(c) : '';
  const ids = d ? driveIds_(d) : [];
  const img = !d ? '' : c.type === 'photo' ? driveImg_(ids[0]) : ids[1] ? driveImg_(ids[1]) : 'https://yb131419.github.io/Tezhu/xiaoguai.jpg';
  const KIND = { photo: '🖼️ 圖片', video: '🎬 影片', animation: '🎞️ 動圖', document: '📄 檔案', text: '📝 文字' };
  const day = c.time instanceof Date ? Utilities.formatDate(c.time, TZ, 'M/d') : '';
  const tags = [c.products, c.people].filter(Boolean).join('｜');
  const b = {
    type: 'bubble', size: 'kilo',
    styles: { body: { backgroundColor: '#FBF8F2' }, footer: { backgroundColor: '#FBF8F2' } },
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: 'sm', contents: [
      { type: 'text', text: [c.type === 'text' ? TEXT_CAT : c.cat, KIND[c.type] || '', day].filter(Boolean).join(' · '), size: 'xxs', color: '#B08D57', weight: 'bold' },
      { type: 'text', text: String(c.summary || c.text || '').replace(/\s+/g, ' ').trim().slice(0, 80) || '（沒有說明）', size: 'sm', weight: 'bold', color: '#2A2118', wrap: true, maxLines: 3 },
    ].concat(tags ? [{ type: 'text', text: '🏷️ ' + tags, size: 'xxs', color: '#9A8B74', wrap: true, maxLines: 2 }] : []) },
    footer: { type: 'box', layout: 'horizontal', spacing: 'sm', paddingAll: '12px', paddingTop: '0px', contents: [{
      type: 'box', layout: 'horizontal', justifyContent: 'center', paddingAll: '10px', cornerRadius: '10px', flex: 1,
      background: { type: 'linearGradient', angle: '120deg', startColor: '#E9D3A2', endColor: '#C9A56A' },
      action: { type: 'message', label: '分享', text: '📤 分享案例 ' + caseKey_(c) },
      contents: [{ type: 'text', text: '📤 分享', size: 'sm', weight: 'bold', color: '#2A2118', flex: 0 }] }, {
      type: 'box', layout: 'horizontal', justifyContent: 'center', paddingAll: '10px', cornerRadius: '10px', flex: 1,
      borderWidth: '1px', borderColor: '#E8DCC4', backgroundColor: '#FFFFFF',
      action: { type: 'message', label: '改說明', text: '✏️ 改說明 ' + caseKey_(c) },
      contents: [{ type: 'text', text: '✏️ 說明', size: 'sm', color: '#2A2118', flex: 0 }] }, {
      type: 'box', layout: 'horizontal', justifyContent: 'center', paddingAll: '10px', cornerRadius: '10px', flex: 1,
      borderWidth: '1px', borderColor: '#E8DCC4', backgroundColor: '#FFFFFF',
      action: { type: 'message', label: '刪除', text: '🗑️ 刪除見證 ' + caseKey_(c) },
      contents: [{ type: 'text', text: '🗑️ 刪除', size: 'sm', color: '#9A5B4A', flex: 0 }] }] },
  };
  if (img) b.hero = { type: 'image', url: img, size: 'full', aspectRatio: '4:3', aspectMode: 'cover',
    action: { type: 'uri', label: '看原檔', uri: 'https://drive.google.com/file/d/' + ids[0] + '/view' } };
  return b;
}
// 「✏️ 改說明」（剛存的那一則）或「✏️ 改說明 代號」（卡片上的那一則）：下一句就是新的說明
function caseEdit_(t, raw) {
  const flat = String(t || '').replace(/\s+/g, '');
  const pend = prop_('CASE_EDIT');
  if (pend) {
    setProp_('CASE_EDIT', '');
    const menuWord = tapWord_(flat);
    if (Number(prop_('CASE_EDIT_UNTIL')) > Date.now() && !menuWord && !/^改說明/.test(flat)) {
      if (/^(取消|不改|算了)$/.test(flat)) return { text: '好，不改。', buttons: MENU };
      const c = allCases_().find(x => caseKey_(x) === pend);
      if (!c) return '找不到這一則了，可能已經刪掉。';
      const v = String(raw || t).trim().slice(0, 500);
      setCaseCol_(c, 6, v); setCaseCol_(c, 7, v.replace(/\s+/g, ' ').slice(0, 60));
      return { text: '✅ 說明改好了：\n' + v, buttons: [['💬 見證案例']].concat(MENU) };
    }
  }
  const m = flat.match(/^改說明(\w*)$/);
  if (!m) return null;
  const list = allCases_();
  const last = Number(prop_('CASE_LAST_TIME'));
  const c = m[1] ? list.find(x => caseKey_(x) === m[1]) : list.find(x => x.time instanceof Date && x.time.getTime() === last);
  if (!c) return '找不到要改的那一則。';
  setProp_('CASE_EDIT', caseKey_(c));
  setProp_('CASE_EDIT_UNTIL', String(Date.now() + 5 * 60 * 1000));
  return { text: '✏️ 請打這一則的新說明（可以分好幾行）。\n\n目前是：\n' + (c.text || c.summary || '（沒有說明）') + '\n\n（打「取消」就不改）', buttons: [['取消']] };
}

// 「🗑️ 刪除見證」（剛存的那一則）或「🗑️ 刪除見證 代號」（卡片上的那一則）：先問，按「確定刪除」才刪
function caseDel_(t) {
  const flat = String(t || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, '');
  if (/^不刪了?$/.test(flat)) return { text: '好，留著。', buttons: [['💬 見證案例']].concat(MENU) };
  const ok = flat.match(/^確定刪除(\w+)$/);
  const m = ok || flat.match(/^刪除(?:見證|案例|這則)(\w*)$/);
  if (!m) return null;
  const list = allCases_();
  const last = Number(prop_('CASE_LAST_TIME'));
  const c = m[1] ? list.find(x => caseKey_(x) === m[1]) : list.find(x => x.time instanceof Date && x.time.getTime() === last);
  if (!c) return '找不到這一則了，可能已經刪掉。';
  const words = String(c.summary || c.text || '（沒有說明）').replace(/\s+/g, ' ').slice(0, 60);
  const NAME = { photo: '圖片', video: '影片', animation: '動圖', document: '檔案', text: '文字' };
  if (!ok) return { text: '🗑️ 要刪掉這一則' + (NAME[c.type] || '') + '嗎？\n' + words + '\n\n刪掉後就找不回來。',
    buttons: [['🗑️ 確定刪除 ' + caseKey_(c)], ['↩️ 不刪了']] };
  const done = withLock_(() => {
    const sh = ss_().getSheetByName(CASE_SHEET), cell = sh && c.row && sh.getRange(c.row, 1).getValue();
    if (!(cell instanceof Date) || cell.getTime() !== c.time.getTime()) return false;
    sh.deleteRow(c.row);
    return true;
  });
  if (!done) return '這一則剛好有變動，請再按一次「💬 見證案例」重新找。';
  // 小乖自己放在雲端硬碟的檔案一起丟到垃圾桶（30 天內還能從垃圾桶救回）
  [c.fid, c.drive].filter(x => /^drive:/.test(x)).forEach(d => driveIds_(d).forEach(id => {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {}
  }));
  return { text: '🗑️ 已刪除：' + words, buttons: [['💬 見證案例']].concat(MENU) };
}

// 「📤 分享案例 時間」：把那一則單獨傳出來（LINE 傳圖片／影片，Telegram 傳原檔），長按就能轉傳
function shareCase_(key) {
  const c = allCases_().find(x => String(caseKey_(x)) === String(key));
  if (!c) return '找不到這一則了，可能已經刪掉。';
  const words = String(c.text || c.summary || '').trim();
  if (c.type === 'text') return words || '（這則沒有內容）';
  if (CURRENT_TG_CHAT_) { sendTgCase_(CURRENT_TG_CHAT_, c); return '📤 已傳在上面，長按就能轉傳。'; }
  const d = caseDrive_(c);
  const kind = { photo: '圖片', document: '檔案' }[c.type] || '影片';
  if (!d) {   // 超過 20MB：Telegram 不讓機器人下載，LINE 拿不到 → 直接傳到主人的 Telegram（使用者 2026-10-16：太大也沒連結）
    const tg = prop_('TG_OWNER_CHAT_ID');
    if (tg && prop_('TELEGRAM_BOT_TOKEN')) {
      try {
        const r = JSON.parse(sendTgCase_(tg, c) || '{}');
        if (r.ok) return '📤 這個' + kind + (c.type === 'document' ? '' : '超過 20MB，') + 'LINE 傳不了，已經傳到你的 Telegram 小乖了。\n\n打開 Telegram → 長按這個' + kind
          + ' →「分享」就能轉到 LINE，或「存到相簿」再從 LINE 傳。' + (words ? '\n\n' + words : '');
      } catch (e) { console.error('大檔改傳 Telegram 失敗：' + e.message); }
    }
    return '這個' + kind + (c.type === 'document' ? '' : '超過 20MB，') + 'LINE 傳不了，Telegram 也沒送成功。請到 Telegram 跟小乖說「見證案例」找這一則，長按就能分享。';
  }
  if (TALK_MODE_) { TALK_CASES_ = [talkCase_(c, d)]; return '① 按「看' + (c.type === 'photo' ? '圖片' : '影片') + '」確認內容\n② 按「分享到 LINE」\n③ 選要傳給誰，按「傳送」'; }
  CASE_LINE_ = [lineCaseMsg_(c, d)];
  return '📤 長按上面的' + (c.type === 'photo' ? '圖片' : '影片') + '就能轉傳。'
    + (c.type !== 'photo' ? '\n（影片打不開就點：https://drive.google.com/file/d/' + driveIds_(d)[0] + '/view ）' : '')
    + (words ? '\n\n' + words : '');
}

// 列出案例（每筆一行：圖示＋摘要＋標籤），圖片／影片在 Telegram 另外傳原檔
function caseLines_(title, list) {
  if (TALK_MODE_ && !CURRENT_TG_CHAT_) {   // 對話頁：一則一張卡片
    let dl = 0;
    TALK_CASES_ = list.slice(0, 10).map(c => {
      const media = ['photo', 'video', 'animation'].indexOf(c.type) >= 0;
      const has = /^drive:/.test(c.fid) || c.drive;
      return talkCase_(c, media && (has || dl++ < 4) ? caseDrive_(c) : '');
    });
    return title + (list.length > 10 ? '\n（先列最新 10 筆，還有 ' + (list.length - 10) + ' 筆，多打幾個關鍵字可以縮小範圍）' : '')
      + '\n分享步驟：\n① 按「看影片／看圖片」確認內容\n② 按「分享到 LINE」\n③ 選要傳給誰，按「傳送」';
  }
  const out = [title];
  list.slice(0, 10).forEach(c => {
    const tags = [c.products, c.people].filter(Boolean).join('｜');
    out.push(CASE_ICON[c.type] + ' ' + String(c.summary || c.text).replace(/\s+/g, ' ').slice(0, 40) + (tags ? '（' + tags + '）' : ''));
  });
  if (list.length > 10) out.push('…還有 ' + (list.length - 10) + ' 筆，多打幾個關鍵字可以縮小範圍');
  const media = list.filter(c => c.type !== 'text' && c.fid);
  if (media.length) {
    if (CURRENT_TG_CHAT_) { media.slice(0, 5).forEach(c => sendTgCase_(CURRENT_TG_CHAT_, c)); out.push('（最新 ' + Math.min(5, media.length) + ' 個圖片／影片已傳在上面）'); }
    else {
      const drv = media.filter(c => c.type !== 'document').slice(0, 4).map(c => ({ c: c, d: caseDrive_(c) })).filter(x => x.d);
      CASE_LINE_ = drv.map(x => lineCaseMsg_(x.c, x.d));
      if (CASE_LINE_.length) out.push('（最新 ' + CASE_LINE_.length + ' 個圖片／影片在上面，長按就能轉傳分享）');
      drv.filter(x => x.c.type !== 'photo').forEach(x => out.push('🎬 影片連結：https://drive.google.com/file/d/' + driveIds_(x.d)[0] + '/view'));
      if (media.length > drv.length && !drv.length) out.push('（這些圖片／影片超過 20MB，LINE 傳不了；按「📤 分享」會改傳到你的 Telegram）');
    }
  }
  return out.join('\n');
}

function sendTgCase_(chatId, c) {
  const cap = ('【' + c.cat + '】' + (c.text || c.summary)).slice(0, 900);
  const m = { photo: ['sendPhoto', 'photo'], video: ['sendVideo', 'video'], animation: ['sendAnimation', 'animation'], document: ['sendDocument', 'document'] }[c.type];
  if (!m) return;
  const p = { chat_id: chatId, caption: cap };
  if (!/^drive:/.test(c.fid)) { p[m[1]] = c.fid; return tgApi_(m[0], p); }
  // LINE 存的（在雲端硬碟）：Telegram 抓不到雲端硬碟的下載網址，改成直接上傳檔案；上傳過一次就記住 Telegram 的 file_id
  if (/^tg:/.test(c.drive)) { p[m[1]] = c.drive.slice(3); return tgApi_(m[0], p); }
  const id = driveIds_(c.fid)[0];
  try {
    p[m[1]] = DriveApp.getFileById(id).getBlob();
    p.chat_id = String(chatId);
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + m[0], { method: 'post', payload: p, muteHttpExceptions: true });
    const j = JSON.parse(res.getContentText() || '{}');
    if (!j.ok) throw new Error(j.description || res.getResponseCode());
    const r = j.result || {};
    const fileId = r.photo ? r.photo[r.photo.length - 1].file_id : (r.video || r.animation || r.document || {}).file_id;
    if (fileId) setCaseCol_(c, 11, 'tg:' + fileId);
  } catch (e) {
    console.error('Telegram 傳雲端硬碟檔案失敗：' + e.message);   // 太大（超過 50MB）之類的：改傳連結
    tgApi_('sendMessage', { chat_id: chatId, text: cap + '\n' + (c.type === 'photo' ? '🖼️ ' : '🎬 ') + 'https://drive.google.com/file/d/' + id + '/view' });
  }
}
// 寫回案例庫某一欄（先確認那一列還是同一筆）
function setCaseCol_(c, col, val) {
  const sh = ss_().getSheetByName(CASE_SHEET), t = c.time instanceof Date ? c.time.getTime() : 0;
  const cell = sh && c.row && sh.getRange(c.row, 1).getValue();
  if (cell instanceof Date && cell.getTime() === t) sh.getRange(c.row, col).setValue(val);
}

/* ============ 找資料：先找本機（案例庫、待辦／行程／筆記），沒有才上網 ============ */
function search_(q, mode) {
  const webOnly = mode === 'web';
  logChat_('user', '找資料：' + q);
  const out = [(webOnly ? '🌐 上網找' : '📁 本機找') + '「' + q + '」'];
  let localHits = 0;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!webOnly) {
    // 1. 案例庫：文字案例直接列出，圖片／影片在 Telegram 直接傳原檔
    try {
      const cases = findCases_(words);
      if (cases.length) {
        // 依分類分段列出，每段標筆數
        const byCat = {};
        cases.forEach(c => { (byCat[c.cat] = byCat[c.cat] || []).push(c); });
        out.push('', '📁 案例庫找到 ' + cases.length + ' 筆');
        Object.keys(byCat).forEach(cat => out.push('', '【' + cat + '】' + byCat[cat].length + ' 筆',
          byCat[cat].slice(0, 5).map(c => CASE_ICON[c.type] + ' ' + String(c.summary || c.text).replace(/\s+/g, ' ').slice(0, 40)
            + ([c.products, c.people].filter(Boolean).length ? '（' + [c.products, c.people].filter(Boolean).join('｜') + '）' : '')).join('\n')
          + (byCat[cat].length > 5 ? '\n…還有 ' + (byCat[cat].length - 5) + ' 筆' : '')));
        const media = cases.filter(c => c.type !== 'text' && c.fid);
        if (media.length) {
          if (CURRENT_TG_CHAT_) { media.slice(0, 5).forEach(c => sendTgCase_(CURRENT_TG_CHAT_, c)); out.push('', '（最新 ' + Math.min(5, media.length) + ' 個圖片／影片已傳在上面）'); }
          else out.push('', '（圖片／影片存在 Telegram，到 Telegram 查就會直接傳給你）');
        }
      }
      localHits += cases.length;
    } catch (e) { console.error(e); }
    // 2. 待辦、行程、提醒、筆記
    try {
      const data = readAll_();
      const NAME = { todos: '待辦', events: '行程', reminders: '提醒', notes: '筆記' };
      const hits = [];
      COLS.forEach(c => (data[c] || []).forEach(it => {
        const s = JSON.stringify(it).toLowerCase();
        if (words.every(w => s.indexOf(w) >= 0)) hits.push('・' + NAME[c] + '：' + String(it.title || it.text || it.body || '').replace(/\s+/g, ' ').slice(0, 60));
      }));
      if (hits.length) out.push('', '📂 你存的資料', hits.slice(0, 5).join('\n') + (hits.length > 5 ? '\n…還有 ' + (hits.length - 5) + ' 筆' : ''));
      localHits += hits.length;
    } catch (e) { console.error(e); }
    // 本機只找本機；要上網按按鈕
    if (!localHits) out.push('', '📁 本機沒有找到「' + q + '」。圖片、影片、文字轉傳給小乖，就會存進案例庫。');
    const answer = out.join('\n');
    logChat_('assistant', answer.slice(0, 1000));
    return { text: answer, buttons: [['🌐 上網找 ' + q.slice(0, 14)], MENU[0], MENU[1]] };
  }
  // 3. 網路
  try {
    const web = webSearch_(q);
    out.push('', web.text);
    if (web.links.length) out.push('', '🔗 參考來源', web.links.slice(0, 4).map(l => '・' + l.title.slice(0, 30) + '\n' + l.url).join('\n'));
  } catch (err) {
    console.error(err);
    out.push('', '🌐 網路搜尋暫時失敗（' + err.message + '）');
  }
  const answer = out.join('\n');
  logChat_('assistant', answer.slice(0, 1000));
  return answer;
}

// OpenAI Responses API 的網路搜尋工具；指令碼屬性 SEARCH_MODEL 可換模型
function webSearch_(q) {
  const res = netFetch_('https://api.openai.com/v1/responses', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('OPENAI_API_KEY') },
    payload: JSON.stringify({
      model: aiModel_(prop_('SEARCH_MODEL') || AI_MODEL_), reasoning: { effort: 'low' },
      tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'TW' } }],
      instructions: '你是小乖，幫使用者上網找資料。用繁體中文（台灣用語）回答，先給一句結論，再條列 3～6 個重點，每點一行、簡短好懂。不要附網址（程式會另外列出來源）。',
      input: q,
    }),
  });
  const code = res.getResponseCode();
  if (code === 401) throw new Error('OpenAI 金鑰無效');
  if (code !== 200) throw new Error('搜尋回應 ' + code);
  const data = JSON.parse(res.getContentText());
  usageOpenAI_('網路搜尋', data);
  let text = '';
  const links = [], seen = {};
  (data.output || []).forEach(o => (o.type === 'message' ? o.content || [] : []).forEach(c => {
    if (c.type !== 'output_text') return;
    text += c.text || '';
    (c.annotations || []).forEach(a => {
      if (a.type === 'url_citation' && a.url && !seen[a.url]) { seen[a.url] = 1; links.push({ url: a.url.replace(/[?&]utm_source=openai$/, ''), title: a.title || a.url }); }
    });
  }));
  // 文字裡的 markdown 連結改成純文字（LINE、Telegram 都不吃 markdown）
  text = text.replace(/\(\[([^\]]+)\]\([^)]+\)\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').trim();
  return { text: text || '沒找到相關資料，換個關鍵字試試看。', links: links };
}

/* ============ 語音：轉成文字再當一般訊息處理 ============ */
// 回覆前面加上「聽到的內容」，有按鈕的回覆保留按鈕
function withVoice_(said, ans) {
  const head = '🎤 「' + said + '」\n\n';
  return typeof ans === 'object' ? { text: head + ans.text, buttons: ans.buttons } : head + ans;
}

// Whisper 在沒人講話、只有噪音或電視聲時，常會寫出字幕式的句子（例如「字幕志願者」「謝謝觀看」），或照抄提示詞。
// 這種結果不能當成使用者說的話，回傳空字串，當作沒聽清楚（2026-10-25 使用者回報沒說的話被記進行程）。
const VOICE_GHOST_ = /志願者|Amara|謝謝觀看|感謝收看|不吝點贊|常用指令|以下是繁體中文|不代表本台|本台立場|字幕由|歡迎訂閱|下集見/;
// 2026-12-22 使用者選「現在換」：whisper-1 在 2027-02-26 停用，改用 gpt-transcribe。
// gpt-transcribe 只回 json（沒有 segments），聽不出語言時 languages 是空陣列 → 當作沒聽清楚。
// 新模型失敗時，2/26 前退回 whisper-1。
const STT_MODEL_ = 'gpt-transcribe';
const STT_OLD_END_ = new Date('2027-02-26T00:00:00+08:00');
const STT_PROMPT_ = '以下是繁體中文（台灣）的語音。常用指令：試算、軍師、智囊軍師、今天行程、今天有什麼行程、行程、查看持倉、持倉、查詢案例、我的待辦、我的筆記、本機找、上網找、案例分類、對話頁、選單、說明、打開LINE、導航到、打電話給、幫我記。';
function transcribe_(blob, filename) {
  usageAdd_('語音轉文字', 'OpenAI次數', 1);
  let model = prop_('VOICE_MODEL') || STT_MODEL_;
  if (model === 'whisper-1') model = STT_MODEL_;   // 舊設定也換成新模型（whisper-1 只當備援）
  if (model !== 'whisper-1') {
    try { return transcribeNew_(blob, filename, model); }
    catch (e) {
      console.error('gpt-transcribe 失敗：' + e.message);
      if (new Date() >= STT_OLD_END_) throw e;
    }
  }
  return transcribeWhisper_(blob, filename);
}
function transcribeNew_(blob, filename, model) {
  const res = netFetch_('https://api.openai.com/v1/audio/transcriptions', {
    method: 'post', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('OPENAI_API_KEY') },
    payload: { file: blob.copyBlob().setName(filename), model: model, 'languages[]': 'zh', response_format: 'json', prompt: STT_PROMPT_ },
  });
  if (res.getResponseCode() !== 200) throw new Error('語音辨識失敗（' + res.getResponseCode() + '）' + res.getContentText().slice(0, 160));
  const j = JSON.parse(res.getContentText());
  if (Array.isArray(j.languages) && !j.languages.length) return '';   // 聽不出有人說話
  const text = voiceText_(j.text);
  if (text.length < 2 || VOICE_GHOST_.test(text)) return '';
  return text;
}
function transcribeWhisper_(blob, filename) {
  const res = netFetch_('https://api.openai.com/v1/audio/transcriptions', {
    method: 'post', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('OPENAI_API_KEY') },
    payload: { file: blob.setName(filename), model: 'whisper-1', language: 'zh', response_format: 'verbose_json', prompt: STT_PROMPT_ },
  });
  if (res.getResponseCode() !== 200) throw new Error('語音辨識失敗（' + res.getResponseCode() + '）');
  const j = JSON.parse(res.getContentText());
  const segs = j.segments || [];
  // 每一段都要看：沒人說話的機率高、或信心低，就視為沒有清楚的語音
  const clear = segs.some(s => s.no_speech_prob < 0.5 && s.avg_logprob > -1.0);
  const text = voiceText_(j.text);
  if (!clear || text.length < 2 || VOICE_GHOST_.test(text)) return '';
  return text;
}

// 語音回覆模式：auto＝你傳語音才用語音回（預設）、always＝打字也用語音回、off＝只回文字
function voiceMode_() { return prop_('VOICE_REPLY') || 'auto'; }

// 真人語音（OpenAI）：原本是 nova；2026-10-15 使用者要求換回原本，並可自由切換
const VOICES = [['nova', '原本', '明亮親切'], ['shimmer', '柔和', '輕聲細語'], ['coral', '溫暖', '溫柔有活力'], ['sage', '沉穩', '平靜成熟'], ['ash', '男聲', '穩重的男生']];
const VOICE_OK = ['nova', 'shimmer', 'coral', 'sage', 'ash', 'alloy', 'ballad', 'verse', 'fable', 'echo', 'onyx', 'marin'];
function ttsVoice_() {
  if (!prop_('VOICE_RESET_V2')) { setProp_('TTS_VOICE', 'nova'); setProp_('VOICE_RESET_V2', '1'); }   // 一次性換回原本的 nova
  if (!prop_('VOICE_RESET_V4')) { setProp_('TTS_VOICE', 'nova'); setProp_('VOICE_RESET_V3', '1'); setProp_('VOICE_RESET_V4', '1'); }   // 2026-10-17 使用者改要「明亮親切」女聲、說話輕柔（一次性）
  const v = prop_('TTS_VOICE');
  return VOICE_OK.indexOf(v) >= 0 ? v : 'nova';
}
function voicePick_(v) {
  v = String(v || '').toLowerCase();
  const btns = [VOICES.slice(0, 2), VOICES.slice(2, 4), VOICES.slice(4)].map(r => r.map(x => '🎤 ' + x[1] + ' ' + x[0]));
  const name = x => { const f = VOICES.filter(y => y[0] === x)[0]; return f ? f[1] + '（' + x + '，' + f[2] + '）' : x; };
  if (v && VOICE_OK.indexOf(v) >= 0) {
    ttsVoice_(); setProp_('TTS_VOICE', v);
    return { text: '🎤 好，小乖的聲音換成 ' + name(v) + ' 了，你聽聽看。\n\n想再換就按下面的按鈕。', buttons: btns };
  }
  return { text: '🎤 現在的聲音：' + name(ttsVoice_()) + '\n\n按下面的按鈕換聲音（換完小乖會用新聲音跟你說話）：\n'
    + VOICES.map(x => '・' + x[1] + '：' + x[2]).join('\n') + '\n\n試聽全部：https://www.openai.fm', buttons: btns };
}

function voiceSwitch_(w) {
  if (/開/.test(w)) setProp_('VOICE_REPLY', 'always');
  else if (/關/.test(w)) setProp_('VOICE_REPLY', 'off');
  else if (w === '自動') setProp_('VOICE_REPLY', 'auto');
  const m = voiceMode_();
  return '🎤 語音回覆：' + (m === 'always' ? '開（打字也用語音回）' : m === 'off' ? '關（只回文字）' : '自動（你傳語音，小乖就用語音回）')
    + '\n\n改的話打「語音回覆 開」「語音回覆 關」或「語音回覆 自動」';
}

// 把回覆變成講話的稿子：去掉表情符號、符號和網址，太長只念前面
const SPEECH_MAX_ = 150;   // Telegram 語音只念這麼多字
function speechText_(ans, max) {
  let t = String(ans && typeof ans === 'object' ? ans.text : ans || '');
  t = t.replace(/\n?要刪掉哪一筆[^\n]*/g, '').replace(/https?:\/\/\S+/g, '')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[*_#`>｜|【】「」]/g, ' ').replace(/[─—=]{2,}/g, ' ').replace(/^[・\-•]\s*/gm, '')
    .replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  // 2026-12-23 使用者選「只念重點」：Telegram 語音回很慢，改成只念前面約 150 字，其餘看文字（捷徑、對話頁照舊 600 字）
  max = max || 600;
  if (t.length > max) {
    const cut = t.slice(0, max), end = cut.replace(/[^。！？!?\n]*$/, '');
    t = (end.length >= max / 2 ? end : cut) + '\n其他的請看文字。';
  }
  return t;
}

// 2026-12-22：gpt-4o-mini-tts 在 2027/1/6 停用，官方替代只能走 Realtime（Apps Script 做不到），
// 使用者選改用 gpt-audio-1.5（走 chat/completions 出語音）。新的失敗時，1/6 前先退回舊的語音合成。
const AUDIO_TTS_MODEL_ = 'gpt-audio-1.5';
const TTS_OLD_END_ = Date.UTC(2027, 0, 5, 16);   // 台北 2027/1/6 00:00
function tts_(text, format) {
  if (azureReady_()) {   // 2026-12-22：有設定微軟語音就先用台灣女聲曉臻（AzureTts.gs）
    try { return ttsAzure_(text, format); } catch (e) { console.error(e.message); }
  }
  usageAdd_('語音合成', 'OpenAI次數', 1);
  try { return ttsAudio_(text, format); }
  catch (e) {
    console.error('gpt-audio 語音失敗：' + e.message);
    if (Date.now() < TTS_OLD_END_) return ttsSpeech_(text, format);
    throw e;
  }
}

// gpt-audio 的聲音沒有 nova、fable、onyx：換成最接近的
// 2026-12-22 使用者：「語音很難聽、改成 25 歲女生」→ 原本的 nova 改用 gpt-audio 最自然的女聲 marin
// （指令碼屬性 AUDIO_VOICE 可直接指定聲音）
function audioVoice_() {
  const v = ttsVoice_();
  return prop_('AUDIO_VOICE') || ({ nova: 'marin', fable: 'sage', onyx: 'ash' })[v] || v;
}
const VOICE_25F_ = '你是 25 歲的台灣女生，用台灣口音的國語說話：聲音年輕、清亮、自然、溫柔，帶一點笑意，'
  + '像跟熟悉的朋友聊天一樣輕鬆；語速自然、句子之間自然停頓。不要像播音員、不要誇張、不要有機器腔或外國腔。';
function ttsStyle_() {
  const v = ttsVoice_();
  return v === 'shimmer'
    ? '用台灣口音的中文，像二十出頭的年輕女生，聲音柔和、甜美、輕聲細語，像貼心的女生助理在身邊說話；語氣放鬆、不要太亢奮，速度稍慢一點，句子之間自然停頓。'
    : v === 'nova' ? VOICE_25F_
    : v === 'ash' ? '用台灣口音的中文，語氣親切、自然、像貼心的助理，速度適中。'
    : VOICE_25F_;
}

// 2026-12-22：gpt-audio 有時只念一兩秒（LINE 實測只有 1.3 秒）。用它回傳的 transcript 檢查有沒有念完，
// 念太短就重念一次，還是太短就丟錯，讓上層改用舊語音（1/6 前）或只回文字
function ttsAudio_(text, format, voiceRetry) {
  const fmt = format === 'mp3' ? 'mp3' : 'opus';
  const core = s => String(s || '').replace(/[\s\p{P}\p{S}]/gu, '');
  const want = core(text).length;
  let best = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = netFetch_('https://api.openai.com/v1/chat/completions', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + prop_('OPENAI_API_KEY') },
      payload: JSON.stringify({
        model: prop_('AUDIO_TTS_MODEL') || AUDIO_TTS_MODEL_,
        modalities: ['text', 'audio'], audio: { voice: voiceRetry || audioVoice_(), format: fmt },
        messages: [
          { role: 'system', content: '你是朗讀員，不是聊天對象。把使用者給的文字從第一個字到最後一個字完整照念：不要回答、不要解釋、不要加字、不要省略、不要只念開頭。' + ttsStyle_() },
          { role: 'user', content: '請完整照念下面這段文字（全部念完）：\n' + text },
        ],
      }),
    });
    if (res.getResponseCode() !== 200) {
      // 聲音名稱不被接受時，改用 shimmer（柔和女聲）再試一次
      if (!voiceRetry && /voice/i.test(res.getContentText())) return ttsAudio_(text, format, 'shimmer');
      throw new Error('語音合成失敗（' + res.getResponseCode() + '）：' + res.getContentText().slice(0, 200));
    }
    const data = JSON.parse(res.getContentText());
    const audio = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.audio;
    if (!audio || !audio.data) continue;
    const got = core(audio.transcript).length;
    if (!best || got > best.got) best = { b64: audio.data, got: got };
    if (!audio.transcript || got >= want * 0.75) break;   // 沒給 transcript 就不檢查
  }
  if (!best) throw new Error('語音合成沒有回傳聲音');
  if (best.got && best.got < want * 0.5) throw new Error('新語音沒念完（' + best.got + '／' + want + ' 字）');
  let bytes = Utilities.base64Decode(best.b64);
  if (fmt === 'mp3') bytes = stripId3_(bytes);
  return Utilities.newBlob(bytes, fmt === 'mp3' ? 'audio/mpeg' : 'audio/ogg', 'xiaoguai.' + (fmt === 'mp3' ? 'mp3' : 'ogg'));
}

// 2026-12-22：gpt-audio 的 mp3 開頭多一段 ID3v2.4 標籤（舊語音沒有），LINE 播放卡住沒聲音；拿掉標籤只留聲音
function stripId3_(b) {
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    const cut = 10 + size + ((b[5] & 0x10) ? 10 : 0);
    if (cut < b.length) return b.slice(cut);
  }
  return b;
}

// 舊的語音合成（gpt-4o-mini-tts，2027/1/6 停用），只當備用
function ttsSpeech_(text, format) {
  const res = netFetch_('https://api.openai.com/v1/audio/speech', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('OPENAI_API_KEY') },
    payload: JSON.stringify({
      model: prop_('TTS_MODEL') || 'gpt-4o-mini-tts', voice: ttsVoice_(), input: text,
      instructions: ttsStyle_(), response_format: format || 'opus',
    }),
  });
  if (res.getResponseCode() !== 200) throw new Error('語音合成失敗（' + res.getResponseCode() + '）：' + res.getContentText().slice(0, 200));
  return res.getBlob().setName('xiaoguai.' + (format === 'mp3' ? 'mp3' : 'ogg'));
}

// LINE 的語音訊息要一個公開網址：存到雲端硬碟「小乖語音回覆」資料夾、設「知道連結的人都能看」
// （使用者 2026-10-14 打字同意「同意 LINE 語音回覆用公開連結」）；超過 2 天的舊檔自動丟垃圾桶
const VOICE_FOLDER = '小乖語音回覆';
// 2026-12-23 使用者：「line 也要回語音」。LINE 播不了雲端硬碟的網址，改經過 Cloudflare 中繼站轉（meta-relay/worker.js 的 /audio/）。
// 中繼站網址用 VOICE_RELAY，沒設就借用 TikTok 圖卡的 TK_IMG；都沒設就不送語音（只回文字）
function voiceRelay_() { return prop_('VOICE_RELAY') || prop_('TK_IMG') || ''; }
function lineVoice_(ans) {
  if (!voiceRelay_()) return [];
  const t = speechText_(ans, SPEECH_MAX_);   // 跟 Telegram 一樣只念重點，回得比較快
  if (!t) return [];
  try {
    const it = DriveApp.getFoldersByName(VOICE_FOLDER);
    const folder = it.hasNext() ? it.next() : DriveApp.createFolder(VOICE_FOLDER);
    cleanVoice_(folder);
    const blob = tts_(t, 'mp3').setName('小乖語音_' + Date.now() + '.mp3');
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const ms = Math.min(600000, Math.max(1000, mp3Ms_(blob.getBytes())));
    return [{ type: 'audio', originalContentUrl: voiceRelay_() + '/audio/' + file.getId() + '.mp3', duration: ms }];
  } catch (e) { console.error('LINE 語音回覆失敗：' + e.message); return []; }
}

// mp3 長度（毫秒）：把每一格的時間加起來（OpenAI、微軟曉臻的位元率不同，檔頭那格也常跟聲音不同，不能用一個數字換算）；讀不到就當 64kbps
function mp3Ms_(b) {
  const V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  let ms = 0, i = 0;
  while (i < b.length - 3) {
    const v = (b[i + 1] >> 3) & 3, k = ((v === 3 ? V1 : V2)[(b[i + 2] >> 4) & 15] || 0) * 1000;
    const hz = [44100, 48000, 32000][(b[i + 2] >> 2) & 3] / (v === 3 ? 1 : v === 2 ? 2 : 4);
    if ((b[i] & 0xff) !== 0xff || (b[i + 1] & 0xe6) !== 0xe2 || v === 1 || !k || !hz) { i++; continue; }   // 不是影格開頭（Layer III）
    const n = v === 3 ? 1152 : 576;
    ms += n / hz * 1000;
    i += Math.floor(n / 8 * k / hz) + ((b[i + 2] >> 1) & 1);
  }
  return Math.round(ms || b.length / 8);
}

function cleanVoice_(folder) {
  const cut = Date.now() - 2 * 864e5, files = folder.getFiles();
  let n = 0;
  while (files.hasNext() && n < 20) {
    const f = files.next();
    if (f.getDateCreated().getTime() < cut) { f.setTrashed(true); n++; }
  }
}

// Telegram 用語音訊息回（失敗就算了，文字已經送出）
// 2026-12-22：改用 gpt-audio-1.5 後 Telegram 有文字沒語音。改成出 mp3（Telegram 語音收 mp3），
// 新語音送不出去就退回舊語音（1/6 前），兩種都失敗時傳一行原因，不再默默沒聲音
function speakTg_(chatId, ans) {
  const t = speechText_(ans, SPEECH_MAX_);
  if (!t) return;
  const send = blob => UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendVoice', {
    method: 'post', muteHttpExceptions: true, payload: { chat_id: String(chatId), voice: blob },
  });
  const why = [];
  tgApi_('sendChatAction', { chat_id: chatId, action: 'record_voice' });
  if (azureReady_()) {   // 2026-12-22：先用微軟台灣女聲曉臻
    try {
      const res = send(ttsAzure_(t, 'mp3'));
      if (res.getResponseCode() === 200) return;
      why.push('曉臻語音送不出去（' + res.getContentText().slice(0, 120) + '）');
    } catch (e) { why.push(String(e.message).slice(0, 160)); }
  }
  try {
    usageAdd_('語音合成', 'OpenAI次數', 1);
    const res = send(ttsAudio_(t, 'mp3'));
    if (res.getResponseCode() === 200) return;
    why.push('新語音送不出去（' + res.getContentText().slice(0, 120) + '）');
  } catch (e) { why.push('新語音做不出來（' + String(e.message).slice(0, 160) + '）'); }
  if (Date.now() < TTS_OLD_END_) {
    try {
      const res = send(ttsSpeech_(t, 'opus'));
      if (res.getResponseCode() === 200) { console.error('Telegram 改用舊語音：' + why.join('；')); return; }
      why.push('舊語音也送不出去（' + res.getContentText().slice(0, 120) + '）');
    } catch (e) { why.push('舊語音也做不出來（' + String(e.message).slice(0, 160) + '）'); }
  }
  console.error('Telegram 語音失敗：' + why.join('；'));
  tgSend_(chatId, '🔇 這次語音沒做出來：' + why.join('；'));
}

// 圖片：說明以「試算」開頭（或像「幫我算金額」），或 10 分鐘內先傳過「試算」，就走試算；否則一般看圖
function image_(text, image) {
  const pending = Number(prop_('QUOTE_UNTIL')) > Date.now();
  const t = String(text || '').trim();
  const quoteWords = /^(試算|計算|算)|算.{0,4}(金額|PV)|^(男|女|刷卡|現金|舊會員|\d+(\.\d+)?\s*萬)/i;
  if (pending || quoteWords.test(t)) {
    setProp_('QUOTE_UNTIL', '0');
    return quote_(t.replace(/^(試算|計算|算)\s*/, ''), image);
  }
  // 沒寫說明：先當訂單／明細表試算，看不出品項才改成一般看圖
  if (!t) return quote_('', image, true);
  return chat_(text, image);
}

/* ============ Telegram ============ */
function handleTelegram_(update) {
  // Apps Script 回應時會轉址一次，Telegram 可能因此重送同一則；用 update_id 去除重複
  // 一次轉傳很多張時 Telegram 會同時送來、順序不一定，所以用快取記住處理過的編號
  if (typeof CacheService !== 'undefined') {
    const cache = CacheService.getScriptCache(), k = 'tgu' + update.update_id;
    if (cache.get(k)) return;
    cache.put(k, '1', 21600);
  } else {
    const seenId = Number(prop_('TG_LAST_UPDATE_ID')) || 0;
    if (update.update_id <= seenId) return;
    setProp_('TG_LAST_UPDATE_ID', String(update.update_id));
  }

  // 目前沒有需要處理的按鈕回傳
  if (update.callback_query) return;

  const msg = update.message;
  if (!msg || !msg.chat || msg.chat.type !== 'private') return;
  const chatId = String(msg.chat.id);
  const owner = prop_('TG_OWNER_CHAT_ID');
  const text = String(msg.text || msg.caption || '').trim();
  const doc = msg.document && /^image\//.test(msg.document.mime_type || '') ? msg.document : null;
  const fileId = msg.photo && msg.photo.length ? msg.photo[msg.photo.length - 1].file_id : doc && doc.file_id;
  const voice = msg.voice || msg.audio;
  CURRENT_TG_CHAT_ = chatId; LINE_MODE_ = false;

  // 每日一問的回答／「發出、改一下、不發」（ThDaily.gs）：要在其他指令之前判斷
  if (owner && chatId === owner && thQaAnswer_(text, msg.reply_to_message, false, chatId)) return;

  // 貼 YouTube 連結：整理逐字稿＋重點（YtSummary.gs）
  if (owner && chatId === owner && ytsumUrl_(text)) return ytsumTg_(chatId, ytsumUrl_(text));

  // 發社群（IG／Threads／FB）：照片／影片說明寫「發社群」，或回覆小乖的影片、「📝 貼文文案參考」打「發社群」（要在剪 Reels 的「回覆改一版」之前判斷）
  if (owner && chatId === owner) {
    if (/^\s*設定\s*(?:IG|Instagram|Threads|脆|FB|Facebook|臉書|粉專)\s*(?:金鑰|權杖|token)\s*\S+\s*$/i.test(text)
      || /^\s*設定\s*(?:TK|TikTok|抖音)\s*(?:金鑰|權杖|key)\s*\S+\s+\S+\s*$/i.test(text)) {
      tgApi_('deleteMessage', { chat_id: chatId, message_id: msg.message_id });   // 權杖不要留在聊天紀錄
      return tgSend_(chatId, igAsk_(text, text));
    }
    const ig = igTg_(msg, text);
    if (ig) return tgSend_(chatId, ig);
  }
  // 去除浮水印（獨立功能）：按「🧽 去浮水印」後傳的影片，或影片說明寫「去浮水印」，要在剪 Reels 之前判斷
  const wmVideo = msg.video || (msg.document && /^video\//.test(msg.document.mime_type || '') ? msg.document : null);
  if (owner && chatId === owner && /^[^\p{L}\p{N}]*(去浮水印|去除浮水印)\s*$/u.test(text)) return tgSend_(chatId, wmAsk_(chatId));
  if (owner && chatId === owner && /^[^\p{L}\p{N}]*(檢查去浮水印|去浮水印狀態|即時查浮水印資料夾|查浮水印資料夾)\s*$/u.test(text)) { wmWatchFolder(); return tgSend_(chatId, wmStatus_()); }   // 立刻掃描，不等 5 分鐘
  if (owner && chatId === owner && wmVideo && (wmPending_() || /去浮水印|去除浮水印/.test(text)) && !msg.forward_origin && !msg.forward_date) {
    if (wmVideo.file_size && wmVideo.file_size > 20 * 1024 * 1024) {   // Telegram 機器人只能下載 20MB 以內，超過就不送去剪
      setProp_('WM_UNTIL', '0');
      return tgSend_(chatId, '🧽 這支影片超過 20MB，Telegram 不讓機器人下載。\n\n請改用雲端硬碟：把影片上傳到 Google 雲端硬碟，設成「知道連結的人都能看」，複製連結貼給小乖（說明可以寫位置，例如「右下」）。');
    }
    return wmRun_(chatId, wmVideo.file_id, text);
  }
  // 影片太大（超過 20MB）：把 Google 雲端硬碟的連結貼給小乖（影片要設成「知道連結的人都能看」）；只貼連結也會開始去浮水印
  // 貼上「去浮水印」資料夾的連結：直接掃描這個資料夾（不用貼影片網址）
  const wmFolder = /drive\.google\.com\/drive\/folders\/([\w-]+)/.exec(text);
  if (owner && chatId === owner && wmFolder && wmFolder[1] === wmFolderId_()) { wmWatchFolder(); return tgSend_(chatId, wmStatus_()); }
  const wmLink = /https?:\/\/(?:drive|docs)\.google\.com\/\S+/.exec(text);
  if (owner && chatId === owner && wmLink && (wmPending_() || /去浮水印|去除浮水印/.test(text) || wmLink[0] === text.trim())) return wmRun_(chatId, '', text, wmLink[0]);
  // 剪 Reels：按了「🎬 剪 Reels」後傳的影片，或影片說明寫「剪 Reels」
  const reelsVideo = msg.video || (msg.document && /^video\//.test(msg.document.mime_type || '') ? msg.document : null);
  if (owner && chatId === owner && reelsVideo && (reelsPending_() || (REELS_WORD.test(text) && !msg.forward_origin && !msg.forward_date))) return reelsAdd_(chatId, reelsVideo, text);
  // 多支影片：傳完按「✂️ 開始剪」把收到的影片合在一起剪；「🗑️ 重選影片」清掉重來
  const rk = text.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, '');
  if (owner && chatId === owner && !reelsVideo && /^(開始剪|開始剪輯|開始剪片)$/.test(rk) && reelsQueue_().ids.length) return reelsGo_(chatId);
  // 兩種剪法：🎤 口播剪（有人講話）、🎵 靜音剪（沒講話：配樂卡點、轉場、運鏡、文字動畫）
  if (owner && chatId === owner && !reelsVideo && /^(口播剪|口播|剪口播)$/.test(rk) && reelsQueue_().ids.length) return reelsGo_(chatId, 'talk');
  if (owner && chatId === owner && !reelsVideo && /^(靜音剪|靜音|剪靜音)$/.test(rk) && reelsQueue_().ids.length) return reelsGo_(chatId, 'silent');
  if (owner && chatId === owner && !reelsVideo && /^(重選影片|重新選影片|清除影片)$/.test(rk)) {
    setProp_('REELS_Q', '');
    return tgSend_(chatId, { text: '🗑️ 收到的影片清掉了，重新傳影片給我就好。', buttons: [[REELS_BTN, REELS_LONG_BTN]] });
  }
  // 配樂：按了剪片按鈕後傳音樂檔，或音樂說明寫「配樂」，就用這首當配樂
  const music = msg.audio || (msg.document && /^audio\//.test(msg.document.mime_type || '') ? msg.document : null);
  if (owner && chatId === owner && music && (reelsPending_() || /配樂/.test(text))) return reelsMusic_(chatId, music);
  // 時間軸：回覆小乖傳的「⏱ 第 N 版的剪法」檔案，說「第 3 段多留 1 秒」之類，就照調整後的段落重剪
  if (owner && chatId === owner && !reelsVideo && !fileId && msg.reply_to_message && msg.reply_to_message.document && /^⏱ 第 \d+ 版/.test(msg.reply_to_message.caption || ''))
    return reelsTimeline_(chatId, msg.reply_to_message.document, text);
  // 剪好之後：回覆那支影片說要改哪裡，或打「改影片 …」「重剪 Reels」，就照要求再剪一版
  if (owner && chatId === owner && !reelsVideo && !fileId) {
    const rv = reelsRevise_(msg, text);
    if (rv) return reelsRun_(chatId, rv.fileId, rv.note, rv.ver, rv.ack, rv.mode, rv.kind);
  }
  // 照片也能剪 Reels（使用者 2026-10-17）：按了剪片按鈕後傳的照片，或照片說明寫「剪 Reels」，排進去一起剪；說明寫「風格」才是學字幕風格
  if (owner && chatId === owner && fileId && !/風格/.test(text) && (reelsPending_() || (REELS_WORD.test(text) && !msg.forward_origin && !msg.forward_date)))
    return reelsAdd_(chatId, { file_id: 'p:' + fileId, photo: true }, text);
  if (owner && chatId === owner && !fileId && /^(最後一張是風格截圖|學最後一張的風格)$/.test(rk)) {
    const q = reelsQueue_(), last = q.ids[q.ids.length - 1] || '';
    if (!/^p:/.test(last)) return tgSend_(chatId, '🎨 最後收到的不是照片，請把截圖重新傳一次，說明寫「風格」。');
    q.ids.pop(); setProp_('REELS_Q', JSON.stringify(q));
    return reelsStyle_(chatId, last.slice(2), null);
  }
  // 傳一張喜歡的影片截圖（說明有「風格」）：學下字幕的樣子，之後都照這個剪
  if (owner && chatId === owner && fileId && /風格/.test(text)) return reelsStyle_(chatId, fileId, doc);
  // 設定 GitHub 金鑰（剪 Reels 要用）：打完就把那則訊息刪掉
  const gk = text.match(/^設定\s*GitHub\s*金鑰\s*(\S+)$/i);
  if (owner && chatId === owner && gk) {
    setProp_('GITHUB_TOKEN', gk[1]);
    tgApi_('deleteMessage', { chat_id: chatId, message_id: msg.message_id });
    return tgSend_(chatId, '🔑 GitHub 金鑰存好了（剛剛那則訊息已經幫你刪掉）。現在可以按「' + REELS_BTN + '」試試看。');
  }

  // 案例庫：轉傳過來的圖片／影片／文字，或說明打「存」的，存起來之後可以用「查 關鍵字」找回來
  const forwarded = !!(msg.forward_origin || msg.forward_date || msg.forward_from || msg.forward_from_chat);
  const video = msg.video || msg.animation || (msg.document && !doc ? msg.document : null);
  if (owner && chatId === owner && (video || forwarded || (fileId && casePending_()) || ((fileId || video) && /^(存|存案例|案例|收藏)/.test(text)))) {
    tgApi_('sendChatAction', { chat_id: chatId, action: 'typing' });
    return tgSend_(chatId, saveTgCase_(msg, fileId, video, doc, text.replace(/^(存案例|存|案例|收藏)[\s：:]*/, '')));
  }

  if (voice) {
    if (!owner || chatId !== owner) return;
    tgApi_('sendChatAction', { chat_id: chatId, action: 'typing' });
    let said;
    try {
      const info = JSON.parse(tgApi_('getFile', { file_id: voice.file_id }));
      if (!info.ok) throw new Error('Telegram getFile 失敗');
      const blob = netFetch_('https://api.telegram.org/file/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + info.result.file_path).getBlob();
      said = transcribe_(blob, msg.voice ? 'voice.ogg' : (voice.file_name || 'audio.m4a'));
    } catch (err) { console.error(err); return tgSend_(chatId, '語音聽不清楚，再說一次或改打字看看。'); }
    if (!said) return tgSend_(chatId, '沒聽到內容，再說一次看看。');
    if (owner && chatId === owner && thQaAnswer_(said, null, true, chatId)) return;   // 語音回答每日一問（ThDaily.gs）
    VOICE_IN_ = true;   // 語音進來的指令：交易的買賣、確認不能直接觸發
    const ans = answer_(said);
    if (KIT_PENDING_) {
      tgSend_(chatId, '🎤 「' + said + '」\n\n' + ans);
      kitQueue_('tg', chatId);
      return;
    }
    const short = sendReportTg_(chatId);
    const carded = sendCardTg_(chatId);   // 智囊軍師：先傳圖卡
    tgSend_(chatId, short ? '🎤 「' + said + '」\n\n' + short : withVoice_(said, ans));
    if (!short && !carded && voiceMode_() !== 'off') speakTg_(chatId, ans);   // 用講的就用講的回
    return;
  }

  if (fileId) {
    if (!owner || chatId !== owner) return;
    tgApi_('sendChatAction', { chat_id: chatId, action: 'typing' });
    let img;
    try { img = tgImage_(fileId, doc && doc.mime_type); }
    catch (err) { console.error(err); return tgSend_(chatId, '圖片讀取失敗，再傳一次看看。'); }
    IMG_NOT_ORDER_ = false;
    const ans = image_(text, img);
    // 在 Telegram 傳沒寫說明、又不是明細表的圖片：直接存進案例庫，之後找得到
    if (IMG_NOT_ORDER_ && !text) return tgSend_(chatId, saveTgCase_(msg, fileId, null, doc, ''));
    const short = sendReportTg_(chatId);
    return tgSend_(chatId, short || ans);
  }
  if (!text) {
    if (chatId === owner) tgSend_(chatId, '小乖目前看得懂文字和圖片，其他類型還不行喔。');
    return;
  }
  // 陌生人（還沒綁定或不是主人）傳任何訊息都不回應
  const bind = text.match(/^(?:綁定|\/bind)\s*(\S+)$/);
  if (bind) {
    if (owner && owner !== chatId) return;   // 已經有主人：別人一律不回
    if (bind[1] !== prop_('SYNC_KEY')) return tgSend_(chatId, '同步密碼不對喔，再確認一次。');
    setProp_('TG_OWNER_CHAT_ID', chatId);
    return tgSend_(chatId, '綁定完成！之後直接跟我說話就好。傳「說明」可以看我會做什麼。');
  }
  if (!owner) return;             // 還沒綁定時也不回提示
  if (chatId !== owner) return;   // 只回主人，其他人不回應

  tgApi_('sendChatAction', { chat_id: chatId, action: 'typing' });
  const ans = answer_(text.replace(/^\/start\b\s*/, '') || '說明');
  if (KIT_PENDING_) {
    tgSend_(chatId, ans);
    kitQueue_('tg', chatId);
    return;
  }
  const short = sendReportTg_(chatId);
  const carded = sendCardTg_(chatId);
  tgSend_(chatId, short || ans);
  if (!short && !carded && voiceMode_() === 'always' && !/^語音回覆/.test(text)) speakTg_(chatId, ans);
}

// 下載 Telegram 圖片，轉成 OpenAI 看得懂的 data URL
function tgImage_(fileId, mime) {
  const info = JSON.parse(tgApi_('getFile', { file_id: fileId }));
  if (!info.ok) throw new Error('Telegram getFile 失敗');
  const res = netFetch_('https://api.telegram.org/file/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + info.result.file_path, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Telegram 圖片下載失敗');
  return dataUrl_(res.getBlob(), mime || 'image/jpeg');
}

function dataUrl_(blob, mime) {
  const type = mime || blob.getContentType() || 'image/jpeg';
  return 'data:' + type + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// msg：文字，或 { text, buttons: [['按鈕', …], …] }（按鈕按下去會直接送出那段文字）；回傳最後一則有沒有送成功
function tgSend_(chatId, msg) {
  let rich = msg && typeof msg === 'object';
  // Telegram 沒辦法用按鈕打開相簿，「選照片／拍照」按鈕拿掉，改帶一般選單
  if (rich && msg.buttons && msg.buttons.length === 1 && msg.buttons[0] === PHOTO_BTNS) msg = { text: msg.text + '\n（按左下角的迴紋針 📎 選照片）' };
  else if (rich && msg.buttons && msg.buttons.indexOf(PHOTO_BTNS) >= 0) msg = { text: msg.text + '\n（按左下角的迴紋針 📎 選照片）', buttons: msg.buttons.filter(r => r !== PHOTO_BTNS) };
  if (msg && typeof msg === 'object' && msg.imgs && msg.imgs.length) {   // 款式預覽圖：先送一組相簿
    tgApi_('sendMediaGroup', { chat_id: chatId, media: msg.imgs.slice(0, 10).map((u, i) => ({ type: 'photo', media: u, caption: (msg.caps || [])[i] || '' })) });
  }
  if (msg && typeof msg === 'object' && msg.png) {   // 萬元質感卡：先傳圖，文字照常接著傳（可以複製）
    try {   // 圖傳不出去也要讓文字送到
      UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendPhoto', {
        method: 'post', muteHttpExceptions: true, payload: { chat_id: String(chatId), photo: msg.png } });
    } catch (e) { console.error('Telegram 圖片傳送失敗：' + netSafe_(e.message)); }
  }
  rich = msg && typeof msg === 'object' && !!msg.buttons;
  if (msg && typeof msg === 'object' && !msg.buttons) msg = msg.text;
  // 2026-12-16 優化（參考 python-telegram-bot 等常見做法）：超過 4000 字不再截斷，依換行分成多則，按鈕放在最後一則
  const parts = tgSplit_(String(rich ? msg.text : msg), 4000);
  parts.slice(0, -1).forEach(t => tgApi_('sendMessage', { chat_id: chatId, text: t }));
  return tgOk_(tgApi_('sendMessage', { chat_id: chatId, text: parts[parts.length - 1],
    // 試算的問題用一次性的按鈕；其他回覆一律帶常用功能按鈕
    reply_markup: rich && msg.buttons && msg.buttons !== MENU
      ? { keyboard: quick_(msg.buttons).map(row => row.map(tgKey_)), one_time_keyboard: msg.buttons[0] !== MENU[0], resize_keyboard: true }
      : { keyboard: QUICK.map(row => row.map(tgKey_)), resize_keyboard: true, is_persistent: true } }));
}

// 長文字切段：盡量在換行處切開，每段不超過 max 字；空字串也回傳一段
function tgSplit_(text, max) {
  const out = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  out.push(rest);
  return out.slice(0, 5);   // 最多 5 則，避免洗版
}

function tgApi_(method, payload) {
  const send = () => UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + method, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify(payload),
  });
  // 被限流（429）照它給的 retry_after 等（最多 10 秒）；網路斷線、Telegram 暫時出錯（5xx）等 2 秒；都只再送一次
  let res = null, why = '';
  for (let i = 0; i < 2; i++) {
    let wait = 2;
    try { res = send(); why = ''; } catch (e) { res = null; why = netSafe_(e && e.message || e); }
    const code = res ? res.getResponseCode() : 0;
    if (code === 429) { try { wait = JSON.parse(res.getContentText()).parameters.retry_after || 3; } catch (e) { wait = 3; } }
    if (i || (code && code !== 429 && code < 500) || wait > 10) break;
    Utilities.sleep(wait * 1000);
  }
  if (!res) {
    console.error('Telegram ' + method + ' 連線失敗：' + why);
    return JSON.stringify({ ok: false, description: '連線失敗' });
  }
  if (res.getResponseCode() !== 200) console.error('Telegram ' + method + ' 失敗：' + res.getContentText());
  return res.getContentText();
}
// tgApi_ 的回傳是不是成功
function tgOk_(t) { try { return JSON.parse(t).ok === true; } catch (e) { return false; } }

// image：可選，data URL。聊天紀錄只存文字，所以看圖後的回覆要把圖片重點寫出來，之後的對話才接得上
function chat_(text, image) {
  const key = prop_('OPENAI_API_KEY');
  if (!key) return '還沒設定 OpenAI 金鑰，請到 Apps Script 的指令碼屬性填入 OPENAI_API_KEY。';

  const data = readAll_();
  const history = recentChat_(HISTORY_TURNS);
  logChat_('user', image ? '（傳了一張圖片）' + (text ? ' ' + text : '') : text);

  let content = text;
  if (image) {
    content = [
      { type: 'text', text: (text || '請讀取這張圖片') + '\n\n（請先把圖片中的文字與重點完整整理成條列；使用者要你記下來時，用 note 動作存成筆記。）' },
      { type: 'image_url', image_url: { url: image, detail: 'high' } },
    ];
  }

  let out;
  try {
    // 看圖時不帶舊對話：以前「看不到圖片」的回覆會讓模型跟著拒絕
    out = callOpenAI_(buildSys_(data), (image ? [] : history).concat([{ role: 'user', content: content }]));
  } catch (err) {
    console.error(err);
    return '抱歉，小乖暫時想不起來（' + err.message + '），等一下再問我一次。';
  }

  const parsed = parseActions_(out);
  const asked = parsed.acts.length;
  parsed.acts = allowedActs_(text, parsed.acts, history.filter(m => m.role === 'user').slice(-2).map(m => m.content));   // 使用者沒說要加／刪，就不動資料
  if (asked && !parsed.acts.length) parsed.clean = (parsed.clean || '') + '\n\n（這次沒有動到你的資料。要刪除請直接說「刪除○○」）';
  let done = [];
  if (parsed.acts.length) {
    done = withLock_(() => {
      const d = readAll_();
      const res = applyActions_(d, parsed.acts);
      if (res.length) writeAll_(d);
      return res;
    });
  }
  const answer = [parsed.clean || '好的！'].concat(done.length ? ['', '已幫你處理：'].concat(done) : []).join('\n');
  logChat_('assistant', answer);
  return answer;
}

// AI 偶爾會自己「幫忙」加行程（例如只是問今天行程，卻加了一筆開會）：
// 只有使用者的話聽起來是要新增，才接受新增；聽起來是要刪除或完成，才接受刪除／完成
const ADD_WORDS = /記|加入|加上|加一|新增|添加|安排|提醒|排入|排進|排一|預約|約了|約好|寫下|存起來|存下|建立|設定|叫我|通知我|別忘|不要忘|待辦|要做|鬧鐘/;
const WHEN_WORDS = /明天|後天|大後天|今天|今晚|晚上|早上|中午|下午|下週|下禮拜|下星期|星期|禮拜|週[一二三四五六日天]|\d+\s*[點:：]|\d+\s*[月號日]|[一二三四五六七八九十兩]+點/;
const ASK_WORDS = /什麼|甚麼|嗎|？|\?|幾點|有沒有|有哪些|哪些|查|看看|列出|是不是/;
const DEL_WORDS = /刪|取消|移除|拿掉|去掉|清掉|清除|清空|完成|做完|搞定|弄好了|不用了|不要了|結束了/;
// 使用者只回「是」「好」「確定」這類確認時，看前兩句自己說的話決定能不能加／刪
const CONFIRM_WORDS = /^(是|是的|對|對的|好|好的|嗯|確定|確認|沒錯|可以|要|對啊|好啊|ok|OK|Ok|yes|刪吧|刪掉吧|刪掉)[\s!！。.～~啊呀喔吧]*$/;
function allowedActs_(text, acts, prev) {
  let t = String(text || '');
  if (CONFIRM_WORDS.test(t.trim())) t += ' ' + (prev || []).join(' ');
  const addOk = ADD_WORDS.test(t) || (WHEN_WORDS.test(t) && !ASK_WORDS.test(t));
  const delOk = DEL_WORDS.test(t);
  return (acts || []).filter(a => a && ((a.type === 'delete' || a.type === 'done') ? delOk : addOk));
}

// 「今天行程」「我的待辦」「我的筆記」按鈕：直接照資料列出來，不經過 AI（不會亂加東西）
function listToday_() { return listDays_(0, 0, '今天'); }

// 問行程（今天／明天／後天／這週／下週／星期五／10月20日）：照日期整齊排好，不經過 AI
// a、b 是從今天算起的天數（含頭尾）
function listDays_(a, b, label) {
  const d = readAll_();
  const day = n => Utilities.formatDate(new Date(Date.now() + n * 864e5), TZ, 'yyyy-MM-dd');
  const from = day(a), to = day(b);
  const md = ds => Number(ds.slice(5, 7)) + '/' + Number(ds.slice(8, 10));
  const wk = ds => WEEK[new Date(ds + 'T12:00:00+08:00').getDay()];
  const inR = ds => ds >= from && ds <= to;
  // 已經過了時間的不顯示（今天稍早的行程、提醒）
  const nowAt = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm");
  const past = (ds, t) => !!t && ds + 'T' + t < nowAt;
  // 合併 Google 日曆上「不是小乖建立」的行程（例如在手機日曆直接加的）
  const evs = d.events.filter(e => inR(e.date) && !past(e.date, hm_(e.time))).concat(calExtra_(from, to)).sort(evCmp_);
  const rms = d.reminders.filter(r => !r.fired && inR(String(r.at).slice(0, 10)) && !past(String(r.at).slice(0, 10), hm_(String(r.at).slice(11, 16))))
    .sort((x, y) => String(x.at).localeCompare(String(y.at)));
  const one = from === to;
  const head = one ? '⏰ ' + label + ' ' + md(from) + '（星期' + wk(from) + '）'
    : '🗓️ ' + label + '行程（' + md(from) + '～' + md(to) + '）';
  if (!evs.length && !rms.length) return { text: head + '\n\n' + label + (from === day(0) && a === 0 ? '接下來' : '') + '沒有行程，也沒有提醒。', buttons: [[SCHED_BTN, PASTE_EV_BTN]].concat(MENU) };
  const evLine = e => '・' + (hm_(e.time) || '整天') + '　' + e.title + (e.place ? '＠' + e.place : '');
  const rmLine = r => '・' + String(r.at).slice(11, 16) + '　🔔 ' + r.text;
  let body = [];
  if (one) {
    body = (evs.length ? ['🗓️ 行程'].concat(evs.map(evLine)) : [])
      .concat(evs.length && rms.length ? [''] : [], rms.length ? ['🔔 提醒'].concat(rms.map(r => '・' + String(r.at).slice(11, 16) + '　' + r.text)) : []);
  } else {
    const days = {};
    evs.forEach(e => (days[e.date] = days[e.date] || []).push({ k: (hm_(e.time) || '00:00') + '0', t: evLine(e) }));
    rms.forEach(r => { const ds = String(r.at).slice(0, 10); (days[ds] = days[ds] || []).push({ k: String(r.at).slice(11, 16) + '1', t: rmLine(r) }); });
    Object.keys(days).sort().forEach((ds, i) => {
      if (i) body.push('');
      body.push('▍' + md(ds) + '（' + wk(ds) + '）');
      days[ds].sort((x, y) => x.k.localeCompare(y.k)).forEach(x => body.push(x.t));
    });
  }
  return { buttons: [[SCHED_BTN, PASTE_EV_BTN]].concat(MENU), text: [head, ''].concat(body).join('\n') };
}

// 「明天行程」「這週有什麼行程？」「星期五的安排」→ [起, 迄, 標題]；不是問行程就回 null
function dayAsk_(flat) {
  const t = flat.replace(/[，,。.！!？?]/g, '');
  if (/刪|取消|移除|記|加|新增|安排一|提醒我|排/.test(t.replace(/安排$/, ''))) return null;
  const near = t.match(/^(?:我)?(?:的)?(近期|最近|接下來|之後)?(?:的|有)?(?:什麼|哪些)?(?:行程|安排)(?:嗎|呢)?$/);   // 「行程」「📅 行程」快速回覆按鈕＝近期行程
  if (near) return [0, 13, '近期'];
  const m = t.match(/^(?:我)?(今天|今日|明天|明日|後天|大後天|這週|這禮拜|這星期|本週|下週|下禮拜|下星期|(?:這|下)?(?:週|星期|禮拜)[一二三四五六日天]|\d{1,2}[月\/]\d{1,2}[日號]?)(?:的|有)?(?:什麼|哪些)?(?:行程|安排|事情?)(?:嗎|呢)?$/);
  if (!m) return null;
  const w = m[1], now = new Date();
  const dow = Number(Utilities.formatDate(now, TZ, 'u')) % 7;   // 0＝星期日
  const simple = { 今天: 0, 今日: 0, 明天: 1, 明日: 1, 後天: 2, 大後天: 3 };
  if (w in simple) return [simple[w], simple[w], w.replace('今日', '今天').replace('明日', '明天')];
  const toSun = (7 - dow) % 7;   // 這週算到星期日
  if (/^(這週|這禮拜|這星期|本週)$/.test(w)) return [0, toSun, '這週'];
  if (/^(下週|下禮拜|下星期)$/.test(w)) return [toSun + 1, toSun + 7, '下週'];
  const wd = w.match(/^(這|下)?(?:週|星期|禮拜)([一二三四五六日天])$/);
  if (wd) {
    const target = '日一二三四五六'.indexOf(wd[2] === '天' ? '日' : wd[2]);
    let n = (target - dow + 7) % 7;
    if (wd[1] === '下') n = toSun + 1 + (target + 6) % 7;
    return [n, n, '星期' + (wd[2] === '天' ? '日' : wd[2])];
  }
  const dm = w.match(/^(\d{1,2})[月\/](\d{1,2})/);
  if (dm) {
    const y = Number(Utilities.formatDate(now, TZ, 'yyyy'));
    const today = new Date(Utilities.formatDate(now, TZ, 'yyyy-MM-dd') + 'T12:00:00+08:00');
    let dt = new Date(y + '-' + ('0' + dm[1]).slice(-2) + '-' + ('0' + dm[2]).slice(-2) + 'T12:00:00+08:00');
    if (isNaN(dt)) return null;
    if (dt < today - 864e5 * 1) dt = new Date(dt.getTime() + 365 * 864e5);
    const n = Math.round((dt - today) / 864e5);
    return [n, n, Number(dm[1]) + '/' + Number(dm[2])];
  }
  return null;
}
// 每一筆一個「🗑️ 刪 名稱」按鈕（最多 8 個），後面接常用功能
function delBtns_(labels) {
  const seen = {};
  const b = labels.filter(t => t && !seen[t] && (seen[t] = 1)).slice(0, 8).map(t => '🗑️ 刪 ' + t);
  return [b].concat(MENU);
}
// 「🗑️ 刪除行程」：今天起的行程依日期排好，每筆一個按鈕（帶日期、時間，同名的也分得出來），點一下就刪
function listDelEvents_(head) {
  const evs = futureEvents_();
  if (!evs.length) return { text: (head ? head + '\n\n' : '') + '🗑️ 目前沒有行程可以刪除。', buttons: (prop_('EV_UNDO') && head ? [['↩️ 復原']] : []).concat(MENU) };
  const list = evs.slice(0, 15).map(e => '・' + evMd_(e.date) + ' ' + (hm_(e.time) || '整天') + '　' + e.title);
  const btns = evs.slice(0, 10).map(evDelLabel_);
  return { buttons: [btns, (head && prop_('EV_UNDO') ? ['↩️ 復原'] : []).concat(['✅ 刪好了'])],
    text: (head ? [head, ''] : []).concat(['🗑️ 刪除行程', ''], list, evs.length > 15 ? ['…還有 ' + (evs.length - 15) + ' 筆'] : [],
    ['', '點下面要刪的那一筆就刪掉' + (evs.length > 10 ? '（列最近 10 筆）' : '') + '。']).join('\n') };
}
function listTodos_() {
  const list = readAll_().todos.filter(x => !x.done).slice(0, 30)
    .map(x => '・' + (x.pri === 'high' ? '❗' : '') + x.text + (x.due ? '（' + x.due.slice(5).replace('-', '/') + '）' : ''));
  return list.length ? ['✅ 我的待辦（' + list.length + '）', ''].concat(list).join('\n') : '✅ 目前沒有待辦。';
}
function listNotes_() {
  const names = readAll_().notes.slice(0, 15).map(noteName_);
  const list = names.map(t => '・' + t);
  return list.length ? { buttons: delBtns_(names), text: ['📝 最近筆記', ''].concat(list, ['', '要看哪一篇，跟我說「找 名稱」；要刪掉就按下面的 🗑️ 按鈕。']).join('\n') } : '📝 目前沒有筆記。';
}
function noteName_(n) { return n.title || String(n.body || '').replace(/\s+/g, ' ').slice(0, 20) || '（無標題）'; }

// 照名稱刪除：「刪除今天的開會」「刪掉楊子賢試算資料那筆筆記」「🗑️ 刪 開會」
// 只找到一筆就直接刪（寫進刪除紀錄，同步不會加回來）；好幾筆就列按鈕讓使用者選；找不到交給 AI
function delByName_(text) {
  const m = String(text || '').replace(/\s+/g, '').match(/^(?:幫我|請)?(?:刪除|刪掉|刪|移除|清除|拿掉)(.+)$/);
  if (!m) return null;
  let q = m[1].replace(/^(掉|一下|今天|明天|後天|的|那筆|這筆|那個|這個|一筆)+/, '')
    .replace(/(那筆|這筆|那個|這個|一筆|的)?(行程|筆記|待辦|提醒)?(吧|了|喔)?$/, '').replace(/(那筆|這筆|的)$/, '');
  if (!q) return null;
  const kind = /行程/.test(m[1]) ? 'events' : /筆記/.test(m[1]) ? 'notes' : /待辦/.test(m[1]) ? 'todos' : /提醒/.test(m[1]) ? 'reminders' : '';
  const names = { events: '行程', notes: '筆記', todos: '待辦', reminders: '提醒' };
  const label = (c, x) => c === 'notes' ? noteName_(x) : (x.title || x.text || '');
  const flat = t => String(t || '').replace(/\s+/g, '');
  const find = d => {
    const hits = [];
    Object.keys(names).filter(c => !kind || c === kind).forEach(c => (d[c] || []).forEach(x => {
      if (c === 'todos' && x.done) return;
      if (c === 'reminders' && x.fired) return;
      const L = flat(label(c, x));
      if (L && (L === q || (q.length >= 2 && L.indexOf(q) >= 0) || (L.length >= 2 && q.indexOf(L) >= 0))) hits.push({ c: c, x: x, L: L });
    }));
    const exact = hits.filter(h => h.L === q);   // 名稱完全一樣的優先（按 🗑️ 按鈕時）
    return exact.length ? exact : hits;
  };
  const hits0 = find(readAll_());
  if (!hits0.length) return null;
  const same = hits0.every(h => h.L === hits0[0].L);
  if (!same) return { text: '找到 ' + hits0.length + ' 筆，按你要刪的那一筆：', buttons: [hits0.slice(0, 8).map(h => '🗑️ 刪 ' + label(h.c, h.x))].concat(MENU) };
  const done = withLock_(() => {
    const d = readAll_(), hit = find(d)[0];
    if (!hit) return '';
    const now = Date.now(), id = hit.x.id;
    d[hit.c] = d[hit.c].filter(x => x.id !== id); d.deleted[id] = now;
    if (hit.c === 'events') d.reminders = d.reminders.filter(r => { if (r.src === id) { d.deleted[r.id] = now; return false; } return true; });
    writeAll_(d);
    return '🗑️ 已刪除' + names[hit.c] + '：' + label(hit.c, hit.x);
  });
  if (!done) return null;
  logChat_('user', text); logChat_('assistant', done);
  return done + (hits0.length > 1 ? '\n（還有 ' + (hits0.length - 1) + ' 筆同名的，要刪再按一次）' : '');
}

function reply_(replyToken, msg, extra, menu) {
  const rich = msg && typeof msg === 'object';
  // 2026-12-22 彥彬指示「LINE 額度用完後改由 TG 回覆」：額度已用完時，回覆文字改送 Telegram（文字版；卡片只留說明）
  const tgR = prop_('TG_OWNER_CHAT_ID');
  if (DM_REPLY_ && tgR && prop_('TELEGRAM_BOT_TOKEN') && lineQuotaExhausted_()) {
    const t = rich ? (msg.text || '（這裡有一張卡片，請到小乖主頁看）') : String(msg);
    try { tgSend_(tgR, String(t).slice(0, 3800)); } catch (e) { console.error('Telegram 回覆失敗：' + e); }
    return 200;
  }
  const m = rich && msg.flex ? { type: 'flex', altText: msg.alt || '💎 小乖功能選單', contents: msg.flex }
    : { type: 'text', text: String(rich ? msg.text : msg).slice(0, 5000) };
  // menu：私訊主人時附常用功能按鈕（精簡成 5 個，其他在「💎 選單」卡片裡）
  const buttons = rich && msg.flex && !msg.alt ? QUICK : quick_(rich && msg.buttons ? msg.buttons : menu ? MENU : null);
  const items = lineItems_(buttons);
  if (items.length) m.quickReply = { items: items };
  let code = lineApi_('reply', { replyToken: replyToken, messages: (extra || []).concat([m]).slice(0, 5) });
  // 卡片被 LINE 拒絕時（畫面送不出去，按了沒反應），改用文字版再回一次，不讓使用者只看到沒反應
  if (code !== 200 && m.type === 'flex') code = lineApi_('reply', { replyToken: replyToken, messages: [{ type: 'text', text: String(rich ? msg.text : msg).slice(0, 5000), quickReply: m.quickReply }] });
  return code;
}

// 2026-12-22：回覆失敗（多半是處理太久、回覆權杖過期）就改用推播把文字補送給主人，不會整則都沒收到
function replyOrPush_(uid, replyToken, msg, extra, menu) {
  const code = reply_(replyToken, msg, extra, menu);
  if (code !== 200 && uid) {
    const text = String(msg && typeof msg === 'object' ? msg.text : msg).slice(0, 5000);
    lineApi_('push', { to: uid, messages: withQuick_([{ type: 'text', text: text }]) }, { allow: true, tier: 'must' });
  }
  return code;
}
// LINE 快速回覆的按鈕列（已經過 quick_）轉成 items，最多 13 個
function lineItems_(rows) {
  return capMenu_([].concat.apply([], rows || []), 13).map(lineQuick_);
}

// 推播的最後一則也帶快速回覆按鈕（2026-10-16 使用者：「回覆訊息後維持快速回覆」）
function withQuick_(msgs, buttons) {
  const last = msgs[msgs.length - 1];
  const items = lineItems_(quick_(buttons || MENU));
  if (last && !last.quickReply && items.length) last.quickReply = { items: items };
  return msgs;
}
function push_(to, text, tier) {
  return lineApi_('push', { to: to, messages: withQuick_([{ type: 'text', text: String(text).slice(0, 5000) }]) }, { allow: true, tier: tier || 'must' });
}

// 2026-12-16 優化（照 LINE 官方 Messaging API 與 line-bot-sdk 的重試做法）：推播帶 X-Line-Retry-Key，
// 遇到 LINE 暫時出錯（5xx）或限流（429）用同一個 Key 重送一次，不會重複收到；409 代表上次其實已送出，當成功。
function lineApi_(kind, payload, opts) {
  // 2026-12-22 彥彬指示「沒必要的回報不要發官方 LINE」：發給彥彬本人的主動推播預設不推，只記錄；
  // 只有白名單（每日回報、影片上傳／發佈最終結果、重試後仍失敗、需要決定的事、使用者要的結果）才加 allow: true 推送
  // 2026-12-22 額度保護：成功類通知（tier: 'nice'）在剩餘額度不夠撐到月底時，不用 LINE，改走 Telegram（已由呼叫端送過的就略過）
  if (kind === 'push' && payload && payload.to === prop_('OWNER_USER_ID') && opts && opts.allow && opts.tier === 'nice' && !lineQuotaHasRoom_()) {
    console.log('額度保留給重要通知，這則不用 LINE：' + JSON.stringify(payload).slice(0, 200));
    const tgO = prop_('TG_OWNER_CHAT_ID');
    if (!opts.noFallback && tgO && prop_('TELEGRAM_BOT_TOKEN')) { try { tgSend_(tgO, lineFallbackText_(payload)); } catch (e) { console.error('Telegram 備援失敗：' + e); } }
    return 200;
  }
  if (kind === 'push' && payload && payload.to === prop_('OWNER_USER_ID') && !(opts && opts.allow)) {
    console.log('未推 LINE（例行回報，只記錄）：' + JSON.stringify(payload).slice(0, 300));
    return 200;
  }
  const headers = { Authorization: 'Bearer ' + prop_('LINE_CHANNEL_ACCESS_TOKEN') };
  if (kind === 'push') headers['X-Line-Retry-Key'] = Utilities.getUuid();
  const send = () => UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + kind, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: headers, payload: JSON.stringify(payload),
  });
  // 2026-12-22：網路斷線（fetch 丟例外）當成代碼 0，一樣重試、一樣走 Telegram 備援，不會整則消失
  let res = null, code = 0, why = '';
  const go = () => {
    try { res = send(); code = res.getResponseCode(); why = ''; }
    catch (e) { res = null; code = 0; why = '連線失敗：' + netSafe_(e && e.message || e); }
  };
  go();
  if (kind === 'push' && (!code || code >= 500 || code === 429)) {
    Utilities.sleep(2000);
    go();
    if (code === 409) code = 200;
  }
  if (kind === 'push') { usageAdd_('LINE推播', 'LINE則數', lineMsgCount_(payload)); }   // 2026-12-21 用量查詢：每次主動推播記一則
  if (code !== 200) console.error('LINE ' + kind + ' 失敗：' + (res ? res.getContentText() : why));
  // 2026-12-22 LINE 額度用完或推送失敗：彥彬本人的訊息改由 Telegram 送出（同一則只送一次；已經會另外送 Telegram 的呼叫用 noFallback 略過）
  const tgOwner = prop_('TG_OWNER_CHAT_ID');
  if (kind === 'push' && code !== 200 && !(opts && opts.noFallback) && payload && payload.to === prop_('OWNER_USER_ID') && tgOwner && prop_('TELEGRAM_BOT_TOKEN')) {
    try { tgSend_(tgOwner, lineFallbackText_(payload)); } catch (e) { console.error('Telegram 備援失敗：' + e); }
  }
  if (kind === 'push' && code === 200) { lineQuotaCount_(lineMsgCount_(payload)); usageSyncLineQuota_(); }   // 記額度；每小時最多一次寫進「LINE用量」分頁
  return code;
}

// LINE 額度是「每則訊息」計算：一次推播含幾則 message 就算幾則
function lineMsgCount_(payload) { return Math.max(1, ((payload && payload.messages) || []).length); }

// LINE 送不出去時，把內容轉成 Telegram 文字（圖卡只留說明）
function lineFallbackText_(payload) {
  const parts = (payload.messages || []).map(m => {
    if (m.type === 'text') return m.text;
    if (m.type === 'flex') return m.altText || '';
    if (m.type === 'image') return '🖼️ 圖片（請到小乖主頁看）';
    return '';
  }).filter(Boolean);
  return '（這則改由 Telegram 送）\n' + parts.join('\n').slice(0, 3800);
}

/* ============ 提醒（時間驅動觸發條件，每 5 分鐘） ============ */
function checkReminders_body() {
  // 2026-12-22 節流：日曆補同步每 15 分鐘、IG 更新每 30 分鐘；提醒本身（下面）仍每 5 分鐘檢查
  try { if (throttleDue_('gcal', 15 * 60000)) schedPart_('checkReminders', '日曆同步', () => withLock_(() => gcalSync_(readAll_()))); } catch (e) { console.error(e); }
  try { kitWatch_(); } catch (e) { console.error(e); }
  try { if (throttleDue_('igRefresh', 30 * 60000)) igRefresh_(); } catch (e) { console.error(e); }
  const owner = prop_('OWNER_USER_ID'), tgOwner = prop_('TG_OWNER_CHAT_ID');
  if ((!owner && !tgOwner) || !prop_('SHEET_ID')) return;
  if (remNothingDue_()) return;   // 2026-12-23 省執行時間：上次看過、資料沒變、下一個提醒還沒到，就不用讀整份資料
  const due = withLock_(() => {
    const d = schedPart_('checkReminders', '讀資料', () => readAll_());
    const now = Date.now();
    const msgs = [], undo = [];
    const purged = purgePast_(d);   // 順便把過了日期的行程刪掉
    let hourAdded = 0;              // 舊行程補上「1 小時前」提醒（新增的行程已在 evRemind_ 加過）
    d.events.forEach(e => { if (hourRemind_(d, e)) hourAdded++; });
    hourAdded += drop30Remind_(d);
    d.reminders.forEach(r => {
      if (r.fired) return;
      const t = parseAt_(r.at);
      if (!t || t > now) return;
      // 提醒要帶上行程的時間點與事項；舊的提醒文字帶有「N 分鐘後：」前綴，發出時拿掉
      const ev = d.events.find(e => e.id === r.src);
      const when = ev ? hm_(ev.time) : '';
      const what = r.text.replace(/^\d+ ?(分鐘|小時)後：/, '');
      msgs.push(r.id.indexOf('h1_') === 0 ? '🔔 1 小時後 ' + when + '：' + what : '⏰ ' + (when ? when + ' ' : '') + what);
      undo.push({ id: r.id, at: r.at });
      if (r.repeat === 'daily' || r.repeat === 'weekly') {
        const step = (r.repeat === 'daily' ? 1 : 7) * 864e5;
        let nt = t;
        while (nt <= now) nt += step;
        r.at = fmtAt_(nt);
      } else {
        r.fired = true;
      }
      r.u = now;
    });
    if (msgs.length || purged || hourAdded) writeAll_(d);
    remNextSet_(d);
    return { msgs: msgs, undo: undo, title: (d.profile && d.profile.title) || '小乖' };
  });
  if (!due.msgs.length) return;
  const note = due.title + '提醒你：\n' + due.msgs.join('\n');
  console.log(note);
  // 先走 Telegram（不占 LINE 額度）；Telegram 沒綁或送失敗才改用 LINE；兩邊都失敗就把提醒還原，5 分鐘後再試
  if (tgOwner && prop_('TELEGRAM_BOT_TOKEN') && tgSend_(tgOwner, note)) return;
  if (owner && lineApi_('push', { to: owner, messages: withQuick_([{ type: 'text', text: note.slice(0, 5000) }]) }, { allow: true, tier: 'must', noFallback: true }) === 200) return;
  console.error('提醒兩邊都送不出去，5 分鐘後再試');
  withLock_(() => {
    const d = readAll_();
    due.undo.forEach(u => {
      const r = d.reminders.find(x => x.id === u.id);
      if (!r || Date.now() - parseAt_(u.at) > 6 * 36e5) return;   // 超過 6 小時就放棄，免得一直重試
      r.at = u.at; r.fired = false; r.u = Date.now();
    });
    writeAll_(d, true);
  });
}

// 下一個提醒的時間（REM_NEXT）：只有 checkReminders 完整讀過才會記；任何寫入（writeAll_）都會先清掉。
// 每 15 分鐘仍完整讀一次，直接在試算表改的資料也看得到。
function remNextClear_() { PropertiesService.getScriptProperties().deleteProperty('REM_NEXT'); }
function remNextSet_(d) {
  const ts = d.reminders.filter(r => !r.fired).map(r => parseAt_(r.at)).filter(Boolean);
  setProp_('REM_NEXT', JSON.stringify({ at: Date.now(), next: ts.length ? Math.min.apply(null, ts) : 0 }));
}
function remNothingDue_() {
  let m = null; try { m = JSON.parse(prop_('REM_NEXT') || 'null'); } catch (e) { m = null; }
  return !!m && Date.now() - m.at < 14 * 60000 && (!m.next || m.next > Date.now());
}

// 過了日期的行程自動刪除（連同它的提醒），記進刪除紀錄，網頁同步時才不會加回來
function purgePast_(d) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), now = Date.now();
  const gone = d.events.filter(e => e.date && e.date < today).map(e => e.id);
  if (!gone.length) return 0;
  d.events = d.events.filter(e => gone.indexOf(e.id) < 0);
  d.reminders = d.reminders.filter(r => gone.indexOf(r.src) < 0);
  gone.forEach(id => { d.deleted[id] = now; });
  return gone.length;
}

/* ============ 試算（金額與 PV） ============ */
// AI 只負責「看出表上寫了什麼」，盒數、金額、PV 一律由程式照價目表計算，不讓 AI 心算。
// 支援兩種輸入：
//   1. 草本產品購買明細表：每個月一欄（服用 N 月），每列「編號＋每次顆數＋早中晚打勾」，另有「保養」欄
//   2. 一般訂單或打字清單：直接寫品項和盒數（例如「211 2盒」）
const DAYS_PER_MONTH = 30;
// 一組＝4 盒的優惠組合；買到 4 盒以上自動換成組合價（2711AB 組合限 2 組）
const PACKS = {
  '2711AB': { single: '2711AB(1)限8盒', set: '2711AB(4)限2組', size: 4, maxSets: 2 },
  '777Q': { single: '777Q', set: '777Q(4)', size: 4, maxSets: 99 },
};
const CODE_ALIAS = { '火山甘露茶': '火山甘露' };
const CAPPED = ['168', '111', '101'];   // SOP：三個月購買上限 4 盒
// SOP 購買建議二：這些品項照「每月固定盒數」算，不看顆數
const FIXED_MONTHLY = { '2711AB': 3, '777Q': 2, '168': 2, '111': 2, '101': 2, '火山甘露': 1 };   // 火山甘露：SOP 一個月一盒
const MIN_2711AB = 3;                    // SOP：新人必須買滿三盒
// 新入會組合與入會贈送（照彥彬試算系統）：女生、男生、九號三種；舊會員不加
const NEW_MEMBER = {
  '女': { pack: '新入會(草本）女', gifts: [['入*會「 211 」', 2], ['入*會「 707 」', 2]] },
  '男': { pack: '新入會(草本）男', gifts: [['入*會「 211 」', 2], ['入*會「 101 」', 2]] },
  '九號': { pack: '新入會(9號）', gifts: [['入*會「 9號兩組」', 1]] },
};
const CAP_BOXES = 4;                 // 每 3 個月的上限，月數更長就等比放寬

function quote_(text, image, fallbackToChat) {
  if (!prop_('OPENAI_API_KEY')) return '還沒設定 OpenAI 金鑰，請到 Apps Script 的指令碼屬性填入 OPENAI_API_KEY。';
  const prices = prices_();
  const sys = '你是訂單辨識助手，負責把圖片或文字轉成 JSON，不要計算金額。\n'
    + '【情況一：草本產品購買明細表】表上有「一、二、三」（或第一、二、三個月）幾欄，每欄標題有「服用 N 月」，'
    + '也可能在欄位底下用紅筆寫「吃3個月」；沒寫月數就當 1。每列有「編號」（印好的或手寫，例如 211、300、299A、211A、255A、2711AB、777Q、260）、'
    + '「顆數」（每次吃幾顆）、「早／中／晚」打勾。只收「顆數有寫數字」的列；顆數空白的列（例如沒用到的月份裡印好的 211）不要收。'
    + 'times 是該列有幾個時段要吃：表格的早、晚通常是印好的勾，就算 2；中也有勾才算 3。'
    + '整欄都沒寫顆數的月份不要放。最右邊的「保養」欄放進 maintenance。左上角有日期、地點，姓名、介紹人照抄；姓名是購買者的人名，不是產品名稱（例如「火山甘露」是產品），看不清楚就留空。'
    + '手寫的 2 常寫得像 >，例如「>60」是 260、「>55A」是 255A、「>711AB」是 2711AB、「7770」「777Q」是 777Q。'
    + '請由上到下一列一列讀，不要跳列、不要把兩列合併；同一欄裡同一個編號只出現一次。'
    + '編號一定是下面價目表裡有的品項編號（例如 211、211A、255A、260、299A、300），讀出來不在價目表裡時，挑字形最像的那個；真的看不出來就照原樣寫，程式會標成看不清楚請人確認。'
    + '顆數通常是 1～6 的小數字。每欄大約有 13 列，寫到最底下的列（例如 2711AB、295）常被漏掉，一定要看到最後一列。'
    + '請先在 raw 裡依欄位把每一列逐字抄下來（例如「一：>711AB 3 ✓✓」），抄完再整理成 periods。\n'
    + '【情況二：一般訂單或打字清單】直接寫品項和數量（盒）的，放進 items，name 要一字不差照抄價目表品項，數量沒寫就當 1。\n'
    + '對應不到價目表的放進 unknown（照原文）。\n'
    + '表上任何地方（空白處、備註、角落）如果有寫試算條件，也要抄出來：payment 寫「現金」或「刷卡」；target 寫目標，例如「22萬PV」「金額 30萬」；'
    + 'buyMonths 是寫明「買幾個月」的數字；join 是入會方式「女」「男」「九號」「舊會員」；monthsWritten：各欄「服用 N 月」的 N 有手寫填上就是 true。沒寫的一律留空，不要猜。\n'
    + '只輸出 JSON：{"name":"","introducer":"","date":"","payment":"","target":"","buyMonths":"","join":"","monthsWritten":false,"raw":["一：肝 211 3 ✓✓"],'
    + '"periods":[{"label":"第一個月","months":1,"rows":[{"code":"211","perDose":3,"times":2}]}],'
    + '"maintenance":[{"code":"211","perDose":3,"times":2}],'
    + '"items":[{"name":"價目表品項","qty":1}],"unknown":["原文"]}\n\n'
    + '價目表品項：\n' + prices.map(p => p.name).join('\n');
  const user = image
    ? [{ type: 'text', text: text || '請辨識這張訂單／購買明細表' }, { type: 'image_url', image_url: { url: image, detail: 'high' } }]
    : text;
  let parsed;
  try {
    // 看手寫明細表用比較強的模型（指令碼屬性 QUOTE_MODEL 可改），一般聊天仍用 MODEL
    const qModel = prop_('QUOTE_MODEL') || AI_MODEL_;
    parsed = JSON.parse(callOpenAI_(sys, [{ role: 'user', content: user }], true, qModel));
    // 明細表再核對一次：拿第一次的結果對照圖片，補漏掉的列、改錯的編號和顆數（失敗就用第一次的結果）
    if (image && (parsed.periods || []).length && prop_('QUOTE_VERIFY') !== 'off') {
      try {
        const check = JSON.parse(callOpenAI_(sys, [
          { role: 'user', content: user },
          { role: 'assistant', content: JSON.stringify(parsed) },
          { role: 'user', content: '請再仔細對照圖片核對一次上面的結果：每一欄（一、二、三、保養）從第一列看到最後一列，'
            + '漏掉的列補上、編號或顆數讀錯的改正、表上沒有的刪掉，服用月數、姓名、介紹人也再確認。'
            + '特別注意每欄最底下幾列、手寫的 2 寫成 > 的編號、紅筆寫的月數。只輸出修正後完整的 JSON（格式同上）。' },
        ], true, qModel));
        if ((check.periods || []).length) parsed = check;
      } catch (e) { console.error('明細表核對失敗：' + e.message); }
    }
  } catch (err) {
    console.error(err);
    if (fallbackToChat) { IMG_NOT_ORDER_ = true; if (CURRENT_TG_CHAT_ && !String(text || '').trim()) return ''; return chat_(text, image); }
    return '抱歉，這次沒辨識成功（' + err.message + '），再傳一次看看。';
  }
  // 手寫編號校正：去掉「肝、心肺」這類字、> 當 2、7770 當 777Q…，對到價目表上的編號
  const fix = fixCode_(prices);
  (parsed.periods || []).concat([{ rows: parsed.maintenance || [] }]).forEach(pd => ((pd && pd.rows) || []).forEach(x => { if (x) x.code = fix(x.code); }));
  // 姓名被讀成產品名稱（例如火山甘露）就清掉，不要印在報表上
  const isProduct = v => { const k = normName_(v || ''); return !!k && (/^\d/.test(k) || !!CODE_ALIAS[k] || prices.some(p => normName_(p.name) === k)); };
  if (isProduct(parsed.name)) parsed.name = '';
  if (isProduct(parsed.introducer)) parsed.introducer = '';
  const hasRows = (parsed.periods || []).some(pd => ((pd && pd.rows) || []).length) || (parsed.items || []).length;
  if (fallbackToChat && !hasRows) { IMG_NOT_ORDER_ = true; if (CURRENT_TG_CHAT_ && !String(text || '').trim()) return ''; return chat_(text, image); }
  logChat_('user', (image ? '（傳了一張訂單圖片要試算）' : '試算 ') + (text || ''));
  const opts = quoteOpts_(text);
  // 明細表：四個問題（付款、PV 或金額、買滿幾個月、入會方式）明細表上或說明欄已經寫了就不再問，其餘才問
  if (filledPeriods_(parsed).length) {
    const fromSheet = sheetOpts_(parsed);
    const merged = Object.assign({}, fromSheet.opts, opts);
    return askOrQuote_(prices, { parsed: parsed, opts: merged, sheetSaid: fromSheet.said, ts: Date.now() });
  }
  return finishQuote_(prices, parsed, Object.assign({ card: false }, opts));
}

/* ---- 明細表試算的兩個問題：現金／刷卡、要買多少 ---- */
const QUOTE_STATE_TTL = 30 * 60 * 1000;

function quoteState_() {
  try {
    const st = JSON.parse(prop_('QUOTE_STATE') || 'null');
    return st && Date.now() - st.ts < QUOTE_STATE_TTL ? st : null;
  } catch (e) { return null; }
}
function saveQuoteState_(st) { st.ts = Date.now(); setProp_('QUOTE_STATE', JSON.stringify(st)); }
function clearQuoteState_() { setProp_('QUOTE_STATE', ''); }

function filledPeriods_(parsed) {
  return (parsed.periods || []).filter(pd => ((pd && pd.rows) || []).some(x => Number(String(x && x.perDose).normalize('NFKC')) > 0));
}

// 從一句話讀出試算條件：現金／刷卡、男／女／舊會員、買幾個月、目標 PV 或金額、照明細表
function quoteOpts_(text) {
  const t = String(text || '').normalize('NFKC');
  const o = {};
  if (/刷卡/.test(t)) o.card = true; else if (/現金/.test(t)) o.card = false;
  if (/舊會員|不入會|非新/.test(t)) o.newMember = false;
  if (/[九9]號/.test(t)) o.gender = '九號'; else if (/男/.test(t)) o.gender = '男'; else if (/女/.test(t)) o.gender = '女';
  if (/照(明細)?表|照單/.test(t)) o.months = 'sheet';
  if (/依\s*PV|PV\s*補|不指定月|不選月|依目標/i.test(t)) o.months = 'none';   // 不選月數，照 PV／金額目標補
  if (/不指定|不用|沒有|都可以|隨便|不限/.test(t)) o.target = { kind: 'none' };
  const CN = { '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10, '十二': 12 };
  const mm = t.match(/(\d+|十二|[一二兩三四五六七八九十])\s*個?月/);
  if (mm) o.months = Number(mm[1]) || CN[mm[1]];
  const num = (v, w) => Math.round(Number(v) * (w ? 10000 : 1));
  const money = t.match(/(?:金額|NT\$?)\s*(\d+(?:\.\d+)?)\s*(萬)?/i) || t.match(/(\d+(?:\.\d+)?)\s*(萬)?\s*元/);
  const pv = t.match(/(\d+(?:\.\d+)?)\s*(萬)?\s*PV/i) || t.match(/PV\s*(\d+(?:\.\d+)?)\s*(萬)?/i)
    || t.match(/(\d+(?:\.\d+)?)\s*(萬)/) || t.match(/(\d{5,7})()/);
  if (money) o.target = { kind: 'amount', value: num(money[1], money[2]) };
  else if (pv && !mm) o.target = { kind: 'pv', value: num(pv[1], pv[2]) };
  // 只說「照明細表」：數量照明細表、也不追目標
  if (o.months === 'sheet' && !o.target) { o.target = { kind: 'none' }; o.targetImplied = true; }
  return o;
}

// 明細表上手寫的試算條件 → 跟說明欄同樣的格式；said 是要顯示給人看「表上寫了什麼」
function sheetOpts_(parsed) {
  const str = v => String(v == null ? '' : v).normalize('NFKC').trim();
  const pay = str(parsed.payment), tgt = str(parsed.target), bm = str(parsed.buyMonths), join = str(parsed.join);
  const o = {}, said = [];
  if (/刷卡/.test(pay)) { o.card = true; said.push('刷卡'); } else if (/現金/.test(pay)) { o.card = false; said.push('現金'); }
  if (tgt) {
    const t = quoteOpts_(/PV|金額|元|NT/i.test(tgt) ? tgt : tgt + 'PV').target;
    if (t && t.kind !== 'none') { o.target = t; said.push(tgt); }
  }
  const m = Number(bm.replace(/[^\d]/g, ''));
  if (m > 0) { o.months = m; said.push('買 ' + m + ' 個月'); }
  else if (parsed.monthsWritten === true || parsed.monthsWritten === 'true') { o.months = 'sheet'; said.push('月數照表上寫的'); }
  const j = quoteOpts_(join);
  if (j.gender) { o.gender = j.gender; said.push(j.gender === '九號' ? '九號入會' : j.gender + '生入會'); }
  else if (j.newMember === false) { o.newMember = false; said.push('舊會員'); }
  return { opts: o, said: said };
}

// 試算前改正明細表：改／加／刪 編號（可指定第幾個月；顆數、次數可省略）
function sheetEdit_(st, text) {
  const t = String(text || '').normalize('NFKC').trim();
  const m = t.match(/^(?:第?\s*([一二三四五六123456])\s*(?:個月|月|欄)?\s*)?(改|加|刪|删|移除|減掉|去掉)\s*([0-9A-Za-z][0-9A-Za-z()]*)\s*(?:(\d+)\s*顆?)?\s*(?:[x×*]\s*(\d)\s*次?|(\d)\s*次)?$/i);
  if (!m) return false;
  const CN = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
  const filled = filledPeriods_(st.parsed);
  if (!filled.length) return false;
  const idx = m[1] ? (CN[m[1]] || Number(m[1])) - 1 : -1;
  if (idx >= filled.length) return false;
  const targets = idx >= 0 ? [filled[idx]] : filled;
  const code = m[3].toUpperCase(), key = normName_(code);
  const dose = m[4] ? Number(m[4]) : 0, times = Number(m[5] || m[6]) || 0;
  const same = x => normName_(x.code) === key;
  if (/刪|删|移除|減掉|去掉/.test(m[2])) {
    targets.forEach(pd => { pd.rows = pd.rows.filter(x => !same(x)); });
    return true;
  }
  const hits = [];
  if (m[2] === '改') targets.forEach(pd => pd.rows.filter(same).forEach(x => hits.push(x)));
  if (hits.length) {
    hits.forEach(x => { if (dose) x.perDose = dose; if (times) x.times = times; });
  } else {
    (idx >= 0 ? filled[idx] : filled[0]).rows.push({ code: code, perDose: dose || 3, times: times || 2 });
  }
  return true;
}

function askOrQuote_(prices, st) {
  const joinAsked = st.opts.gender || st.opts.newMember === false;
  // 順序（2026-10-29 使用者指定）：現金／刷卡 → 先問 PV 目標 → PV 沒指定才問買幾個月 → 入會方式
  // 有 PV 目標就依 PV 補（不用再問月數）；說明欄或表上只寫了目標、沒寫月數，也是依目標補
  const o = st.opts, hasTarget = o.target && o.target.kind !== 'none';
  if (!o.months && hasTarget) o.months = 'none';
  if (o.months === 'none' && o.target && !hasTarget) delete o.months;   // 選「不指定」PV 又沒有月數：改問月數
  const needPV = o.target === undefined && (o.months === undefined || o.months === 'none');
  const needMonths = !needPV && o.months === undefined;
  if (o.card === undefined || needPV || needMonths || !joinAsked) {
    const intro = [];
    if (!st.asked) {
      const p = st.parsed;
      const known = {};
      prices.forEach(x => { known[normName_(x.name)] = 1; });
      Object.keys(CODE_ALIAS).forEach(k => { known[normName_(k)] = 1; });
      let unsure = 0;
      intro.push('📋 收到' + (p.name ? ' ' + p.name + ' 的' : '') + '明細表，我看到：（括號是每次幾顆 × 一天幾次）');
      filledPeriods_(p).forEach(pd => intro.push('', '【' + (pd.label || '') + '｜服用 ' + (Number(pd.months) || 1) + ' 個月】\n'
        + pd.rows.filter(x => Number(String(x.perDose).normalize('NFKC')) > 0).map(x => {
          const ok = known[normName_(x.code)] || FIXED_MONTHLY[normName_(x.code)];
          if (!ok) unsure++;
          return (ok ? '' : '❓') + x.code + '（' + x.perDose + '×' + (Number(x.times) || 2) + '）';
        }).join('、')));
      if (unsure) intro.push('', '❓ 是看不清楚、價目表沒有的編號，請幫我改正');
      if ((st.sheetSaid || []).length) intro.push('', '📝 表上寫了：' + st.sheetSaid.join('、') + '（這幾題就不再問）');
      intro.push('', '✏️ 有讀錯可以直接打：「改 255A 3顆」「刪 270」「加 260 3顆」「第二個月 加 211 3顆」，改完會再給你看一次', '', '────────', '');
      st.asked = true;
    }
    saveQuoteState_(st);
    if (st.opts.card === undefined) {
      return { text: intro.concat(['1️⃣ 這次是現金還是刷卡？']).join('\n'), buttons: [['💵 現金', '💳 刷卡']] };
    }
    if (needPV) {
      return { text: intro.concat(['2️⃣ 要買到多少 PV？',
        '可以選下面的按鈕，或直接打：「PV 15萬」「金額 30萬」；月數會自動拉長到達標為止。選「不指定」就改問買幾個月']).join('\n'),
        buttons: [['22萬PV', '30萬PV'], ['不指定']] };
    }
    if (needMonths) {
      return { text: intro.concat(['3️⃣ 要買滿幾個月？',
        '選了月數就照月數算；選「不指定」就照明細表上的數量']).join('\n'),
        buttons: [['買滿1個月', '買滿2個月', '買滿3個月'], ['照明細表', '不指定']] };
    }
    return { text: intro.concat(['4️⃣ 入會方式？', '男生、女生、九號三種入會組合；已經是會員就選「舊會員」']).join('\n'),
      buttons: [['👩 女生', '👨 男生'], ['9️⃣ 九號', '舊會員']] };
  }
  clearQuoteState_();
  return finishQuote_(prices, st.parsed, st.opts);
}

function finishQuote_(prices, parsed, opts) {
  parsed.card = !!opts.card;
  parsed.newMember = opts.newMember !== false;
  parsed.gender = opts.gender || '';
  const months = Number(opts.months) || 0;
  const target = opts.target && opts.target.kind !== 'none' ? opts.target : null;
  // 有選月數就只算那幾個月（月數優先，2026-10-15 使用者選的），不夠目標只註明還差多少；
  // 沒選月數才照目標把最後一個月份拉長到達標為止
  let base = months ? sliceMonths_(parsed, months) : parsed;
  // 要補到目標時，用「保養」欄（211、300、299A 這類基本款）往後補，不要把第三個月的 111／101／168 一起拉長
  const fill = target && !months;
  if (fill && (parsed.maintenance || []).length) {
    const amt = target.kind === 'amount';
    const r0 = applyCash211_(computeQuote_(prices, base));
    const got = r0.lines.reduce((a, l) => a + (amt ? l.price : l.pv), 0);
    if (r0.isSheet && got < target.value) {
      base = Object.assign({}, base, { maintenance: [],
        periods: (base.periods || []).concat([{ label: '保養', months: 1, rows: JSON.parse(JSON.stringify(parsed.maintenance)) }]) });
    }
  }
  let result = fitTarget_(prices, base, fill ? target.value : 0, target ? target.kind : '');
  // 明細表本身就超過目標才照 SOP 刪減；為了達標往後補的，不再回頭刪
  if (target && result.isSheet && !result.extended) result = trimToTarget_(prices, base, target, result);
  if (months) {
    let note = '🗓️ 買滿 ' + months + ' 個月';
    if (target) {
      const amt = target.kind === 'amount';
      const got = result.lines.reduce((a, l) => a + (amt ? l.price : l.pv), 0);
      const tName = amt ? '金額 NT$ ' + target.value.toLocaleString('en-US') : (target.value / 10000) + '萬PV';
      note += got >= target.value ? '，已達 ' + tName
        : '，離 ' + tName + ' 還差 ' + (amt ? 'NT$ ' : '') + (target.value - got).toLocaleString('en-US') + (amt ? '' : ' PV') + '（照月數算，沒有自動補）';
    }
    result.goalNote = note;
  }
  LAST_QUOTE_ = result.lines.length ? result : null;
  if (result.isSheet) result.byMonths = [1, 2, 3].map(m => byMonths_(prices, parsed, m));
  const answer = quoteText_(result);
  logChat_('assistant', answer);
  return answer;
}

// SOP：現金購買 211 可少算——贈品 211(30)（每瓶 30 顆）和入會送的 211 盒數先扣掉，211 只買不夠的部分。
// 贈品數又看總金額，所以來回算到穩定為止；刷卡沒有贈品，不扣
function applyCash211_(r) {
  if (r.card || !r.isSheet) return r;   // 打字或訂單照原數量，不幫你改
  const l = r.lines.filter(x => normName_(x.name) === '211')[0];
  if (!l || !l.qty) return r;
  const need = l.qty, unitP = l.price / l.qty, unitPv = l.pv / l.qty;
  const joined = r.lines.filter(x => /入.*會/.test(x.name) && /211/.test(x.name)).reduce((a, x) => a + x.qty, 0);
  const others = r.lines.filter(x => x !== l).reduce((a, x) => a + x.price, 0);
  let qty = need, gifts = 0;
  for (let i = 0; i < 10; i++) {
    gifts = Math.floor((others + qty * unitP) / CASH_GIFT_AMOUNT);
    const next = Math.max(0, need - joined - Math.floor(gifts * 30 / 90));
    if (next === qty) break;
    qty = next;
  }
  if (qty === need) return r;
  l.qty = qty; l.price = unitP * qty; l.pv = unitPv * qty;
  if (!qty) r.lines = r.lines.filter(x => x !== l);
  r.notes = (r.notes || []).concat(['現金：211 需要 ' + need + ' 盒，扣掉' + (joined ? '入會送的 ' + joined + ' 盒和' : '')
    + '贈品 211(30) ' + gifts + ' 瓶（' + gifts * 30 + ' 顆），只買 ' + qty + ' 盒']);
  return r;
}

// 只買前 m 個月：照明細表的月份順序取，取到 m 個月為止；表上不夠 m 個月就把最後一段拉長
function byMonths_(prices, parsed, m) {
  const r = applyCash211_(computeQuote_(prices, sliceMonths_(parsed, m)));
  const amount = r.lines.reduce((a, l) => a + l.price, 0);
  return { months: m, amount: amount, pv: r.lines.reduce((a, l) => a + l.pv, 0), gifts: r.card ? 0 : Math.floor(amount / CASH_GIFT_AMOUNT) };
}

function sliceMonths_(parsed, m) {
  const copy = JSON.parse(JSON.stringify(parsed));
  const filled = filledPeriods_(copy);
  let left = m;
  const out = [];
  filled.forEach(pd => {
    if (left <= 0) return;
    const take = Math.min(left, Math.max(1, Number(pd.months) || 1));
    out.push(Object.assign({}, pd, { months: take }));
    left -= take;
  });
  if (left > 0 && out.length) out[out.length - 1].months += left;
  copy.periods = out;
  return copy;
}

// SOP 刪減原則：超過目標時，從第三個月（最後一個月份）的產品開始刪，基本款 211、300、299A 不刪；
// 一項一項試著拿掉，拿掉後仍達標才真的刪，最後留下「剛好達標」的組合
const BASIC_CODES = ['211', '300', '299A'];
function trimToTarget_(prices, base, target, result) {
  const sum = q => q.lines.reduce((a, l) => a + (target.kind === 'amount' ? l.price : l.pv), 0);
  if (sum(result) <= target.value) return result;
  const work = JSON.parse(JSON.stringify(base));
  const calc = () => applyCash211_(computeQuote_(prices, work));
  const removed = [];
  let best = result;
  const filled = filledPeriods_(work);
  for (let pi = filled.length - 1; pi >= 0; pi--) {
    const pd = filled[pi];
    for (let ri = pd.rows.length - 1; ri >= 0; ri--) {
      const row = pd.rows[ri];
      if (BASIC_CODES.indexOf(normName_(row.code)) >= 0 || !(Number(String(row.perDose).normalize('NFKC')) > 0)) continue;
      pd.rows.splice(ri, 1);
      const r = calc();
      if (r.lines.length && sum(r) >= target.value) { best = r; removed.push((pd.label || '') + ' ' + row.code); }
      else pd.rows.splice(ri, 0, row);
    }
  }
  if (!removed.length) return result;
  ['target', 'targetKind', 'fitLabel'].forEach(k => { if (result[k] !== undefined) best[k] = result[k]; });
  best.notes = (best.notes || []).concat(['✂️ 依 SOP 刪減原則（超過目標先刪第三個月、基本款 211／300／299A 不刪），拿掉：' + removed.join('、')]);
  return best;
}

// 有目標 PV 時：把最後一個有寫顆數的月份拉長（一次加 1 個月），直到總 PV 達標；最多 36 個月
function fitTarget_(prices, parsed, target, kind) {
  const calc = () => applyCash211_(computeQuote_(prices, parsed));
  let r = calc();
  if (!target || !r.isSheet) return r;
  const filled = filledPeriods_(parsed);
  const last = filled[filled.length - 1];
  const pvOf = q => q.lines.reduce((a, l) => a + (kind === 'amount' ? l.price : l.pv), 0);
  let m = Math.max(1, Number(last.months) || 1);
  let extended = false;
  while (pvOf(r) < target && m < 36) {
    last.months = ++m;
    r = calc();
    extended = true;
  }
  r.extended = extended;
  r.target = target;
  r.targetKind = kind || 'pv';
  r.fitLabel = String(last.label || '');
  return r;
}

// 把辨識結果換算成購買清單：明細表依「每次顆數 × 時段 × 30 天 × 月數 ÷ 每盒顆數」無條件進位成盒數
function computeQuote_(prices, parsed) {
  const byName = {};
  prices.forEach(p => { byName[normName_(p.name)] = p; });
  const find = code => {
    const k = normName_(CODE_ALIAS[normName_(code)] || code);
    return byName[k] || null;
  };
  const num = (v, d) => { const n = Number(String(v == null ? '' : v).normalize('NFKC')); return n > 0 ? n : d; };
  const unknown = (parsed.unknown || []).map(String).filter(Boolean);
  const boxes = {}, order = [];
  const add = (key, n) => { if (!boxes[key]) { boxes[key] = 0; order.push(key); } boxes[key] += n; };

  // 某個編號在一段期間要幾盒
  const boxesFor = (code, perDose, times, months) => {
    const pack = PACKS[normName_(code)];
    const p = pack ? byName[normName_(pack.single)] : find(code);
    if (!p) return null;
    const pills = perDose * times * DAYS_PER_MONTH * months;
    const fixed = FIXED_MONTHLY[normName_(code)];
    return { key: pack ? normName_(code) : p.name, n: fixed ? fixed * months : Math.ceil(pills / (p.perBox || 90)) };
  };

  const periods = [];
  (parsed.periods || []).forEach((pd, i) => {
    const months = num(pd && pd.months, 1);
    const rows = [];
    ((pd && pd.rows) || []).forEach(r => {
      const code = String((r && r.code) || '').trim();
      const perDose = num(r && r.perDose, 0);
      if (!code || !perDose) return;
      const times = Math.min(3, num(r.times, 2));
      const b = boxesFor(code, perDose, times, months);
      if (!b) { unknown.push(code); return; }
      add(b.key, b.n);
      rows.push(code + '(' + perDose + ')');
    });
    if (rows.length) periods.push({ label: String((pd && pd.label) || '第' + (i + 1) + '段'), months: months, rows: rows });
  });
  const isSheet = periods.length > 0;
  const totalMonths = periods.reduce((a, pd) => a + pd.months, 0);
  const notes = [];
  // 新入會：加入會組合和入會贈送（女：211、707 各 2；男：211、101 各 2；九號：9號兩組 1）
  if (isSheet && parsed.newMember !== false) {
    const g = parsed.gender || '女';
    const join = NEW_MEMBER[g];
    if (find(join.pack)) add(find(join.pack).name, 1);
    join.gifts.forEach(x => { const p = find(x[0]); if (p) add(p.name, x[1]); });
    if (!parsed.gender) notes.push('新入會預設用「女」的組合；男生打「男」、九號打「九號」，舊會員打「舊會員」');
  }
  if (isSheet) {
    const tea = find('火山甘露');
    if (tea && !boxes[tea.name]) add(tea.name, totalMonths);   // SOP：火山甘露一個月一盒
  }

  (parsed.items || []).forEach(it => {
    const name = String((it && it.name) || '').trim();
    const qty = Math.max(1, Math.round(num(it && it.qty, 1)));
    const pack = PACKS[normName_(name)];
    const p = pack ? null : find(name);
    if (pack) add(normName_(name), qty);
    else if (p) add(p.name, qty);
    else if (name) unknown.push(name);
  });

  // 換成價目表上的實際品項（4 盒以上自動用組合價）
  const lines = [];
  const warn = [];
  order.forEach(key => {
    let n = boxes[key];
    const cap = Math.floor(CAP_BOXES * Math.max(3, totalMonths) / 3);
    if (isSheet && CAPPED.indexOf(key) >= 0 && n > cap) {
      warn.push(key + ' 算出 ' + n + ' 盒，依 SOP 上限（每 3 個月 ' + CAP_BOXES + ' 盒）調成 ' + cap + ' 盒');
      n = cap;
    }
    if (isSheet && key === '2711AB' && n < MIN_2711AB) n = MIN_2711AB;
    const pack = PACKS[key];
    if (pack) {
      const sets = Math.min(Math.floor(n / pack.size), pack.maxSets);
      const singles = n - sets * pack.size;
      if (sets) lines.push(line_(byName[normName_(pack.set)], sets, key + ' ' + sets * pack.size + ' 盒'));
      if (singles) lines.push(line_(byName[normName_(pack.single)], singles, key + ' ' + singles + ' 盒'));
    } else {
      lines.push(line_(byName[normName_(key)], n));
    }
  });

  lines.forEach(l => {
    const m = l && String(l.name).normalize('NFKC').match(/限(\d+)/);
    if (m && l.qty > Number(m[1])) warn.push(l.name + ' 限購 ' + m[1] + '，目前 ' + l.qty);
  });

  const maint = [];
  ((parsed.maintenance) || []).forEach(r => {
    const code = String((r && r.code) || '').trim();
    const perDose = num(r && r.perDose, 0);
    if (!code || !perDose) return;
    const b = boxesFor(code, perDose, Math.min(3, num(r.times, 2)), 1);
    if (!b) { unknown.push(code); return; }
    const pack = PACKS[b.key];
    maint.push(line_(byName[normName_(pack ? pack.single : b.key)], b.n, code + '(' + perDose + ')'));
  });

  return {
    name: String(parsed.name || ''), introducer: String(parsed.introducer || ''), date: String(parsed.date || ''),
    isSheet: isSheet, periods: periods, totalMonths: totalMonths, card: !!parsed.card, lines: lines.filter(Boolean), maint: maint.filter(Boolean),
    unknown: unknown.filter((x, i, a) => a.indexOf(x) === i), warn: warn, notes: notes,
  };
}

// 報表圖片上的組合價品名比較好懂：「2711AB(4)限2組」→「2711AB 4盒組合」、「2711AB(1)限8盒」→「2711AB 單盒」
function packName_(name) {
  return String(name).replace(/^(.+?)\((\d+)\)限\d+組$/, (m, a, b) => a + ' ' + b + '盒組合').replace(/^(.+?)\(1\)限\d+盒$/, '$1 單盒');
}

function line_(p, qty, label) {
  if (!p) return null;
  return { name: p.name, label: label || p.name, qty: qty, price: p.price * qty, pv: p.pv * qty };
}

// 文字和圖片共用的數字：總金額、PV、贈品、天數、獎金
function reportData_(r) {
  let amount = 0, pv = 0;
  r.lines.forEach(l => { amount += l.price; pv += l.pv; });
  const gifts = r.card ? 0 : Math.floor(amount / CASH_GIFT_AMOUNT);
  const twos = r.lines.filter(l => /^2/.test(l.name)).map(l => l.qty);
  const days = twos.length ? Math.max.apply(null, twos) * DAYS_PER_BOX : 0;
  const newMember = r.lines.some(l => /入會|新會員/.test(l.name));
  const bonus = Object.keys(BONUS_RATES).map(type => {
    const tier = BONUS_RATES[type].filter(t => pv >= t[0])[0];
    if (!tier) return { type: type, tier: null };
    const b = Math.floor(amount * tier[1]);
    return { type: type, tier: tier, pct: Math.round(tier[1] * 100), amount: b, afterTax: Math.floor(b * 0.9), from: tier[0] };
  });
  return { amount: amount, pv: pv, gifts: gifts, days: days, newMember: newMember,
    bonusBlocked: newMember && pv < NEW_MEMBER_PV, bonus: bonus };
}

function quoteText_(r) {
  if (!r.lines.length) {
    return '我沒從裡面找到價目表上的品項' + (r.unknown.length ? '（看到：' + r.unknown.join('、') + '）' : '')
      + '。可以拍清楚一點再傳，或直接打字：試算 211 2盒、777Q 1盒';
  }
  const n = x => Number(x).toLocaleString('en-US');
  const d = reportData_(r);
  const amount = d.amount, pv = d.pv, gifts = d.gifts, days = d.days;

  const out = ['🧾 康園試算報表'];
  const who = [r.name ? '購買者 ' + r.name : '', r.introducer ? '介紹人 ' + r.introducer : '', r.date].filter(Boolean).join('｜');
  if (who) out.push(who);
  out.push((r.card ? '💳 刷卡' : '💵 現金') + (r.isSheet ? '｜服用 ' + r.totalMonths + ' 個月' : '') + (days ? '｜預估可使用 ' + days + ' 天' : ''));
  if (r.target) out.push('🎯 目標' + (r.targetKind === 'amount' ? '金額 NT$ ' + n(r.target) : ' ' + n(r.target) + ' PV') + '：'
    + (r.fitLabel ? r.fitLabel + '的' : '') + '服用月數自動調整到達標為止');
  if (r.goalNote) out.push(r.goalNote);
  if (r.isSheet) {
    out.push('', '【看到的內容】（括號是每次顆數）');
    r.periods.forEach(pd => out.push(pd.label + '（服用 ' + pd.months + ' 個月）：' + pd.rows.join('、')));
  }
  out.push('', '【品項明細】');
  r.lines.forEach(l => {
    out.push((l.label !== l.name ? l.label + '（' + l.name + ' × ' + l.qty + '）' : l.name + ' × ' + l.qty));
    out.push('　金額 ' + n(l.price) + '｜PV ' + n(l.pv));
  });
  if (gifts) out.push(GIFT_NAME + ' × ' + gifts + '（現金每滿 2 萬送 1 瓶）');

  out.push('', '💰 總金額：NT$ ' + n(amount), '🎯 總 PV：' + n(pv));
  TARGETS_PV.forEach(t => out.push('距離 ' + (t / 10000) + ' 萬 PV：' + (pv >= t ? '0 🎉 已達標' : n(t - pv))));

  out.push('', '【預計獎金】（總金額 × 級距 %，扣稅 10%）');
  if (d.bonusBlocked) {
    out.push('新入會需累積滿 2 萬 PV 才開始計算獎金，目前暫無');
  } else {
    d.bonus.forEach(b => out.push(b.tier ? b.type + ' ' + b.pct + '%：約 NT$ ' + n(b.amount) + '，扣稅後約 NT$ ' + n(b.afterTax) : b.type + '：PV 未達最低門檻'));
    if (d.newMember) out.push('（有新入會：總 PV 已滿 2 萬門檻）');
  }

  if (r.byMonths) {
    out.push('', '【買幾個月要多少】');
    r.byMonths.forEach(b => out.push('買 ' + b.months + ' 個月：NT$ ' + n(b.amount) + '｜PV ' + n(b.pv) + (b.gifts ? '｜贈品 ' + b.gifts + ' 瓶' : '')));
  }
  if (r.maint.length) {
    let ma = 0, mp = 0;
    out.push('', '【保養：之後每個月】');
    r.maint.forEach(l => { ma += l.price; mp += l.pv; out.push(l.label + ' → ' + l.name + ' × ' + l.qty); });
    out.push('每月金額：' + n(ma) + ' 元｜PV ' + n(mp) + '（不含在上面的總計）');
  }
  if (r.warn.length || (r.notes || []).length) out.push('');
  (r.notes || []).forEach(w => out.push('💡 ' + w));
  r.warn.forEach(w => out.push('⚠️ ' + w));
  if (r.unknown.length) out.push('', '⚠️ 這些我對不到價目表，沒算進去：' + r.unknown.join('、'));
  out.push('', r.isSheet ? '盒數＝每次顆數 × 時段 × 30 天 × 月數 ÷ 每盒顆數（無條件進位）。字是辨識出來的，請再核對一次。'
    : '數量是辨識出來的，請再核對一次。');
  return out.join('\n');
}

// 全形半形、空白、括號統一，避免「(Ａ)」「（A）」對不上
// 回傳一個把手寫編號校正成價目表編號的函式；對不到就照原樣（摘要會標 ❓）
function fixCode_(prices) {
  const known = {};
  const addKey = k => { if (k) known[k] = k; };
  prices.forEach(p => { const k = normName_(p.name); addKey(k); addKey(k.replace(/[(（].*$/, '')); });
  Object.keys(PACKS).concat(Object.keys(FIXED_MONTHLY)).forEach(addKey);
  Object.keys(CODE_ALIAS).forEach(k => { known[normName_(k)] = CODE_ALIAS[k]; });
  const look = k => known[k] || '';
  return code => {
    const raw = normName_(code);
    if (!raw || look(raw)) return look(raw) || String(code || '');
    // 有數字的才去掉中文說明（「肝211」「消炎211A」）；「火山甘露」這種純文字保留
    let k = /\d/.test(raw) ? raw.replace(/^[^0-9A-Z>＞]+/, '').replace(/[^0-9A-Z>＞]/g, '') : raw;
    k = k.replace(/^[>＞]+/, '2');
    const tries = [k, '2' + k,
      k.replace(/[OD]/g, '0'), k.replace(/Z/g, '2'), k.replace(/S/g, '5'), k.replace(/[IL|]/g, '1'),
      /^777./.test(k) && k.length === 4 ? '777Q' : '',
      /^7?711A[B8]$/.test(k) ? '2711AB' : '',
      k.replace(/8$/, 'B'), k.replace(/^Z/, '2')];
    for (const t of tries) if (t && look(t)) return look(t);
    return k || String(code || '');
  };
}

function normName_(s) {
  return String(s || '').normalize('NFKC').replace(/\s+/g, '').toUpperCase();
}

function prices_() {
  const ss = ss_();
  let sh = ss.getSheetByName(PRICE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PRICE_SHEET);
    const rows = DEFAULT_PRICES.map(l => l.split('|')).map(r => [r[0], Number(r[1]), Number(r[2]), Number(r[3] || 90)]);
    sh.getRange(1, 1, 1, 4).setValues([['品項', 'PV', '金額', '每盒顆數']]).setFontWeight('bold');
    sh.getRange(2, 1, rows.length, 4).setValues(rows);
    sh.setFrozenRows(1);
  }
  const last = sh.getLastRow();
  if (last < 2) return [];
  const num = v => Number(String(v).normalize('NFKC').replace(/[,\s]/g, '')) || 0;
  return sh.getRange(2, 1, last - 1, 4).getValues()
    .filter(r => String(r[0]).trim())
    .map(r => ({ name: String(r[0]).trim(), pv: num(r[1]), price: num(r[2]), perBox: num(r[3]) || 90 }));
}

// 第一次試算時寫進「價目表」分頁（品項|PV|金額|每盒顆數，沒寫每盒顆數就是 90）；之後改價格請直接改試算表，不用改這裡
const DEFAULT_PRICES = [
  '新入會(9號）|17280|29800',
  '新入會(草本）男|9000|15400',
  '新入會(草本）女|9000|15400',
  '2711AB(1)限8盒|3600|4880|60',
  '2711AB(4)限2組|12600|17920|60',
  '211|2160|2960',
  '300|2160|2980',
  '299A|2280|3240',
  '火山甘露|2250|3220',
  '200|2280|3240',
  '201|2160|2960',
  '202|2160|2880',
  '205|2160|2880',
  '209|2280|3240',
  '210|2280|3240',
  '211A|2280|3240',
  '220|2160|2960',
  '222|2280|3240',
  '233|2160|2960',
  '240|2160|2960',
  '255A|2280|3240',
  '260|2160|2960',
  '266|2160|2960',
  '268|2280|3240',
  '270|2280|3240',
  '280|2160|2880',
  '286|2160|2880',
  '288|2160|2880',
  '289|2280|3240',
  '290|2160|2960',
  '295|2160|2980',
  '299|2280|3240',
  '701|2160|2980',
  '702|2160|2880',
  '703|2160|2880',
  '705|2160|2880',
  '706|2160|2880',
  '707|2160|2880',
  '708|2280|3240',
  '747AB|2880|4000',
  '777Q|3600|4880',
  '777Q(4)|12600|17920',
  '大女王|7680|10240',
  '極樂鳥|2880|4000',
  '101|2160|2880',
  '111|2280|3240',
  '168|2280|3240',
  '金色果(2）|2000|3040',
  '海神泥|2250|3050',
  '復甦精華露|2160|2960',
  '潔面乳|1350|1880',
  '玫瑰化妝水|1350|1880',
  '植萃粉底乳|800|1120',
  '彼拉提斯精油|2160|2960',
  '隱形面膜|1800|2480',
  '命運1號|2700|3680',
  '命運9號（2)|9720|12960',
  '冰晶球（大）|4050|5550',
  '冰晶球（小）|3900|5350',
  '親密潔淨露 (3)|3150|4320',
  '密集保濕精華液|2100|2880',
  '保濕澎潤日霜|1350|1800',
  '閃耀眼膜|2100|2880',
  '深層保濕再生精萃|1050|1450',
  '保濕全能日霜|2100|2880',
  '水光肌黃金精萃|2900|3980',
  '青春眼膠|1350|1880',
  '紓壓晚霜|2100|2960',
  '緊緻濃縮精華液|3000|4080',
  '逆齡晚霜|4050|5550',
  '淡斑修護霜|2000|2700',
  '逆齡眼霜|2100|2880',
  '贈品 211(30)|0|0',
  '入*會「 211 」|0|0',
  '入*會「 101 」|0|0',
  '入*會「 707 」|0|0',
  '入*會「 9號兩組」|0|0',
  '女人三寶(Ａ)|52560|74760',
  '女人三寶(Ｂ)|77520|108280',
  '男人三寶(Ａ)|35760|52760',
  '男人三寶(Ｂ)|48360|70680',
  '駐顏回春(Ａ)|51840|75640',
  '駐顏回春(Ｂ)|71280|101560'
];

/* ============ 試算報表圖片（Telegram） ============ */
// 用 Google 簡報畫一張「康園試算報表」風格的圖：建立暫時的簡報 → 一次 batchUpdate 畫好 → 取 PNG 縮圖 → 刪掉簡報。
// 圖片直接傳到 Telegram，另外存一份到自己雲端硬碟的「小乖試算報表」資料夾（不公開）。
let LAST_QUOTE_ = null;
const REPORT_FOLDER = '小乖試算報表';
const REPORT_BY = '彥彬｜特助小乖';   // 報表上的「試算者」
const CARD_BY = '彥彬｜生活筆記 @248zwwwu';   // 智囊軍師圖卡底部署名
const C = {
  bg: '#1c1c1c', card: '#262626', gold: '#d4af37', gold2: '#f0c75e', teal: '#2ee6c5', purple: '#c084fc',
  white: '#ffffff', grey: '#9a9a9a', head: '#2f6fb5', row1: '#ffffff', row2: '#eef1f5', ink: '#222222', qty: '#b07a00', green: '#4ade80',
};

// 第一次使用前在編輯器執行一次，讓 Google 授權「簡報」與「雲端硬碟」權限
function authorizeReport() {
  const id = slidesApi_('post', '', { title: '小乖授權測試' }).presentationId;
  SlidesApp.openById(id);
  DriveApp.getFileById(id).setTrashed(true);
  Logger.log('授權完成，可以產生試算報表圖片了。');
}

function slidesApi_(method, path, body) {
  // 優先用 Apps Script「服務」裡加入的 Google Slides API（不用另外到 Cloud 主控台啟用）
  if (typeof Slides !== 'undefined') {
    // 「The service is currently unavailable」多半是暫時的，最多試 3 次
    for (let i = 0; ; i++) {
      try { return slidesAdv_(path, body); } catch (err) {
        if (i >= 2 || !/unavailable|internal|backend|503|500/i.test(err.message)) throw err;
        Utilities.sleep(1500 * (i + 1));
      }
    }
  }
  const opt = {
    method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  };
  if (body) opt.payload = JSON.stringify(body);
  // 查詢可以安全重試；建立／修改不重送，免得多一份簡報
  const res = method === 'get' ? netFetch_('https://slides.googleapis.com/v1/presentations' + path, opt) : UrlFetchApp.fetch('https://slides.googleapis.com/v1/presentations' + path, opt);
  if (res.getResponseCode() !== 200) throw new Error('Slides ' + res.getResponseCode() + '：' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText());
}

function slidesAdv_(path, body) {
  if (path === '') return Slides.Presentations.create(body);
  let m = path.match(/^\/([^/:]+):batchUpdate$/);
  if (m) return Slides.Presentations.batchUpdate(body, m[1]);
  m = path.match(/^\/([^/]+)\/pages\/([^/?]+)\/thumbnail/);
  if (m) return Slides.Presentations.Pages.getThumbnail(m[1], m[2], { 'thumbnailProperties.mimeType': 'PNG', 'thumbnailProperties.thumbnailSize': 'LARGE' });
  m = path.match(/^\/([^/:?]+)$/);
  if (m) return Slides.Presentations.get(m[1]);
  throw new Error('不支援的 Slides 呼叫：' + path);
}

function rgb_(hex) {
  const h = hex.replace('#', '');
  return { red: parseInt(h.slice(0, 2), 16) / 255, green: parseInt(h.slice(2, 4), 16) / 255, blue: parseInt(h.slice(4, 6), 16) / 255 };
}

// 組出畫報表的 Slides 請求（拆出來方便測試）；回傳 { W, H, build(slideId) }
// 報表配色：象牙白香檳金（使用者 2026-10-16 選 A，版面照他給的截圖）
const RC = { bg: '#F6F1E7', paper: '#FBF8F2', row2: '#F3EDE1', line: '#E4DACA', ink: '#2A2118', soft: '#6E604E', gold: '#A07C34',
  gold2: '#C9A56A', headTx: '#F1DFB4', green: '#1F5C4E', track: '#E9E1D2', white: '#FFFDF8' };
function reportLayout_(r) {
  const d = reportData_(r);
  const n = x => Number(x).toLocaleString('en-US');
  // 原本報表的項目都保留（使用者 2026-10-16）：入會贈送／現金贈品標示、合計列、付款與天數、系統名、辨識提醒與時間
  const rows = r.lines.map(l => l.price || l.pv
    ? { name: packName_(l.name), qty: l.qty, price: n(Math.round(l.price / l.qty)), pv: n(Math.round(l.pv / l.qty)), amount: n(l.price), spv: n(l.pv) }
    : { name: l.name, qty: l.qty, price: '入會贈送', pv: '—', amount: '贈送', spv: '—', free: true });
  if (d.gifts) rows.push({ name: GIFT_NAME, qty: d.gifts, price: '滿 2 萬送 1', pv: '—', amount: '贈品', spv: '—', free: true });
  const boxes = r.lines.reduce((a, l) => a + l.qty, 0);

  const W = 540, X = 20, TW = 500, HEAD = 34, ROW = 29;
  const payTop = 96, whoTop = 136, tableTop = 184, TOTAL = 30;
  let y = tableTop + HEAD + rows.length * ROW + TOTAL + 12;
  const sumTop = y; y += 92 + 10;
  const tgtTop = y; y += 60 + 10;
  const bonusTop = y; const bonusH = d.bonusBlocked ? 44 : 28 + d.bonus.length * 19; y += bonusH + 8;
  const footTop = y; y += 26;

  const build = slide => {
    const req = [];
    req.push({ updatePageProperties: { objectId: slide, pageProperties: { pageBackgroundFill: { solidFill: { color: { rgbColor: rgb_(RC.bg) } } } }, fields: 'pageBackgroundFill.solidFill.color' } });
    let k = 0;
    const place = (w, h, x, yy) => ({ pageObjectId: slide,
      size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
      transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: yy, unit: 'PT' } });
    const shape = (type, x, yy, w, h, fill, outline) => {
      const id = (type === 'RECTANGLE' ? 'xg_rect_' : 'xg_box_') + (k++);
      req.push({ createShape: { objectId: id, shapeType: type, elementProperties: place(w, h, x, yy) } });
      req.push({ updateShapeProperties: { objectId: id, fields: 'shapeBackgroundFill,outline', shapeProperties: {
        shapeBackgroundFill: fill ? { solidFill: { color: { rgbColor: rgb_(fill) } } } : { propertyState: 'NOT_RENDERED' },
        outline: outline ? { outlineFill: { solidFill: { color: { rgbColor: rgb_(outline) } } }, weight: { magnitude: 1, unit: 'PT' } }
          : { propertyState: 'NOT_RENDERED' } } } });
      return id;
    };
    const box = (x, yy, w, h, fill, outline) => shape('ROUND_RECTANGLE', x, yy, w, h, fill, outline);
    const rect = (x, yy, w, h, fill) => shape('RECTANGLE', x, yy, w, h, fill, null);
    const text = (str, x, yy, w, h, size, color, bold, align, font) => {
      const id = 'xg_txt_' + (k++);
      req.push({ createShape: { objectId: id, shapeType: 'TEXT_BOX', elementProperties: place(w, h, x, yy) } });
      req.push({ insertText: { objectId: id, text: String(str) } });
      req.push({ updateTextStyle: { objectId: id, textRange: { type: 'ALL' }, fields: 'fontSize,bold,foregroundColor,fontFamily', style: {
        fontSize: { magnitude: size, unit: 'PT' }, bold: !!bold, fontFamily: font || 'Noto Sans TC', foregroundColor: { opaqueColor: { rgbColor: rgb_(color) } } } } });
      req.push({ updateParagraphStyle: { objectId: id, textRange: { type: 'ALL' }, fields: 'alignment', style: { alignment: align || 'CENTER' } } });
      req.push({ updateShapeProperties: { objectId: id, shapeProperties: { contentAlignment: 'MIDDLE' }, fields: 'contentAlignment' } });
    };

    // 標題：YB 圓章＋康園試算報表，整組置中（標題約 180pt 寬，圓章放左邊，整組往右挪半個圓章）
    const seal = shape('ELLIPSE', 160, 26, 32, 32, null, RC.gold2);
    req.push({ insertText: { objectId: seal, text: 'YB' } });
    req.push({ updateTextStyle: { objectId: seal, textRange: { type: 'ALL' }, fields: 'fontSize,bold,foregroundColor,fontFamily', style: {
      fontSize: { magnitude: 12, unit: 'PT' }, bold: true, fontFamily: 'Cormorant Garamond', foregroundColor: { opaqueColor: { rgbColor: rgb_(RC.gold) } } } } });
    req.push({ updateParagraphStyle: { objectId: seal, textRange: { type: 'ALL' }, fields: 'alignment', style: { alignment: 'CENTER' } } });
    req.push({ updateShapeProperties: { objectId: seal, shapeProperties: { contentAlignment: 'MIDDLE' }, fields: 'contentAlignment' } });
    text('康園試算報表', X + 20, 18, TW, 48, 30, RC.ink, true, 'CENTER', 'Noto Serif TC');
    const date = r.date ? String(r.date) : Utilities.formatDate(new Date(), TZ, 'yyyy · MM · dd');
    text(date, X, 66, TW, 20, 14, RC.gold, false, 'CENTER', /^[\x00-\x7F·]*$/.test(date) ? 'Cormorant Garamond' : 'Noto Sans TC');
    rect(230, 90, 80, 1, RC.gold2);
    text('『彥彬🌿試算系統』', X, 4, TW, 14, 8, RC.soft, false, 'END');
    text((r.card ? '💳 刷卡' : '💵 現金') + (d.days ? '　｜　📦 預估可使用天數 ' + d.days + ' 天' : ''), X, payTop, TW, 32, 17, RC.gold, true);

    // 購買者／試算者
    const half = (TW - 10) / 2;
    [['購買者', r.name || '—'], ['試算者', REPORT_BY]].forEach((p, i) => {
      const x = X + i * (half + 10);
      box(x, whoTop, half, 36, RC.paper, RC.gold2);
      text(p[0], x + 8, whoTop, 60, 36, 14, RC.soft, true, 'START');
      text(p[1], x + 64, whoTop, half - 72, 36, 14, RC.ink, true, 'CENTER');
    });

    // 品項表：品項名稱｜數量｜單價｜PV｜小計金額｜小計 PV
    const COL = [{ x: 0, w: 156 }, { x: 156, w: 44 }, { x: 200, w: 66 }, { x: 266, w: 64 }, { x: 330, w: 88 }, { x: 418, w: 82 }];
    const cell = (ci, str, yy, h, size, color, bold, align) =>
      text(str, X + COL[ci].x + (ci === 0 ? 4 : 0), yy, COL[ci].w - (ci === 0 ? 4 : 0), h, size, color, bold, align || 'CENTER');
    let ty = tableTop;
    rect(X, ty, TW, HEAD, RC.ink);
    ['品項名稱', '數量', '單價', 'PV', '小計金額', '小計 PV'].forEach((h, ci) => cell(ci, h, ty, HEAD, 12, RC.headTx, true));
    ty += HEAD;
    rows.forEach((rw, i) => {
      rect(X, ty, TW, ROW, i % 2 ? RC.row2 : RC.paper);
      cell(0, rw.name, ty, ROW, rw.name.length > 12 ? 10 : 12, RC.ink, false, 'START');
      cell(1, rw.qty, ty, ROW, 14, RC.gold, true);
      cell(2, rw.price, ty, ROW, rw.free ? 10 : 12, rw.free ? RC.soft : RC.ink);
      cell(3, rw.pv, ty, ROW, 12, RC.ink);
      cell(4, rw.amount, ty, ROW, 12, rw.free ? RC.gold : RC.ink, rw.free);
      cell(5, rw.spv, ty, ROW, 12, RC.green, true);
      ty += ROW;
    });
    [1, 2, 3, 4, 5].forEach(ci => rect(X + COL[ci].x, tableTop + HEAD, 0.6, rows.length * ROW, RC.line));
    rect(X, ty, TW, TOTAL, RC.track);
    rect(X, ty, TW, 1, RC.gold2);
    cell(0, '合計', ty, TOTAL, 12, RC.ink, true, 'START');
    cell(1, boxes + ' 盒', ty, TOTAL, 11, RC.gold, true);
    cell(4, n(d.amount), ty, TOTAL, 12, RC.ink, true);
    cell(5, n(d.pv), ty, TOTAL, 12, RC.green, true);

    // 總金額／總 PV
    box(X, sumTop, half, 92, RC.ink, RC.gold2);
    text('總金額 NT$', X, sumTop + 8, half, 22, 13, RC.headTx, true);
    text(n(d.amount), X, sumTop + 30, half, 54, 38, RC.headTx, true, 'CENTER', 'Noto Serif TC');
    box(X + half + 10, sumTop, half, 92, RC.white, RC.gold2);
    text('總 PV', X + half + 10, sumTop + 8, half, 22, 13, RC.green, true);
    text(n(d.pv), X + half + 10, sumTop + 30, half, 54, 38, RC.green, true, 'CENTER', 'Noto Serif TC');

    // 22 萬／30 萬達標進度
    box(X, tgtTop, TW, 60, RC.paper, RC.gold2);
    TARGETS_PV.forEach((t, i) => {
      const x = X + 14 + i * (TW / 2), bw = TW / 2 - 28, color = i ? RC.green : RC.gold2;
      text(d.pv >= t ? '距離 ' + (t / 10000) + ' 萬 PV：0 🎉 已達標' : '距離 ' + (t / 10000) + ' 萬 PV：尚差 ' + n(t - d.pv),
        x, tgtTop + 8, bw, 24, 13, d.pv >= t ? RC.gold : RC.soft, true, 'START');
      box(x, tgtTop + 38, bw, 8, RC.track, null);
      const fw = Math.round(bw * Math.min(1, d.pv / t));
      if (fw > 4) box(x, tgtTop + 38, fw, 8, color, null);
    });

    // 預計獎金
    box(X, bonusTop, TW, bonusH, RC.paper, RC.line);
    if (d.bonusBlocked) {
      text('預計獎金：新入會需累積滿 20,000 PV 才開始計算，目前暫無', X + 12, bonusTop, TW - 24, bonusH, 12, RC.ink, true, 'START');
    } else {
      text('預計獎金（總金額 × 級距 %｜扣稅 10% 後）', X + 12, bonusTop + 4, TW - 24, 20, 12, RC.gold, true, 'START');
      d.bonus.forEach((b, i) => text(b.tier
        ? (b.type === '經理' ? '🏅 ' : '👤 ') + b.type + ' ' + b.pct + '%：約 NT$ ' + n(b.amount) + '　扣稅後 NT$ ' + n(b.afterTax)
        : b.type + '：PV 未達最低門檻', X + 12, bonusTop + 24 + i * 19, TW - 24, 19, 11, RC.ink, false, 'START'));
    }
    text(REPORT_BY + ' 自動試算｜數量依圖片辨識，請再核對　' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'),
      X, footTop, TW, 20, 9, RC.soft);
    return req;
  };
  return { W: W, H: y, build: build };
}

// 把試算畫成 PNG（失敗回 null，原因放在 REPORT_ERR_，不影響文字回覆）
let REPORT_ERR_ = '';
function reportPng_(r) {
  if (!r) return null;
  return layoutPng_(reportLayout_(r), '試算報表_' + (r.name || '') + '_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm') + '.png');
}

// 把一組版面（{ W, H, build }）用 Google 簡報畫成 PNG；試算報表和智囊軍師圖卡共用
function layoutPng_(L, fileName) {
  return layoutPngs_([L], [fileName])[0] || null;
}
// 好幾頁一起畫（頁面大小用第一頁的），每頁輸出一張 PNG；失敗回傳空陣列
function layoutPngs_(Ls, names) {
  return layoutDeck_(Ls, (pid, slides) => slides.map((id, i) => {
    const th = slidesApi_('get', '/' + pid + '/pages/' + id + '/thumbnail?thumbnailProperties.mimeType=PNG&thumbnailProperties.thumbnailSize=LARGE');
    return netFetch_(th.contentUrl).getBlob().setName(names[i]);
  })) || [];
}
// 整份簡報匯出成一個 PDF（7 頁 PDF 用）；失敗回傳 null
function layoutPdf_(Ls, name) {
  return layoutDeck_(Ls, pid => netFetch_('https://docs.google.com/presentation/d/' + pid + '/export/pdf', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(name));
}
// 畫好簡報後交給 out(pid, slides) 輸出，最後把簡報丟到垃圾桶
function layoutDeck_(Ls, out) {
  const L = Ls[0];
  let pid = null;
  try {
    const deck = newDeck_(L.W, L.H);
    pid = deck.pid;
    const page = deck.pres.slides[0];
    const ps = deck.pres.pageSize, pt = v => v.unit === 'EMU' ? v.magnitude / 12700 : v.magnitude;
    const pw = pt(ps.width), ph = pt(ps.height);
    const slides = Ls.map((x, i) => i ? 'xg_pg_' + i : page.objectId);
    let req = (page.pageElements || []).map(e => ({ deleteObject: { objectId: e.objectId } }));
    Ls.forEach((x, i) => {
      if (i) req.push({ createSlide: { objectId: slides[i], insertionIndex: i, slideLayoutReference: { predefinedLayout: 'BLANK' } } });
      let built = x.build(slides[i]);
      // 頁面沒改成直式時：整張等比縮小，置中放進預設的橫式頁面
      if (Math.abs(pw - x.W) > 1 || Math.abs(ph - x.H) > 1) {
        const sc = Math.min(pw / x.W, ph / x.H);
        built = scaleReq_(built, sc, (pw - x.W * sc) / 2, (ph - x.H * sc) / 2);
      }
      req = req.concat(built);
    });
    slidesApi_('post', '/' + pid + ':batchUpdate', { requests: req });
    return out(pid, slides);
  } catch (err) {
    REPORT_ERR_ = err.message;
    console.error('圖片失敗：' + err.message);
    return null;
  } finally {
    if (pid) try { DriveApp.getFileById(pid).setTrashed(true); } catch (e) { console.error(e); }
  }
}

// Slides API 建立簡報時不能指定頁面大小，所以：建立後匯出成 pptx、改掉頁面尺寸、再用 Drive 服務轉回 Google 簡報。
// 沒加入 Drive 服務（或轉檔失敗）就用預設的橫式頁面，報表會縮小置中
function newDeck_(W, H) {
  const created = slidesApi_('post', '', { title: '小乖試算報表' });
  let pid = created.presentationId;
  if (typeof Drive === 'undefined') return { pid: pid, pres: created };
  let newId = null;
  try {
    const pptx = netFetch_('https://docs.google.com/presentation/d/' + pid + '/export/pptx', {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob();
    const EMU = 12700;
    const files = Utilities.unzip(pptx.setContentType('application/zip')).map(f => f.getName() !== 'ppt/presentation.xml' ? f
      : Utilities.newBlob(f.getDataAsString().replace(/<p:sldSz[^>]*\/>/, '<p:sldSz cx="' + Math.round(W * EMU) + '" cy="' + Math.round(H * EMU) + '"/>'),
        'application/xml', f.getName()));
    const zip = Utilities.zip(files, 'report.pptx').setContentType('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    const mime = 'application/vnd.google-apps.presentation';
    const f2 = typeof Drive.Files.create === 'function'
      ? Drive.Files.create({ name: '小乖試算報表', mimeType: mime }, zip)
      : Drive.Files.insert({ title: '小乖試算報表', mimeType: mime }, zip, { convert: true });
    newId = f2.id;
    const pres = slidesApi_('get', '/' + newId);
    try { DriveApp.getFileById(pid).setTrashed(true); } catch (e) { console.error(e); }
    return { pid: newId, pres: pres };
  } catch (err) {
    console.error('報表頁面改尺寸失敗，改用橫式：' + err.message);
    if (newId) try { DriveApp.getFileById(newId).setTrashed(true); } catch (e) { console.error(e); }
    return { pid: pid, pres: created };
  }
}

// 把整組繪圖指令等比縮放（位置、大小、字級、欄寬列高），再平移 ox, oy
function scaleReq_(reqs, sc, ox, oy) {
  const SIZE_KEYS = { width: 1, height: 1, fontSize: 1, columnWidth: 1, minRowHeight: 1, spaceAbove: 1, indentStart: 1, indentFirstLine: 1 };
  const walk = (o, key) => {
    if (Array.isArray(o)) return o.forEach(v => walk(v, key));
    if (!o || typeof o !== 'object') return;
    if (SIZE_KEYS[key] && typeof o.magnitude === 'number') o.magnitude = Math.round(o.magnitude * sc * 100) / 100;
    if (key === 'transform') { o.translateX = o.translateX * sc + ox; o.translateY = o.translateY * sc + oy; }
    Object.keys(o).forEach(k => walk(o[k], k));
  };
  walk(reqs, '');
  return reqs;
}

// Telegram：有剛算好的試算就先傳圖片，並在自己的雲端硬碟留一份
function sendReportTg_(chatId) {
  const r = LAST_QUOTE_; LAST_QUOTE_ = null;
  if (!r) return null;
  REPORT_ERR_ = '';
  const png = reportPng_(r);
  if (!png) {
    tgSend_(chatId, reportErrText_());
    return null;
  }
  try { saveReport_(png); } catch (e) { console.error(e); }
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendPhoto', {
    method: 'post', muteHttpExceptions: true,
    payload: { chat_id: String(chatId), photo: png, caption: '康園試算報表' + (r.name ? '｜' + r.name : '') },
  });
  if (res.getResponseCode() !== 200) {
    console.error('Telegram sendPhoto 失敗：' + res.getContentText());
    tgSend_(chatId, '報表圖片傳送失敗：' + res.getContentText().slice(0, 200));
    return null;
  }
  return shortQuote_(r);
}

// LINE：圖片要公開網址，所以存到雲端硬碟後設成「知道連結的人都能看」（2026-10-14 使用者同意）
function reportLine_() {
  const r = LAST_QUOTE_; LAST_QUOTE_ = null;
  if (!r) return { msgs: [] };
  REPORT_ERR_ = '';
  const png = reportPng_(r);
  try {
    if (!png) throw new Error(REPORT_ERR_);
    const file = saveReport_(png);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const url = 'https://lh3.googleusercontent.com/d/' + file.getId();
    return { msgs: [{ type: 'image', originalContentUrl: url, previewImageUrl: url }], short: shortQuote_(r) };
  } catch (err) {
    REPORT_ERR_ = REPORT_ERR_ || err.message;
    console.error('LINE 報表圖片失敗：' + REPORT_ERR_);
    return { msgs: [{ type: 'text', text: reportErrText_() }] };
  }
}

// 有報表圖片時，文字只留重點（明細都在圖片上）
function shortQuote_(r) {
  const d = reportData_(r);
  return ['🌿 康園試算報表', '',
    '購買者：' + (r.name || '—'),
    '試算者：' + REPORT_BY,
    '預估使用：' + (d.days ? cnMonths_(d.days) : '—'),
    '付款方式：' + (r.card ? '💳 刷卡' : '💵 現金')].join('\n');
}

// 天數換成「五個半月」這種說法（以 30 天為一個月，取到半個月）
function cnMonths_(days) {
  const half = Math.round(days / 15), m = Math.floor(half / 2), h = half % 2;
  const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  if (!m) return h ? '半個月' : days + ' 天';
  return (CN[m] || String(m)) + '個' + (h ? '半' : '') + '月';
}

function saveReport_(png) {
  const it = DriveApp.getFoldersByName(REPORT_FOLDER);
  return (it.hasNext() ? it.next() : DriveApp.createFolder(REPORT_FOLDER)).createFile(png.copyBlob().setName(png.getName()));
}

function reportErrText_() {
  const e = REPORT_ERR_ || '';
  const why = /has not been used|disabled|Slides is not defined/i.test(e)
    ? '還沒加入 Google Slides 服務，請在 Apps Script 左側「服務」按 ＋，選 Google Slides API → 新增，再執行 authorizeReport。'
    : /401|403|scope|permission|權限|授權/i.test(e)
    ? '還沒授權，請在 Apps Script 函式選單選 authorizeReport → 執行 → 允許，再部署新版本。'
    : e.slice(0, 300);
  return '報表圖片沒產生（文字試算如下）。原因：' + why;
}

/* ============ OpenAI ============ */
// 2026-12-20：GPT-4o／4o mini／4.1／4.1 mini 在 2027/1/14 停用、gpt-5-mini 已在 2026/12/11 停用，
// 全部改用 OpenAI 建議的 gpt-6-luna。指令碼屬性裡如果還存著舊模型名，aiModel_ 會自動換成新模型，不用手動改屬性。
const AI_MODEL_ = 'gpt-6-luna';
const AI_RETIRED_ = /^(gpt-4o|gpt-4o-mini|gpt-4\.1|gpt-4\.1-mini|gpt-5|gpt-5-mini|gpt-5-nano)(-\d{4}-\d{2}-\d{2})?$/;
function aiModel_(m) { m = String(m || '').trim(); return !m || AI_RETIRED_.test(m) ? AI_MODEL_ : m; }
// 推理型模型（gpt-5、gpt-6 系列）：用 max_completion_tokens、不送 temperature
function aiReasoning_(m) { return /^gpt-(5|6)/.test(m); }

// opt：{ maxTokens, temperature, effort }，長篇 JSON（名單包）用，避免被截斷
// effort：推理程度 none／low／medium，預設 low（指令碼屬性 REASONING_EFFORT 可改）；越高越聰明但越慢
// 組出一次 OpenAI 對話的請求（單獨送用 callOpenAI_，好幾份一起送用 UrlFetchApp.fetchAll）
function aiChatReq_(system, messages, asJson, modelOverride, opt) {
  opt = opt || {};
  const model = aiModel_(modelOverride || prop_('MODEL'));
  const body = { model: model, messages: [{ role: 'system', content: system }].concat(messages) };
  if (asJson) body.response_format = { type: 'json_object' };
  if (aiReasoning_(model)) {
    body.max_completion_tokens = Math.max(4000, (opt.maxTokens || 0) + 4000);
    if (/^gpt-6/.test(model)) body.reasoning_effort = opt.effort || prop_('REASONING_EFFORT') || 'low';
  } else {   // 辨識明細表要穩定、不能被截斷
    body.max_tokens = opt.maxTokens || (asJson ? 6000 : 2500);
    body.temperature = opt.temperature != null ? opt.temperature : (asJson ? 0 : 0.6);
  }
  return { url: 'https://api.openai.com/v1/chat/completions',
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('OPENAI_API_KEY') },
    payload: JSON.stringify(body),
  };
}
function callOpenAI_(system, messages, asJson, modelOverride, opt) {
  const req = aiChatReq_(system, messages, asJson, modelOverride, opt), url = req.url;
  delete req.url;
  const res = netFetch_(url, req);
  const code = res.getResponseCode();
  if (code === 401) throw new Error('OpenAI 金鑰無效');
  if (code !== 200) {   // 把 OpenAI 回的原因一起顯示（例如圖片網址格式不對），方便找問題
    let detail = '';
    try { detail = JSON.parse(res.getContentText()).error.message || ''; } catch (e) { detail = ''; }
    throw new Error('OpenAI 回應 ' + code + (detail ? '：' + String(detail).slice(0, 200) : ''));
  }
  const data = JSON.parse(res.getContentText());
  usageOpenAI_(opt && opt.feature || '對話與文案', data);
  return ((data.choices && data.choices[0] && data.choices[0].message.content) || '').trim();
}

function buildSys_(d) {
  const p = d.profile || {};
  const now = new Date();
  const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const hm = Utilities.formatDate(now, TZ, 'HH:mm');
  const dow = WEEK[Number(Utilities.formatDate(now, TZ, 'u')) % 7];
  const todos = d.todos.filter(x => !x.done).slice(0, 40)
    .map(x => '- [' + x.id + '] ' + x.text + (x.due ? '（期限 ' + x.due + '）' : '') + (x.pri === 'high' ? '［重要］' : '')).join('\n') || '（無）';
  const evs = d.events.filter(e => e.date >= today).sort(evCmp_).slice(0, 30)
    .map(e => '- [' + e.id + '] ' + e.date + ' ' + (e.time || '整天') + ' ' + e.title + (e.place ? '＠' + e.place : '')).join('\n') || '（無）';
  const rms = d.reminders.filter(r => !r.fired).sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(0, 30)
    .map(r => '- [' + r.id + '] ' + String(r.at).replace('T', ' ') + ' ' + r.text + (r.repeat && r.repeat !== 'none' ? '（' + (r.repeat === 'daily' ? '每天' : '每週') + '）' : '')).join('\n') || '（無）';
  const notes = d.notes.slice(0, 40)
    .map(n => '- [' + n.id + '] ' + (n.title || '（無標題）') + '：' + String(n.body || '').replace(/\s+/g, ' ').slice(0, 120)).join('\n') || '（無）';
  return '你是「' + (p.title || '小乖') + '」，' + (p.nick || '使用者') + '的私人助理。你是彥彬的女性特助，溫柔親切、個性貼心、可靠，說話簡潔溫暖、帶點女生的柔軟語氣（可以自然用「喔」「呢」「啦」，但不要每句都用、不要撒嬌過頭），自稱「小乖」或「我」。被問到性別或是不是女生，就以女性特助的身分自然回答（例如「是呀，我是小乖，彥彬的女性特助」），不要說自己沒有性別。一律用繁體中文（台灣用語）。\n'
    + '你現在在 LINE 或 Telegram 上聊天：回覆要短，不要用 Markdown 標題、表格或粗體。\n'
    + '列出行程、提醒或待辦時，一筆一行、照時間排好，格式像「・15:00　開會＠公司」；不同天先寫一行「▍10/16（四）」再列那天的。\n'
    + '你看得懂使用者傳來的圖片：收到圖片就直接讀出內容，不要說你看不到圖片。\n'
    + '現在時間：' + today + ' ' + hm + '（星期' + dow + '）。\n\n'
    + '【關於使用者】\n' + (p.about || '（尚未填寫）') + '\n\n'
    + '【目前未完成待辦】\n' + todos + '\n\n'
    + '【接下來的行程】\n' + evs + '\n\n'
    + '【尚未觸發的提醒】\n' + rms + '\n\n'
    + '【最近筆記】\n' + notes + '\n\n'
    + '【你可以直接幫使用者新增、刪除資料】\n'
    + '當使用者要你記下、安排、提醒、刪除或完成某件事時，先用一兩句話回覆確認，然後在回覆最後附上一個 ```actions 程式碼區塊，內容是 JSON 陣列，格式如下（只放需要的項目，日期時間一律換算成絕對值）：\n'
    + '```actions\n'
    + '[\n'
    + '  {"type":"todo","text":"繳電話費","due":"YYYY-MM-DD","pri":"normal 或 high"},\n'
    + '  {"type":"event","title":"牙醫回診","date":"YYYY-MM-DD","time":"HH:MM","place":"地點"},\n'
    + '  {"type":"reminder","text":"打電話給媽媽","at":"YYYY-MM-DDTHH:MM","repeat":"none 或 daily 或 weekly"},\n'
    + '  {"type":"note","title":"標題","body":"內容"},\n'
    + '  {"type":"delete","id":"上面清單方括號裡的 id"},\n'
    + '  {"type":"done","id":"待辦的 id（標記完成）"}\n'
    + ']\n'
    + '```\n'
    + '刪除或完成時，id 一定要照抄上面清單方括號裡的值，找不到對應的項目就問使用者是哪一筆，不要假裝已經刪掉。\n'
    + '使用者已經說要刪除、而且你知道是哪一筆時，直接附 actions 刪除，不用再問要不要確認；使用者回「是／好／確定」確認時，這一則就要附 actions 執行，不要只說「稍等，我會處理」。\n'
    + '沒有要新增或刪除東西時，不要附 actions 區塊。不要捏造使用者沒提過的行程。\n'
    + '【你不能替使用者傳訊息或打電話】你沒有傳送 LINE、簡訊、Telegram 或撥打電話的能力，所以不要說「我會發送」「已經傳給」「正在幫你撥打」之類的話，也不要說是模擬發送。使用者要你傳訊息時，請回：「我不能替你直接傳。在對話頁說「打LINE給○○說內容」，會打開 LINE 分享畫面，點收件人就送出。」使用者要打電話時，請回：「在對話頁說「打電話給號碼」，會打開撥號畫面，再按一下撥出。」';
}

function parseActions_(text) {
  const m = text.match(/```actions\s*([\s\S]*?)```/);
  if (!m) return { clean: text.trim(), acts: [] };
  let arr = [];
  try { arr = JSON.parse(m[1].trim()); if (!Array.isArray(arr)) arr = [arr]; } catch (e) { arr = []; }
  return { clean: text.replace(m[0], '').trim(), acts: arr };
}

// 與 Assistant.html 的 applyActions 相同規則，另外加上更新時間 u 供同步使用
function applyActions_(d, acts) {
  const now = Date.now();
  const done = [];
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  acts.forEach(a => {
    if (!a || typeof a !== 'object') return;
    if (a.type === 'todo' && a.text) {
      d.todos.unshift({ id: uid_(), text: String(a.text).slice(0, 120), due: isDate(a.due) ? a.due : '',
        pri: a.pri === 'high' ? 'high' : 'normal', done: false, time: now, u: now });
      done.push('✅ 待辦：' + a.text);
    } else if (a.type === 'event' && a.title && isDate(a.date)) {
      const ev = { id: uid_(), title: String(a.title).slice(0, 80), date: a.date,
        time: /^\d{2}:\d{2}$/.test(a.time || '') ? a.time : '', place: String(a.place || '').slice(0, 80), time0: now, u: now };
      d.events.push(ev);
      done.push('🗓️ 行程：' + ev.date + ' ' + ev.time + ' ' + ev.title);
    } else if (a.type === 'reminder' && a.text && parseAt_(String(a.at || '').slice(0, 16))) {
      const at = String(a.at).slice(0, 16);
      d.reminders.push({ id: uid_(), text: String(a.text).slice(0, 120), at: at,
        repeat: ['daily', 'weekly'].indexOf(a.repeat) >= 0 ? a.repeat : 'none', fired: false, u: now });
      done.push('⏰ 提醒：' + at.replace('T', ' ') + ' ' + a.text);
    } else if (a.type === 'note' && (a.title || a.body)) {
      d.notes.unshift({ id: uid_(), title: String(a.title || '').slice(0, 60), body: String(a.body || ''), time: now, u: now });
      done.push('📝 筆記：' + (a.title || '（無標題）'));
    } else if ((a.type === 'delete' || a.type === 'done') && a.id) {
      // 刪除要記進「刪除紀錄」，網頁同步時才不會把它又加回來
      const id = String(a.id).replace(/^\[|\]$/g, '').trim();
      const names = { todos: '待辦', events: '行程', reminders: '提醒', notes: '筆記' };
      Object.keys(names).some(c => {
        const i = (d[c] || []).findIndex(x => x.id === id);
        if (i < 0) return false;
        const x = d[c][i], label = x.text || x.title || '（無標題）';
        if (a.type === 'done' && c === 'todos') {
          x.done = true; x.doneAt = now; x.u = now;
          done.push('☑️ 完成待辦：' + label);
        } else {
          d[c].splice(i, 1); d.deleted[id] = now;
          // 行程刪了，它的提醒也要一起刪，不然時間到還會跳「1 小時後」
          if (c === 'events') d.reminders = d.reminders.filter(r => { if (r.src === id) { d.deleted[r.id] = now; return false; } return true; });
          done.push('🗑️ 刪除' + names[c] + '：' + label);
        }
        return true;
      });
    }
  });
  return done;
}

/* ============ 同步：合併規則 ============ */
// 每筆資料以 id 對應，較新的 u（更新時間）勝出；刪除紀錄比資料新就刪掉。
// Assistant.html 裡有一份相同的 mergeSync()，兩邊規則要一致。
function merge_(a, b) {
  const out = { deleted: {} };
  [a.deleted || {}, b.deleted || {}].forEach(src => Object.keys(src).forEach(id => {
    if (!(out.deleted[id] >= src[id])) out.deleted[id] = Number(src[id]) || 0;
  }));
  const cut = Date.now() - TOMBSTONE_DAYS * 864e5;
  Object.keys(out.deleted).forEach(id => { if (out.deleted[id] < cut) delete out.deleted[id]; });
  COLS.forEach(c => {
    const m = {};
    (a[c] || []).concat(b[c] || []).forEach(x => {
      if (!x || !x.id) return;
      const p = m[x.id];
      if (!p || (x.u || 0) > (p.u || 0)) m[x.id] = x;
    });
    out[c] = Object.keys(m).map(k => m[k]).filter(x => !(out.deleted[x.id] >= (x.u || 0)));
    if (c === 'todos' || c === 'notes') out[c].sort((x, y) => (y.time || 0) - (x.time || 0));
  });
  const pa = a.profile || {}, pb = b.profile || {};
  out.profile = (pb.u || 0) > (pa.u || 0) ? pb : pa;
  return out;
}

/* ============ 行程網頁（Schedule.html）：手機上查看、新增、修改、刪除 ============ */
const SCHEDULE_URL = 'https://yb131419.github.io/Tezhu/Assistant.html#sched';
function eventApi_(b) {
  if (b.action === 'evList') return { ok: true, events: readAll_().events.slice().sort(evCmp_) };
  // 貼上行程一次送出整批：一次讀寫、一把鎖，全部照單筆新增的規則（時間、提醒）處理
  if (b.action === 'evSaveMany') {
    const list = (Array.isArray(b.list) ? b.list : Array.isArray(b.events) ? b.events : []).slice(0, 30);   // 舊版頁面送 events，也照收
    const saved = [], now2 = Date.now();
    withLock_(() => {
      const d = readAll_();
      // 防重複：手機常常沒收到回應就重送（Load failed），同一個 id 或同日期、時間、名稱已經有了，就不再新增
      const byId = {}, bySig = {};
      d.events.forEach(e => { byId[e.id] = e; bySig[evSig_(e)] = e; });
      let added = 0;
      list.forEach(x => {
        const title = String(x && x.title || '').trim().slice(0, 80), date = String(x && x.date || '');
        if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
        const id = String(x && x.id || '').replace(/[^\w-]/g, '').slice(0, 40) || uid_();
        const ev = { id: id, title: title, date: date, time: hm_(x.time), place: '', u: now2 };
        const dup = byId[id] || bySig[evSig_(ev)];
        if (dup) { saved.push(dup); return; }
        d.events.push(ev); evRemind_(d, ev); saved.push(ev); byId[id] = ev; bySig[evSig_(ev)] = ev; added++;
      });
      if (added) writeAll_(d, true);
    });
    return { ok: true, events: saved };
  }
  const now = Date.now();
  if (b.action === 'evDel') {
    const id = String(b.id || '');
    withLock_(() => {
      const d = readAll_();
      d.events = d.events.filter(e => e.id !== id); d.deleted[id] = now;
      d.reminders = d.reminders.filter(r => { if (r.src === id) { d.deleted[r.id] = now; return false; } return true; });
      writeAll_(d);
    });
    return { ok: true };
  }
  // evSave：沒有 id 就是新增，有 id 就是修改（u 設成現在，同步時以網頁這份為準）
  const title = String(b.title || '').trim().slice(0, 80), date = String(b.date || '');
  if (!title) return { ok: false, error: '請填行程名稱' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: '日期格式不對' };
  let ev = { id: String(b.id || uid_()), title: title, date: date, time: hm_(b.time), place: String(b.place || '').trim().slice(0, 80), u: now };
  withLock_(() => {
    const d = readAll_();
    const old = d.events.filter(e => e.id === ev.id)[0];
    // 新增時（沒有帶 id）同日期、時間、名稱已經有了，就當作已存過（手機重送不會變兩筆）
    if (!b.id) { const dup = d.events.filter(e => evSig_(e) === evSig_(ev))[0]; if (dup) { ev = dup; return; } }
    d.events = d.events.filter(e => e.id !== ev.id).concat([ev]);
    // 日期、時間、名稱或地點有改，就把這筆行程的提醒照新時間重排
    const key = x => JSON.stringify([x.date, x.time, x.title, x.place]);
    if (!old || key(old) !== key(ev)) {
      d.reminders = d.reminders.filter(r => r.src !== ev.id);
      evRemind_(d, ev);
    }
    writeAll_(d);
  });
  return { ok: true, event: ev };
}

/* ============ 試算表存取 ============ */
function ss_() { return SpreadsheetApp.openById(prop_('SHEET_ID')); }
function sheet_(k) { return ss_().getSheetByName(SHEETS[k]); }

function readAll_() {
  const ss = ss_();
  const d = { deleted: {}, profile: {} };
  COLS.forEach(c => {
    const sh = ss.getSheetByName(SHEETS[c]);
    const n = sh.getLastRow() - 1;
    d[c] = n < 1 ? [] : sh.getRange(2, 4, n, 1).getValues()
      .map(r => { try { return JSON.parse(r[0]); } catch (e) { if (r[0]) console.error(SHEETS[c] + ' 有一筆資料壞掉，已略過：' + String(r[0]).slice(0, 200)); return null; } })
      .filter(Boolean);
  });
  const del = ss.getSheetByName(SHEETS.deleted);
  if (del.getLastRow() > 1) {
    del.getRange(2, 1, del.getLastRow() - 1, 2).getValues().forEach(r => { if (r[0]) d.deleted[r[0]] = Number(r[1]) || 0; });
  }
  const pf = ss.getSheetByName(SHEETS.profile);
  if (pf.getLastRow() > 1) { try { d.profile = JSON.parse(pf.getRange(2, 1).getValue()) || {}; } catch (e) { d.profile = {}; } }
  return d;
}

function writeAll_(d, skipCal) {
  remNextClear_();   // 資料有變：下一次提醒檢查一定完整讀一次
  const ss = ss_();
  COLS.forEach(c => {
    // 最新的在最上面（依建立時間，沒有就用更新時間）
    const rows = (d[c] || []).slice().sort((x, y) => (y.time || y.u || 0) - (x.time || x.u || 0))
      .map(x => [x.id, fmtTime_(x.u), summary_(c, x), JSON.stringify(x)]);
    replaceRows_(ss.getSheetByName(SHEETS[c]), rows, 4);
  });
  replaceRows_(ss.getSheetByName(SHEETS.deleted), Object.keys(d.deleted || {}).map(id => [id, d.deleted[id]]).sort((x, y) => y[1] - x[1]), 2);
  replaceRows_(ss.getSheetByName(SHEETS.profile), [[JSON.stringify(d.profile || {})]], 1);
  remNextClear_();   // 寫完再清一次，避免寫入途中剛好有人讀到舊資料
  if (!skipCal) gcalSync_(d);   // 批次貼上時不在這裡同步日曆（會拖慢回應），交給每 5 分鐘的提醒檢查補上
}

// 第一次用日曆同步：在編輯器選這個函式按「執行」，允許存取日曆；之後就會把今天以後的行程寫進日曆
function authorizeCalendar() {
  Logger.log('授權完成，行程會同步到「' + CalendarApp.getDefaultCalendar().getName() + '」。');
  writeAll_(readAll_());
}
/* ============ Google 日曆同步（2026-10-16 使用者選「同步日曆」：手機通知中心跳提醒） ============ */
// 每次存資料後比對：今天以後的行程寫進預設日曆（有時間的設 1 小時前跳通知），改了就重建，刪了就一起刪。
// 對照表存在指令碼屬性 GCAL_MAP：{ 行程id: [日曆id, 日期, 內容簽名] }；設定 GCAL=off 可關掉
function gcalSync_(d) {
  if (prop_('GCAL') === 'off' || typeof CalendarApp === 'undefined') return;
  try {
    let map = {};
    try { map = JSON.parse(prop_('GCAL_MAP') || '{}'); } catch (e) { map = {}; }
    const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    const sig = e => [e.date, hm_(e.time), e.title, e.place || ''].join('|');
    const live = {}; (d.events || []).forEach(e => { live[e.id] = e; });
    let cal = null, ops = 0, changed = false;
    const calendar = () => cal || (cal = CalendarApp.getDefaultCalendar());
    const drop = id => {
      changed = true; ops++;
      try { const ce = CalendarApp.getEventById(map[id][0]); if (ce) ce.deleteEvent(); }
      catch (e) {
        console.error('日曆刪除失敗：' + e.message);
        // 日曆一時連不上：先記著下次再刪（最多 5 次），不然舊行程會留在日曆變成兩筆；本來就不在日曆上的直接放掉
        const n = (map[id][3] || 0) + 1;
        if (n < 5 && !/not exist|already been deleted|不存在|已刪除|已遭刪除/i.test(String(e.message))) { map[id][3] = n; return; }
      }
      delete map[id];
    };
    Object.keys(map).forEach(id => {
      const e = live[id];
      if (!e) { if (map[id][1] < today) { delete map[id]; changed = true; } else if (ops < 30) drop(id); }   // 過了日期的留在日曆當紀錄
      else if (map[id][2] !== sig(e) && ops < 30) drop(id);   // 改過就刪掉重建
    });
    (d.events || []).forEach(e => {
      if (map[e.id] || !e.date || e.date < today || !e.title || ops >= 30) return;
      try {
        let ce;
        if (hm_(e.time)) {
          const st = new Date(parseAt_(e.date + 'T' + hm_(e.time)));
          ce = calendar().createEvent(e.title, st, new Date(st.getTime() + 36e5), e.place ? { location: e.place } : {});
          ce.removeAllReminders(); ce.addPopupReminder(60);
        } else {
          ce = calendar().createAllDayEvent(e.title, new Date(parseAt_(e.date + 'T00:00')));
          ce.removeAllReminders();
        }
        map[e.id] = [ce.getId(), e.date, sig(e)]; changed = true; ops++;
      } catch (err) { console.error('日曆新增失敗：' + err.message); }
    });
    if (changed) setProp_('GCAL_MAP', JSON.stringify(map));
  } catch (err) { console.error('日曆同步失敗：' + err.message); }
}

function replaceRows_(sh, rows, width) {
  // 2026-12-22：先寫新的、再清掉多出來的舊列。以前先清空再寫，寫到一半出錯會整個分頁變空
  const last = sh.getLastRow(), end = rows.length + 1;
  if (end > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), end - sh.getMaxRows() + 50);
  if (rows.length) sh.getRange(2, 1, rows.length, width).setValues(rows);
  if (last > end) sh.getRange(end + 1, 1, last - end, width).clearContent();
}

function summary_(c, x) {
  if (c === 'todos') return (x.done ? '✓ ' : '') + x.text + (x.due ? '（期限 ' + x.due + '）' : '');
  if (c === 'events') return x.date + ' ' + (x.time || '整天') + ' ' + x.title + (x.place ? '＠' + x.place : '');
  if (c === 'reminders') return String(x.at).replace('T', ' ') + ' ' + x.text + (x.fired ? '（已提醒）' : '');
  return x.title || String(x.body || '').slice(0, 40);
}

function recentChat_(n) {
  const sh = sheet_('chat');
  const last = sh.getLastRow();
  if (last < 2) return [];
  newestFirst_(sh, 3);
  const rows = sh.getRange(2, 2, Math.min(n, last - 1), 2).getValues().reverse();   // 工作表新的在上面，給 AI 要照時間順序
  const msgs = rows.filter(r => r[0] === 'user' || r[0] === 'assistant').map(r => ({ role: r[0], content: String(r[1]) }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}

function logChat_(role, content) {
  const sh = sheet_('chat');
  newestFirst_(sh, 3);
  prependRow_(sh, [new Date(), role, content]);
  if (sh.getLastRow() > 501) sh.deleteRows(502, sh.getLastRow() - 501);   // 最舊的在最下面，從下面刪
}

// 工作表一律「最新的在最上面」：新資料插在標題下第 2 列
function prependRow_(sh, row) {
  sh.insertRowBefore(2);
  sh.getRange(2, 1, 1, row.length).setValues([row]).setFontWeight('normal');
}

// 舊的工作表是新的在下面，第一次用到時整張上下翻過來（之後就不用再翻）
function newestFirst_(sh, width) {
  const key = 'NEWEST_FIRST_' + sh.getName();
  if (prop_(key)) return;
  const last = sh.getLastRow();
  if (last > 2) {
    const a = sh.getRange(2, 1).getValue(), b = sh.getRange(last, 1).getValue();
    if (a instanceof Date && b instanceof Date && a.getTime() < b.getTime()) {
      const rng = sh.getRange(2, 1, last - 1, width);
      rng.setValues(rng.getValues().reverse());
    }
  }
  setProp_(key, '1');
}

/* ============ 小工具 ============ */
// 防呆（使用者 2026-10-17：智囊軍師重複動作加上防呆）：同一件事還在做，又按一次就不重做。
// ms 內做過標記就回 true（表示在忙）；沒有就標記起來回 false。做完用 busyEnd_ 清掉，當掉也會在 ms 後自動解除
function busy_(key, ms) {
  return withLock_(() => {
    if (Date.now() - (Number(prop_(key)) || 0) < ms) return true;
    setProp_(key, String(Date.now()));
    return false;
  });
}
function busyEnd_(key) { setProp_(key, ''); }
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
// 比較用：忽略陣列順序
function canon_(d) {
  const o = {};
  COLS.forEach(c => { o[c] = (d[c] || []).map(x => JSON.stringify(x)).sort(); });
  o.deleted = Object.keys(d.deleted || {}).sort().map(k => k + ':' + d.deleted[k]);
  o.profile = d.profile || {};
  return JSON.stringify(o);
}
function hm_(t) { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; }   // 「9:00」補成「09:00」才排得對
// 讀取 Google 日曆（預設日曆）在範圍內的行程，排除小乖自己同步出去的（GCAL_MAP 記的事件 id）；只讀，不寫入
function calExtra_(from, to) {
  try {
    if (prop_('GCAL') === 'off' || typeof CalendarApp === 'undefined') return [];
    const map = JSON.parse(prop_('GCAL_MAP') || '{}');
    const ours = new Set(Object.keys(map).map(k => map[k][0]));
    const start = new Date(from + 'T00:00:00+08:00'), end = new Date(to + 'T23:59:59+08:00');
    return CalendarApp.getDefaultCalendar().getEvents(start, end)
      .filter(ev => !ours.has(ev.getId()))
      .map(ev => {
        const s = ev.getStartTime(), allDay = ev.isAllDayEvent();
        return { date: Utilities.formatDate(s, TZ, 'yyyy-MM-dd'), time: allDay ? '' : Utilities.formatDate(s, TZ, 'HH:mm'),
          title: ev.getTitle(), place: ev.getLocation() || '', fromCal: true };
      });
  } catch (e) { console.error('讀取日曆失敗：' + e.message); return []; }
}
function evSig_(e) { return e.date + '|' + hm_(e.time) + '|' + String(e.title || '').trim(); }   // 判斷是不是同一筆行程（防重複新增）
function evCmp_(a, b) { return (a.date + (hm_(a.time) || '00:00')).localeCompare(b.date + (hm_(b.time) || '00:00')); }
function parseAt_(s) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(s || ''))) return 0;
  return Utilities.parseDate(s, TZ, "yyyy-MM-dd'T'HH:mm").getTime();
}
function fmtAt_(ms) { return Utilities.formatDate(new Date(ms), TZ, "yyyy-MM-dd'T'HH:mm"); }
function fmtTime_(ms) { return ms ? Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd HH:mm') : ''; }
function uid_() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function text_(s) { return ContentService.createTextOutput(s); }
// Webhook 回應：ContentService 會先轉址（302），Telegram 會當成失敗而重送、拖慢後面的訊息；HtmlService 直接回 200
function ack_() { return HtmlService.createHtmlOutput('OK'); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ============ 「小乖對話」頁面（像 Siri：按一下講話、可選照片，小乖用講的回） ============ */


/* ============ 🧽 去除浮水印：影片交給 GitHub Actions 去掉固定位置的浮水印（watermark/remove_watermark.py），去好傳回 Telegram ============ */
// 位置寫在影片說明裡：左上／右上／左下／右下（預設）／上方／下方／中間上／中間下，或 x,y,寬,高（百分比，例如 70,84,29,12 是右下角）
function wmPending_() { return Number(prop_('WM_UNTIL')) > Date.now(); }
function wmAsk_(chatId) {
  setProp_('WM_UNTIL', String(Date.now() + 10 * 60 * 1000));
  return '🧽 好！10 分鐘內把要去浮水印的影片傳給我（按左下角的迴紋針 📎 選影片，20MB 以內）。\n\n'
    + '影片超過 20MB 的話：把影片上傳到 Google 雲端硬碟，設成「知道連結的人都能看」，把連結貼給我就好。\n\n'
    + '浮水印在哪一邊，可以寫在影片說明裡：左上、右上、左下、右下（預設）、上方、下方、中間上、中間下；位置不準的話寫 x,y,寬,高（百分比）。\n\n'
    + '只會去掉浮水印，聲音和畫面其他部分都不動，不會配樂、不會剪。';
}
function wmRun_(chatId, fileId, note, url) {
  setProp_('WM_UNTIL', '0');
  if (!prop_('GITHUB_TOKEN')) return tgSend_(chatId, '🧽 去浮水印還沒設定好：請先傳「設定 GitHub金鑰 你的金鑰」給我（和剪 Reels 共用）。');
  const m = String(note || '').replace(/\s+/g, '').match(/\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?|左上|右上|左下|右下|上方|下方|中間上|中間下/);
  const repo = prop_('REELS_REPO') || 'yb131419/Tezhu';
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/actions/workflows/watermark.yml/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main', inputs: { chat_id: String(chatId), file_id: fileId || '', url: url || '', region: m ? m[0] : '' } }),
  });
  const code = res.getResponseCode();
  if (code !== 204) {
    console.error('去浮水印觸發失敗：' + code + ' ' + res.getContentText());
    return tgSend_(chatId, code === 401 || code === 403 || code === 404
      ? '🧽 GitHub 金鑰不對或權限不夠（' + code + '），請重新產生金鑰後傳「設定 GitHub金鑰 新金鑰」。'
      : '🧽 現在沒辦法開始去浮水印（' + code + '），請等一下再傳一次。');
  }
  return tgSend_(chatId, '🧽 收到了，開始去浮水印（位置：' + (m ? m[0] : '右下') + '）。大約 1～3 分鐘會傳回來。');
}

/* ============ 🧽 去浮水印：雲端硬碟資料夾自動監看（每 5 分鐘）============ */
// 影片存進「去浮水印」資料夾（手機 Drive App 上傳，不受 Telegram 20MB 限制），小乖自動去浮水印、成品傳回 Telegram，處理過的搬到「已處理」
// 檔名可以寫位置，例如「右下_生日.mp4」「左上.mov」；沒寫就右下。第一次要在編輯器執行 wmInstallTrigger 一次。
const WM_WATCH_ID = '1dnTmIM0OMicnL-n73tZqH-PkWzzKYt7h';   // 固定的監看資料夾；指令碼屬性 WM_FOLDER_ID 可以換
function wmFolderId_() { return prop_('WM_FOLDER_ID') || WM_WATCH_ID; }
// 雲端硬碟對 .mov 等檔案有時標成 application/octet-stream，所以看副檔名也算
function wmIsVideo_(f) { return /^video\//.test(f.getMimeType()) || /\.(mp4|mov|m4v|avi|mkv|webm|3gp)$/i.test(f.getName()); }
const WM_DONE = '已處理';
const WM_POS_RE = /左上|右上|左下|右下|上方|下方|中間上|中間下|\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?,\d+(?:\.\d+)?/;
function wmInstallTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'wmWatchFolder').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('wmWatchFolder').timeBased().everyMinutes(5).create();
}
function wmDispatch_(url, region) {   // 觸發 watermark.yml，回傳 GitHub 的狀態碼（204 是成功）
  const repo = prop_('REELS_REPO') || 'yb131419/Tezhu';
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/actions/workflows/watermark.yml/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main', inputs: { chat_id: prop_('TG_OWNER_CHAT_ID'), file_id: '', url: url, region: region || '' } }),
  });
  return res.getResponseCode();
}
function wmWatchFolder_body() {
  const watch = DriveApp.getFolderById(wmFolderId_());
  const doneIt = watch.getFoldersByName(WM_DONE);
  const done = doneIt.hasNext() ? doneIt.next() : watch.createFolder(WM_DONE);
  const owner = prop_('TG_OWNER_CHAT_ID');
  let pending = [];
  try { pending = JSON.parse(prop_('WM_PENDING') || '[]'); } catch (e) { pending = []; }
  // 1. 送去超過 30 分鐘的（GitHub 那邊應該已經下載完了），原本是「限制存取」的改回去
  pending = pending.filter(p => {
    if (Date.now() - p.t < 30 * 60 * 1000) return true;
    if (p.private) try { DriveApp.getFileById(p.id).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) { console.error(e); }
    return false;
  });
  // 2. 資料夾裡新的影片：設成知道連結的人都能看 → 送去剪 → 搬到「已處理」（一次最多 5 支）
  const files = watch.getFiles();
  for (let n = 0; files.hasNext() && n < 5;) {
    const f = files.next();
    if (!wmIsVideo_(f)) continue;
    n++;
    const wasPrivate = f.getSharingAccess() === DriveApp.Access.PRIVATE;
    const m = f.getName().replace(/\s+/g, '').match(WM_POS_RE);
    const region = m ? m[0] : '';
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    let code = 0;
    try { code = wmDispatch_('https://drive.google.com/file/d/' + f.getId() + '/view', region); } catch (e) { console.error('去浮水印觸發連線失敗：' + netSafe_(e.message)); }
    if (code !== 204) {
      console.error('去浮水印（資料夾）觸發失敗：' + code);
      if (wasPrivate) f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
      // 每 5 分鐘會再試；同一支影片一天只通知一次，不洗版
      if (owner && throttleDue_('wm_' + f.getId().slice(0, 12), 86400000)) tgApi_('sendMessage', { chat_id: owner, text: '🧽 「' + f.getName() + '」沒有開始去浮水印（' + (code || '連線失敗') + '），之後會自動再試。' });
      continue;
    }
    pending.push({ id: f.getId(), t: Date.now(), private: wasPrivate });
    setProp_('WM_PENDING', JSON.stringify(pending));   // 每支都先記下，中途出錯也會把公開的影片改回私人
    f.moveTo(done);
    if (owner) tgApi_('sendMessage', { chat_id: owner, text: '🧽 發現新影片「' + f.getName() + '」，開始去浮水印（位置：' + (region || '右下') + '）。大約 1～3 分鐘會傳回來。' });
  }
  setProp_('WM_PENDING', JSON.stringify(pending));
  setProp_('WM_LAST', String(Date.now()));
  wmSaveResults_(done, owner);
}
// 去浮水印成品存進雲端硬碟：看有沒有新的成功執行，把 Actions 的 watermark 成品抓回來存進「已處理」，並傳 Drive 連結
// 第一次只記下現有的執行，不補存舊的
function wmSaveResults_(done, owner) {
  const repo = prop_('REELS_REPO') || 'yb131419/Tezhu';
  const auth = { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' };
  const res = netFetch_('https://api.github.com/repos/' + repo + '/actions/workflows/watermark.yml/runs?status=success&per_page=10', { headers: auth, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) { console.error('去浮水印成品：讀取執行紀錄失敗 ' + res.getResponseCode()); return; }
  const runs = JSON.parse(res.getContentText()).workflow_runs || [];
  let saved = null;
  try { saved = JSON.parse(prop_('WM_SAVED') || 'null'); } catch (e) { saved = null; }
  if (!saved) { setProp_('WM_SAVED', JSON.stringify(runs.map(r => r.id))); return; }
  runs.filter(r => saved.indexOf(r.id) < 0).forEach(run => {
    saved.push(run.id);   // 先記下，失敗也不一直重試
    try {
      const arts = JSON.parse(UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/actions/runs/' + run.id + '/artifacts', { headers: auth, muteHttpExceptions: true }).getContentText()).artifacts || [];
      const art = arts.find(a => a.name === 'watermark');
      if (!art) return;
      // 下載網址會轉址到儲存空間，轉址後不能再帶 GitHub 的權杖，所以手動跟一次
      const hop = UrlFetchApp.fetch(art.archive_download_url, { headers: auth, muteHttpExceptions: true, followRedirects: false });
      const loc = hop.getHeaders()['Location'] || hop.getHeaders()['location'];
      const zip = (loc ? UrlFetchApp.fetch(loc, { muteHttpExceptions: true }) : hop).getBlob();
      const mp4 = Utilities.unzip(zip).find(b => /\.mp4$/i.test(b.getName()));
      if (!mp4) return;
      const name = '去浮水印_' + Utilities.formatDate(new Date(run.created_at), 'Asia/Taipei', 'yyyyMMdd_HHmm') + '.mp4';
      const file = done.createFile(mp4.setName(name));
      if (owner) tgApi_('sendMessage', { chat_id: owner, text: '☁️ 去好的影片已存進雲端硬碟（已處理資料夾）：\n' + file.getUrl() });
    } catch (e) {
      console.error('去浮水印成品存雲端硬碟失敗：' + e);
      if (owner) tgApi_('sendMessage', { chat_id: owner, text: '☁️ 去好的影片沒存進雲端硬碟（' + String(e).slice(0, 80) + '），影片本身還是可以在 Telegram 或 GitHub 下載。' });
    }
  });
  setProp_('WM_SAVED', JSON.stringify(saved.slice(-50)));
}
// 「檢查去浮水印」：看資料夾裡還在等的影片、正在處理的數量，以及上次自動檢查的時間
function wmStatus_() {
  const watch = DriveApp.getFolderById(wmFolderId_());
  const waiting = [];
  const files = watch.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (wmIsVideo_(f)) waiting.push(f.getName());
  }
  let pending = [];
  try { pending = JSON.parse(prop_('WM_PENDING') || '[]'); } catch (e) { pending = []; }
  const doneIt = watch.getFoldersByName(WM_DONE);
  const doneFiles = doneIt.hasNext() ? doneIt.next().getFiles() : null;
  let doneCount = 0;
  while (doneFiles && doneFiles.hasNext()) { if (wmIsVideo_(doneFiles.next())) doneCount++; }
  const last = Number(prop_('WM_LAST'));
  const when = last ? Utilities.formatDate(new Date(last), 'Asia/Taipei', 'M/d HH:mm') : '還沒有紀錄';
  return '🧽 去浮水印資料夾狀態\n'
    + '・等待處理：' + (waiting.length ? waiting.length + ' 支（' + waiting.slice(0, 5).join('、') + (waiting.length > 5 ? ' 等' : '') + '）' : '沒有')
    + '\n・正在處理：' + pending.length + ' 支（處理完會自動傳回來）'
    + '\n・已完成（在「已處理」）：' + doneCount + ' 支'
    + '\n・上次自動檢查：' + when + '（每 5 分鐘檢查一次）';
}

/* ============ 🎬 剪 Reels：影片交給 GitHub Actions 剪（reels/reels.py），剪好直接傳回 Telegram ============ */
// 需要的指令碼屬性：GITHUB_TOKEN（可以在 Telegram 打「設定 GitHub金鑰 xxx」）；REELS_REPO 可不填，預設 yb131419/Tezhu
const REELS_WORD = /剪\s*reels|reels|剪\s*大片|剪片|剪輯|短影音/i;
function reelsPending_() { return Number(prop_('REELS_UNTIL')) > Date.now(); }
function reelsAsk_(t) {
  const k = String(t || '').replace(/\s+/g, '');
  if (/^(reels風格預設|reels預設風格|風格預設|恢復預設風格)$/i.test(k)) {
    setProp_('REELS_STYLE', '');
    return '🎨 Reels 風格換回預設了：白色粗體字幕、下方偏中間、黃色標籤。';
  }
  if (/^(不要我的配樂|配樂預設|用小乖的配樂)$/.test(k)) {
    setProp_('REELS_MUSIC', '');
    return '🎵 好，之後用小乖挑的配樂（依影片氣氛自動選）。';
  }
  const long = /^(剪大片|大片|大片剪輯|剪輯大片)$/.test(k);
  if (!long && !/^(剪reels|reels|剪短影音|短影音剪輯|剪輯reels)$/i.test(k)) return null;
  if (!LINE_MODE_ && CURRENT_TG_CHAT_) setProp_('REELS_Q', '');   // 重新按按鈕就重新收影片
  if (LINE_MODE_ || !CURRENT_TG_CHAT_) return '🎬 剪片目前要在 Telegram 用：在 Telegram 按「' + (long ? REELS_LONG_BTN : REELS_BTN) + '」再傳影片，剪好會傳回 Telegram。';
  setProp_('REELS_UNTIL', String(Date.now() + 10 * 60 * 1000));
  setProp_('REELS_MODE', long ? 'long' : 'reels');
  const mine = prop_('REELS_MUSIC') ? '・配樂：用你傳的那首（打「配樂預設」換回小乖挑的）\n' : '・想用自己的配樂：先傳一首音樂檔給我\n';
  if (long) return '🎞️ 好！剪大片：10 分鐘內把影片傳給我（按左下角的迴紋針 📎 選影片，每支 20MB 以內，可以傳好幾支），傳完選「' + REELS_TALK_BTN + '」或「' + REELS_SILENT_BTN + '」。\n\n'
    + '大片會保留整支影片的內容和原本的橫直，只剪掉停頓和口誤，上中文字幕、開頭動畫字卡、配樂。\n\n'
    + '影片說明可以寫要求，例如：\n・中英字幕\n・標題：準提佛祖開運加持\n・不要配樂，或配樂要溫暖鋼琴／禪意\n' + mine
    + '\n剪好後長按影片按「回覆」說要改哪裡，就會再剪一版。';
  return '🎬 好！10 分鐘內把影片或照片傳給我（按左下角的迴紋針 📎，可以一次選好幾個，最多 ' + REELS_MAX + ' 個；只傳照片也可以，會做成照片 Reels），傳完選一種剪法：\n' + REELS_KIND_TIP + '\n\n'
    + '影片說明可以順便寫要求，例如：\n・30秒\n・標題：我想要做短影音\n・只要中文字幕／不要字幕\n・不要特效／不要進度條\n・不要配樂，或配樂要輕快／溫暖鋼琴／大氣／禪意\n' + mine + '\n'
    + '沒寫就照預設：直式 9:16、口播最長 60 秒、靜音約 20 秒、依氣氛挑配樂、上方進度條。\n'
    + '想學某支影片的字幕風格：傳截圖時說明寫「風格」。\n'
    + '剪好後長按影片按「回覆」說要改哪裡，就會再剪一版。';
}
function reelsMusic_(chatId, music) {
  if (music.file_size && music.file_size > 20 * 1024 * 1024) return tgSend_(chatId, '🎵 這首音樂超過 20MB，Telegram 不讓機器人下載，換一首小一點的。');
  setProp_('REELS_MUSIC', music.file_id);
  setProp_('REELS_UNTIL', String(Date.now() + 10 * 60 * 1000));
  return tgSend_(chatId, '🎵 配樂記住了' + (music.title || music.file_name ? '：' + (music.title || music.file_name) : '')
    + '\n之後剪的影片都用這首（有人說話時會自動變小聲）。現在可以傳影片了；打「配樂預設」換回小乖挑的。'
    + '\n請用你有權使用的音樂，發到社群才不會被檢舉。');
}
function reelsLast_() { try { return JSON.parse(prop_('REELS_LAST') || 'null'); } catch (e) { return null; } }
// 收到的影片先排隊（可以一次傳好幾支，最多 10 支），傳完按「✂️ 開始剪」照傳的順序接起來剪成一支
const REELS_MAX = 10;
const REELS_GO_BTN = '✂️ 開始剪';
const REELS_TALK_BTN = '🎤 口播剪', REELS_SILENT_BTN = '🎵 靜音剪';
const REELS_KIND_TIP = '・' + REELS_TALK_BTN + '：影片裡有人講話。上字幕、剪掉停頓和口誤、推近鏡頭、重點字卡跳出來。\n'
  + '・' + REELS_SILENT_BTN + '：沒有講話的畫面（產品、活動、風景、照片）。跟著配樂節奏切、轉場特效、運鏡、文字動畫。\n'
  + '・' + REELS_GO_BTN + '：小乖自己判斷有沒有人講話。';
function reelsQueue_() {
  try { const q = JSON.parse(prop_('REELS_Q') || 'null'); if (q && q.ids && Date.now() - (q.at || 0) < 60 * 60 * 1000) return q; } catch (e) { /* 壞掉就重來 */ }
  return { ids: [], note: '', sec: 0, mode: '', kind: '', at: 0 };
}
// 收到幾支影片、幾張照片（照片的編號前面有「p:」）
function reelsCount_(ids) {
  const p = ids.filter(x => /^p:/.test(x)).length, v = ids.length - p;
  return [v ? v + ' 支影片' : '', p ? p + ' 張照片' : ''].filter(Boolean).join('、');
}
const REELS_STYLE_BTN = '🎨 最後一張是風格截圖';
function reelsAdd_(chatId, video, note) {
  if (!video.photo && video.file_size && video.file_size > 20 * 1024 * 1024) {
    return tgSend_(chatId, '🎬 這支影片超過 20MB，Telegram 不讓機器人下載。請傳影片時選「壓縮」（不要用檔案傳），或先剪短一點再傳。其他影片照樣收著。');
  }
  const q = reelsQueue_();
  if (q.ids.length >= REELS_MAX) return tgSend_(chatId, { text: '🎬 已經收到 ' + REELS_MAX + ' 個了（影片和照片加起來最多 ' + REELS_MAX + ' 個），選一種剪法開始剪。', buttons: [[REELS_TALK_BTN, REELS_SILENT_BTN], [REELS_GO_BTN]] });
  note = String(note || '').trim();
  if (!q.mode) q.mode = /大片/.test(note) ? 'long' : /reels/i.test(note) ? 'reels' : (prop_('REELS_MODE') || 'reels');
  else if (/大片/.test(note)) q.mode = 'long';
  if (/靜音/.test(note)) q.kind = 'silent';
  else if (/口播/.test(note)) q.kind = 'talk';
  q.ids.push(video.file_id);
  q.sec += Number(video.duration) || 0;
  const extra = note.replace(REELS_WORD, '').replace(/大片/g, '').trim();
  if (extra) q.note = (q.note ? q.note + '\n' : '') + extra;
  q.at = Date.now();
  setProp_('REELS_Q', JSON.stringify(q));
  setProp_('REELS_UNTIL', String(Date.now() + 10 * 60 * 1000));   // 繼續傳下一支
  const kind = q.mode === 'long' ? '🎞️ 剪大片' : '🎬 剪 Reels';
  const onlyPhotos = q.ids.every(x => /^p:/.test(x));
  if (video.photo) return tgSend_(chatId, { text: kind + '：收到第 ' + q.ids.length + ' 個（目前 ' + reelsCount_(q.ids) + '）。\n'
    + '還有要一起剪的照片或影片就繼續傳（照傳的順序接起來，最多 ' + REELS_MAX + ' 個）。'
    + (onlyPhotos ? '\n全部是照片會用' + REELS_SILENT_BTN + '：每張照片運鏡、轉場、跟著配樂、文字動畫，每張約 2.5 秒（說明寫「每張 3 秒」可以改）。傳完按「' + REELS_GO_BTN + '」。'
      : '\n傳完選一種剪法：\n' + REELS_KIND_TIP)
    + '\n\n這張其實是想學字幕風格的截圖？按「' + REELS_STYLE_BTN + '」。',
    buttons: onlyPhotos ? [[REELS_GO_BTN], [REELS_STYLE_BTN, '🗑️ 重選影片']] : [[REELS_TALK_BTN, REELS_SILENT_BTN], [REELS_GO_BTN, '🗑️ 重選影片'], [REELS_STYLE_BTN]] });
  return tgSend_(chatId, { text: kind + '：收到第 ' + q.ids.length + ' 個' + (video.duration ? '（這支 ' + video.duration + ' 秒）' : '') + '，目前 ' + reelsCount_(q.ids) + '。\n'
    + '還有要一起剪的影片或照片就繼續傳（照傳的順序接起來），傳完選一種剪法：\n' + REELS_KIND_TIP,
    buttons: [[REELS_TALK_BTN, REELS_SILENT_BTN], [REELS_GO_BTN, '🗑️ 重選影片']] });
}
function reelsGo_(chatId, kind) {
  const q = reelsQueue_();
  kind = kind === 'talk' || kind === 'silent' ? kind : (q.kind || 'auto');
  const onlyPhotos = q.ids.length && q.ids.every(x => /^p:/.test(x));
  if (onlyPhotos) kind = 'silent';   // 照片沒有人講話
  setProp_('REELS_Q', '');
  setProp_('REELS_UNTIL', '0');
  const n = q.ids.length, sec = q.sec ? '（影片共 ' + q.sec + ' 秒）' : '';
  const what = onlyPhotos ? n + ' 張照片' : n > 1 ? reelsCount_(q.ids) + sec + '接起來' : '影片' + sec;
  const how = onlyPhotos ? '每張照片運鏡、轉場、跟著配樂、文字動畫' : kind === 'silent' ? '靜音剪：跟著配樂節奏切、轉場特效、運鏡、文字動畫'
    : kind === 'talk' ? '口播剪：剪掉停頓和口誤、上字幕、推近鏡頭、動畫字卡' : '自動判斷有沒有人講話，再選口播剪或靜音剪';
  return reelsRun_(chatId, q.ids.join(','), q.note, 1,
    q.mode === 'long'
      ? '🎞️ 開始剪大片第 1 版：' + what + '，保留完整內容，' + how + '、配樂。影片越長要越久，剪好直接傳給你。'
      : '🎬 開始試剪第 1 版：' + what + '，' + how + '、配樂。大約 3～6 分鐘剪好直接傳給你。', q.mode, kind);
}
// 時間軸：段落可以刪、切頭尾、搬移、變速，照調整後的時間軸重剪（不用重聽寫、不用重問 AI；字幕在 reels.py 依段落重新對時）
const TL_HELP_ = '⏱ 時間軸可以這樣改：\n・「第 3 段多留 1 秒」「第 2 段少留 0.5 秒」\n・「第 3 段前面多留 0.5 秒」「第 3 段前面少留 1 秒」\n・「第 3 段移到最前」「第 3 段移到第 1 段前」「第 3 段移到最後」\n・「第 2 段慢動作」「第 2 段快轉」「第 2 段 1.5 倍速」「第 2 段正常速度」（0.5 到 2 倍）\n・「第 1 段刪掉」';
const TL_SPEED_ = { 慢動作: .5, 慢一點: .75, 快一點: 1.25, 快轉: 2, 正常速度: 1 };
function reelsTimeline_(chatId, doc, text) {
  const k = String(text || '').replace(/\s+/g, '');
  const mv = k.match(/第(\d+)段移到(最前|最後|第(\d+)段(前|後))/);
  const sp = k.match(/第(\d+)段(正常速度|慢動作|慢一點|快一點|快轉|(\d+(?:\.\d+)?)倍速)/);
  const m = k.match(/第(\d+)段(?:(前面)?(多留|加長|延長|少留|縮短)(\d+(?:\.\d+)?)秒|(刪掉|刪除|拿掉|去掉))/);
  const hit = mv || sp || m;
  if (!hit) return tgSend_(chatId, TL_HELP_);
  let tl;
  try {
    const info = JSON.parse(tgApi_('getFile', { file_id: doc.file_id }));
    const res = netFetch_('https://api.telegram.org/file/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + info.result.file_path, { muteHttpExceptions: true });
    tl = JSON.parse(res.getContentText());
  } catch (err) { console.error(err); return tgSend_(chatId, '⏱ 這個時間軸檔打不開，請回覆最新一版的時間軸檔案再試一次。'); }
  if (!tl || !tl.file_id || !tl.spans) return tgSend_(chatId, '⏱ 這個時間軸檔不能用（可能是多支影片接起來剪的），請直接說「改影片 …」重剪。');
  const spans = tl.spans, i = Number(hit[1]) - 1;
  if (!spans[i]) return tgSend_(chatId, '⏱ 這一版只有 ' + spans.length + ' 段，沒有第 ' + hit[1] + ' 段。');
  let ack;
  if (mv) {   // 搬移：移到最前、最後，或某一段的前面、後面
    const j0 = mv[3] ? Number(mv[3]) - 1 : -1;
    if (j0 >= 0 && !spans[j0]) return tgSend_(chatId, '⏱ 這一版沒有第 ' + mv[3] + ' 段。');
    const item = spans.splice(i, 1)[0];
    if (mv[2] === '最前') spans.unshift(item);
    else if (mv[2] === '最後') spans.push(item);
    else {
      let j = i < j0 ? j0 - 1 : j0;   // 拿掉自己之後，目標段的位置
      if (mv[4] === '後') j += 1;
      spans.splice(j, 0, item);
    }
    ack = '↔️ 第 ' + hit[1] + ' 段搬好了';
  } else if (sp) {   // 變速：1 是正常速度（不寫速度）
    const rate = sp[3] ? Number(sp[3]) : TL_SPEED_[sp[2]];
    if (rate < .5 || rate > 2) return tgSend_(chatId, '⏱ 速度要在 0.5 到 2 倍之間（0.5 是慢動作，2 是快轉）。');
    spans[i] = rate === 1 ? spans[i].slice(0, 2) : [spans[i][0], spans[i][1], rate];
    ack = '⏩ 第 ' + hit[1] + ' 段改成 ' + rate + ' 倍速';
  } else if (m[5]) {   // 刪掉
    if (spans.length === 1) return tgSend_(chatId, '⏱ 只剩一段了，不能再刪；要換內容請說「改影片 …」。');
    spans.splice(i, 1);
    ack = '🗑️ 第 ' + hit[1] + ' 段刪掉了';
  } else {   // 切頭尾、多留少留
    const sec = Number(m[4]) || 0, cut = m[3] === '少留' || m[3] === '縮短';
    if (m[2]) {   // 前面：切掉開頭（或把開頭往前多留，但不碰到上一段）
      spans[i][0] = cut ? Math.min(spans[i][1] - 1, spans[i][0] + sec) : Math.max(i ? spans[i - 1][1] : 0, spans[i][0] - sec);
    } else if (cut) {
      spans[i][1] = Math.max(spans[i][0] + 1, spans[i][1] - sec);
    } else {
      spans[i][1] = Math.min(spans[i + 1] ? spans[i + 1][0] : tl.dur, spans[i][1] + sec);   // 不要碰到下一段
    }
    ack = '✂️ 第 ' + hit[1] + ' 段改好了';
  }
  tl.spans = spans;
  const ver = (Number(tl.ver) || 1) + 1;
  return reelsRun_(chatId, tl.file_id, tl.note || '', ver, ack + '，共 ' + spans.length + ' 段，照這樣剪第 ' + ver + ' 版，好了直接傳給你。', tl.mode, 'talk', JSON.stringify(tl));
}
// 修改：回覆小乖傳的成品影片，或「改影片 …」「改 Reels …」；「重剪 Reels」用目前的風格重剪
function reelsRevise_(msg, text) {
  const last = reelsLast_();
  if (!last || !text) return null;
  const rt = msg.reply_to_message, k = text.replace(/\s+/g, '');
  let ask = '';
  if (rt && rt.from && rt.from.is_bot && /^🎬 第 \d+ 版/.test(rt.caption || '')) ask = text;
  else if (/^(改|修改)(影片|reels|短影音)/i.test(k)) ask = text.replace(/^\s*(改|修改)\s*(影片|reels|短影音)[\s：:]*/i, '');
  else if (/^(重剪|重新剪)(reels|影片|一次|一版)?$/i.test(k) || /^用這個風格重剪$/.test(k.replace(/^[^\p{L}\p{N}]+/u, ''))) ask = '照目前的風格重剪';
  if (!ask) return null;
  const ver = (Number(last.ver) || 1) + 1;
  return { fileId: last.fileId, ver: ver, mode: last.mode || 'reels', kind: last.kind || 'auto', note: (last.note ? last.note + '\n' : '') + '第 ' + ver + ' 版修改：' + ask,
    ack: '✂️ 收到，照你說的「' + ask.slice(0, 40) + '」剪第 ' + ver + ' 版，好了直接傳給你。' };
}
function reelsRun_(chatId, fileId, note, ver, ack, mode, kind, timeline) {
  mode = mode === 'long' ? 'long' : 'reels';
  kind = kind === 'talk' || kind === 'silent' ? kind : 'auto';
  if (!prop_('GITHUB_TOKEN')) return tgSend_(chatId, '🎬 剪 Reels 還沒設定好：請先傳「設定 GitHub金鑰 你的金鑰」給我（設定步驟在 README 的「剪 Reels」）。');
  note = String(note || '').slice(-600);   // 修改要求越疊越多時只留最後的部分
  const repo = prop_('REELS_REPO') || 'yb131419/Tezhu';
  const res = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/actions/workflows/reels.yml/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main', inputs: {
      chat_id: String(chatId), file_id: fileId, note: note, style: prop_('REELS_STYLE') || '', version: String(ver),
      mode: mode, music: prop_('REELS_MUSIC') || '', kind: kind, timeline: timeline || '',
    } }),
  });
  const code = res.getResponseCode();
  if (code !== 204) {
    console.error('剪 Reels 觸發失敗：' + code + ' ' + res.getContentText());
    return tgSend_(chatId, code === 401 || code === 403 || code === 404
      ? '🎬 GitHub 金鑰不對或權限不夠（' + code + '），請重新產生金鑰後傳「設定 GitHub金鑰 新金鑰」。'
      : '🎬 現在沒辦法開始剪（' + code + '），請等一下再傳一次。');
  }
  setProp_('REELS_LAST', JSON.stringify({ fileId: fileId, note: note, ver: ver, mode: mode, kind: kind, at: Date.now() }));
  return tgSend_(chatId, ack);
}
// 看截圖學字幕風格：顏色、大小、位置、有沒有底色框、標籤顏色
const REELS_STYLE_PROMPT = [
  '你是短影音剪輯師。看這張短影音截圖，整理它的字幕和字卡風格，只回 JSON：',
  '{"sub_color":"#RRGGBB 字幕字的顏色","sub_outline":"#RRGGBB 字幕描邊或底色框的顏色",',
  '"sub_box":true/false 字幕有沒有底色框,"sub_size":0.6~1.6 字幕大小（一般短影音的大小算 1）,',
  '"sub_pos":"bottom/lower/middle/upper 字幕位置（lower＝下方偏中間）","accent":"#RRGGBB 標籤或重點字卡的強調色，看不出來就用 #F5C842",',
  '"subs":"both/zh/en 有中英兩行就 both，只有中文 zh","desc":"用一句繁體中文描述這個風格"}',
].join('\n');
function reelsStyle_(chatId, fileId, doc) {
  setProp_('REELS_UNTIL', String(Date.now() + 10 * 60 * 1000));   // 學完風格還可以接著傳影片
  tgApi_('sendChatAction', { chat_id: chatId, action: 'typing' });
  let st;
  try {
    const img = tgImage_(fileId, doc && doc.mime_type);
    st = JSON.parse(callOpenAI_(REELS_STYLE_PROMPT, [{ role: 'user', content: [
      { type: 'text', text: '這是我喜歡的短影音風格截圖。' }, { type: 'image_url', image_url: { url: img } }] }], true));
  } catch (err) { console.error(err); return tgSend_(chatId, '🎨 截圖看不清楚，換一張字幕比較明顯的再傳一次。'); }
  const desc = String(st.desc || '').slice(0, 80);
  delete st.desc;
  setProp_('REELS_STYLE', JSON.stringify(st));
  const btns = reelsLast_() ? [['🔁 用這個風格重剪'], ['🎬 剪 Reels']] : [['🎬 剪 Reels']];
  return tgSend_(chatId, { text: '🎨 記住這個風格了' + (desc ? '：' + desc : '') + '\n之後剪的 Reels 都照這個樣子。'
    + '\n現在傳影片就會用這個風格剪；打「Reels 風格預設」可以換回原本的。', buttons: btns });
}


/* ============ 📤 發社群：用 Meta 官方 API 直接發到 IG、Threads、Facebook 粉專（圖卡、Reels、照片影片），不用第三方 ============ */
// 指令碼屬性（傳「設定 IG金鑰／Threads金鑰／FB金鑰 權杖」會自動填，有設定的平台才會出現）：
//   IG：IG_TOKEN、IG_USER、IG_NAME、IG_API（ig＝Instagram 登入的權杖 graph.instagram.com；fb＝粉專權杖 graph.facebook.com）
//   Threads：TH_TOKEN、TH_USER、TH_NAME（graph.threads.net）
//   FB 粉專：FB_TOKEN（粉專權杖）、FB_PAGE、FB_NAME
// 流程：做好圖卡 → 按「📤 發社群」→ 看預覽，按「✅ 全部發」或「只發 IG」… → 另一次執行（觸發條件）上傳、等平台處理、發出，發好傳連結回來
const IG_BTN = '📤 發社群';
const IG_NO = '❌ 不發';
const IG_VER = 'v23.0';
const IG_FOLDER = '小乖IG發文';   // 發文時的暫存檔（IG、Threads 要從網址抓），發完就丟垃圾桶
const IG_WORD = /^(?:發|發到|發佈|發布|發文到|po|PO|貼到|分享到)\s*(?:IG|ig|Ig|instagram|Instagram|哀居|threads|Threads|脆|FB|fb|Fb|facebook|Facebook|臉書|粉專|社群|全部)(?![a-zA-Z])/;
const SOC = {
  ig: { name: 'IG', ok: () => !!(prop_('IG_TOKEN') && prop_('IG_USER')), who: () => '@' + prop_('IG_NAME') },
  th: { name: 'Threads', ok: () => !!(prop_('TH_TOKEN') && prop_('TH_USER')), who: () => '@' + prop_('TH_NAME') },
  fb: { name: 'FB', ok: () => !!(prop_('FB_TOKEN') && prop_('FB_PAGE')), who: () => '粉專「' + prop_('FB_NAME') + '」' },
  tk: { name: 'TikTok', ok: () => !!prop_('TK_REFRESH'), who: () => '草稿匣', video: true },   // 送到草稿匣，你在 App 加音樂再發；圖卡要先設定「TK圖卡」（中繼站網址）
};
const TH_MAX = 500;   // Threads 一則最多 500 字

function socOn_() { return Object.keys(SOC).filter(k => SOC[k].ok()); }
// 這則可以發到哪些平台：TikTok 影片直接送；圖卡要設定好 TK圖卡（TikTok 只從驗證過的網址抓圖，用 Cloudflare 中繼站轉）
function socFor_(post) {
  const vid = !!(post && post.items && post.items.some(x => x.t === 'video'));
  return socOn_().filter(k => !SOC[k].video || vid || !!prop_('TK_IMG'));
}
function igReady_() { return socOn_().length > 0; }
function socNames_(ks) { return ks.map(k => SOC[k].name).join('＋'); }

// 呼叫 Meta 的 API（三個平台格式一樣）；payload 可以放檔案（上傳照片、影片）
function metaCall_(host, method, path, params, token) {
  const p = Object.assign({}, params || {}, { access_token: token });
  let res;
  // 查詢（get）遇到暫時錯誤再試一次；發文（post）不自動重送，避免重複發。錯誤訊息裡的權杖一律遮掉
  if (method === 'get') res = netFetch_(host + path + '?' + Object.keys(p).map(k => k + '=' + encodeURIComponent(p[k])).join('&'), { muteHttpExceptions: true });
  else {
    try { res = UrlFetchApp.fetch(host + path, { method: 'post', payload: p, muteHttpExceptions: true }); }
    catch (e) { throw new Error('連線失敗：' + netSafe_(e && e.message || e).slice(0, 160)); }
  }
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) { j = {}; }
  if (res.getResponseCode() !== 200 || j.error) throw new Error(igErr_(j.error || { message: 'HTTP ' + res.getResponseCode() }));
  return j;
}
function igHost_() { return prop_('IG_API') === 'fb' ? 'https://graph.facebook.com/' + IG_VER + '/' : 'https://graph.instagram.com/' + IG_VER + '/'; }
function igCall_(method, path, params) { return metaCall_(igHost_(), method, path, params, prop_('IG_TOKEN')); }
function thCall_(method, path, params) { return metaCall_('https://graph.threads.net/v1.0/', method, path, params, prop_('TH_TOKEN')); }
function fbCall_(method, path, params, video) { return metaCall_('https://graph' + (video ? '-video' : '') + '.facebook.com/' + IG_VER + '/', method, path, params, prop_('FB_TOKEN')); }
// Meta 的錯誤翻成看得懂的話
function igErr_(e) {
  const m = String(e.error_user_msg || e.message || ''), code = Number(e.code), sub = Number(e.error_subcode);
  if (code === 190 || /access token|session has expired/i.test(m)) {   // 附上 Meta 說的原因，才知道為什麼失效
    const why = { 458: '應用程式的授權被移除了', 459: 'FB 帳號要先登入確認安全', 460: 'FB 密碼改過了', 463: '權杖到期了', 464: 'FB 帳號要先登入確認', 467: 'FB 登出或連線被重設了', 492: '你在粉專的管理權限變了' }[sub];
    return '金鑰失效或過期了' + (why ? '（' + why + '）' : sub ? '（代碼 ' + sub + '）' : '') + '，請重新產生權杖後再設定一次。';
  }
  if (code === 10 || code === 200 || /permission/i.test(m)) return '權限不夠（要有發文權限），請重新產生權杖並把權限都打勾。';
  if (sub === 2207009 || /aspect ratio/i.test(m)) return '圖片比例不符合（要在 4:5 直式到 1.91:1 橫式之間）。';
  if (code === 9004 || sub === 2207052 || /download/i.test(m)) return '平台抓不到圖片／影片檔案。';
  if (code === 4 || code === 9 || code === 368 || sub === 2207042 || /limit/i.test(m)) return '發文次數到上限了，晚一點再發。';
  return m.slice(0, 160) || '原因不明';
}

/* ---- 設定權杖 ---- */
function igSetToken_(tok) {
  tok = String(tok || '').trim();
  const get = (host, path) => {
    const res = UrlFetchApp.fetch(host + path + (path.indexOf('?') < 0 ? '?' : '&') + 'access_token=' + encodeURIComponent(tok), { muteHttpExceptions: true });
    let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) { j = {}; }
    if (j.error) throw new Error(igErr_(j.error));
    return j;
  };
  try {
    if (!/^EAA/.test(tok)) {   // Instagram 登入的權杖（IGAA… 開頭）
      const me = get('https://graph.instagram.com/' + IG_VER + '/', 'me?fields=user_id,username,account_type');
      if (me.account_type && !/BUSINESS|CREATOR/.test(me.account_type)) return '📸 @' + me.username + ' 還是個人帳號，請先在 IG 切換成「專業帳號」（商業或創作者），再重新產生權杖。';
      ['IG_TOKEN', 'IG_USER', 'IG_NAME', 'IG_API', 'IG_TOKEN_AT'].forEach((k, i) => setProp_(k, [tok, String(me.user_id || me.id), me.username || '', 'ig', String(Date.now())][i]));
      return socSetDone_('IG @' + prop_('IG_NAME'));
    }
    const pages = (get('https://graph.facebook.com/' + IG_VER + '/', 'me/accounts?fields=' + encodeURIComponent('name,access_token,instagram_business_account{id,username}') + '&limit=50').data || [])
      .filter(p => p.instagram_business_account);
    if (!pages.length) return '📸 這個權杖找不到有綁 IG 的粉專。請確認 IG 已切換成專業帳號、並在粉專設定裡連結 IG，產生權杖時也要勾選那個粉專。';
    setProp_('IG_PAGES', JSON.stringify(pages.map(p => ({ t: p.access_token, id: p.instagram_business_account.id, u: p.instagram_business_account.username }))));
    if (pages.length === 1) return igPickPage_(pages[0].instagram_business_account.username);
    return { text: '📸 這個權杖有好幾個 IG 帳號，要發到哪一個？', buttons: chunk_(pages.map(p => '📸 IG：@' + p.instagram_business_account.username), 1) };
  } catch (err) { return '📸 IG 權杖設定失敗：' + noTok_(err.message); }
}
function igPickPage_(u) {
  let pages = [];
  try { pages = JSON.parse(prop_('IG_PAGES') || '[]'); } catch (e) { pages = []; }
  const p = pages.filter(x => x.u === u)[0];
  if (!p) return null;
  ['IG_TOKEN', 'IG_USER', 'IG_NAME', 'IG_API', 'IG_TOKEN_AT'].forEach((k, i) => setProp_(k, [p.t, p.id, p.u, 'fb', String(Date.now())][i]));
  setProp_('IG_PAGES', '');
  return socSetDone_('IG @' + p.u);
}
function thSetToken_(tok) {
  tok = String(tok || '').trim();
  try {
    const res = UrlFetchApp.fetch('https://graph.threads.net/v1.0/me?fields=id,username&access_token=' + encodeURIComponent(tok), { muteHttpExceptions: true });
    let me = {}; try { me = JSON.parse(res.getContentText()); } catch (e) { me = {}; }
    if (me.error || !me.id) throw new Error(igErr_(me.error || { message: 'HTTP ' + res.getResponseCode() }));
    ['TH_TOKEN', 'TH_USER', 'TH_NAME', 'TH_TOKEN_AT'].forEach((k, i) => setProp_(k, [tok, String(me.id), me.username || '', String(Date.now())][i]));
    return socSetDone_('Threads @' + (me.username || ''));
  } catch (err) { return '🧵 Threads 權杖設定失敗：' + noTok_(err.message); }
}
// FB：給 Facebook 的使用者權杖（EAA… 開頭），找出你管理的粉專，存粉專權杖；有好幾個粉專就讓你選
function fbSetToken_(tok) {
  tok = String(tok || '').trim();
  try {
    const g = path => {
      const res = UrlFetchApp.fetch('https://graph.facebook.com/' + IG_VER + '/' + path + (path.indexOf('?') < 0 ? '?' : '&') + 'access_token=' + encodeURIComponent(tok), { muteHttpExceptions: true });
      let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) { j = {}; }
      if (j.error) throw new Error(igErr_(j.error));
      return j;
    };
    // 短期權杖（大約 1 小時）換來的粉專權杖也會很快失效：先提醒去延長
    let warn = '';
    try {
      const d = g('debug_token?input_token=' + encodeURIComponent(tok)).data || {};
      if (d.expires_at && d.expires_at * 1000 - Date.now() < 3 * 86400000) warn = '\n\n⚠️ 這是短期權杖，粉專權杖很快會失效。請到「存取權杖偵錯工具」按「延長存取權杖」，把新的那串再設定一次。';
    } catch (e) { console.error(e); }
    const pages = (g('me/accounts?fields=name,access_token&limit=50').data || []).filter(p => p.access_token);
    if (!pages.length) return '📘 這個權杖找不到你管理的粉專。產生權杖時要勾 pages_show_list、pages_manage_posts，並選你的粉專。';
    setProp_('FB_PAGES', JSON.stringify(pages.map(p => ({ n: p.name, t: p.access_token, id: p.id }))));
    setProp_('FB_WARN', warn);
    if (pages.length === 1) return fbPickPage_(pages[0].name);
    return { text: '📘 你管理好幾個粉專，要發到哪一個？', buttons: chunk_(pages.map(p => '📘 粉專：' + p.name), 1) };
  } catch (err) { return '📘 FB 權杖設定失敗：' + noTok_(err.message); }
}
function fbPickPage_(name) {
  let pages = [];
  try { pages = JSON.parse(prop_('FB_PAGES') || '[]'); } catch (e) { pages = []; }
  const p = pages.filter(x => x.n === name)[0];
  if (!p) return null;
  ['FB_TOKEN', 'FB_PAGE', 'FB_NAME'].forEach((k, i) => setProp_(k, [p.t, p.id, p.n][i]));
  setProp_('FB_PAGES', '');
  const warn = prop_('FB_WARN'); setProp_('FB_WARN', '');
  const r = socSetDone_('FB 粉專「' + p.n + '」');
  r.text += warn;
  return r;
}
// 錯誤訊息裡如果帶了網址，把權杖遮掉，不要顯示在聊天裡
function noTok_(m) { return netSafe_(m); }
function socSetDone_(what) {
  const on = socOn_();
  return { text: '✅ ' + what + ' 設定好了。\n目前會發到：' + on.map(k => SOC[k].name + ' ' + SOC[k].who()).join('、') + '\n\n怎麼發：\n・智囊軍師的圖卡做好後，按「' + IG_BTN + '」\n・剪好的 Reels：長按小乖給的「📝 貼文文案參考」那則 →「回覆」打「發社群」\n・自己的照片或影片：傳給小乖時說明寫「發社群 文案…」\n每次都先給你看預覽，按「✅ 全部發」或「只發 …」才會發出去。', buttons: [[IG_BTN]].concat(QUICK) };
}
// IG、Threads 的權杖 60 天到期：每 7 天自動換新一次（提醒檢查時順便做）；FB 粉專權杖不會過期
function igRefresh_() {
  const renew = (tokK, atK, url) => {
    if (!prop_(tokK) || Date.now() - Number(prop_(atK) || 0) < 7 * 86400000) return;
    const res = netFetch_(url + encodeURIComponent(prop_(tokK)), { muteHttpExceptions: true });
    let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) { j = {}; }
    if (j.access_token) { setProp_(tokK, j.access_token); setProp_(atK, String(Date.now())); }
    else { console.error(tokK + ' 換新失敗：' + noTok_(res.getContentText())); setProp_(atK, String(Date.now() - 6 * 86400000)); }   // 明天再試
  };
  if (prop_('IG_API') === 'ig') renew('IG_TOKEN', 'IG_TOKEN_AT', 'https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=');
  renew('TH_TOKEN', 'TH_TOKEN_AT', 'https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=');
}

/* ---- 要發什麼：記下剛做好的圖卡、預覽、確定 ---- */
// items：[{ t:'img'|'video', drive|tg: 檔案編號 }]
function igRemember_(files, cap) {
  const items = (files || []).filter(Boolean).slice(0, 10).map(f => ({ t: 'img', drive: f.getId() }));
  if (items.length) setProp_('IG_LAST', JSON.stringify({ items: items, cap: String(cap || '').slice(0, 2200), at: Date.now() }));
}
function igState_(k) { try { return JSON.parse(prop_(k) || 'null'); } catch (e) { return null; } }
function igWhat_(items) {
  const n = items.length;
  return items.some(x => x.t === 'video') ? '影片 1 支（IG 發成 Reels）' : n > 1 ? n + ' 張圖片（輪播）' : '1 張圖片';
}
function igNotReady_() {
  return { text: '📤 IG／Threads／FB 都還沒設定好。\n\n要先在 Meta 開發者網站建應用程式、產生權杖，再傳給小乖：\n・「設定 IG金鑰 權杖」\n・「設定 Threads金鑰 權杖」\n・「設定 FB金鑰 權杖」\n\n詳細步驟在 README 的「📤 發社群」，或直接問系統大師。', buttons: QUICK };
}
/* ---- 2026-12-07 使用者圖卡：同一核心、各平台不同說法（核心訊息不變，重新選重點，不是縮短） ----
 * IG：先用一句情緒或畫面留住人，短句分行，段落分開
 * FB：把情境說清楚（前因後果、感受），但不寫成報告
 * Threads：主串只留一句最戳心的話，網址與補充放回覆
 * 發文時才改寫（只做一次，結果存在 job.caps）；失敗就沿用原文，不影響發文 */
const SOC_STYLE_ = [
  '【演算法共通】平台排名看的是「會不會停下來、看完、回應、分享」，不是讚數。所以：開頭一句就要讓人停下來；結尾留一句能接話或能轉給朋友的話；不寫空泛口號、不堆形容詞。',
  '【IG】第一行用一句情緒或畫面留住人（20 字內，單獨一行）；短句分行，一行一個意思；段落分開，每段 1 到 3 行；不放網址；結尾一句能讓人想傳給某個朋友（例：這句話，你會想傳給誰？）；標籤最多 5 個。',
  '【FB】把情境說清楚：這段時間發生什麼、遇到什麼困擾、後來怎麼改變，讓人有共鳴；但不要寫成報告、不要條列；段落之間空一行。貼文本文不放網址（連結貼文觸及與互動都低）；結尾問一個能留言的問題。',
  '【Threads】主串只留一句最戳心、最想聊的話（40 字內，單獨一行），結尾可加一句能接話的問題；網址、補充說明放到 thr（回覆）。',
  '【TikTok】口語、短：開頭一句鉤子（前三秒就要抓住人），接一兩句重點，最後 3 到 4 個熱門標籤；不放網址、不叫人私訊。',
  '【寫法（2027-01-02 彥彬確認）】用原文裡的具體畫面與台詞寫，不編新情節；敘述用旁觀或第三人稱，不用「我」代替彥彬或家人說自己的事；不說教、不用對仗金句；不每則都用「留言告訴我」這類固定結尾，結尾問題每集不同。',
  '【共同禁止】不新增數字、收入或療效承諾；不提佛、菩薩；不寫「不保證」等字眼。',
].join('\n');
// 2027-01-02 彥彬確認的逐字文案（與神對話 EP63、解心結 EP02）：IG 與 Threads 主串直接用這版，不交給 AI 改寫
function socFixedCaps_(job) {
  const base = String(job.cap || ''), t = String(job.name || '') + '\n' + base;
  if (/他說沒事，可是臉色明明不對/.test(base) || (/EP\s?63\b/i.test(t) && /與神對話/.test(t))) return {
    ig: '他說沒事，可是臉色明明不對。\n\n他包包都沒放，就躲進房間。\n問的人怕他出事，最後才知道，\n他只是累到不想講話。\n\n先倒杯水給他，他想講就會講。\n\n你是在關心他，還是在查他？',
    th: '他包包都沒放，就躲進房間。'
  };
  if (/他答應孩子，要坐第一排/.test(base) || (/解心結/.test(t) && /第\s?02\s?集|EP\s?02\b/i.test(t))) return {
    ig: '孩子說：媽媽，第一排要留給爸爸喔。\n\n同一天，新案子也接了。\n他說，都是為了家人。\n\n蓮池邊，有人問他：\n大房子裡，誰在等你？\n他說，沒想過。',
    th: '大房子裡，誰在等你？'
  };
  return null;
}
function socCaps_(job) {
  const base = String(job.cap || '').trim();
  const out = { ig: base, fb: base, th: base, thr: '', tk: base };
  const fixed = base ? socFixedCaps_(job) : null;
  if (!base || !prop_('OPENAI_API_KEY')) return Object.assign(out, fixed || {});

  try {
    const sys = [
      '你是彥彬的社群小編。下面是同一篇貼文的原文。核心訊息不變，但要依平台改寫成不同說法：是重新選重點，不是單純縮短。',
      SOC_STYLE_,
      '【不可以】新增原文沒有的數字、收入、療效或成效保證；不提佛；不改動原文的網址與產品名；繁體台灣用語。',
      '只輸出 JSON：{"ig":"IG 文案","fb":"FB 文案","th":"Threads 主串一句話","thr":"Threads 回覆（補充與網址，可為空字串）","tk":"TikTok 短文案（含標籤）"}',
    ].join('\n');
    const raw = String(callOpenAI_(sys, [{ role: 'user', content: '原文：\n' + base.slice(0, 3000) }], true));
    const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const pick = (v, d) => { const s = String(v || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim(); return s || d; };
    out.ig = pick(j.ig, base);
    out.fb = pick(j.fb, base);
    out.th = pick(j.th, base);
    out.thr = String(j.thr || '').replace(/\r/g, '').trim();
    out.tk = pick(j.tk, base);
  } catch (err) { console.error('社群分平台文案失敗，沿用原文：' + err.message); }
  if (fixed) { out.ig = fixed.ig; out.th = fixed.th; }
  return out;
}
// 這個平台要用的文案（沒有改寫版就用原文）
function socCap_(job, t) {
  const c = job.caps || {};
  return c[t] || job.cap || '';
}

// Threads 一則 500 字：太長就從最後一行往前砍
function thText_(cap) {
  cap = String(cap || '').trim();
  if (cap.length <= TH_MAX) return cap;
  const lines = cap.split('\n');
  while (lines.length > 1 && lines.join('\n').length > TH_MAX - 1) lines.pop();
  const t = lines.join('\n').trim();
  return (t.length > TH_MAX - 1 ? t.slice(0, TH_MAX - 1) : t) + '…';
}
function igPreview_(post) {
  if (!socOn_().length) return igNotReady_();
  if (!post || !post.items || !post.items.length) return { text: '📤 目前沒有要發的內容。先做圖卡（🪶 智囊軍師），或傳照片／影片時說明寫「發社群」。', buttons: QUICK };
  if (post.items.some(x => x.t === 'video') && post.items.length > 1) post.items = post.items.filter(x => x.t === 'video').slice(0, 1);
  const on = socFor_(post);
  if (!on.length) return { text: '📤 TikTok 的圖卡還沒設定（打「TK圖卡」看怎麼設），目前只能送影片。', buttons: QUICK };
  post.at = Date.now();
  setProp_('IG_PENDING', JSON.stringify(post));
  const cap = String(post.cap || '').trim();
  const btns = on.length > 1 ? [['✅ 全部發（' + socNames_(on) + '）'], on.map(k => '只發 ' + SOC[k].name), [IG_NO]] : [['✅ 確定發 ' + SOC[on[0]].name, IG_NO]];
  return { text: '📤 準備發文\n發到：' + on.map(k => SOC[k].name + ' ' + SOC[k].who()).join('、') + '\n內容：' + igWhat_(post.items)
    + '\n\n文案：\n' + (cap ? (cap.length > 600 ? cap.slice(0, 600) + '…（共 ' + cap.length + ' 字）' : cap) : '（沒有文案）')
    + (on.indexOf('th') >= 0 && cap.length > TH_MAX ? '\n\n（Threads 一則最多 500 字，會自動截短）' : '')
    + (on.indexOf('tk') >= 0 ? '\n\n（TikTok 由小莫存成草稿，小莫回報後你再到 TikTok 發佈）'
      : socOn_().indexOf('tk') >= 0 ? '\n\n（TikTok 的圖卡還沒設定，這次不會送 TikTok；打「TK圖卡」看怎麼設）' : '')
    + '\n\n要發到哪裡？要換文案就打「發文文案 」加上新的文案。', buttons: btns };
}
// answer_ 用（LINE、Telegram、對話頁都會經過）
function igAsk_(t, raw) {
  const k = String(t || '').replace(/\s+/g, ''), r = String(raw || t);
  const tk = r.match(/^\s*設定\s*(IG|Instagram|Threads|脆|FB|Facebook|臉書|粉專)\s*(?:金鑰|權杖|token)\s*(\S+)\s*$/i);
  if (tk) return /^(IG|Instagram)$/i.test(tk[1]) ? igSetToken_(tk[2]) : /^(Threads|脆)$/i.test(tk[1]) ? thSetToken_(tk[2]) : fbSetToken_(tk[2]);
  const tkk = r.match(/^\s*設定\s*(?:TK|TikTok|抖音)\s*(?:金鑰|權杖|key)\s*(\S+)\s+(\S+)\s*$/i);
  if (tkk) return tkSetKey_(tkk[1], tkk[2]);
  if (/^(TK|TikTok)(設定|連結|登入|重新連結)$/i.test(k)) return tkLink_();
  const vr = r.match(/^\s*設定\s*語音中繼站\s*(\S+)\s*$/);   // 2026-12-23：LINE 語音經過 Cloudflare 中繼站
  if (vr) {
    const m = String(vr[1]).match(/^https:\/\/[\w.-]+\.[a-z]{2,}(?=\/|$)/i);
    if (!m) return '🔊 網址不對，要像 https://xxx.workers.dev 這樣。';
    setProp_('VOICE_RELAY', m[0]);
    return '🔊 LINE 語音中繼站設定好了（' + m[0] + '）。傳一則語音給小乖試試看。';
  }
  const ti = r.match(/^\s*設定\s*(?:TK|TikTok|抖音)\s*圖卡\s*(\S+)\s*$/i);
  if (ti) return tkImgSet_(ti[1]);
  if (/^(TK|TikTok)圖卡(設定)?$/i.test(k)) return tkImgHelp_();
  if (/^(TK|TikTok)影片$/i.test(k)) return tkSendLast_();
  const ik = r.match(/^\s*📸 IG：@(\S+)\s*$/);
  if (ik) { const x = igPickPage_(ik[1]); if (x) return x; }
  const pk = r.match(/^\s*📘 粉專：(.+?)\s*$/);
  if (pk) { const x = fbPickPage_(pk[1]); if (x) return x; }
  if (/^(IG|ig|社群|發文|Threads|FB)(設定|狀態)$/i.test(k)) {
    const on = socOn_();
    return on.length ? '📤 已設定：' + on.map(x => SOC[x].name + ' ' + SOC[x].who()).join('、') + (on.length < Object.keys(SOC).length ? '\n還沒設定：' + Object.keys(SOC).filter(x => on.indexOf(x) < 0).map(x => SOC[x].name).join('、') : '') : igNotReady_();
  }
  const pend = igState_('IG_PENDING'), live = pend && Date.now() - pend.at < 30 * 60 * 1000;
  const go = k.match(/^(?:確定發|全部發|只發)(.*)$/);
  if (go && (pend || /^(確定發|全部發)/.test(k))) {
    const sent = igState_('IG_JOB');   // 防呆：剛按過「全部發」，第二下不要說過期
    if (!live && sent && Date.now() - (sent.at || 0) < 30 * 60 * 1000) return '⏳ 這則已經在發了，好了會傳連結給你，不用再按喔。';
    if (!live) return { text: '📤 要發的內容已經過期了（超過 30 分鐘），再按一次「' + IG_BTN + '」。', buttons: [[IG_BTN]].concat(QUICK) };
    const on = socFor_(pend);
    if (!on.length) return igNotReady_();
    const want = /^只發/.test(k) ? on.filter(x => new RegExp('^' + SOC[x].name + '$', 'i').test(go[1])) : on;
    if (!want.length) return igPreview_(pend);
    // 防呆：連按兩次「全部發」時，第二次看到已經排好就不再發一次
    const dup = withLock_(() => {
      const busy = igState_('IG_JOB'), p2 = igState_('IG_PENDING');
      if (busy && Date.now() - (busy.at || 0) < 30 * 60 * 1000) return '⏳ 上一則還在發，等它好了再按一次。';
      if (!p2 || p2.at !== pend.at) return '⏳ 這則已經在發了，好了會傳連結給你，不用再按喔。';
      setProp_('IG_PENDING', '');
      pend.targets = want;
      igQueue_(pend);
      return '';
    });
    if (dup) return dup;
    return '⏳ 正在發到 ' + socNames_(want) + (pend.items.some(x => x.t === 'video') ? '，平台處理影片要一點時間（通常 1～3 分鐘）' : '') + '，好了傳連結給你。';
  }
  if (live && /^(不發|不要發|取消發文)$/.test(k)) { setProp_('IG_PENDING', ''); return { text: '好，不發了。', buttons: QUICK }; }
  const cm = r.match(/^\s*(?:發文|IG|ig|社群)\s*文案[\s：:]*([\s\S]+)$/);
  if (cm && live) { pend.cap = cm[1].trim().slice(0, 2200); return igPreview_(pend); }
  const m = String(t || '').match(IG_WORD);
  if (!m) return null;
  const last = igState_('IG_LAST');
  if (!last) return igPreview_(null);
  const extra = String(t).slice(m[0].length).replace(/^[\s：:]+/, '').trim();
  if (extra) last.cap = extra;
  return igPreview_(last);
}
// Telegram：自己傳的照片／影片說明寫「發社群」，或回覆小乖給的影片／照片／「📝 貼文文案參考」打「發社群」
function igTg_(msg, text) {
  const m = String(text || '').replace(/^[^\p{L}\p{N}]+/u, '').match(IG_WORD);
  if (!m) return null;
  const pick = x => {
    if (!x) return null;
    if (x.photo && x.photo.length) return { t: 'img', tg: x.photo[x.photo.length - 1].file_id };
    if (x.document && /^image\//.test(x.document.mime_type || '')) return { t: 'img', tg: x.document.file_id };
    const v = x.video || (x.document && /^video\//.test(x.document.mime_type || '') ? x.document : null);
    if (v) return { t: 'video', tg: v.file_id, size: v.file_size || 0 };
    // 剪 Reels 的「📝 貼文文案參考」：影片編號藏在「📤 要發到…」那行的連結裡
    const ents = (x.entities || []).concat(x.caption_entities || []);
    const link = ents.map(e => e.url || '').filter(u => /[?&]igv=/.test(u))[0];
    if (link) return { t: 'video', tg: decodeURIComponent(link.split(/[?&]igv=/)[1].split('&')[0]) };
    return null;
  };
  const rt = msg.reply_to_message;
  const own = pick(msg), item = own || pick(rt);
  if (!item) return null;   // 只打字：交給 answer_ 用剛做好的圖卡
  const extra = String(text).replace(/^[^\p{L}\p{N}]+/u, '').slice(m[0].length).replace(/^[\s：:]+/, '').trim();
  let cap = extra;
  if (!cap && !own && rt) {
    const body = String(rt.text || rt.caption || '');
    if (/^📝/.test(body)) cap = body.replace(/^📝[^\n]*\n+/, '').replace(/\n*📤 要發到[\s\S]*$/, '').trim();
  }
  if (item.t === 'video' && item.size > 20 * 1024 * 1024) return '🎬 這支影片超過 20MB，Telegram 不讓小乖下載，沒辦法幫你發。可以先存到手機，用 App 發。';
  return igPreview_({ items: [item], cap: cap });
}

/* ---- 真正發文：交給另一次執行（觸發條件），影片處理比較久，沒好就 1 分鐘後再看 ---- */
function igQueue_(post) {
  const to = LINE_MODE_ ? { p: 'line', to: prop_('OWNER_USER_ID') } : { p: 'tg', to: CURRENT_TG_CHAT_ || prop_('TG_OWNER_CHAT_ID') };
  if (!to.to) { to.p = prop_('TG_OWNER_CHAT_ID') ? 'tg' : 'line'; to.to = prop_('TG_OWNER_CHAT_ID') || prop_('OWNER_USER_ID'); }
  setProp_('IG_JOB', JSON.stringify(Object.assign({ tries: 0, res: {} }, post, to, { at: Date.now() })));
  igSchedule_(1000);
}
function igSchedule_(ms) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'igJob').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('igJob').timeBased().after(ms).create();
}
function igTell_(job, text) {
  text = noTok_(text);
  if (job.p === 'line') lineApi_('push', { to: job.to, messages: withQuick_([{ type: 'text', text: text }], QUICK) }, { allow: true });
  else tgSend_(job.to, text);
}
function igJob_body() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'igJob').forEach(t => ScriptApp.deleteTrigger(t));
  const job = igState_('IG_JOB');
  if (!job) return;
  const start = Date.now(), save = () => setProp_('IG_JOB', JSON.stringify(job));
  job.res = job.res || {};
  try {
    if (!job.media) { job.media = socMedia_(job); save(); }
    if (!job.caps) { job.caps = socCaps_(job); save(); }   // 2026-12-07：依平台改寫文案（只做一次，重試沿用）
  } catch (err) {
    console.error('發文準備失敗：' + err.message);
    if (!job.auto) {
      setProp_('IG_JOB', '');
      igCleanup_(job);
      return igTell_(job, '📤 這次沒發出去：' + String(err.message).slice(0, 300) + '\n\n可以再按一次「' + IG_BTN + '」試試。');
    }
    // 自動發文：記成這次失敗，跟發文失敗走同一條路（自動再排 2 次、寫進紀錄），不然這一集就漏發了
    job.targets.forEach(t => { job.res[t] = { err: '準備影片失敗：' + noTok_(String(err.message)).slice(0, 180) }; });
  }
  for (const t of job.targets) {
    const r = job.res[t] = job.res[t] || {};
    if (r.link !== undefined || r.err) continue;
    try {
      if (t === 'fb') { r.link = fbPost_(job); if (job.fbPending) r.pending = true; save(); continue; }
      if (t === 'tk') {   // 2026-12-19：TikTok 改交小莫存草稿
        const v = job.media.filter(x => x.t === 'video')[0];
        if (!v) { r.err = 'TikTok 需要影片，這次沒有影片'; save(); continue; }
        museTkTaskCard_({ fileId: v.id, name: '發社群影片', caption: String(socCap_(job, 'tk')).trim() });
        socLog_('tk', '發社群影片', 'wait', '待小莫處理');
        r.link = '已交給小莫存草稿'; save(); continue;
      }
      if (!r.c) { r.c = t === 'ig' ? igCreate_(job) : thCreate_(job); save(); }
      let st = '';
      while (Date.now() - start < 4 * 60 * 1000) {
        st = socStatus_(t, r.c);
        if (st !== 'IN_PROGRESS') break;
        Utilities.sleep(job.media[0].t === 'video' ? 10000 : 3000);
      }
      if (st === 'IN_PROGRESS') {
        job.tries = (job.tries || 0) + 1;
        if (job.tries > 3) {   // 把平台回報的處理狀態一起告訴你，方便查原因
          let raw = ''; try { raw = JSON.stringify(t === 'ig' ? igCall_('get', r.c, { fields: 'status_code,status' }) : thCall_('get', r.c, { fields: 'status,error_message' })); } catch (e2) { raw = String(e2.message || e2).slice(0, 120); }
          throw new Error(t.toUpperCase() + ' 平台一直在處理中（約 15 分鐘）：' + raw.slice(0, 200));
        }
        save();
        return igSchedule_(60 * 1000);
      }
      if (st !== 'FINISHED') throw new Error(st);
      r.link = t === 'ig' ? igPublish_(r.c, job.media[0].id) : thPublish_(r.c, job.media[0].t === 'video' ? '' : (job.caps && job.caps.thr));   // 2026-12-27 使用者選「不要留言（只發影片）」：影片同步到 Threads 不再接第二則
      save();
    } catch (err) {
      console.error(t + ' 發文失敗：' + err.message);
      r.err = String(err.message).slice(0, 200);
      save();
    }
  }
  setProp_('IG_JOB', '');
  igCleanup_(job);
  const ok = job.targets.filter(t => !job.res[t].err), bad = job.targets.filter(t => job.res[t].err);
  if (job.auto) ok.forEach(t => { try { ytIgMarkDone_(t, job.items[0].drive); } catch (e) { console.error(e); } });   // 記下已發，之後不重複
  const retry = job.auto && bad.length && (job.n || 0) < 2;
  if (retry) ytIgRequeueFailed_(job);   // 排程發文失敗：自動再排一次（最多 2 次，2 分鐘後）
  if (job.auto) { try { ytIgKickLocked_(); } catch (e) { console.error('IG 接續派送失敗：' + e); } }   // 2026-12-21：發完立刻派下一則
  if (job.auto) job.targets.forEach(t => { try { const rr = job.res[t] || {}; const lk = /^https?:/.test(String(rr.link || '')) ? ' ' + rr.link : ''; socSheetLog_(t, job.name, job.n, rr.err ? '失敗：' + rr.err + (retry ? '（會自動再試）' : '') : (t === 'fb' && rr.pending ? '已送出，粉專待確認' + lk : '成功' + lk) + (job.aiNote ? '（AI 標示參數被拒，改不帶）' : '')); } catch (e) { console.error(e); } });
  if (job.auto) {   // 2026-12-11：自動同步的結果改在 13:00／22:00 圖卡回報；只有重試完還失敗才馬上通知
    const info = { ig: 'Reels 已發佈', th: '影片已發佈', fb: '粉專已確認' };   // 2027-01-01：FB 查不到貼文時不寫成已發佈
    ok.forEach(t => { try { const pend = t === 'fb' && job.res[t] && job.res[t].pending; socLog_(t, job.name, pend ? 'wait' : 'ok', pend ? '粉專待確認，還沒確認公開' : (info[t] || '已發佈')); } catch (e) { console.error(e); } });
    if (!retry) bad.forEach(t => { try { socLog_(t, job.name, 'fail', String(job.res[t].err || '').slice(0, 24)); } catch (e) { console.error(e); } });
    if (!bad.length || retry) return;
    return igTell_(job, '⚠️ ' + (job.name || '') + ' 沒發出去（已自動重試 2 次）：\n' + bad.map(t => '・' + SOC[t].name + '：' + job.res[t].err).join('\n') + '\n請告訴我。');
  }
  igTell_(job, (job.name ? job.name + '\n' : '') + (ok.length ? '🎉 發好了！\n' + ok.map(t => '・' + SOC[t].name + (job.res[t].link ? '：' + job.res[t].link : '') ).join('\n') : '📤 這次都沒發出去。')
    + (bad.length ? '\n\n沒發出去：\n' + bad.map(t => '・' + SOC[t].name + '：' + job.res[t].err).join('\n')
      + (retry ? '\n系統會在下一次檢查（15 分鐘內）自動再試。' : job.auto ? '\n已自動重試 2 次，先停下，請告訴我。' : '\n要重發就再按一次「' + IG_BTN + '」選「只發 …」。') : ''));
}

// 先把要發的檔案準備好：圖片轉 JPG（IG 只收 JPG）、影片原檔，暫存到雲端硬碟（知道連結的人都能看，平台才抓得到），發完就刪
function socMedia_(job) {
  const it = DriveApp.getFoldersByName(IG_FOLDER);
  const dir = it.hasNext() ? it.next() : DriveApp.createFolder(IG_FOLDER);
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmmss');
  job.temp = [];
  return job.items.map((x, i) => {
    if (x.drive && x.t === 'video') {   // 影片：在雲端硬碟複製一份（伺服器端複製，不讀進記憶體），設成知道連結的人能看，給平台抓網址
      const c = DriveApp.getFileById(x.drive).makeCopy('發文_' + stamp + '.mp4', dir);
      c.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      job.temp.push(c.getId());
      return { t: 'video', id: c.getId() };
    }
    const src = x.drive ? DriveApp.getFileById(x.drive).getBlob() : igTgBlob_(x.tg, x.t === 'video' ? '影片' : '圖片');
    const blob = x.t === 'video' ? src.setName('發文_' + stamp + '.mp4') : src.getAs('image/jpeg').setName('發文_' + stamp + '_' + (i + 1) + '.jpg');
    const f = dir.createFile(blob);
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    job.temp.push(f.getId());
    return { t: x.t, id: f.getId() };
  });
}
function socUrl_(m, alt) {
  if (m.t === 'video') return 'https://drive.usercontent.google.com/download?id=' + m.id + '&export=download&confirm=t';
  return alt ? 'https://drive.google.com/uc?export=download&id=' + m.id : 'https://lh3.googleusercontent.com/d/' + m.id;
}
// 平台抓不到 lh3 的網址就改用雲端硬碟下載網址再試一次
function socTry_(fn) {
  try { return fn(false); } catch (e) { if (!/抓不到/.test(e.message)) throw e; return fn(true); }
}
function socStatus_(t, id) {
  if (t === 'ig') {
    const s = igCall_('get', id, { fields: 'status_code,status' });
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') return '處理失敗：' + igStatusErr_(s.status);
    return s.status_code === 'FINISHED' || s.status_code === 'PUBLISHED' ? 'FINISHED' : 'IN_PROGRESS';
  }
  const s = thCall_('get', id, { fields: 'status,error_message' });
  if (s.status === 'ERROR' || s.status === 'EXPIRED') return '處理失敗：' + (s.error_message || s.status);
  return s.status === 'FINISHED' || s.status === 'PUBLISHED' ? 'FINISHED' : 'IN_PROGRESS';
}
function igStatusErr_(s) {
  s = String(s || '');
  if (/2207026/.test(s)) return '影片格式不符合 Reels（要 MP4、3 秒到 15 分鐘）';
  if (/2207009/.test(s)) return '比例不符合';
  return s.slice(0, 160) || '原因不明';
}

// IG：影片走 Reels 直接上傳檔案；圖片給網址（單張或輪播）
function igCreate_(job) {
  const ig = prop_('IG_USER'), cap = socAiAdd_(job, socCap_(job, 'ig'), 2200), md = job.media;
  if (md[0].t === 'video') {
    // Reels 給網址，由 Meta 自己去抓影片（不經過 Apps Script，不會記憶體不足）
    const body = { media_type: 'REELS', video_url: socUrl_(md[0], false), caption: cap, share_to_feed: 'true' };
    return socAiTry_(job, body, 'is_ai_generated', b => igCall_('post', ig + '/media', b).id);
  }
  const one = (m, extra) => socTry_(alt => igCall_('post', ig + '/media', Object.assign({ image_url: socUrl_(m, alt) }, extra)).id);
  if (md.length === 1) return one(md[0], { caption: cap });
  const kids = md.map(m => one(m, { is_carousel_item: 'true' }));
  return igCall_('post', ig + '/media', { media_type: 'CAROUSEL', children: kids.join(','), caption: cap }).id;
}
// AI 標示（2026-12-11 彥彬指示「全平台都要添加 AI 標籤」）：YT 同步的影片（神對話、真誠同行都是 AI 生成）
// IG 用 is_ai_generated、Threads 用 is_made_with_ai；平台不認這個參數時，拿掉再試一次，不讓發文失敗
function socAiTry_(job, body, key, send) {
  if (!job.auto) return send(body);
  try { return send(Object.assign({}, body, { [key]: 'true' })); }
  catch (e) {
    // 2026-12-14：IG 一直失敗、原因可能是 AI 標示參數（錯誤訊息不一定寫參數名）→ 帶標示失敗就一律拿掉再試一次
    console.log('AI 標示參數被拒，改不帶標示：' + e.message);
    job.aiNote = (job.aiNote || []).concat(key);
    return send(body);
  }
}
// FB 粉專影片 API 沒有 AI 標示參數：在文案最後加一行註明
const SOC_AI_NOTE_ = '（本影片使用 AI 生成）';
// 2026-12-18 彥彬指示「每一個貼文都要加上這句」：自動同步、AI 影片的文案最後都補上（已有就不重複），超過字數上限就先截正文
function socAiAdd_(job, body, limit) {
  body = String(body || '').trim();
  if (!job || !(job.auto || job.ai) || body.indexOf(SOC_AI_NOTE_) >= 0) return body.length > limit ? body.slice(0, limit) : body;
  const room = limit - SOC_AI_NOTE_.length - 2;
  return (body.length > room ? body.slice(0, room) : body) + '\n\n' + SOC_AI_NOTE_;
}
function igPublish_(c, driveId) {
  const pub = igCall_('post', prop_('IG_USER') + '/media_publish', { creation_id: c });
  // 2027-01-01：記下 IG media id，FB 失敗時用同一支檔案補發（只保留最近 80 筆）
  try { if (driveId && pub && pub.id) { const m = JSON.parse(prop_('IG_MEDIA_BY_FILE') || '{}'); m[driveId] = String(pub.id); const ks = Object.keys(m); if (ks.length > 80) ks.slice(0, ks.length - 80).forEach(k => delete m[k]); setProp_('IG_MEDIA_BY_FILE', JSON.stringify(m)); } } catch (e) { console.error('IG media 紀錄失敗：' + e); }
  try { return igCall_('get', pub.id, { fields: 'permalink' }).permalink || ''; } catch (e) { console.error(e); return ''; }
}
// Threads：圖片、影片都給網址；最多 500 字
function thCreate_(job) {
  const th = prop_('TH_USER'), text = socAiAdd_(job, thText_(socCap_(job, 'th')), TH_MAX), md = job.media;
  const one = (m, extra) => socTry_(alt => thCall_('post', th + '/threads', Object.assign(m.t === 'video'
    ? { media_type: 'VIDEO', video_url: socUrl_(m, alt) } : { media_type: 'IMAGE', image_url: socUrl_(m, alt) }, extra)).id);
  if (md.length === 1 && job.auto) {   // 自動同步的影片：加 AI 標示（is_made_with_ai）
    const m = md[0];
    return socTry_(alt => socAiTry_(job, Object.assign(m.t === 'video' ? { media_type: 'VIDEO', video_url: socUrl_(m, alt) } : { media_type: 'IMAGE', image_url: socUrl_(m, alt) },
      text ? { text: text } : {}), 'is_made_with_ai', bd => thCall_('post', th + '/threads', bd).id));
  }
  if (md.length === 1) return one(md[0], text ? { text: text } : {});
  const kids = md.map(m => one(m, { is_carousel_item: 'true' }));
  return thCall_('post', th + '/threads', Object.assign({ media_type: 'CAROUSEL', children: kids.join(',') }, text ? { text: text } : {})).id;
}
// reply 有值：主串發好後，把網址和補充另外放在第一則的回覆（失敗只記錄，不影響主串）
function thPublish_(c, reply) {
  const th = prop_('TH_USER');
  const pub = thCall_('post', th + '/threads_publish', { creation_id: c });
  let link = '';
  try { link = thCall_('get', pub.id, { fields: 'permalink' }).permalink || ''; } catch (e) { console.error(e); }
  const rp = String(reply || '').trim();
  if (rp) {
    // 影片主串剛發出時，Threads 常回「media cannot be found」（還在處理），等一下再試
    const waits = [5000, 10000, 20000, 30000];
    for (let i = 0; i <= waits.length; i++) {
      try {
        const rc = thCall_('post', th + '/threads', { media_type: 'TEXT', text: thText_(rp), reply_to_id: pub.id });
        thCall_('post', th + '/threads_publish', { creation_id: rc.id });
        break;
      } catch (e) {
        console.error('Threads 回覆失敗（第 ' + (i + 1) + ' 次）：' + e.message);
        if (i < waits.length) { Utilities.sleep(waits[i]); continue; }
        thReplyQueue_(pub.id, rp, '');   // 2026-12-14：不馬上通知，排進佇列每 15 分鐘再補（最多 4 次）
      }
    }
  }
  return link;
}
// FB 粉專：檔案直接上傳（不用網址）；多張照片先上傳不發布，再合成一則貼文
/* ---- TikTok：影片送到草稿匣（Content Posting API，video.upload；不用審核，只能發自己的帳號） ---- */
const TK_API = 'https://open.tiktokapis.com/v2/';
function tkRedirect_() { return ScriptApp.getService().getUrl(); }
function tkSetKey_(key, secret) {
  setProp_('TK_KEY', key);
  setProp_('TK_SECRET', secret);
  return tkLink_();
}
// 登入連結：按了用 TikTok 帳號允許，TikTok 會帶著一次性的碼回到小乖（doGet → tkCallback_）
function tkLink_() {
  if (!prop_('TK_KEY')) return '🎵 TikTok 還沒設定：先在 TikTok for Developers 建應用程式，Login Kit 的 Redirect URI 填：\n' + tkRedirect_()
    + '\n\n建好後傳「設定 TK金鑰 Client key Client secret」（兩串中間空一格）。步驟在 README 的「TikTok」。';
  const state = Utilities.getUuid().replace(/-/g, '');
  setProp_('TK_STATE', state + '|' + Date.now());
  const url = 'https://www.tiktok.com/v2/auth/authorize/?client_key=' + encodeURIComponent(prop_('TK_KEY'))
    + '&scope=' + encodeURIComponent('user.info.basic,video.upload,video.publish') + '&response_type=code'
    + '&redirect_uri=' + encodeURIComponent(tkRedirect_()) + '&state=' + state;
  return '🎵 TikTok 金鑰收到了。\n\n① 先確認應用程式的 Redirect URI 填的是：\n' + tkRedirect_()
    + '\n\n② 再打開這個連結，用你的 TikTok 帳號按「允許」（10 分鐘內有效）：\n' + url;
}
function tkCallback_(p) {
  const st = String(prop_('TK_STATE') || '').split('|');
  const page = msg => HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="font:18px/1.7 sans-serif;padding:32px 20px">' + msg + '</div>').setTitle('小乖 TikTok');
  if (!st[0] || p.state !== st[0] || Date.now() - Number(st[1] || 0) > 10 * 60 * 1000) return page('🎵 這個連結過期了，請在小乖打「TK設定」拿新的連結。');
  setProp_('TK_STATE', '');
  if (p.error) return page('🎵 沒有連上 TikTok：' + String(p.error_description || p.error).replace(/[<>]/g, ''));
  try {
    tkSaveToken_(tkTokenCall_({ grant_type: 'authorization_code', code: String(p.code), redirect_uri: tkRedirect_() }));
  } catch (e) {
    return page('🎵 連接 TikTok 失敗：' + String(e.message).replace(/[<>]/g, '').slice(0, 200));
  }
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (tg) tgSend_(tg, '🎵 TikTok 連好了！之後剪好的 Reels 或自己的影片按「發社群」，可以一起送到 TikTok 草稿匣。');
  return page('✅ TikTok 連好了，可以關掉這頁回到小乖。');
}
function tkTokenCall_(params) {
  const res = UrlFetchApp.fetch(TK_API + 'oauth/token/', { method: 'post', muteHttpExceptions: true,
    contentType: 'application/x-www-form-urlencoded',
    payload: Object.assign({ client_key: prop_('TK_KEY'), client_secret: prop_('TK_SECRET') }, params) });
  let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) { j = {}; }
  if (!j.access_token) throw new Error(j.error_description || j.error || ('TikTok 回應 ' + res.getResponseCode()));
  return j;
}
function tkSaveToken_(j) {
  setProp_('TK_TOKEN', j.access_token);
  setProp_('TK_EXP', String(Date.now() + (Number(j.expires_in) || 86400) * 1000 - 5 * 60 * 1000));
  if (j.refresh_token) setProp_('TK_REFRESH', j.refresh_token);
}
// 權杖 24 小時到期，過期就用 refresh_token（一年有效）換新
function tkToken_() {
  if (prop_('TK_TOKEN') && Date.now() < Number(prop_('TK_EXP') || 0)) return prop_('TK_TOKEN');
  try { tkSaveToken_(tkTokenCall_({ grant_type: 'refresh_token', refresh_token: prop_('TK_REFRESH') })); }
  catch (e) { throw new Error('TikTok 登入過期了，請打「TK設定」重新連結（' + e.message + '）'); }
  return prop_('TK_TOKEN');
}
// TikTok 圖卡：中繼站網址（要先在 TikTok for Developers 驗證這個網址，TikTok 才肯抓圖）
function tkImgHelp_() {
  return '🎵 TikTok 圖卡設定（做一次就好）\n\n'
    + '① Cloudflare 的中繼站換成最新的 worker.js（GitHub：meta-relay/worker.js），按「部署」。\n'
    + '② TikTok for Developers → 你的應用程式 →「URL properties」→ 新增「URL prefix」，填中繼站網址（https://…workers.dev/），選「下載檔案」驗證。\n'
    + '③ 打開下載的檔案，把裡面那一行整串複製；到 Cloudflare 中繼站「設定 → 變數」新增 TK_VERIFY，貼上，部署，再回 TikTok 按「驗證」。\n'
    + '④ 傳「設定 TK圖卡 中繼站網址」給小乖。\n\n'
    + (prop_('TK_IMG') ? '目前：已設定（' + prop_('TK_IMG') + '）' : '目前：還沒設定');
}
function tkImgSet_(u) {
  if (/^(關|關閉|刪除|取消)$/.test(u)) { setProp_('TK_IMG', ''); return '🎵 TikTok 圖卡關掉了，之後只送影片。'; }
  const m = String(u).match(/^https:\/\/[\w.-]+\.[a-z]{2,}(?=\/|$)/i);
  if (!m) return '🎵 網址不對，要像 https://xxx.workers.dev 這樣。';
  setProp_('TK_IMG', m[0]);
  return '🎵 TikTok 圖卡設定好了（' + m[0] + '）。之後按「✅ 全部發」，圖卡也會一起送到 TikTok 草稿匣。';
}
// 圖卡：給 TikTok 中繼站的網址，TikTok 自己抓（只能抓驗證過的網址），送到草稿匣
function tkPhoto_(job) {
  const imgs = job.media.filter(x => x.t !== 'video').slice(0, 35);
  if (!imgs.length) throw new Error('沒有圖片');
  if (!prop_('TK_IMG')) throw new Error('TikTok 圖卡還沒設定（打「TK圖卡」）');
  const cap = String(socCap_(job, 'tk')).trim(), title = (cap.split('\n')[0] || '').slice(0, 90);
  const res = UrlFetchApp.fetch(TK_API + 'post/publish/content/init/', { method: 'post', muteHttpExceptions: true,
    contentType: 'application/json; charset=UTF-8', headers: { Authorization: 'Bearer ' + tkToken_() },
    payload: JSON.stringify({ post_info: { title: title, description: cap.slice(0, 4000) }, post_mode: 'MEDIA_UPLOAD', media_type: 'PHOTO',
      source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: imgs.map(m => prop_('TK_IMG') + '/img/' + m.id) } }) });
  let j = {}; try { j = JSON.parse(res.getContentText()); } catch (e) { j = {}; }
  const id = j.data && j.data.publish_id;
  if (!id) throw new Error(/url_ownership|domain|unaudited/i.test(JSON.stringify(j.error || '')) ? '中繼站網址還沒在 TikTok 驗證好（打「TK圖卡」看步驟）'
    : (j.error && (j.error.message || j.error.code)) || ('TikTok 回應 ' + res.getResponseCode()));
  // 等 TikTok 抓完圖（發完暫存檔會刪掉）
  for (let i = 0; i < 20; i++) {
    Utilities.sleep(3000);
    const st = UrlFetchApp.fetch(TK_API + 'post/publish/status/fetch/', { method: 'post', muteHttpExceptions: true,
      contentType: 'application/json; charset=UTF-8', headers: { Authorization: 'Bearer ' + tkToken_() }, payload: JSON.stringify({ publish_id: id }) });
    let s = {}; try { s = JSON.parse(st.getContentText()); } catch (e) { s = {}; }
    const v = s.data && s.data.status;
    if (v === 'FAILED') throw new Error('TikTok 抓圖失敗：' + (s.data.fail_reason || '原因不明'));
    if (v && v !== 'PROCESSING_DOWNLOAD' && v !== 'PROCESSING_UPLOAD') return id;
  }
  return id;
}
// 「TK影片」（2026-12-09 使用者同意）：把最近傳給小乖的那支影片，只送到 TikTok 草稿匣（不發 IG、Threads、FB）
function tkSendLast_() {
  const last = igState_('TK_LAST_VIDEO');
  if (!last || Date.now() - (last.at || 0) > 6 * 3600 * 1000) return '🎵 最近 6 小時內沒有影片。請先傳一支影片給小乖，再打「TK影片」。';
  if (!prop_('TK_REFRESH')) return '🎵 TikTok 還沒連好，請打「TK設定」看狀態。';
  let id = '', tmp = null;
  try {
    const raw = String(last.fid || '');
    if (/^drive:/.test(raw) || raw.indexOf('|') >= 0) id = raw.replace(/^drive:/, '').split('|')[0].trim();   // LINE 存的是雲端硬碟編號（可能帶「|」後面的附加資料，只取前半）
    else { tmp = DriveApp.createFile(igTgBlob_(raw, '影片').setName('TK_' + Date.now() + '.mp4')); id = tmp.getId(); }
    museTkTaskCard_({ fileId: id, name: '手動傳來的影片', caption: '' });   // 2026-12-19：改交小莫存草稿，不直接送 TikTok
    socLog_('tk', '手動傳來的影片', 'wait', '待小莫處理');
    return '🎵 已開小莫任務單，小莫會到 TikTok 存成草稿，完成後回報。';
  } catch (e) {
    return '⚠️ 沒送到 TikTok：' + String(e && e.message || e).slice(0, 200);
  } finally {
    // 2026-12-19：不再刪暫存影片，小莫任務單要用它的連結
  }
}
// 影片直接發佈（2026-12-09 使用者選「直接發佈（先私人）」）：權限 video.publish，未審核的應用程式只能發成僅自己可見（SELF_ONLY）
let TK_LAST_MODE_ = '';   // 'publish'＝直接發佈（僅自己可見）、'draft'＝退回草稿匣
function tkPost_(job) {
  const m = job.media.filter(x => x.t === 'video')[0];
  if (!m) return tkPhoto_(job);
  const n = DriveApp.getFileById(m.id).getSize(), CH = 8 * 1024 * 1024;   // 分段上傳，避免整支影片讀進記憶體
  // TikTok 規定：total_chunk_count = 檔案大小 ÷ chunk_size（無條件捨去），最後一段把剩下的位元組都包進來
  const chunks = Math.max(1, Math.floor(n / CH)), chunkSize = chunks === 1 ? n : CH;
  const title = socAiAdd_(job, String(job.cap || '').trim() || '小乖影片', 2200);   // TikTok 的 title 就是貼文文案（含標籤，最多 2200 字），用劇本的 TikTok 文案
  const src = { source: 'FILE_UPLOAD', video_size: n, chunk_size: chunkSize, total_chunk_count: chunks };
  const call = (path, body) => {
    const r = UrlFetchApp.fetch(TK_API + path, { method: 'post', muteHttpExceptions: true,
      contentType: 'application/json; charset=UTF-8', headers: { Authorization: 'Bearer ' + tkToken_() }, payload: JSON.stringify(body) });
    let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
    return { j: j, code: r.getResponseCode() };
  };
  // 先試直接發佈；TikTok 應用程式未審核時，公開帳號會被擋（unaudited_client_can_only_post_to_private_accounts 等），就自動退回草稿匣
  let r = call('post/publish/video/init/', { post_info: Object.assign({ title: title, privacy_level: 'SELF_ONLY', disable_comment: false, disable_duet: true, disable_stitch: true }, job.ai ? { is_aigc: true } : {}), source_info: src });
  TK_LAST_MODE_ = 'publish';
  if (!(r.j.data && r.j.data.upload_url)) {
    console.log('TikTok 直接發佈不行，改送草稿匣：' + JSON.stringify(r.j.error || r.code));
    r = call('post/publish/inbox/video/init/', { source_info: src });
    TK_LAST_MODE_ = 'draft';
  }
  const j = r.j, up = j.data && j.data.upload_url;
  if (!up) throw new Error((j.error && [j.error.code, j.error.message].filter(Boolean).join('：')) || ('TikTok 回應 ' + r.code));
  for (let i = 0; i < chunks; i++) {
    const start = i * CH, end = (i === chunks - 1 ? n : start + chunkSize) - 1;
    const bytes = ytDownloadRange_(m.id, start, end);
    const put = UrlFetchApp.fetch(up, { method: 'put', muteHttpExceptions: true, contentType: 'video/mp4',
      headers: { 'Content-Range': 'bytes ' + start + '-' + end + '/' + n }, payload: bytes });
    if (put.getResponseCode() >= 300 && put.getResponseCode() !== 206) throw new Error('影片上傳失敗（第 ' + (i + 1) + ' 段，' + put.getResponseCode() + '）');
  }
  return j.data.publish_id;
}
const tkModeText_ = () => TK_LAST_MODE_ === 'draft' ? '已送到 TikTok 草稿匣（應用程式還沒通過審核，先不能直接發佈；打開 TikTok 通知貼文案再發）' : '已發佈到 TikTok（目前僅自己可見）';
// FB 影片分段上傳（start → transfer 逐段 → finish），每段 8MB，避免整支影片讀進記憶體
// 2026-12-14 外星人 EP02：分段上傳連 3 次被 Meta 回「未知錯誤／上傳影片時發生問題」，同一支影片 IG、Threads 用網址讓 Meta 自己抓就成功。
// 改成：先給 file_url（雲端公開暫存複本，Meta 自己抓，和 IG 一樣），失敗才退回分段上傳；分段每段失敗再試 2 次。
// 2026-12-18 彥彬要求 FB 開啟 AI 標籤：Meta 文件（第三方整理）說 Reels 端點 /{page}/video_reels 的 finish 可帶 is_ai_generated=true。
// 先走 Reels（start → rupload 用 file_url 讓 Meta 自己抓 → finish 帶 is_ai_generated），失敗就退回原本的 /videos 流程（沒有 AI 標示，但文案仍有註明）。
function fbPostReel_(pg, cap, fileId) {
  const tok = prop_('FB_TOKEN'), host = 'https://graph.facebook.com/' + IG_VER + '/';
  const st = metaCall_(host, 'post', pg + '/video_reels', { upload_phase: 'start' }, tok);
  const vid = st.video_id;
  if (!vid) throw new Error('Reels 沒有回傳 video_id');
  const up = st.upload_url || ('https://rupload.facebook.com/video-upload/' + IG_VER + '/' + vid);
  const res = UrlFetchApp.fetch(up, { method: 'post', headers: { Authorization: 'OAuth ' + tok, file_url: socUrl_({ t: 'video', id: fileId }, false) }, muteHttpExceptions: true });
  let uj = {}; try { uj = JSON.parse(res.getContentText()); } catch (e) { uj = {}; }
  if (res.getResponseCode() !== 200 || !uj.success) throw new Error('Reels 上傳失敗：' + (uj.message || res.getContentText().slice(0, 200)));
  metaCall_(host, 'post', pg + '/video_reels', { upload_phase: 'finish', video_id: vid, video_state: 'PUBLISHED', description: cap, is_ai_generated: 'true' }, tok);
  return vid;
}
function fbPostVideo_(pg, cap, fileId, ai) {
  const tok = prop_('FB_TOKEN');
  if (ai) {
    try { return { id: fbPostReel_(pg, cap, fileId), reel: true }; }
    catch (e) { console.log('FB Reels（AI 標示）失敗，改用一般影片：' + e.message); }
  }
  try {
    const r = metaCall_('https://graph-video.facebook.com/' + IG_VER + '/', 'post', pg + '/videos', { file_url: socUrl_({ t: 'video', id: fileId }, false), description: cap }, tok);
    if (r.id) return r.id;
  } catch (e) { console.log('FB 網址上傳失敗，改分段：' + e.message); }
  return fbPostVideoChunked_(pg, cap, fileId);
}
function fbPostVideoChunked_(pg, cap, fileId) {
  const size = DriveApp.getFileById(fileId).getSize(), tok = prop_('FB_TOKEN');
  const host = 'https://graph-video.facebook.com/' + IG_VER + '/';
  const st = metaCall_(host, 'post', pg + '/videos', { upload_phase: 'start', file_size: String(size) }, tok);
  const sid = st.upload_session_id;
  let so = Number(st.start_offset), eo = Number(st.end_offset);
  let guard = 0;
  while (so < size) {
    if (++guard > 500) throw new Error('FB 影片上傳段數太多，停止');
    const bytes = ytDownloadRange_(fileId, so, Math.min(eo, size) - 1);
    let r = null;
    for (let t = 0; ; t++) {
      try { r = metaCall_(host, 'post', pg + '/videos', { upload_phase: 'transfer', upload_session_id: sid, start_offset: String(so),
        video_file_chunk: Utilities.newBlob(bytes, 'application/octet-stream', 'chunk.mp4') }, tok); break; }
      catch (e) { if (t >= 2) throw e; Utilities.sleep(3000 * (t + 1)); }
    }
    if (Number(r.start_offset) === so && Number(r.end_offset) === eo) throw new Error('FB 影片上傳沒有前進（' + so + '）');
    so = Number(r.start_offset); eo = Number(r.end_offset);
  }
  metaCall_(host, 'post', pg + '/videos', { upload_phase: 'finish', upload_session_id: sid, description: cap }, tok);
  return st.video_id || sid;
}
// 2026-12-19：發完貼文後在第一則留言放播放清單網址（失敗只記錄，不影響貼文）
function fbFirstComment_(pid, text) {
  if (!pid || !text) return;
  try { fbCall_('post', pid + '/comments', { message: text }); }
  catch (e) { console.error('FB 第一則留言失敗：' + e.message); }
}
function fbPost_(job) {
  const pg = prop_('FB_PAGE'), cap = socAiAdd_(job, socCap_(job, 'fb'), 63206), md = job.media;
  const blob = m => DriveApp.getFileById(m.id).getBlob();
  if (md[0].t === 'video') {
    // 2027-01-01 解心結第1集：送出前先查粉專，已出現就不重發；送出後記 video_id 與 status 各階段
    const jx = String(cap).indexOf('她把便當準備好，等他打開看看') === 0;
    if (jx) {
      let seenNow = false; try { seenNow = fbSeePageVideo_(pg, cap, 1); } catch (e) { console.error('預查失敗：' + e); }
      if (seenNow) { socSheetLog_('fb', job.name || '', 0, '粉專已有這支（重發前查到），跳過不重發'); return 'https://www.facebook.com/'; }
    }
    const r = fbPostVideo_(pg, cap, md[0].id, !!job.auto);
    if (jx) {
      const vid = r && r.reel ? r.id : r;
      let info = ''; try { info = JSON.stringify(metaCall_('https://graph.facebook.com/' + IG_VER + '/', 'get', String(vid), { fields: 'id,status,published,permalink_url' }, prop_('FB_TOKEN'))).slice(0, 400); } catch (e) { info = '查狀態失敗：' + String(e.message || e).slice(0, 120); }
      socSheetLog_('fb', job.name || '', 0, 'Ep01 影片 id=' + vid + ' 狀態=' + info);
    }
    // 2026-12-21 彥彬指示：以粉專實際看到的貼文為準，不只看 Meta 的接受紀錄。送出後到粉專列表查得到才算成功。
    // Meta 已接受（送出成功）但列表還查不到：記成「待確認」，之後只重查（fbRecheckPending_），不重發，避免重複發文。
    let seen = false; try { seen = fbSeePageVideo_(pg, cap, 3); } catch (e) { console.error('粉專列表查詢失敗：' + e); }
    if (!seen) {
      let pend = []; try { pend = JSON.parse(prop_('FB_PENDING') || '[]'); } catch (e) { pend = []; }
      pend.push({ cap: String(cap).slice(0, 300), name: job.name || '', at: Date.now(), vid: String(r && r.reel ? r.id : r || ''), drive: md[0].id });   // 2027-01-01：記下影片 id，之後看 status 判斷
      setProp_('FB_PENDING', JSON.stringify(pend.slice(-20)));
      job.fbPending = true;   // 2027-01-01：記下待確認，結果紀錄不可寫成「成功」
      socSheetLog_('fb', job.name || '', 0, '已送出，粉專待確認（不重發，稍後重查）');
    }
    fbFirstComment_(r && r.reel ? r.id : r, job.fbc);
    return r && r.reel ? 'https://www.facebook.com/reel/' + r.id : 'https://www.facebook.com/' + r;
  }
  if (md.length === 1) {
    const p = fbCall_('post', pg + '/photos', { source: blob(md[0]), message: cap });
    fbFirstComment_(p.post_id || p.id, job.fbc);
    return 'https://www.facebook.com/' + (p.post_id || p.id);
  }
  // FB 的相片會照上傳時間「新的在上」排：從最後一張先傳，第 1 張最後傳，看起來才是 1 在最上面；貼文本身仍照 attached_media 的順序
  const ids = md.slice().reverse().map(m => fbCall_('post', pg + '/photos', { source: blob(m), published: 'false' }).id).reverse();
  const params = { message: cap };
  ids.forEach((id, i) => { params['attached_media[' + i + ']'] = JSON.stringify({ media_fbid: id }); });
  const fid = fbCall_('post', pg + '/feed', params).id;
  fbFirstComment_(fid, job.fbc);
  return 'https://www.facebook.com/' + fid;
}
// 2026-12-21：到粉專的影片與 Reels 列表找標題（說明開頭）相符的貼文；找到且已發布才回傳 true。
// 每次間隔 20 秒，最多查 tries 次（Meta 處理影片需要一點時間）。
function fbSeePageVideo_(pg, cap, tries) {
  const tok = prop_('FB_TOKEN'), host = 'https://graph.facebook.com/' + IG_VER + '/';
  const marker = String(cap || '').split('\n')[0].trim().slice(0, 12);
  if (!marker) return false;
  for (let i = 0; i < (tries || 1); i++) {
    if (i) Utilities.sleep(20000);
    const found = fbFindPageVideo_(pg, marker, host, tok);
    if (found) return true;
  }
  return false;
}
// 2026-12-22 補上：YtUpload 每次上傳前呼叫，重查 FB_PENDING 裡「已送出但粉專列表還查不到」的影片。只查不重發；超過三天放棄並記錄。
// 2027-01-01：成功只看 video_status=ready 且 publish_status=published（published 欄位不可靠）；error 就記錄並通知，不重發。
function fbVideoVerdict_(vid) {
  const st = metaCall_('https://graph.facebook.com/' + IG_VER + '/', 'get', String(vid), { fields: 'status,permalink_url' }, prop_('FB_TOKEN'));
  const s0 = (st && st.status) || {};
  const vs = String(s0.video_status || ''), ps = String((s0.publishing_phase && s0.publishing_phase.publish_status) || '');
  if (vs === 'ready' && ps === 'published') return 'ok';
  if (vs === 'error') return 'error';
  return 'wait';
}
// 2027-01-01：FB error 且粉專沒有時，用同一支檔案的 IG 轉檔版補發一次（先查粉專，避免重複）。回傳 true 表示已處理（成功送出或粉專已有）。
function fbResendIgCopy_(p, keep) {
  const pg = prop_('FB_PAGE');
  if (fbSeePageVideo_(pg, p.cap, 1)) { socSheetLog_('fb', p.name || '', 0, '粉專已有這支，未補發'); return true; }
  let map = {}; try { map = JSON.parse(prop_('IG_MEDIA_BY_FILE') || '{}'); } catch (e) { map = {}; }
  const igId = map[p.drive];
  if (!igId) { socSheetLog_('fb', p.name || '', 0, '找不到同一集的 IG 媒體 id，未補發'); return false; }
  const media = igCall_('get', igId, { fields: 'media_url' });
  if (!media || !media.media_url) { socSheetLog_('fb', p.name || '', 0, 'IG 沒有 media_url，未補發'); return false; }
  const res = netFetch_(media.media_url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) { socSheetLog_('fb', p.name || '', 0, '下載 IG 轉檔版 HTTP ' + res.getResponseCode() + '，未補發'); return false; }
  const file = DriveApp.createFile(res.getBlob().setName('fbresend_' + p.drive + '.mp4'));
  const vid = fbPostVideoChunked_(pg, p.cap, file.getId());
  socSheetLog_('fb', p.name || '', 0, '已用 IG 轉檔版補發一次，等待確認 id=' + vid);
  keep.push({ cap: p.cap, name: p.name, at: Date.now(), vid: String(vid), drive: p.drive, retried: true });
  return true;
}
function fbRecheckPending_() {
  let pend = []; try { pend = JSON.parse(prop_('FB_PENDING') || '[]'); } catch (e) { pend = []; }
  if (!pend.length) return;
  const pg = prop_('FB_PAGE'), keep = [];
  pend.forEach(p => {
    if (Date.now() - (p.at || 0) > 3 * 86400000) { console.error('FB 待確認放棄（超過三天仍查不到）：' + (p.name || p.cap || '')); return; }
    if (p.vid) {
      let v = 'wait';
      try { v = fbVideoVerdict_(p.vid); } catch (e) { console.error('FB 狀態查詢失敗：' + e); v = 'wait'; }
      if (v === 'ok') { socSheetLog_('fb', p.name || '', 0, '已確認公開（ready，發布完成）https://www.facebook.com/reel/' + p.vid); return; }
      if (v === 'error') {
        socSheetLog_('fb', p.name || '', 0, '失敗：Meta 處理錯誤（video_status=error）');
        let done = false;
        if (!p.retried && p.drive) { try { done = fbResendIgCopy_(p, keep); } catch (e) { console.error('FB 補發失敗：' + e); socSheetLog_('fb', p.name || '', 0, '補發失敗：' + String(e.message || e).slice(0, 200)); } }
        if (!done) { try { ytNotify_('⚠️ FB 發布失敗（Meta 狀態 error）：' + (p.name || '') + '，自動補發沒有成功，請告訴我怎麼處理'); } catch (e) { console.error(e); } }
        return;
      }
      keep.push(p); return;
    }
    let seen = false; try { seen = fbSeePageVideo_(pg, p.cap, 1); } catch (e) { seen = false; }
    if (!seen) keep.push(p);
    try { socSheetLog_('fb', p.name || '', 0, seen ? '待確認重查：粉專找到（已確認發布）' : '待確認重查：粉專仍查不到，未重發'); } catch (e) { console.error(e); }
  });
  setProp_('FB_PENDING', JSON.stringify(keep));
}
// 2027-01-01 唯讀診斷：列出今天粉專的影片與貼文（狀態、是否發布、網址），只讀不發，結果寫進社群發佈紀錄。
function fbDiagOnce_() {
  if (prop_('FB_DIAG_JX01') === 'fbdiag-2027-01-01-v1') return;
  setProp_('FB_DIAG_JX01', 'fbdiag-2027-01-01-v1');
  const pg = prop_('FB_PAGE'), tok = prop_('FB_TOKEN'), host = 'https://graph.facebook.com/' + IG_VER + '/';
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const out = [];
  ['videos', 'video_reels'].forEach(edge => {
    try {
      const j = metaCall_(host, 'get', pg + '/' + edge, { fields: 'id,description,published,created_time,permalink_url,status', limit: '10' }, tok);
      if (j.error) { out.push(edge + ' 錯誤：' + String(j.error.message).slice(0, 80)); return; }
      (j.data || []).filter(v => String(v.created_time || '').indexOf('2027-01') === 0 || String(v.description || '').indexOf('解心結') >= 0 || String(v.description || '').indexOf('她把便當') >= 0).forEach(v => {
        const st = v.status ? JSON.stringify(v.status).slice(0, 160) : '';
        out.push(edge + ' ' + v.id + ' 發布=' + v.published + ' 時間=' + v.created_time + ' 網址=' + (v.permalink_url || '') + ' 狀態=' + st + ' 說明=' + String(v.description || '').slice(0, 14));
      });
      if (!(j.data || []).length) out.push(edge + ' 列表為空');
    } catch (e) { out.push(edge + ' 例外：' + String(e.message || e).slice(0, 120)); }
  });
  try {
    const f = metaCall_(host, 'get', pg + '/feed', { fields: 'id,message,created_time,permalink_url', limit: '8' }, tok);
    if (f.error) out.push('feed 錯誤：' + String(f.error.message).slice(0, 80));
    (f.data || []).forEach(x => out.push('feed ' + x.id + ' 時間=' + x.created_time + ' 網址=' + (x.permalink_url || '') + ' 內容=' + String(x.message || '').slice(0, 14)));
  } catch (e) { out.push('feed 例外：' + String(e.message || e).slice(0, 120)); }
  socSheetLog_('fb', '解心結 Ep01 唯讀診斷（' + today + '）', 0, out.length ? out.join(' ｜ ').slice(0, 1500) : '粉專沒有任何影片或貼文');
}
function fbFindPageVideo_(pg, marker, host, tok) {
  for (const edge of ['videos', 'video_reels']) {
    const j = metaCall_(host, 'get', pg + '/' + edge, { fields: 'id,description,published', limit: '25' }, tok);
    if (j.error) throw new Error('粉專列表讀取失敗：' + j.error.message);
    if ((j.data || []).some(v => v.published !== false && String(v.description || '').indexOf(marker) >= 0)) return true;
  }
  return false;
}
function igTgBlob_(fileId, what) {
  const info = JSON.parse(tgApi_('getFile', { file_id: fileId }));
  if (!info.ok) throw new Error(what + '超過 20MB 或已失效，Telegram 不讓小乖下載');
  const res = netFetch_('https://api.telegram.org/file/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/' + info.result.file_path, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error(what + '下載失敗');
  return res.getBlob();
}
function igCleanup_(job) {
  (job && job.temp || []).forEach(id => { try { const f = DriveApp.getFileById(id); f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); f.setTrashed(true); } catch (e) { console.error(e); } });
}

/* ============ 💬 留言回覆：IG／FB 留言關鍵字 → 公開回一句＋私訊官方 LINE 連結 ============
   Meta 的 Webhook 要「原樣回 hub.challenge」而且不接受轉址，Apps Script 做不到，所以先經過 Cloudflare 中繼站（meta-relay/worker.js）。
   設定值：LEAD_ON（1＝開）、LEAD_KW（關鍵字，逗號分開；沒設就用最近 10 組 7 張名單包的關鍵字）、LEAD_LINE（官方 LINE 加好友連結）、
   LEAD_RELAY／LEAD_VERIFY（中繼站用的通關密碼，「留言設定」自動產生）。 */
const LEAD_LINE_DEFAULT = 'https://lin.ee/xm8z13A';   // 官方 LINE「彥彬｜生活筆記」
const LEAD_PUBLIC = '已私訊你囉，記得看訊息 📩';
function leadKws_() {
  let kws = String(prop_('LEAD_KW') || '').split(/[,，、\s]+/).filter(Boolean);
  if (!kws.length) { try { kws = JSON.parse(prop_('KIT_KW_HIST') || '[]').slice(0, 10); } catch (e) { kws = []; } }
  return kws;
}
const leadNorm_ = s => String(s || '').replace(/[\s「」『』"'“”]/g, '').toLowerCase();
function leadMatch_(text) {
  const t = leadNorm_(text);
  return leadKws_().filter(k => t.indexOf(leadNorm_(k)) >= 0)[0] || '';
}
// 使用者 2026-12-18 選「只有關鍵字才私訊」→ 預設只有關鍵字的留言才私訊；LEAD_ALL=1 才每則都私訊（「留言回覆全部」）
const leadAll_ = () => prop_('LEAD_ALL') === '1';
// 一般留言（沒有關鍵字）：不私訊，只在留言底下公開回一句溫暖的話
const LEAD_WARM = '謝謝你停下來留言 🤍 今天也辛苦了，願你好好照顧自己。';
function leadWarm_(c) {
  const call = c.p === 'ig' ? igCall_ : fbCall_;
  call('post', c.id + (c.p === 'ig' ? '/replies' : '/comments'), { message: LEAD_WARM });
}
function leadDm_(kw) {
  if (!kw) return '謝謝你的留言 🙌\n想拿免費資料、問問題，加我的官方 LINE：' + (prop_('LEAD_LINE') || LEAD_LINE_DEFAULT) + '\n加好友後傳訊息給我，我會回你 😊';
  return '謝謝你的留言 🙌\nPDF 放在官方 LINE，兩步就拿到：\n1️⃣ 點這裡加好友：' + (prop_('LEAD_LINE') || LEAD_LINE_DEFAULT)
    + '\n2️⃣ 在 LINE 傳「' + kw + '」給我，馬上給你';
}
function leadTell_(text) {
  if (nightHold_(text)) return;   // 深夜先留著，早上合併成一則
  const tg = prop_('TG_OWNER_CHAT_ID'), owner = prop_('OWNER_USER_ID');
  if (tg && prop_('TELEGRAM_BOT_TOKEN')) tgSend_(tg, text);
  else if (owner) push_(owner, text);
}
// Meta 送來的一包通知：IG（object=instagram，field=comments）、粉專（object=page，field=feed，item=comment）
// 「留言狀態」看得到最近一次收到通知的結果，方便查為什麼沒回
function leadLog_(what) { setProp_('LEAD_LAST', Utilities.formatDate(new Date(), TZ, 'MM/dd HH:mm') + ' ' + what); }
function leadHandle_(body) {
  if (prop_('LEAD_ON') !== '1') { leadLog_('收到留言通知，但留言回覆是關著的（傳「留言回覆開」）'); return; }
  const cache = CacheService.getScriptCache();
  (body.entry || []).forEach(en => (en.changes || []).forEach(ch => {
    const v = ch.value || {};
    let c = null;
    // 只處理本粉專的留言；別人粉專的留言沒有權限回，直接略過不報錯
    if (body.object === 'page' && String(en.id) !== String(prop_('FB_PAGE'))) { leadLog_('收到別的粉專的通知，略過（只處理本粉專）'); return; }
    if (body.object === 'instagram' && ch.field === 'comments')
      c = { p: 'ig', id: v.id, text: v.text, from: v.from && v.from.id, who: v.from && ('@' + v.from.username), self: prop_('IG_USER') };
    else if (body.object === 'page' && ch.field === 'feed' && v.item === 'comment' && v.verb === 'add')
      c = { p: 'fb', id: v.comment_id, text: v.message, from: v.from && v.from.id, who: v.from && v.from.name, self: prop_('FB_PAGE'), post: v.post_id };
    if (!c || !c.id) { leadLog_('收到通知，但不是新留言（' + body.object + '／' + ch.field + (v.item ? '／' + v.item : '') + '）'); return; }
    // 只回自己粉專貼文底下的留言；別人的貼文、社團的貼文一律略過（貼文編號是「粉專編號_貼文編號」）
    if (c.p === 'fb' && String(c.post || '').split('_')[0] !== String(prop_('FB_PAGE'))) { leadLog_('FB 留言「' + String(c.text || '').slice(0, 20) + '」不是自己粉專的貼文（別人的貼文或社團），略過'); return; }
    const src = (c.p === 'ig' ? 'IG' : 'FB') + ' 留言「' + String(c.text || '').slice(0, 20) + '」';
    if (c.from && String(c.from) === String(c.self)) { leadLog_(src + '：是你自己帳號的留言，不回'); return; }   // 自己的留言（含小乖的公開回覆）不理；FB 有時不給留言者，照樣回
    const kw = leadMatch_(c.text);
    if (cache.get('lead_' + c.id)) return;
    cache.put('lead_' + c.id, '1', 21600);   // Meta 會重送，同一則留言只處理一次
    if (!kw && !leadAll_()) {   // 一般留言：不私訊，只公開回一句溫暖的話
      try { leadWarm_(c); leadLog_(src + '：一般留言，已公開回一句溫暖的話（不私訊）'); } catch (err) { console.error(err); leadLog_(src + '：公開回覆失敗 ❌ ' + err.message); }
      return;
    }
    leadLog_(src + '：' + (kw ? '有關鍵字「' + kw + '」' : '一般留言') + '，正在私訊');
    try { leadLog_(src + '：' + leadReply_(c, kw)); } catch (err) { console.error(err); leadLog_(src + '：私訊失敗 ❌ ' + err.message); if (c.p === 'ig') leadTell_('💬 IG 有人留言「' + (kw || String(c.text || '').slice(0, 20)) + '」（' + (c.who || '') + '），但小乖私訊和公開回覆都失敗：' + err.message + '\n請你手動回他 LINE 連結。'); }   // FB 的失敗只記在「留言狀態」，不發通知
  }));
}
function leadReply_(c, kw) {
  const call = c.p === 'ig' ? igCall_ : fbCall_, tag = c.p === 'ig' ? 'IG' : 'FB', what = kw || String(c.text || '').slice(0, 20);
  const dm = { recipient: JSON.stringify({ comment_id: c.id }), message: JSON.stringify({ text: leadDm_(kw) }) };
  // 留言私訊（官方叫 private reply，一則留言只能一次）；FB 先用粉專編號送，不行再用 me
  let dmErr = '';
  const paths = c.p === 'fb' && prop_('FB_PAGE') ? [prop_('FB_PAGE') + '/messages', 'me/messages'] : ['me/messages'];
  for (let i = 0; i < paths.length; i++) {
    try { call('post', paths[i], dm); dmErr = ''; break; } catch (e) { dmErr = e.message; console.error(e); }
  }
  // 私訊失敗就把 LINE 連結直接公開回在留言底下，對方一樣拿得到
  const pub = dmErr ? '謝謝你的留言 🙌 加我的官方 LINE 拿資料：' + (prop_('LEAD_LINE') || LEAD_LINE_DEFAULT) : LEAD_PUBLIC;
  let pubErr = '';
  try { call('post', c.id + (c.p === 'ig' ? '/replies' : '/comments'), { message: pub }); } catch (e) { pubErr = e.message; console.error(e); }
  if (dmErr && pubErr) throw new Error('私訊：' + dmErr + '／公開回覆：' + pubErr);
  const n = Number(prop_('LEAD_N') || 0) + 1;
  setProp_('LEAD_N', String(n));
  // FB 只有成功時才通知；有失敗的只記在「留言狀態」，不再發到 Telegram／LINE
  if (c.p === 'ig' || (!dmErr && !pubErr))
    leadTell_('💬 ' + tag + ' 有人留言「' + what + '」：' + (c.who || '') + '\n'
      + (dmErr ? '私訊沒成功（' + dmErr + '），已改成在留言底下公開回 LINE 連結' : '已私訊官方 LINE 連結' + (pubErr ? '（公開回覆沒成功）' : ''))
      + '（累計 ' + n + ' 人）。');
  return dmErr ? '已公開回 LINE 連結（私訊失敗：' + dmErr + '）' : '已私訊 ✅';
}
function leadKey_() { return Utilities.getUuid().replace(/-/g, ''); }
// 讓粉專把通知送給「小乖發文」應用程式（IG 留言也要靠綁定的粉專）
function leadSubscribe_() {
  const out = [];
  if (prop_('FB_TOKEN')) { try { fbCall_('post', 'me/subscribed_apps', { subscribed_fields: 'feed' }); out.push('FB 粉專 ✅'); } catch (e) { out.push('FB 粉專 ❌ ' + e.message); } }
  if (prop_('IG_TOKEN')) {
    try { prop_('IG_API') === 'fb' ? igCall_('post', 'me/subscribed_apps', { subscribed_fields: 'feed' }) : igCall_('post', 'me/subscribed_apps', { subscribed_fields: 'comments' }); out.push('IG ✅'); }
    catch (e) { out.push('IG ❌ ' + e.message); }
  }
  return out;
}
function leadAsk_(t, raw) {
  const k = String(t || '').replace(/\s+/g, ''), r = String(raw || t);
  const kw = r.match(/^\s*設定\s*留言\s*關鍵字[\s：:]*(.+)$/);
  if (kw && /^(自動|預設)$/.test(kw[1].trim())) {   // 改回自動：用最近 10 組 7 張名單包的關鍵字
    setProp_('LEAD_KW', '');
    const auto = leadKws_();
    return '💬 留言關鍵字改回自動，用最近 10 組「📕 7張＋PDF」的關鍵字' + (auto.length ? '：' + auto.map(x => '「' + x + '」').join('、') : '（還沒做過，做好就會自動加入）');
  }
  if (kw) {
    const list = kw[1].split(/[,，、\s]+/).filter(Boolean).slice(0, 10);
    setProp_('LEAD_KW', list.join(','));
    return '💬 留言關鍵字改成：' + list.map(x => '「' + x + '」').join('、') + '\n記得官方 LINE 後台的「自動回應訊息」也要設一樣的關鍵字，回 PDF 連結。';
  }
  const ln = r.match(/^\s*設定\s*留言\s*LINE[\s：:]*(https:\/\/\S+)\s*$/i);
  if (ln) { setProp_('LEAD_LINE', ln[1]); return '💬 私訊裡的官方 LINE 連結改成：' + ln[1]; }
  const ab = k.replace(/^💬/, '').match(/^自動留言(開|打開|開啟|關|關閉|關掉)?$/);   // 「💬 自動留言」按鈕：按一下切換
  if (ab) return leadAsk_(ab[1] ? (/開/.test(ab[1]) ? '留言回覆開' : '留言回覆關') : (prop_('LEAD_ON') === '1' ? '留言回覆關' : '留言回覆開'));
  if (/^留言回覆(開|打開|開啟)$/.test(k)) {
    if (!prop_('LEAD_RELAY')) return '還沒設定中繼站，先傳「留言設定」。';
    setProp_('LEAD_ON', '1');
    return '💬 留言回覆打開了。' + (leadAll_() ? '有人在 IG／FB 留言，小乖都會私訊他官方 LINE 連結。' : '有人留言' + leadKws_().map(x => '「' + x + '」').join('或') + '，小乖才私訊他官方 LINE 連結；其他留言只公開回一句溫暖的話。');
  }
  if (/^留言回覆(全部|全部回|每則都回)$/.test(k)) { setProp_('LEAD_ALL', '1'); return '💬 好，每則留言都私訊官方 LINE 連結（同一個人 6 小時內只私訊一次）。'; }
  if (/^留言回覆只回關鍵字$/.test(k)) { setProp_('LEAD_ALL', ''); return '💬 好，只有留言關鍵字的才私訊；其他留言只公開回一句溫暖的話。'; }
  if (/^留言回覆(關|關閉|關掉|暫停)$/.test(k)) { setProp_('LEAD_ON', ''); return '💬 留言回覆關掉了，傳「留言回覆開」可以再打開。'; }
  if (/^(留言設定|留言回覆設定|留言回覆|留言狀態)$/.test(k)) {
    if (!prop_('LEAD_RELAY')) { setProp_('LEAD_RELAY', leadKey_()); setProp_('LEAD_VERIFY', leadKey_()); }
    let url = ''; try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { console.error(e); }
    const sub = k === '留言狀態' ? [] : leadSubscribe_();
    const kws = leadKws_();
    return '💬 留言回覆：' + (prop_('LEAD_ON') === '1' ? '開著' : '還沒開（設定好傳「留言回覆開」）')
      + '\n回哪些：' + (leadAll_() ? '每則留言都私訊（改只回關鍵字：「留言回覆只回關鍵字」）' : '只有關鍵字才私訊，其他留言公開回一句溫暖的話（改全部：「留言回覆全部」）')
      + '\n關鍵字：' + (kws.length ? kws.map(x => '「' + x + '」').join('、') : '還沒有（做一組「📕 7張＋PDF」就會自動加入）')
      + '\n官方 LINE：' + (prop_('LEAD_LINE') || LEAD_LINE_DEFAULT)
      + '\n已私訊：' + (prop_('LEAD_N') || 0) + ' 人'
      + '\n最近一次通知：' + (prop_('LEAD_LAST') || '還沒收到（Meta 沒送到小乖：檢查 Webhooks 訂閱、中繼站、再傳一次「留言設定」）')
      + (sub.length ? '\n通知綁定：' + sub.join('、') : '')
      + '\n\n🔧 Cloudflare 中繼站要填的（只給你自己看，不要貼給別人）：'
      + '\nAPPS_URL＝' + url
      + '\nRELAY_KEY＝' + prop_('LEAD_RELAY')
      + '\nVERIFY_TOKEN＝' + prop_('LEAD_VERIFY')
      + '\n步驟在 README 的「留言回覆」。';
  }
  return null;
}

/* ============ 🕗 自動發文：每天晚上自動做一組智囊軍師 7 張圖卡，發到社群 ============ */
// 2026-10-17 使用者：用智囊軍師的 7 張圖卡自動發，五大主題照現在的順序輪流，時間在 20:00～21:30 之間
// 打「自動發文 開」建立每天 20:30（或中午 12:30）左右（Apps Script 前後 15 分鐘內）的觸發條件；「自動發文 關」停掉；「自動發文」看狀態
const AUTO_ORDER = ['concept', 'health', 'herb', 'biz', 'net'];   // 觀念 → 健康 → 草本 → 經營 → 行銷（跟軍師按鈕順序一樣）
// 發文時段（2026-10-17 使用者：晚上 20:15～20:45 或中午 12:15～12:45 可選），存在 AUTO_TIME
const AUTO_SLOTS = { night: { h: 20, m: 30, label: '晚上 20:15～20:45' }, noon: { h: 12, m: 30, label: '中午 12:15～12:45' } };
function autoSlot_() { return AUTO_SLOTS[prop_('AUTO_TIME')] || AUTO_SLOTS.night; }
function autoArm_() {
  autoTriggers_().forEach(x => ScriptApp.deleteTrigger(x));
  const sl = autoSlot_();
  ScriptApp.newTrigger('autoPostJob').timeBased().everyDays(1).atHour(sl.h).nearMinute(sl.m).inTimezone(TZ).create();
}

function autoTheme_(i) { const k = AUTO_ORDER[(Number(i) || 0) % AUTO_ORDER.length]; return STRAT_THEMES.filter(t => t.k === k)[0]; }
function autoName_(th) { return th ? th.btn.replace(/^[^\p{L}\p{N}]+/u, '') : ''; }
function autoTriggers_() { return ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'autoPostJob'); }
function autoStatus_() {
  const on = prop_('AUTO_POST') === 'on';
  const next = autoTheme_(prop_('AUTO_IDX'));
  const plat = socFor_({ items: [{ t: 'img' }] });
  return { text: '🕗 自動發文：' + (on ? '開著' : '關著')
    + '\n時間：每天' + autoSlot_().label + ' 之間'
    + '\n內容：智囊軍師 7 張圖卡＋貼文（PDF 一起傳給你）'
    + '\n主題輪流：' + AUTO_ORDER.map(k => autoName_(autoTheme_(AUTO_ORDER.indexOf(k)))).join(' → ')
    + '\n下一篇：' + autoName_(next)
    + '\n發到：' + (plat.length ? socNames_(plat) : '（還沒設定社群）')
    + '\n\n按下面的按鈕開／關、選時段；要換下一篇的主題，打「下一篇 健康」這樣。', buttons: [[on ? AUTO_OFF_BTN : AUTO_ON_BTN], [AUTO_NIGHT_BTN, AUTO_NOON_BTN]].concat(QUICK) };
}
// answer_ 用：自動發文 開／關／狀態、下一篇 主題
const AUTO_BTN = '🕗 自動發文';   // 智囊軍師卡片上的按鈕：點進去開／關、選時段
const AUTO_ON_BTN = '🕗 自動發文 開', AUTO_OFF_BTN = '🕗 自動發文 關', AUTO_NIGHT_BTN = '🌙 晚上 20:30 發', AUTO_NOON_BTN = '☀️ 中午 12:30 發';
const LEAD_BTN = '💬 自動留言';   // 💎 選單「軍師」卡片、圖卡設定上的開關（按一下切換）
function autoAsk_(t) {
  const k = String(t || '').replace(/\s+/g, '').replace(/^🕗/, '');
  const nx = k.match(/^下一篇(?:主題)?[：:]?(\S+)$/);
  if (nx) {
    const i = AUTO_ORDER.findIndex(x => autoName_(autoTheme_(AUTO_ORDER.indexOf(x))) === nx[1].replace(/主題$/, ''));
    if (i < 0) return null;
    setProp_('AUTO_IDX', String(i));
    return autoStatus_();
  }
  const tm = k.replace(/^[^\p{L}\p{N}]+/u, '').match(/^(?:(?:自動發文|發文時間)(晚上|中午)|(晚上|中午)(?:20:30|12:30)?發)$/u);
  if (tm) {   // 選時段：開著的話馬上換觸發條件
    setProp_('AUTO_TIME', (tm[1] || tm[2]) === '中午' ? 'noon' : 'night');
    if (prop_('AUTO_POST') === 'on') autoArm_();
    return autoStatus_();
  }
  const m = k.match(/^(?:自動發文|自動發佈|自動發布|排程發文)(開|開啟|打開|關|關閉|停|停止|狀態|開關)?$/);
  if (!m) return null;
  let v = m[1] || '狀態';
  if (v === '開關') v = prop_('AUTO_POST') === 'on' ? '關' : '開';   // 快速回覆的「🕗 自動發文開關」：按一下切換
  if (/^(開|開啟|打開)$/.test(v)) {
    if (!socFor_({ items: [{ t: 'img' }] }).length) return { text: '🕗 要先設定好 IG 或 FB（「設定 IG金鑰」「設定 FB金鑰」），才能自動發文。', buttons: QUICK };
    autoArm_();
    setProp_('AUTO_POST', 'on');
    return autoStatus_();
  }
  if (/^(關|關閉|停|停止)$/.test(v)) {
    autoTriggers_().forEach(x => ScriptApp.deleteTrigger(x));
    setProp_('AUTO_POST', '');
    return autoStatus_();
  }
  return autoStatus_();
}
// 觸發條件呼叫：寫文案 → 畫 7 張圖卡＋PDF（傳給你一份）→ 發到有設定的社群（IG、FB、Threads；TikTok 設定好圖卡才送草稿匣）
function autoPostJob_body() {
  if (prop_('AUTO_POST') !== 'on') return;
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (prop_('AUTO_DAY') === today) return;   // 一天只發一篇（重試的那次也不會重複）
  const tg = prop_('TG_OWNER_CHAT_ID'), line = prop_('OWNER_USER_ID');
  const tell = text => tg ? tgSend_(tg, text) : line && lineApi_('push', { to: line, messages: withQuick_([{ type: 'text', text: text }]) }, { allow: true });
  // 上一次排的「5 分鐘後再試」觸發條件用完就刪掉（每天那個不動）
  const rid = prop_('AUTO_RETRY_ID');
  if (rid) { autoTriggers_().filter(x => x.getUniqueId() === rid).forEach(x => ScriptApp.deleteTrigger(x)); setProp_('AUTO_RETRY_ID', ''); }
  const retry = () => setProp_('AUTO_RETRY_ID', ScriptApp.newTrigger('autoPostJob').timeBased().after(5 * 60 * 1000).create().getUniqueId());
  // 你剛好在做 7張＋PDF，或上一則還在發：5 分鐘後再來
  const job = igState_('IG_JOB');
  if ((job && Date.now() - (job.at || 0) < 30 * 60 * 1000) || busy_('KIT_BUSY', 10 * 60 * 1000)) return retry();
  setProp_('AUTO_DAY', today);
  const i = Number(prop_('AUTO_IDX')) || 0, th = autoTheme_(i);
  try {
    if (tg) { LINE_MODE_ = false; CURRENT_TG_CHAT_ = tg; } else { LINE_MODE_ = true; CURRENT_TG_CHAT_ = ''; }
    setProp_('IG_LAST', '');
    const w = kitWrite_(th.k);
    if (!LAST_KIT_) throw new Error(String(w && w.text || w).slice(0, 120));
    LAST_KIT_.style = kitThemeStyle_(th.k).n;   // 2026-10-17 使用者：五大主題各用配套款式
    console.log('自動發文開始：' + autoName_(th));   // 2026-12-22 開始的進度不推播，只記錄
    if (tg) kitTg_(tg); else kitLine_(line);
    const post = igState_('IG_LAST');
    if (!post || !post.items || !post.items.length) throw new Error('圖卡沒畫出來');
    post.targets = socFor_(post);
    if (!post.targets.length) throw new Error('還沒設定 IG 或 FB');
    setProp_('AUTO_IDX', String(i + 1));   // 成功做出圖卡才換下一個主題
    igQueue_(post);
  } catch (err) {
    console.error('自動發文失敗：' + err.message);
    tell('🕗 今天的自動發文（' + autoName_(th) + '）沒做成：' + noTok_(err.message) + '\n明天會再試同一個主題；想現在補發，按「📕 7張＋PDF」做好後按「📤 發社群」。');
  } finally { busyEnd_('KIT_BUSY'); }
}


/* ============ 📮 官方 LINE「彥彬｜生活筆記」：關鍵字自動給 PDF、新朋友通知 ============ */
// 2026-10-17 使用者選：1）做好「7張＋PDF」就把關鍵字和 PDF 對上，有人在官方 LINE 傳關鍵字自動回 PDF
//                     2）有人加好友或傳訊息，通知主人（Telegram），主人打「官回 3 內容」就由官方 LINE 回他
// 回覆（reply）不算官方 LINE 每月免費則數；主人「官回」是推播（push），會用掉額度
const OA_KEEP = 14;   // 關鍵字自動給 PDF 保留最近 14 組（2026-10-17 使用者指定）
const OA_GENERIC = /^(pdf|資料|電子書|免費資料|檔案|手冊|講義)$/i;
function oaApi_(method, path, payload) {
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/' + path, {
    method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('OA_TOKEN') },
    payload: payload ? JSON.stringify(payload) : undefined,
  });
  let j = {}; try { j = JSON.parse(res.getContentText() || '{}'); } catch (e) { j = {}; }
  if (res.getResponseCode() !== 200) throw new Error(j.message || ('HTTP ' + res.getResponseCode()));
  return j;
}
function oaNorm_(t) { return String(t || '').replace(/[\s，,。.！!？?、：:「」『』"'（）()]+/g, '').toLowerCase(); }
function oaPdfs_() { try { return JSON.parse(prop_('OA_PDF') || '[]'); } catch (e) { return []; } }
function oaRemember_(kw, url, title) {
  kw = String(kw || '').trim(); if (!kw || !url) return;
  const list = [{ kw: kw, url: url, title: String(title || kw), t: Date.now() }].concat(oaPdfs_().filter(x => oaNorm_(x.kw) !== oaNorm_(kw))).slice(0, OA_KEEP);
  setProp_('OA_PDF', JSON.stringify(list));
}
// 傳來的字等於關鍵字，或句子裡有關鍵字（兩個字以上）；只打「PDF」「資料」給最新一份
function oaMatch_(text) {
  const t = oaNorm_(text), list = oaPdfs_();
  if (!t) return null;
  return list.filter(x => oaNorm_(x.kw) === t)[0]
    || list.filter(x => oaNorm_(x.kw).length >= 2 && t.indexOf(oaNorm_(x.kw)) >= 0 && t.length <= 30)[0]
    || (OA_GENERIC.test(t) ? list[0] || null : null);
}
// 最近 20 位朋友編上號碼，主人打「官回 3 內容」就知道回誰
// 官方 LINE 給客人的卡片：列出可以領取的 PDF 按鈕，點了就把關鍵字傳回來、自動給 PDF（只露出 PDF，不露出主人的功能）
function oaCardMsg_() {
  const pdfs = oaPdfs_();
  if (!pdfs.length) return null;
  const btn = x => ({ type: 'button', style: 'secondary', height: 'sm', action: { type: 'message', label: x.kw.slice(0, 20), text: x.kw } });
  return { type: 'flex', altText: '📄 可以領取的資料', contents: {
    type: 'bubble',
    body: { type: 'box', layout: 'vertical', spacing: 'md', contents: [
      { type: 'text', text: '📄 免費資料', weight: 'bold', size: 'lg' },
      { type: 'text', text: '點下面的按鈕就會收到對應的 PDF', size: 'sm', wrap: true, color: '#888888' } ] },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: pdfs.slice(0, 12).map(btn) } } };
}
function oaPeers_() { try { return JSON.parse(prop_('OA_PEERS') || '[]'); } catch (e) { return []; } }
function oaPeer_(id, name) {
  const list = oaPeers_(), old = list.filter(x => x.id === id)[0];
  const n = old ? old.n : (Math.max.apply(null, [0].concat(list.map(x => x.n))) % 99) + 1;
  const me = { n: n, id: id, name: name || (old && old.name) || '朋友', t: Date.now() };
  setProp_('OA_PEERS', JSON.stringify([me].concat(list.filter(x => x.id !== id && x.n !== n)).slice(0, 20)));
  return me;
}
function oaName_(id) { try { return oaApi_('get', 'profile/' + id).displayName || ''; } catch (e) { return ''; } }
function oaHandle_(ev) {
  const id = ev.source && ev.source.userId;
  if (!id || (ev.source.type && ev.source.type !== 'user')) return;
  if (ev.type === 'follow') {
    const p = oaPeer_(id, oaName_(id));
    leadTell_('🎉 官方 LINE 有新朋友：' + p.name + '（#' + p.n + '）\n要回他就打「官回 ' + p.n + ' 你想說的話」。');
    return;
  }
  if (ev.type !== 'message') return;
  const p = oaPeer_(id, oaName_(id));
  if (ev.message.type !== 'text') {
    leadTell_('📮 官方 LINE #' + p.n + ' ' + p.name + ' 傳了' + ({ image: '圖片', video: '影片', audio: '語音', sticker: '貼圖', file: '檔案', location: '位置' }[ev.message.type] || '訊息') + '\n要回他就打「官回 ' + p.n + ' 你想說的話」。');
    return;
  }
  const text = String(ev.message.text || ''), hit = oaMatch_(text);
  let sent = '';
  if (hit) {
    try {
      oaApi_('post', 'message/reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: '📄 《' + hit.title + '》在這裡：\n' + hit.url + '\n\n有任何問題，直接在這裡傳訊息給我 😊' }].concat(oaCardMsg_() || []) });
      sent = '\n✅ 已自動回 PDF《' + hit.title + '》';
    } catch (e) { sent = '\n⚠️ 自動回 PDF 失敗：' + e.message; }
  }
  leadTell_('📮 官方 LINE #' + p.n + ' ' + p.name + '：' + text.slice(0, 200) + sent + '\n要回他就打「官回 ' + p.n + ' 你想說的話」。');
}
function oaStatus_() {
  if (!prop_('OA_TOKEN')) return '📮 官方 LINE 還沒接上。\n到官方 LINE 的 Messaging API 拿「Channel access token」，傳「設定 官方LINE金鑰 （貼上權杖）」給我。';
  let url = ''; try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { console.error(e); }
  const pdfs = oaPdfs_();
  return ['📮 官方 LINE：已接上' + (prop_('OA_NAME') ? '「' + prop_('OA_NAME') + '」' : ''),
    '', '📄 關鍵字自動給 PDF（最近 ' + OA_KEEP + ' 組，目前 ' + pdfs.length + ' 組）：',
    pdfs.length ? pdfs.map(x => '・「' + x.kw + '」→《' + x.title + '》').join('\n') : '・還沒有（做「📕 7張＋PDF」就會自動加；也可以打「官方LINE加 關鍵字 PDF連結」）',
    '', '👥 最近的朋友：' + (oaPeers_().slice(0, 5).map(x => '#' + x.n + ' ' + x.name).join('、') || '還沒有'),
    '', 'Webhook 網址（貼到官方 LINE 後台，不要給別人看）：', url ? url + '?oa=' + prop_('OA_KEY') : '（拿不到網址，請確認已部署）'].join('\n');
}
function oaAsk_(t, raw) {
  const r = String(raw || t), k = String(t || '').replace(/\s+/g, '');
  const tok = r.match(/^\s*設定\s*官方\s*LINE\s*金鑰[\s：:]*(\S+)\s*$/i);
  if (tok) {
    const old = prop_('OA_TOKEN');
    setProp_('OA_TOKEN', tok[1]);
    try {
      const info = oaApi_('get', 'info');
      setProp_('OA_NAME', info.displayName || '');
      if (!prop_('OA_KEY')) setProp_('OA_KEY', leadKey_());
      return '✅ 接上官方 LINE「' + (info.displayName || '') + '」了。\n\n' + oaStatus_() + '\n\n下一步：把上面的 Webhook 網址貼到 LINE Developers →「Messaging API」→「Webhook URL」，按「Verify」，再把「Use webhook」打開。';
    } catch (e) { setProp_('OA_TOKEN', old); return '❌ 這組權杖不能用：' + e.message + '\n請確認是官方 LINE「彥彬｜生活筆記」的 Channel access token（long-lived），整串複製。'; }
  }
  const add = r.match(/^\s*官方\s*LINE\s*加\s+(\S+)\s+(https?:\/\/\S+)\s*$/i);
  if (add) { oaRemember_(add[1], add[2], add[1]); return '📄 好，有人在官方 LINE 傳「' + add[1] + '」就自動回這份 PDF。'; }
  const del = r.match(/^\s*官方\s*LINE\s*刪\s+(\S+)\s*$/i);
  if (del) { const before = oaPdfs_(); setProp_('OA_PDF', JSON.stringify(before.filter(x => oaNorm_(x.kw) !== oaNorm_(del[1])))); return before.length === oaPdfs_().length ? '找不到關鍵字「' + del[1] + '」。' : '🗑️ 「' + del[1] + '」不再自動回 PDF。'; }
  const rep = r.match(/^\s*官回\s*#?(\d+)\s+([\s\S]+)$/);
  if (rep) {
    const p = oaPeers_().filter(x => String(x.n) === rep[1])[0];
    if (!p) return '找不到 #' + rep[1] + '，打「官方LINE」看最近的朋友編號。';
    try { oaApi_('post', 'message/push', { to: p.id, messages: [{ type: 'text', text: rep[2].trim().slice(0, 5000) }].concat(oaCardMsg_() || []) }); return '📮 已用官方 LINE 回給 ' + p.name + '（用掉 1 則每月推播額度）。'; }
    catch (e) { return '❌ 沒送出去：' + e.message + (/limit|quota|上限/i.test(e.message) ? '\n這個月的推播額度可能用完了，請到官方 LINE App 直接回他。' : ''); }
  }
  if (/^(官方LINE|官方line|官方LINE設定|官方LINE狀態|官方帳號)$/.test(k)) return oaStatus_();
  return null;
}

// 版本短碼（tools/stamp_gas.py 自動產生，請勿手動修改）
function gasStampCode_() { return 'f95806b'; }

// 2027-01-01 彥彬不用這個檔了：一次性刪除根目錄的 fbcopy_jx01.mp4（只這個檔名）
function fbTrashCopyOnce_() {
  const tag = 'fbtrash-copy-v1';
  if (prop_('FB_TRASH_COPY') === tag) return;
  setProp_('FB_TRASH_COPY', tag);
  const it = DriveApp.getFilesByName('fbcopy_jx01.mp4');
  const ids = [];
  while (it.hasNext()) { const f = it.next(); ids.push(f.getId()); try { f.setTrashed(true); } catch (e) { socSheetLog_('fb', 'fbcopy 清除', 0, '刪除失敗 ' + f.getId() + '：' + String(e.message || e).slice(0, 150)); } }
  socSheetLog_('fb', 'fbcopy 清除', 0, '已丟垃圾桶 ' + ids.length + ' 個：' + ids.join(','));
}
