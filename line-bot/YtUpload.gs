/* ============ YouTube 自動上傳（一律私人）：雲端硬碟「全平台自動上傳」（原名 YT自動上傳）資料夾裡的影片 → 上傳到頻道 ============
   未通過審核的 API 專案，上傳的影片會被強制設為「私人」，所以這裡一律用私人上傳。
   檔名要含集數：例如 EP31.mov、EP32.mp4；一念之間長影片寫第幾部（一念之間 第1部.mp4），流程在 YinianLong.gs。
   標題、說明、標記以劇本資料為準：先看 titlePlans_()（Code.gs），沒有的集數再讀 GitHub 上的劇本檔（shen/9x16/EpNN 劇本.md）。
   分段續傳：每次最多跑 4 分鐘，影片每段 8MB，進度存在指令碼屬性，下一次接著傳（不會因超時重複上傳）。
   成功後移到「已上傳」；同一支連續失敗 3 次移到「失敗」。
   設定順序：ytUploadSetup（建立資料夾）→ 授權YT上傳 → ytUploadOn（每 15 分鐘自動檢查）。 */

const YT_UP_FOLDER_NAME_ = '全平台自動上傳';   // 2026-12-11 彥彬指示由「YT自動上傳」改名
const YT_UP_FOLDER_OLD_NAME_ = 'YT自動上傳';
const YT_UP_DONE_NAME_ = '已上傳';
const YT_UP_FAIL_NAME_ = '失敗';
const YT_UP_CHUNK_ = 8 * 1024 * 1024;     // 每段 8MB（必須是 256KB 的倍數）
const YT_UP_BUDGET_MS_ = 4 * 60 * 1000;   // 每次執行最多用 4 分鐘（Apps Script 上限 6 分鐘）
const YT_UP_MAX_FAILS_ = 3;
const YT_UP_STATE_KEY_ = 'YT_UP_STATE';
const YT_UP_NOTED_KEY_ = 'YT_UP_NOTED';
// 頻道說明（2026-12-07 使用者指示：直接換成這段；2026-12-11 使用者指示真誠同行主軸改成陪伴、引導，不是招商會）。每次檢查時確認一次，不一樣就寫入並讀回確認。
const YT_CH_ID_ = 'UCE4E-lnj5eEvFy2l-Ut-NHQ';
const YT_CH_DESC_ = '每天一分鐘，陪你把心放輕一點。\n\n這裡有兩個系列：\n・與神對話：一分鐘的心靈對話，想太多、放不下、心裡卡住的時候，換個角度看看自己。\n・解心結：一集接一集的連載短劇，把貪、嗔、痴、慢、疑一件件拆開來看。\n\n累了就來坐一下，聽一段就好。';
// 子資料夾分類：資料夾名稱 → 要加入的播放清單、是否標註 AI 創作。沒列在這裡的子資料夾會略過並通知一次。
const YT_UP_CATS_ = {
  // 2026-12-13 使用者指示系列全面改名「與神對話」：資料夾名稱（鍵）仍是「神對話」不改；播放清單沿用原清單（alias 是舊標題，找得到就不另建），改名＋寫說明（rename: true）
  '神對話': { playlist: '與神對話｜一分鐘的心靈對話 放下・覺察・因果', alias: ['神對話｜與佛祖的一分鐘對話 放下・覺察・因果'], rename: true, ai: true, plans: 'shen', hour: 21, desc: [
    '心裡過不去的時候，你會想問什麼？',
    '',
    '《與神對話》是一分鐘的心靈短劇。',
    '每一集，彥彬帶著放不下的事來問：',
    '放不下的人、過不去的坎、說不出口的後悔。',
    '不講大道理，只用一句話，讓你看見自己的心。',
    '',
    '想太多、睡不著、被罵、訊息沒人回，都可以在這裡慢慢放下。',
    '每一集都可以單獨看，也可以從第一集一路看下去。',
    '看完如果心輕了一點，就把這一集分享給需要的人。',
    '',
    '關注頻道，每天一則與神對話。',
    '與彥彬一同每日成長精進。',
  ].join('\n') },
  // 2026-12-13 使用者指示「原本的真誠同行劇本刪除，用外星人全面取代」：真誠同行＝外星人問、彥彬答（若熙版停用）；
  // 原「外星人版」分類併入這裡（播放清單、雲端資料夾、中午時段都用真誠同行的）
  '真誠同行': { playlist: '真誠同行｜一分鐘的陪伴對話', sync: true, syncMatch: '外星人', ai: true, plans: 'zhenchen', hour: 12, desc: [
    '每天中午 12 點，一分鐘的真誠對話。',
    '',
    '一個好奇的小外星人，問地球人：為什麼都加班到半夜？為什麼還能笑著工作？',
    '彥彬用自己的生活一句一句回答，陪你想清楚為誰努力，累也有方向。',
    '',
    '忙到忘了自己、想太多、累了想停下來，都可以慢慢聽。',
    '',
    '這個系列不賣產品，只分享陪伴與溝通的心得，不做任何承諾。',
    '',
    '#真誠同行 #外星人 #陪伴 #溝通 #為誰努力 #生活',
  ].join('\n') },
  // 2026-12-23 彥彬卡片「確認修改」：一念之間長影片。confirm＝只上傳成私人、不排公開時間、不發其他平台，彥彬按「公開」才公開（YinianLong.gs）
  // 2026-12-29 彥彬選「每天定時自動公開」、20:00；2027-01-01 改 21:00（影片最晚 20:00 放進雲端都算當天）：解心結（連貫短劇，與神對話分開）。資料來自 shen/jiexinjie/plans.json（tools/build_jiexinjie.py --plans）。標題不用 EP 開頭，避免和與神對話的集數混在一起。
  '解心結': { playlist: '解心結｜連貫短劇', plans: 'jiexinjie', hour: 21, ai: true, desc: [
    '跟著一對夫妻，把心結一個一個解開。',
    '',
    '《解心結》是連貫的短劇，每一集接著上一集，一天一集。',
    '家裡的事、說不出口的話、放在心裡很久的疙瘩，都慢慢說。',
    '',
    '從第一集看起，會比較清楚。',
    '',
    '#解心結 #夫妻 #溝通 #家庭',
  ].join('\n') },
  '一念之間': { confirm: true, playlist: '一念之間｜一部一個故事的心靈對話', alias: ['一念之間'], ai: true, plans: '', desc: [
    '《一念之間》是《與神對話》的長篇，一部講一個故事。',
    '另一半、孩子、爸媽、工作、朋友，都是放在心裡很久、沒有說出口的事。',
    '',
    '每一部都可以單獨看，找一段安靜的時間，慢慢聽完。',
  ].join('\n') },
};

// 一次性：在編輯器選「ytUploadSetup」按「執行」一次。會找（或建立）雲端硬碟根目錄的「全平台自動上傳」資料夾。
function ytUploadSetup() {
  const f = ytFolder_();
  ytEnsureCatFolders_(f);
  Logger.log('已設定 YT_UPLOAD_FOLDER_ID：' + f.getId() + '（資料夾：' + f.getName() + '）');
}

// 每 15 分鐘自動檢查一次資料夾（先移除舊的排程，避免重複）
function ytUploadOn() {
  ytUploadOff();
  ScriptApp.newTrigger('ytUploadNow').timeBased().everyMinutes(15).create();
  Logger.log('已開啟：每 15 分鐘自動檢查「' + YT_UP_FOLDER_NAME_ + '」資料夾');
}
function ytUploadOff() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'ytUploadNow') ScriptApp.deleteTrigger(t); });
  Logger.log('已關閉自動上傳');
}

function ytFolder_() {
  const id = prop_('YT_UPLOAD_FOLDER_ID');
  // 同一個資料夾（用 ID 找）：名字還是舊的就直接改名，裡面的檔案、子資料夾、ID 都不變
  const rename = f => { try { if (f.getName() !== YT_UP_FOLDER_NAME_) { f.setName(YT_UP_FOLDER_NAME_); console.log('資料夾已改名為「' + YT_UP_FOLDER_NAME_ + '」'); } } catch (e) { console.error('資料夾改名失敗：' + e); } return f; };
  if (id) { try { return rename(DriveApp.getFolderById(id)); } catch (e) { console.error('舊的資料夾 ID 讀不到，改用資料夾名稱找：' + e); } }
  let it = DriveApp.getFoldersByName(YT_UP_FOLDER_NAME_);
  if (!it.hasNext()) it = DriveApp.getFoldersByName(YT_UP_FOLDER_OLD_NAME_);   // 還沒改名的舊資料夾
  const f = it.hasNext() ? rename(it.next()) : DriveApp.createFolder(YT_UP_FOLDER_NAME_);
  setProp_('YT_UPLOAD_FOLDER_ID', f.getId());
  return f;
}
// 頻道說明：不一樣就寫入，寫完從 YouTube 讀回確認；成功只通知一次，失敗也只通知一次（避免每 15 分鐘重複洗版）
// 頻道說明「已確認版本」的雜湊值：內容和它不同就需要同步；讀回一致才更新雜湊值
function ytChannelDescHash_() {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, YT_CH_DESC_, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(d);
}
function ytChannelDescNeeded_() {
  if (prop_('YT_CHDESC_HASH') === ytChannelDescHash_()) return false;
  const k = 'YT_CHDESC_FAIL_' + usageToday_();
  return Number(prop_(k) || 0) < 3;   // 一天最多 3 次，避免每 15 分鐘重試耗用額度
}
function ytChannelDescCheck_() {
  try {
    const r = ytChannelDescSync_();
    setProp_('YT_CHDESC_HASH', ytChannelDescHash_());
    setProp_('YT_CHDESC_LAST_ERR', '');
    if (r === 'updated') {
      ytNotify_('✅ YouTube 頻道說明已換成新版，並已從 YouTube 讀回確認。');
    }
  } catch (e) {
    const msg = String((e && e.message) || e).slice(0, 200);
    console.error('頻道說明更新失敗：' + msg);
    const fk = 'YT_CHDESC_FAIL_' + usageToday_();
    setProp_(fk, String(Number(prop_(fk) || 0) + 1));
    setProp_('YT_CHDESC_LAST_ERR', usageToday_() + ' ' + msg);
    const noted = ytNotedLoad_();
    const k = 'chdesc-error:' + msg.slice(0, 60);
    if (noted.indexOf(k) < 0) {
      ytNotify_('⚠️ YouTube 頻道說明沒有更新成功：' + msg);
      noted.push(k); ytNotedSave_(noted);
    }
  }
}
function ytChannelDescSync_() {
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const url = 'https://www.googleapis.com/youtube/v3/channels?part=brandingSettings&mine=true';
  const get = () => {
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: auth });
    if (res.getResponseCode() !== 200) throw new Error('讀取頻道失敗：' + ytUpErr_(res));
    const item = (JSON.parse(res.getContentText() || '{}').items || [])[0];
    if (!item) throw new Error('找不到這個 Google 帳號的頻道');
    return item;
  };
  const item = get();
  if (item.id !== YT_CH_ID_) throw new Error('目前登入的頻道不是指定的頻道（' + item.id + '），沒有更改');
  const bs = item.brandingSettings || {};
  bs.channel = bs.channel || {};
  if (bs.channel.description === YT_CH_DESC_) return 'same';
  bs.channel.description = YT_CH_DESC_;
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/channels?part=brandingSettings', {
    method: 'put', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true, headers: auth,
    payload: JSON.stringify({ id: YT_CH_ID_, brandingSettings: bs }),
  });
  if (res.getResponseCode() !== 200) throw new Error('寫入頻道說明失敗：' + ytUpErr_(res));
  const back = get();
  if (!back.brandingSettings || !back.brandingSettings.channel || back.brandingSettings.channel.description !== YT_CH_DESC_) {
    throw new Error('寫入後讀回不一致，請再檢查頻道說明');
  }
  return 'updated';
}

// 每次檢查時確認每個分類子資料夾（神對話、真誠同行…）都存在，不存在就自動建立
// 2026-12-14 雲端「神對話」改名「與神對話」：分類資料夾已經用別名（YT_UP_ALIAS_）存在時就不再另建舊名的空資料夾
function ytEnsureCatFolders_(folder) {
  Object.keys(YT_UP_CATS_).forEach(name => {
    if (folder.getFoldersByName(name).hasNext()) return;
    const hasAlias = Object.keys(YT_UP_ALIAS_).some(a => YT_UP_ALIAS_[a] === name && folder.getFoldersByName(a).hasNext());
    if (!hasAlias) folder.createFolder(name);
  });
}
// 資料夾名稱 → 分類名稱（舊名／新名都算，例如「與神對話」＝神對話、「外星人版」＝真誠同行）；不是分類資料夾回傳空字串
function ytCatOf_(name) {
  const n = YT_UP_ALIAS_[name] || name;
  return YT_UP_CATS_[n] ? n : '';
}
function ytSubFolder_(folder, name) {
  const it = folder.getFoldersByName(name);
  return it.hasNext() ? it.next() : folder.createFolder(name);
}

// 從檔名找出集數：EP31 → EP31；一念之間 → LONG；找不到就回傳空字串
// 2027-01-01：解心結資料夾裡的檔名也認 Ep01、EP01、01（不用改名）；其他資料夾照舊
function ytEpKey_(name, catName) {
  if (/一念之間|LONG/i.test(name)) return 'LONG';
  const s = String(name || '');
  const jx = s.match(/解心結\s*第\s*(\d{1,3})\s*集/) || (catName === '解心結' ? (s.match(/EP\s*(\d{1,3})(?!\d)/i) || s.match(/^\s*(\d{1,3})(?!\d)/)) : null);   // 2026-12-29：解心結用 JX01，不用 EP（避免和與神對話的集數撞號）
  if (jx) return 'JX' + ('0' + parseInt(jx[1], 10)).slice(-2);
  return ytEpOf_(name);
}
// 文字裡的集數：EP5 → EP05、EP55 → EP55、EP100 → EP100（2026-12-22：以前只認兩位數，EP100 會被當成 EP10）
function ytEpOf_(s) {
  const m = String(s || '').match(/EP\s*(\d{1,3})(?!\d)/i);
  return m ? ytEpPad_(m[1]) : '';
}
function ytEpPad_(n) { const s = String(parseInt(n, 10)); return 'EP' + (s.length < 2 ? '0' + s : s); }
// 依集數排序檔名（EP99 在 EP100 前面）；看不出集數的照檔名排
function ytByEp_(a, b) {
  const n = x => { const m = (ytEpKey_(x) || '').match(/\d+/); return m ? parseInt(m[0], 10) : 1e6; };
  return n(a) - n(b) || (a < b ? -1 : a > b ? 1 : 0);
}

// 2026-12-07 彥彬指示「舊的劇本全部先幫我更改」：網頁按「更改全部」沒有反應（預覽太慢，網頁等不到），
// 改由 15 分鐘排程在背景套用一次，完成後通知。換了這個標記才會再跑一次；之後每日更新照常。
const YT_ONCE_TAG_ = 'shen-desc-rewrite-2026-12-07';
function ytApplyOnceCheck_() {
  if (prop_('YT_ONCE_DONE') === YT_ONCE_TAG_) return;
  setProp_('YT_ONCE_DONE', YT_ONCE_TAG_);   // 先記下，只試一次，失敗也只通知一次
  try {
    const r = titleAutoApply_();
    ytNotify_('✅ 舊集數的影片說明已依新寫法更新到 YouTube。\n' + r.text);
  } catch (e) {
    ytNotify_('⚠️ 舊集數的影片說明沒有更新成功：' + String((e && e.message) || e).slice(0, 200));
  }
}
// 交易系統已移除（2026-12-19）：殘留的交易定時觸發器由這裡一次清掉（之後不再動作）
function tradeTriggersCleanupOnce_() {
  const store = PropertiesService.getScriptProperties();
  if (store.getProperty('TRADE_TRIGGERS_REMOVED') === '1') return;
  const gone = ['tradeAutoTick', 'tradeAutoReportPush'];
  ScriptApp.getProjectTriggers().forEach(t => { if (gone.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  store.setProperty('TRADE_TRIGGERS_REMOVED', '1');
}
// 入口：每小時的排程與手動執行都用這個。LockService 避免手動與排程同時跑。
function ytUploadNow_body() {
  try { if (throttleDue_('museEnsure', 60 * 60000)) museEnsureTrigger_(); } catch (e) { console.error('小莫回報監看安裝失敗：' + e); }   // 2026-12-22：改每小時確認一次
  try { tradeTriggersCleanupOnce_(); } catch (e) { console.error('交易觸發器清除失敗：' + e); }
  ytApplyOnceCheck_();   // 一次性的舊說明更新（在鎖之外，titleAutoApply_ 自己會上鎖）
  try { ytJxDescOnce_(); } catch (e) { console.error('解心結第1集說明更新失敗：' + e); }   // 2027-01-01：第 1 集確認版說明（在鎖之外）
  try { ytJxRequeueOnce_(); } catch (e) { console.error('解心結第1集補排失敗：' + e); }
  try { ytJxStatusSheet_(); } catch (e) { console.error('解心結第1集狀態寫入失敗：' + e); }   // 2027-01-01：狀態寫進試算表（只讀）
  try { organizeXgOnce_(); } catch (e) { console.error('雲端整理失敗：' + e); }   // 一次性搬移小乖資料夾（2026-12-19）
  try { if (throttleDue_('cloudVideo', 60 * 60000)) schedPart_('ytUploadNow', '雲端影片紀錄', () => cloudVideoSync_()); } catch (e) { console.error('雲端影片紀錄失敗：' + e); }   // 2026-12-22：改每小時   // 2026-12-22：每 15 分鐘把雲端影片檔列進「雲端影片紀錄」分頁
  try { schedPart_('ytUploadNow', '自我檢查', () => selfCheck_()); } catch (e) { console.error('自我檢查失敗：' + e); }   // SelfCheck.gs：缺片提醒、貼文核對、試算表備份、工作有沒有跑，每天各一次
  try { nightFlush_(); } catch (e) { console.error('夜間通知補送失敗：' + e); }   // Quiet.gs：早上 8 點後把昨晚留下的一般通知合併成一則
  const dailyDue = ytDailyDue_();   // 2026-12-22 分類資料夾、播放清單、頻道說明、只留最近 7 集：每天只做一次（上傳本身仍每 15 分鐘）
  const lock = LockService.getScriptLock();
  if (!schedPart_('ytUploadNow', '等鎖', () => lock.tryLock(10000))) return '上一次上傳還在進行中，這次先不跑。';
  try {
    if (dailyDue || ytChannelDescNeeded_()) ytChannelDescCheck_();   // 頻道說明：每天一次，另外只要內容和上次確認的不同就立刻同步（失敗每天最多 3 次）
    try { ytIgRedoOnce_(); } catch (e) { console.error('IG 補發失敗：' + e); }
    try { ytJxCopyOnce_(); } catch (e) { console.error('解心結第1集文案更新失敗：' + e); ytNotify_('⚠️ 解心結第1集文案更新失敗：' + String(e && e.message || e).slice(0, 160)); }
    try { ytSocEp51Once_(); } catch (e) { console.error('EP51 社群補排失敗：' + e); }
    try { fbVerifyEpOnce_(); } catch (e) { console.error('FB 粉專核對失敗：' + e); }
    try { fbVideosJx01Once_(); } catch (e) { console.error('FB 一般影片發送失敗：' + e); }
    try { fbProbeOnce_(); } catch (e) { console.error('探針失敗：' + e); }
    try { fbSendIgCopyOnce_(); } catch (e) { console.error('IG 副本發送失敗：' + e); }
    try { fbIgSourceOnce_(); } catch (e) { console.error('IG 來源檢查失敗：' + e); }
    try { fbStatusJx01Once_(); } catch (e) { console.error('FB 狀態紀錄失敗：' + e); }
    try { fbTrashCopyOnce_(); } catch (e) { console.error('fbcopy 清除失敗：' + e); }
    try { ytEp63FixOnce_(); } catch (e) { console.error('EP63 公開時間修正失敗：' + e); ytNotify_('⚠️ EP63 公開時間修正失敗：' + String(e && e.message || e).slice(0, 160)); }
    try { fbRepostJx01Once_(); } catch (e) { console.error('FB 重排失敗：' + e); }
    try { fbDiagOnce_(); } catch (e) { console.error('FB 診斷失敗：' + e); }
    try { schedPart_('ytUploadNow', 'FB待確認', () => fbRecheckPending_()); } catch (e) { console.error('FB 待確認重查失敗：' + e); }
    try { ytZhenchenBackupOnce_(); } catch (e) { console.error('若熙版備份失敗：' + e); }
    try { ytAlienRetitleOnce_(); } catch (e) { console.error('外星人版改名失敗：' + e); ytNotify_('⚠️ 外星人版影片改名失敗：' + String(e && e.message || e).slice(0, 160)); }
    // 2026-12-19 暫停：等 Canva 設計封面到位再跑（先不換成文字版）。恢復時把下一行的註解拿掉。
    // 2026-12-19 暫停：使用者判定文字版封面不行，補換與上傳換封面都先停止，等決定方向後再開。
    // 2026-12-19 暫停：絲絨版封面要重做，等確認後再開。
    try { schedPart_('ytUploadNow', '封面檢查', () => ytCoversBackfillOnce_()); } catch (e) { console.error('封面補換失敗：' + e); }
    try { ytRestoreDriveOnce_(); } catch (e) { console.error('封面還原失敗：' + e); }
    try { schedPart_('ytUploadNow', '沒字畫面換封面', () => ytFrameRun_()); } catch (e) { console.error('沒字畫面換封面失敗：' + e); }   // 2027-01-02：依檔案 ID 換沒字的畫面（見 YtFrameOverride.gs）   // 2026-12-19：已上架的神對話、真誠同行換成 Canva 設計封面（只跑一次，不用人工執行）
    try { if (prop_('SOC_CARD_RESEND') !== 'card-2026-12-14-22') { setProp_('SOC_CARD_RESEND', 'card-2026-12-14-22'); socCardReport(true, { since: Date.parse('2026-12-14T13:02:00+08:00'), tag: '補發' }); } } catch (e) { console.error('補發圖卡失敗：' + e); }
    try { thReplyEp46Once_(); } catch (e) { console.error('EP46 回覆補排失敗：' + e); }
    try { schedPart_('ytUploadNow', 'Threads回覆佇列', () => thReplyRunQueue_()); } catch (e) { console.error('Threads 回覆佇列失敗：' + e); }
    try { ytThReplyFixOnce_(); } catch (e) { console.error('Threads 回覆補發失敗：' + e); ytNotify_('⚠️ 外星人版 EP01 的 Threads 回覆補發失敗：' + String(e && e.message || e).slice(0, 160)); }
    try { ytTkRedoOnce_(); } catch (e) { console.error('TikTok 補送失敗：' + e); }
    try { ytOrphanDaily_(); } catch (e) { console.error('已上傳檢查失敗：' + e); }
    try { ytIgRescueOnce_(); } catch (e) { console.error('IG 補發失敗：' + e); socSheetLog_('ig', '一次性補發', 0, '補發程式出錯：' + String(e && e.stack || e).slice(0, 280)); }
    try { ytTkBackfillOnce_(); } catch (e) { console.error('TikTok 補送失敗：' + e); }
    try { if (throttleDue_('socCardEnsure', 60 * 60000)) socCardEnsure_(); } catch (e) { console.error('回報圖卡觸發器失敗：' + e); }
    try { if (throttleDue_('socTokenEnsure', 60 * 60000)) socTokenEnsure_(); } catch (e) { console.error('權杖檢查觸發器失敗：' + e); }
    try { if (throttleDue_('thDailyEnsure', 60 * 60000)) thDailyEnsure_(); } catch (e) { console.error('Threads 原創串觸發器失敗：' + e); }
    try { if (throttleDue_('srSync', 60 * 60000)) schedPart_('ytUploadNow', '劇本日報', () => srSync_(false)); } catch (e) { console.error('劇本優化日報同步失敗：' + e); }   // ScriptReport.gs：日報有更新就抄進試算表
    try { if (throttleDue_('smSync', 60 * 60000)) schedPart_('ytUploadNow', '小莫產出', () => smSync_(false)); } catch (e) { console.error('小莫產出同步失敗：' + e); }   // SummaryReport.gs：影片總結、視訊筆記 PDF 有更新就抄進試算表
    try { if (throttleDue_('cpiSync', 60 * 60000)) schedPart_('ytUploadNow', '雲端PDF每日', () => cpiSync_()); } catch (e) { console.error('雲端 PDF 整理失敗：' + e); }
    try { if (throttleDue_('ifSync', 60 * 60000)) schedPart_('ytUploadNow', '迭代素材', () => ifSync_()); } catch (e) { console.error('迭代素材排隊失敗：' + e); }   // IterationFeed.gs：雲端新 PDF 排給每日迭代讀
    try { schedPart_('ytUploadNow', '社群成效', () => ssSync_()); } catch (e) { console.error('社群成效記錄失敗：' + e); }   // SocialStats.gs：IG、Threads、FB 成效每天記一次，一輪做一個平台
    schedPart_('ytUploadNow', 'PDF檢查', () => pdlCheck_());   // PdfLibrary.gs：彥彬PDF總整理（列出＋合併；文字抽取由 5 分鐘觸發器接著做）
    try { if (prop_('SOC_CARD_TEST_ONCE') !== 'v7-2026-12-11') { setProp_('SOC_CARD_TEST_ONCE', 'v7-2026-12-11'); socCardTest(); } } catch (e) { console.error('測試圖卡失敗：' + e); }
    try { schedPart_('ytUploadNow', 'IG佇列', () => ytIgRunQueue_()); } catch (e) { console.error('IG 佇列失敗：' + e); }
    try { ytPinRunQueue_(); } catch (e) { console.error('置頂留言佇列失敗：' + e); }
    const started = Date.now();
    try { ytTikTokRunQueue_(); } catch (e) { console.error('TikTok 佇列失敗：' + e); }
    const folder = schedPart_('ytUploadNow', '上傳資料夾', () => ytFolder_());
    const cats = Object.keys(YT_UP_CATS_).join('、');
    if (dailyDue || prop_('YT_CAT_FOLDERS') !== cats) { ytEnsureCatFolders_(folder); setProp_('YT_CAT_FOLDERS', cats); }   // 有新分類就當輪建立資料夾，不等隔天
    if (dailyDue) { try { ytKeepLatest_(folder); } catch (e) { console.error('只留最近 7 集失敗：' + e); } }
    if (dailyDue) { try { ytEnsurePlaylists_(); } catch (e) { console.log('播放清單檢查失敗：' + e); } }
    const out = [];
    for (let i = 0; i < 50; i++) {          // 50 只是保險上限，正常用不到
      const r = schedPart_('ytUploadNow', '找影片與上傳', () => ytStep_(folder, started));
      if (r.msg) out.push(r.msg);
      if (!r.keepGoing) break;
    }
    try { ynTell_(); } catch (e) { console.error('一念之間通知失敗：' + e); }   // YinianLong.gs：上傳好的長影片請彥彬確認要不要公開
    return out.join('\n\n') || '沒有待上傳的影片。';
  } finally { lock.releaseLock(); }
}

// 處理一步：有進行中的影片就接著傳；沒有就挑下一支開始
function ytStep_(folder, started) {
  let st = ytLoadState_();
  try {
    if (!st) {
      st = ytStart_(folder);
      if (!st) return { keepGoing: false, msg: '' };
    }
    if (st.waitUntil && Date.now() < st.waitUntil) return { keepGoing: false, msg: '' };   // 等 YouTube 額度恢復
    const r = ytTransfer_(st, started);
    if (!r.finished) {
      ytSaveState_(st);
      return { keepGoing: false, msg: '⏳ ' + st.name + ' 上傳中，' + Math.floor(100 * st.offset / st.size) + '%，下次自動接著傳。' };
    }
    st.videoId = r.videoId;
    ytSaveState_(st);
    // 封面：用雲端硬碟為影片產生的預覽畫面（接近首幀），排入佇列設定；預覽還沒產生就稍後再試。
    // 2026-12-19 使用者指示：神對話、真誠同行的封面自動換上。先用 GitHub covers/ 的設計封面；沒有才用預覽畫面排隊。
    if (!st.thumbDone) { st.thumbDone = true; ytSaveState_(st); if (!ytSetRepoCover_(st)) ytQueueThumb_(st.fileId, st.videoId); }
    if (!st.plDone) {
      try { ytAddToPlaylist_(st.plId, st.videoId); }
      catch (e) {
        // 播放清單被刪掉重建過（YouTube 回「cannot be found」）：清掉舊 ID、重新找（或建立）後再加一次。
        // 還是失敗也不卡住整個上傳流程：照常移到「已上傳」，影片之後由每日播放清單檢查補加。
        console.error('加入播放清單失敗，改用新清單重試：' + e);
        try {
          if (YT_UP_CATS_[st.catName]) {
            PropertiesService.getScriptProperties().deleteProperty('YT_PL_' + st.catName);
            st.plId = ytPlaylistId_(st.catName, YT_UP_CATS_[st.catName].playlist);
            // 同一輪的播放清單檢查可能已經補加過這支，避免重複加
            const k = 'YT_PL_SYNC_' + st.catName + '_' + st.plId;
            let done = []; try { done = JSON.parse(prop_(k) || '[]'); } catch (e3) { done = []; }
            if (done.indexOf(st.videoId) < 0) { ytAddToPlaylist_(st.plId, st.videoId); done.push(st.videoId); setProp_(k, JSON.stringify(done.slice(-200))); }
          }
        } catch (e2) { console.error('重試加入播放清單仍失敗，先略過：' + e2); }
      }
      st.plDone = true; ytSaveState_(st);
    }
    if (st.confirm) {   // 一念之間長影片：只上傳成私人，等彥彬按公開，不發其他平台
      ynUploaded_(st);
      ytFinish_(folder, st);
      return { keepGoing: Date.now() - started < YT_UP_BUDGET_MS_, msg: '📤 ' + st.name + ' 已上傳（私人，等確認公開）：https://youtu.be/' + st.videoId };
    }
    ytTikTokQueue_(st, started);   // 同一支影片也送 TikTok 草稿匣（失敗不影響 YouTube 結果）
    try { ytIgQueue_(st); } catch (e) { console.error('IG 排程失敗：' + e); ['ig', 'th', 'fb'].forEach(p => socLog_(p, st.name, 'fail', '排程失敗：' + String(e && e.message || e).slice(0, 24))); }   // 2026-12-20：失敗也記進回報，不再靜悄悄沒發   // 同一支影片排到 YouTube 公開的時間發 IG Reels（失敗不影響 YouTube）
    try { ytPinQueue_(st); } catch (e) { console.error('置頂留言排程失敗：' + e); }   // 公開時間到了，頻道自動留言（置頂由彥彬手動按）
    ytFinish_(folder, st);
    try { museXhsTaskCard_(st); } catch (e) { console.error('小紅書任務單開單失敗：' + e); }   // 2026-12-19：小紅書由小莫用網頁版存草稿
    return { keepGoing: Date.now() - started < YT_UP_BUDGET_MS_, msg: '📤 ' + st.name + ' 已上傳（私人）：https://youtu.be/' + st.videoId };
  } catch (e) {
    return ytOnError_(folder, st, e);
  }
}

// 舊資料夾名稱 → 分類（2026-12-13 外星人版併入真誠同行：放在「外星人版」資料夾的影片照真誠同行上傳）
const YT_UP_ALIAS_ = { '外星人版': '真誠同行', '與神對話': '神對話' };   // 2026-12-14 使用者把雲端「神對話」資料夾改名「與神對話」：照常當神對話上傳（21:00）
// 挑下一支要上傳的影片：只看分類子資料夾（依名稱排序）；根目錄的影片與不認識的子資料夾會略過並通知一次
function ytCandidates_(folder) {
  const cands = [];
  const noted = ytNotedLoad_();
  const rootIt = folder.getFiles();
  while (rootIt.hasNext()) {
    const f = rootIt.next();
    if (!/\.(mp4|mov)$/i.test(f.getName())) continue;
    const k = 'root:' + f.getName();
    if (noted.indexOf(k) < 0) {
      ytNotify_('⚠️ ' + f.getName() + ' 放在根目錄，沒有上傳。請把它移到「' + YT_UP_FOLDER_NAME_ + '」裡的分類子資料夾（例如「與神對話」）。');
      noted.push(k); ytNotedSave_(noted);
    }
  }
  const subs = [];
  const sit = folder.getFolders();
  while (sit.hasNext()) subs.push(sit.next());
  // 要確認才公開的長影片排最後，不擋有公開時間的短劇
  const late = f => ((YT_UP_CATS_[ytCatOf_(f.getName())] || {}).confirm ? 1 : 0);
  subs.sort((a, b) => late(a) - late(b) || (a.getName() < b.getName() ? -1 : a.getName() > b.getName() ? 1 : 0));
  subs.forEach(sub => {
    const sname = sub.getName();
    if (sname === YT_UP_DONE_NAME_ || sname === YT_UP_FAIL_NAME_) return;
    if (sname === '影片封面') return;   // 封面存放資料夾（不是影片分類），靜默略過
    const cname = YT_UP_ALIAS_[sname] || sname;   // 舊資料夾名稱照常上傳到對應分類
    const cat = YT_UP_CATS_[cname];
    if (!cat) {
      const k = 'folder:' + sname;
      if (noted.indexOf(k) < 0) {
        ytNotify_('⚠️ 子資料夾「' + sname + '」沒有分類設定，裡面的影片沒有上傳。');
        noted.push(k); ytNotedSave_(noted);
      }
      return;
    }
    const list = [];
    const fit = sub.getFiles();
    while (fit.hasNext()) {
      const f = fit.next();
      if (/\.(mp4|mov)$/i.test(f.getName())) list.push(f);
    }
    list.sort((a, b) => ytByEp_(a.getName(), b.getName()));
    // 解心結第一次看到影片：從明天開始與神對話輪流（見 ytDayOwner_）
    // 20:00 前放進來：當天就輪到解心結（今晚 21:00 上架）；之後放的從明天開始輪流
    if (cname === '解心結' && list.length) {
      const tz = 'Asia/Taipei', today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
      const early = Number(Utilities.formatDate(new Date(), tz, 'HHmm')) < 2000, cur = prop_('JX_START');
      if (!cur) setProp_('JX_START', early ? today : Utilities.formatDate(new Date(Date.now() + 864e5), tz, 'yyyy-MM-dd'));
      else if (early && cur > today) setProp_('JX_START', today);
    }
    list.forEach(f => cands.push({ file: f, parentId: sub.getId(), catName: cname, cat: cat }));
  });
  return cands;
}

function ytPickNext_(folder) {
  const cands = ytCandidates_(folder);   // 它也會寫通知紀錄，要先跑完再載入，才不會互相蓋掉
  const noted = ytNotedLoad_();
  for (const c of cands) {
    const name = c.file.getName();
    const part = c.cat.confirm ? ynPartOf_(name) : 0;
    const key = ytEpKey_(name, c.catName);
    const meta = c.cat.confirm ? (part ? ynMeta_(part) : null) : key ? ytMetaFor_(key, c.cat) : null;
    if (!meta) {
      if (noted.indexOf(name) < 0) {
        if (c.cat.confirm) ytNotify_('⚠️ ' + name + '：' + (part ? '找不到一念之間第' + part + '部的劇本' : '檔名看不出是第幾部，請改成「一念之間 第1部」這樣的檔名') + '，所以沒有上傳（改好後會自動上傳）。');
        else if (key === 'LONG') ytNotify_('⚠️ ' + name + ' 是長影片，請移到「' + YT_UP_FOLDER_NAME_ + '／一念之間」資料夾，移過去就會自動上傳。');
        else ytNotify_('⚠️ ' + name + '：' + (key ? key + ' 還沒有標題或說明資料' : '檔名看不出集數') + '，所以沒有上傳（資料補上後會自動上傳）。');
        noted.push(name); ytNotedSave_(noted);
      }
      continue;
    }
    let plId = '';
    if (c.cat.playlist && !c.cat.confirm) {   // 要確認的長影片，公開時才加入播放清單
      plId = ytPlaylistId_(c.catName, c.cat.playlist);
      if (!plId) {
        const k = 'pl:' + c.catName;
        if (noted.indexOf(k) < 0) {
          ytNotify_('⚠️ 找不到播放清單「' + c.cat.playlist + '」，「' + c.catName + '」的影片暫時不上傳。請先在 YouTube 建立這個播放清單。');
          noted.push(k); ytNotedSave_(noted);
        }
        continue;
      }
    }
    return { file: c.file, parentId: c.parentId, meta: meta, cat: c.cat, catName: c.catName, plId: plId, part: part };
  }
  return null;
}

// 播放清單：用標題找（忽略空白與「|」「｜」「・」），找到的 ID 存起來
function ytNorm_(s) { return String(s).replace(/[\s|｜・･•·]/g, ''); }
function ytPlaylistId_(catName, title) {
  const cacheKey = 'YT_PL_' + catName;
  // 有指定 ID 的分類（外星人版）直接用這個 ID，不再用標題找或自動建立，避免改名後多建一個空清單
  const pinned = YT_UP_CATS_[catName] && YT_UP_CATS_[catName].id;
  if (pinned) { setProp_(cacheKey, pinned); return pinned; }
  const cached = prop_(cacheKey);
  if (cached) return cached;
  const want = ytNorm_(title);
  const alias = ((YT_UP_CATS_[catName] || {}).alias || []).map(ytNorm_);   // 改名前的舊標題也算找到，避免改名後多建一個空清單
  let pageToken = '';
  for (let i = 0; i < 10; i++) {
    const url = 'https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50' + (pageToken ? '&pageToken=' + pageToken : '');
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
    if (res.getResponseCode() !== 200) throw new Error('查詢播放清單失敗：' + ytUpErr_(res));
    const j = JSON.parse(res.getContentText() || '{}');
    const hit = (j.items || []).find(it => { const t = ytNorm_(it.snippet.title); return t.indexOf(want) >= 0 || alias.some(x => t.indexOf(x) >= 0); });
    if (hit) { setProp_(cacheKey, hit.id); return hit.id; }
    pageToken = j.nextPageToken || '';
    if (!pageToken) break;
  }
  // 沒有這個播放清單：自動建立（公開），之後就用這個 ID
  const cr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ snippet: { title: title }, status: { privacyStatus: 'public' } }),
  });
  if (cr.getResponseCode() !== 200) throw new Error('建立播放清單失敗：' + ytUpErr_(cr));
  const id = JSON.parse(cr.getContentText() || '{}').id || '';
  if (!id) throw new Error('建立播放清單後沒有拿到 ID');
  setProp_(cacheKey, id);
  return id;
}
// 每天檢查一次：每個分類的播放清單都要存在（不存在就自動建立、公開），並寫到試算表「YT播放清單」分頁
function ytEnsurePlaylists_(force) {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const mark = 'v6|' + today + '|' + ytNorm_(JSON.stringify(Object.keys(YT_UP_CATS_).map(c => YT_UP_CATS_[c].desc || ''))).length;
  if (!force && prop_('YT_PL_CHECKED') === mark) return;
  const rows = [['分類', '播放清單名稱', '播放清單 ID', '網址', '公開狀態', '檢查時間', '說明', '說明寫入結果']];
  let allOk = true;
  Object.keys(YT_UP_CATS_).forEach(cat => {
   if (YT_UP_CATS_[cat].confirm) return;   // 一念之間的清單等第一次公開才建立（YinianLong.gs）
   let note = '';
   try {
    const title = YT_UP_CATS_[cat].playlist;
    let id = ytPlaylistId_(cat, title);
    let info = ytPlaylistInfo_(id);
    if (!info) {                      // 快取的 ID 已不存在（例如被刪掉）：清掉重找／重建
      PropertiesService.getScriptProperties().deleteProperty('YT_PL_' + cat);
      id = ytPlaylistId_(cat, title);
      info = ytPlaylistInfo_(id);
    }
    const want = YT_UP_CATS_[cat].desc;
    if (info && want && info.desc.trim() !== want.trim()) {
      const saved = ytPlaylistSetDesc_(id, YT_UP_CATS_[cat].rename ? title : info.title, want);   // rename: true 的分類才改名   // 直接用 YouTube 回傳的內容確認
      info = ytPlaylistInfo_(id) || info;
      note = '已送出，YouTube 回傳說明 ' + saved.length + ' 字，回讀 ' + info.desc.length + ' 字';
      if (!info.desc && saved) info.desc = saved;
      if (info.desc.trim() !== want.trim()) allOk = false;      // 沒確認寫入：今天不打勾，下次排程再試
    } else if (want && info) note = '已一致';
    else if (want && id) {
      // 讀取查不到（外星人版發生過，原因不明）時，仍直接依 ID 寫入；以 YouTube 寫入的回傳為準
      try {
        const saved = ytPlaylistSetDesc_(id, title, want);
        note = '讀取查不到，已直接寫入，YouTube 回傳說明 ' + saved.length + ' 字';
        info = { title: title, desc: saved, privacy: '（讀取查不到）' };
        if (saved.trim() !== want.trim()) allOk = false;
      } catch (e) { note = '查不到播放清單，直接寫入也失敗：' + String(e && e.message || e).slice(0, 120); allOk = false; }
    }
    // 2026-12-13 使用者指示「改成公開」：播放清單一律公開，不是公開就改回公開
    if (info && info.privacy && info.privacy !== 'public') {
      try {
        ytPlaylistSetPublic_(id, info.title || title, YT_UP_CATS_[cat].desc || info.desc || '');
        info = ytPlaylistInfo_(id) || info;
        note = (note ? note + '；' : '') + '已改成公開（目前讀到：' + info.privacy + '）';
        if (info.privacy !== 'public') allOk = false;
      } catch (e) { note = (note ? note + '；' : '') + '改公開失敗：' + String(e && e.message || e).slice(0, 120); allOk = false; }
    }
    // 已上傳的這個系列影片（標題「分類 EPxx」開頭）不在清單裡就補加（清單刪掉重建後，舊影片會掉出來）
    if (id && YT_UP_CATS_[cat].sync) {
      try { const add = ytSyncPlaylistVideos_(cat, id); if (add) note = (note ? note + '；' : '') + add; }
      catch (e) { note = (note ? note + '；' : '') + '補加影片失敗：' + String(e && e.message || e).slice(0, 120); allOk = false; }
    }
    rows.push([cat, info ? info.title : title, id, 'https://youtube.com/playlist?list=' + id,
      info ? info.privacy : '查不到', Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), info ? info.desc : '', note]);
   } catch (e) {
    allOk = false;
    rows.push([cat, YT_UP_CATS_[cat].playlist, prop_('YT_PL_' + cat), '', '', Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), '', '錯誤：' + String(e && e.message || e)]);
   }
  });
  const ss = ss_();
  const sh = ss.getSheetByName('YT播放清單') || ss.insertSheet('YT播放清單');
  sh.clearContents();
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  if (allOk) setProp_('YT_PL_CHECKED', mark);
}
// 寫入播放清單說明（標題沿用 YouTube 上現有的，不改名）
function ytPlaylistSetDesc_(id, title, desc) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet', {
    method: 'put', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ id: id, snippet: { title: title, description: desc } }),
  });
  if (res.getResponseCode() !== 200) throw new Error('更新播放清單說明失敗：' + ytUpErr_(res));
  const j = JSON.parse(res.getContentText() || '{}');
  console.log('播放清單說明已送出：' + id + '，回傳長度 ' + String((j.snippet || {}).description || '').length);
  return (j.snippet || {}).description || '';
}
function ytPlaylistSetPublic_(id, title, desc) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status', {
    method: 'put', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ id: id, snippet: { title: title, description: desc }, status: { privacyStatus: 'public' } }),
  });
  if (res.getResponseCode() !== 200) throw new Error(ytUpErr_(res));
}
function ytPlaylistInfo_(id) {
  if (!id) return null;
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status&id=' + encodeURIComponent(id),
    { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (res.getResponseCode() !== 200) throw new Error('查詢播放清單失敗：' + ytUpErr_(res));
  const it = (JSON.parse(res.getContentText() || '{}').items || [])[0];
  return it ? { title: it.snippet.title, desc: it.snippet.description || '', privacy: (it.status || {}).privacyStatus || '' } : null;
}
// 頻道上已上傳、標題以「分類 EP」開頭的影片，不在播放清單裡就加進去；回傳簡短結果（沒有補加回傳空字串）
function ytSyncPlaylistVideos_(cat, plId) {
  const auth = { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  const get = (url) => {
    const r = UrlFetchApp.fetch(url, auth);
    if (r.getResponseCode() !== 200) throw new Error(ytUpErr_(r));
    return JSON.parse(r.getContentText() || '{}');
  };
  const ch = get('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true');
  const up = (((ch.items || [])[0] || {}).contentDetails || {}).relatedPlaylists;
  if (!up || !up.uploads) return '';
  const listItems = (pl, pages) => {
    const out = []; let tok = '';
    for (let i = 0; i < pages; i++) {
      const j = get('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(pl) + (tok ? '&pageToken=' + tok : ''));
      (j.items || []).forEach(it => out.push({ vid: ((it.snippet || {}).resourceId || {}).videoId, title: (it.snippet || {}).title || '' }));
      tok = j.nextPageToken || '';
      if (!tok) break;
    }
    return out;
  };
  const prefix = ytNorm_(cat + 'EP');
  const must = (YT_UP_CATS_[cat] || {}).syncMatch || '';   // 真誠同行只補外星人版的集數，若熙版舊影片不動
  // 2026-12-18 起標題從 EP 開始、不再有「真誠同行 」前綴：也認「EPxx｜… #真誠同行」
  const inCat = (tt) => ytNorm_(tt).indexOf(prefix) >= 0 || (/^\s*EP\d{2,3}/.test(tt) && tt.indexOf('#' + cat) >= 0);
  const mine = listItems(up.uploads, 4).filter(v => v.vid && inCat(v.title) && (!must || v.title.indexOf(must) >= 0));
  if (!mine.length) return '';
  let have = null;
  try { have = listItems(plId, 10).map(v => v.vid); } catch (e) { have = null; }   // 清單讀不到時改用自己的紀錄避免重複加
  const key = 'YT_PL_SYNC_' + cat + '_' + plId;
  let done = []; try { done = JSON.parse(prop_(key) || '[]'); } catch (e) { done = []; }
  const added = [];
  mine.forEach(v => {
    if ((have ? have : done).indexOf(v.vid) >= 0) return;
    ytAddToPlaylist_(plId, v.vid);
    added.push(v.title.replace(/\s*#.*$/, ''));
    done.push(v.vid);
  });
  if (added.length) setProp_(key, JSON.stringify(done.slice(-200)));
  return added.length ? '已補加 ' + added.length + ' 支影片：' + added.join('、') : (have ? '影片都已在清單' : '');
}
// 手動執行用（下拉選單看得到）：立刻檢查並建立播放清單
function ytSetupPlaylists() { ytEnsurePlaylists_(true); return '播放清單已檢查完成，結果在試算表「YT播放清單」分頁。'; }
function ytAddToPlaylist_(plId, videoId) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ snippet: { playlistId: plId, resourceId: { kind: 'youtube#video', videoId: videoId } } }),
  });
  if (res.getResponseCode() !== 200) throw new Error('加入播放清單失敗：' + ytUpErr_(res));
}

// 開始一支新影片：只記下進度，還沒有建立上傳連線
function ytStart_(folder) {
  const pick = ytPickNext_(folder);
  if (!pick) return null;
  const f = pick.file, m = pick.meta;
  const st = {
    fileId: f.getId(), name: f.getName(), parentId: pick.parentId, catName: pick.catName,
    coverDir: pick.cat.plans || '', epKey: ytEpKey_(f.getName(), pick.catName), thumbDone: false,
    title: m.title, desc: m.desc, tags: m.tags,
    mime: /\.mov$/i.test(f.getName()) ? 'video/quicktime' : 'video/mp4',
    size: f.getSize(), offset: 0, sessionUri: '', fails: 0, videoId: '', createdMs: f.getDateCreated().getTime(),
    plId: pick.plId, plDone: !pick.plId, ai: !!pick.cat.ai, hour: pick.cat.hour || 21,
  };
  if (pick.cat.confirm) { st.confirm = true; st.part = pick.part; st.pin = m.pin || ''; }
  ytSaveState_(st);
  return st;
}

// 續傳回應的 Range 標頭（例如 bytes=0-1048575）→ 下一個要傳的位置；沒有 Range 代表伺服器還沒收到任何位元組
function ytRangeNext_(res, fallback) {
  const h = res.getHeaders();
  const r = h['Range'] || h['range'];
  if (!r) return fallback;
  const m = /bytes=\d+-(\d+)/.exec(r);
  return m ? parseInt(m[1], 10) + 1 : fallback;
}

// 上傳完成：取出影片 ID
function ytUploadDone_(res) {
  const data = JSON.parse(res.getContentText() || '{}');
  if (!data.id) throw new Error('上傳完成但沒有回傳影片 ID');
  return { finished: true, videoId: data.id };
}

// 分段傳送：超過時間預算就先停下，進度已存好，下次接著傳
function ytTransfer_(st, started) {
  if (st.videoId) return { finished: true, videoId: st.videoId };
  let asked = 0;   // 這一輪問過幾次進度
  if (!st.sessionUri) {
    // 第一次建立連線時排定公開時間（截止以放進雲端硬碟的時間算），之後重試沿用同一個時間；
    // 2026-12-22：拖太久、原本排的時間已經過了（或剩不到 5 分鐘）就重新排，不然 YouTube 會拒收
    if (!st.confirm && (!st.publishAt || Date.parse(st.publishAt) < Date.now() + 5 * 60000)) st.publishAt = ytNextSlot_(st.hour || 21, null, st.createdMs, st.catName);
    st.sessionUri = ytInit_(st);
    st.offset = 0;
    ytSaveState_(st);
  }
  const reset = () => { st.sessionUri = ''; st.offset = 0; ytSaveState_(st); return { finished: false }; };
  while (st.offset < st.size) {
    if (Date.now() - started > YT_UP_BUDGET_MS_) return { finished: false };
    const end = Math.min(st.offset + YT_UP_CHUNK_, st.size) - 1;
    let r = ytPut_(st, 'bytes ' + st.offset + '-' + end + '/' + st.size, ytDownloadRange_(st.fileId, st.offset, end));
    let next = end + 1;
    // 伺服器暫時出錯（5xx）或連線中斷（代碼 0）：先問 YouTube 實際收到多少，從那裡接著傳，不算一次失敗（每輪最多問 3 次）
    while ((!r.code || r.code >= 500) && asked < 3) {
      asked++;
      Utilities.sleep(1000 * Math.pow(2, asked));
      r = ytPut_(st, 'bytes */' + st.size, '');
      next = 0;
    }
    // 2026-12-16 依 YouTube 官方續傳做法優化：以伺服器回報的 Range 為準（可能只收到一部分），不自己假設整段都收到
    if (r.code === 308) {
      const got = ytRangeNext_(r.res, next);
      if (got > st.offset) st.fails = 0;   // 有進度就把失敗次數歸零，長影片不會因為零星失敗被判定失敗
      st.offset = got; ytSaveState_(st);
      continue;
    }
    if (r.code === 200 || r.code === 201) return ytUploadDone_(r.res);
    if (r.code === 404 || r.code === 410) return reset();
    throw new Error('第 ' + (Math.floor(st.offset / YT_UP_CHUNK_) + 1) + ' 段上傳失敗（' + (r.code ? 'HTTP ' + r.code + '）：' + ytUpErr_(r.res) : '連線中斷）：' + r.err));
  }
  // 段落都送完了卻沒有拿到影片 ID：從頭重傳這一支
  return reset();
}
// 送一段到上傳網址；連線中斷時回傳代碼 0，不丟例外
function ytPut_(st, range, bytes) {
  try {
    const res = UrlFetchApp.fetch(st.sessionUri, { method: 'put', muteHttpExceptions: true, contentType: st.mime, headers: { 'Content-Range': range }, payload: bytes });
    return { code: res.getResponseCode(), res: res };
  } catch (e) { return { code: 0, err: netSafe_(e && e.message || e).slice(0, 160) }; }
}

// 排定公開時間：每個系列有自己的時段（神對話 21:00、真誠同行 12:00，台北時間；試行期間看 YT_HOUR_TRIAL_），每天每個時段只排一支。
// 截止時間（2026-12-09 使用者指示）：影片放進雲端硬碟的時間（refMs，Drive 建立時間）在時段後 30 分鐘內
// （中午最晚 12:30、晚上最晚 21:30）仍算當天；當天時段已過但還在截止前，就排在最快 15 分鐘後公開。
// 過了截止、或當天已有影片，才往後找第一個空的日子。refMs 沒有時用現在時間。
const YT_SLOT_CUTOFF_MIN_ = 30;
const YT_SLOT_LATE_MS_ = 3 * 3600 * 1000;   // 來得及當天的影片，時段過了最多再晚 3 小時公開；更晚就排下一個時段（不會半夜公開）
// 2026-12-25 彥彬卡片「EP59 起試 18:00 兩週」：12/28～1/10 與神對話改 18:00 公開（18:30 前放進雲端都算當天），1/11 起自動回到 21:00。
// 真誠同行 12:00 不受影響。試完由彥彬決定，要延長或固定就改這一行。
// 2027-01-01 彥彬「與神對話 一樣改到 21:00」：試行已結束，to 改成試行前一天，讓時段固定 21:00（2027-01-02 修：原本還寫到 1/10，EP63 被排到 18:00）。
const YT_HOUR_TRIAL_ = { base: 21, hour: 18, from: '2026-12-28', to: '2026-12-27' };
// 某一天（yyyy-MM-dd）實際的公開時段：hour 是系列平常的時段
function ytHourOn_(hour, day) {
  const t = YT_HOUR_TRIAL_;
  return hour === t.base && day >= t.from && day <= t.to ? t.hour : hour;
}
// 2026-12-29 彥彬：與神對話、解心結合起來一天只上一集，兩個系列隔天輪流。
// 解心結第一支影片放進雲端的隔天（JX_START）才開始輪流；之前與神對話照常每天一集。
// 輪到解心結的那天沒有影片就空著，不讓與神對話補上；已排定的影片不動。
const YT_ALT_CATS_ = { '神對話': 1, '解心結': 1 };
function ytDayOwner_(day) {
  const s = prop_('JX_START');
  if (!s || day < s) return '';
  const n = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(s + 'T00:00:00Z')) / 864e5);
  return n % 2 === 0 ? '解心結' : '神對話';
}
// 某系列某天實際的公開時段：解心結不受與神對話試行時段影響；與神對話補位的那天一律 21:00
function ytSlotHour_(catName, hour, day) {
  if (catName === '解心結') return hour;
  if (catName === '神對話' && ytDayOwner_(day) === '解心結') return hour;
  return ytHourOn_(hour, day);
}
// 那一天的時段是不是已經有影片；晚了一點才公開的（例如 21:45）也算。試行期間原本排在 21:00 的也算，不會同一天排兩支
// 兩個輪流的系列：那一天只要有任何一支（18:00～23:59）就算占用
function ytSlotTaken_(slots, hour, day, catName) {
  if (YT_ALT_CATS_[catName]) return slots.some(x => x.day === day && x.hour >= 18 && x.hour <= 23);
  const h = ytHourOn_(hour, day);
  return slots.some(x => x.day === day && x.hour >= h && x.hour < hour + 3);
}
// 2026-12-31 彥彬選「讓與神對話補上」：解心結那天 20:00（台北）前雲端沒有解心結影片，那天就改上與神對話（仍一天一集）。
// 2027-01-01 彥彬：解心結改 21:00 上架，判定時間跟著改成 20:00；補位的與神對話那天排 21:00（試行的 18:00 不用）。
// 20:00 過了才判定；之後才放進來的解心結排到下一個輪到的日子。
const YT_JX_CUTOFF_HOUR_ = 20;
// 雲端「解心結」資料夾裡有沒有等著上傳的影片
function ytJxWaiting_() {
  const it = ytFolder_().getFoldersByName('解心結');
  if (!it.hasNext()) return false;
  const fit = it.next().getFiles();
  while (fit.hasNext()) { if (/\.(mp4|mov)$/i.test(fit.next().getName())) return true; }
  return false;
}
// 解心結那天是不是可以改給與神對話：過了 20:00 且解心結沒有影片
function ytJxDayOpen_(day, nowMs) {
  return (nowMs || Date.now()) >= new Date(day + 'T' + ('0' + YT_JX_CUTOFF_HOUR_).slice(-2) + ':00:00+08:00').getTime() && !ytJxWaiting_();
}
function ytNextSlot_(hour, extraDays, refMs, catName) {
  const tz = 'Asia/Taipei';
  const slots = ytScheduledSlots_(), extra = extraDays || [];
  const nowMs = Date.now();
  const ref = refMs || nowMs;
  const minLead = 15 * 60 * 1000;   // YouTube 要求排定時間至少幾分鐘後（以現在時間計）
  for (let i = 0; i < 60; i++) {
    const day = Utilities.formatDate(new Date(nowMs + i * 864e5), tz, 'yyyy-MM-dd');
    if (YT_ALT_CATS_[catName]) { const o = ytDayOwner_(day); if (o && o !== catName && !(catName === '神對話' && ytJxDayOpen_(day, nowMs))) continue; }
    if (extra.indexOf(day) >= 0 || ytSlotTaken_(slots, hour, day, catName)) continue;
    const hh = ('0' + ytSlotHour_(catName, hour, day)).slice(-2);
    const slotMs = new Date(day + 'T' + hh + ':00:00+08:00').getTime();
    // 2027-01-01 彥彬：解心結影片最晚 20:00 放進雲端都算當天（其他系列照 30 分鐘規則）
    const cut = catName === '解心結' ? new Date(day + 'T20:00:00+08:00').getTime() : slotMs + YT_SLOT_CUTOFF_MIN_ * 60000;
    if (slotMs >= nowMs + minLead) {
      if ((i === 0 && catName !== '解心結') || ref <= cut) return day + 'T' + hh + ':00:00+08:00';
      continue;
    }
    // 時段快到或剛過：截止前就放進來的，最快 15 分鐘後公開（進位到整分）；過了截止就排下一個時段
    if (ref > cut || nowMs > slotMs + YT_SLOT_LATE_MS_) continue;
    const ms = Math.ceil((nowMs + minLead) / 60000) * 60000;
    return Utilities.formatDate(new Date(ms), tz, "yyyy-MM-dd'T'HH:mm':00+08:00'");
  }
  throw new Error('找不到可排定的日期');
}

// 已經占用的時段（排定公開的，加上最近 2 天已公開的集數），回傳 [{day: yyyy-MM-dd, hour: 台北時間小時}]
// 2026-12-22：改讀上傳清單（1 單位配額，沒有搜尋的延遲）；以前用搜尋（100 單位）而且漏掉「今天已公開」的，可能同一天排兩支
function ytScheduledSlots_() {
  const auth = { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  usageAdd_('YT上傳檢查', 'YouTube配額', 3);
  const pr = netFetch_('https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=' + ytUploadsId_(), auth);
  if (pr.getResponseCode() !== 200) throw new Error('查詢已排定的影片失敗：' + ytUpErr_(pr));
  const ids = (netJson_(pr).items || []).map(i => (i.contentDetails || {}).videoId).filter(Boolean);
  const out = [];
  if (!ids.length) return out;
  const vr = netFetch_('https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=' + ids.join(','), auth);
  if (vr.getResponseCode() !== 200) throw new Error('查詢影片排程失敗：' + ytUpErr_(vr));
  (netJson_(vr).items || []).forEach(v => {
    const sn = v.snippet || {}, s = v.status || {};
    let at = s.publishAt || '';
    if (!at && s.privacyStatus === 'public' && ytEpOf_(sn.title) && Date.now() - Date.parse(sn.publishedAt) < 2 * 864e5) at = sn.publishedAt;
    if (!at) return;
    out.push({
      day: Utilities.formatDate(new Date(at), 'Asia/Taipei', 'yyyy-MM-dd'),
      hour: parseInt(Utilities.formatDate(new Date(at), 'Asia/Taipei', 'H'), 10),
    });
  });
  return out;
}
// 自己頻道「上傳的影片」清單 ID
function ytUploadsId_() {
  const r = netFetch_('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true', { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (r.getResponseCode() !== 200) throw new Error('查詢頻道失敗：' + ytUpErr_(r));
  const up = (((netJson_(r).items || [])[0] || {}).contentDetails || {}).relatedPlaylists;
  if (!up || !up.uploads) throw new Error('找不到頻道的上傳清單');
  return up.uploads;
}

function ytHourText_(h, mm) { return (h < 12 ? '上午 ' : h === 12 ? '中午 ' : '晚上 ') + (h > 12 ? h - 12 : h) + ':' + (mm || '00'); }
// 從排定的 ISO 時間（台北時間）取出顯示文字，趕在截止前投進來的會是時段以外的時間
function ytPubText_(iso) { return ytHourText_(parseInt(iso.slice(11, 13), 10), iso.slice(14, 16)); }

// 建立上傳連線，回傳上傳網址（之後每段都送到這個網址）
function ytInit_(st) {
  usageAdd_('YT上傳', 'YouTube配額', 1600);
  const res = netFetch_('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': st.mime, 'X-Upload-Content-Length': String(st.size) },
    payload: JSON.stringify({
      snippet: { title: st.title, description: st.desc, tags: st.tags, categoryId: '22' },
      status: { privacyStatus: 'private', publishAt: st.publishAt, selfDeclaredMadeForKids: false, containsSyntheticMedia: !!st.ai },
    }),
  });
  if (res.getResponseCode() !== 200) throw new Error('建立上傳失敗：' + ytUpErr_(res));
  const h = res.getHeaders();
  const loc = h['Location'] || h['location'];
  if (!loc) throw new Error('沒有拿到上傳網址');
  return loc;
}

// 從雲端硬碟讀出一段影片內容（start 到 end，含頭尾）
function ytDownloadRange_(fileId, start, end) {
  const res = netFetch_('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', {
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=' + start + '-' + end },
  });
  const c = res.getResponseCode();
  if (c !== 200 && c !== 206) throw new Error('讀取影片失敗（HTTP ' + c + '）');
  const bytes = res.getContent();
  // 段落長度對不上就停下來，避免把整支檔案或錯的一段送上 YouTube
  if (bytes.length !== end - start + 1) throw new Error('讀取的段落長度不對（要 ' + (end - start + 1) + '，拿到 ' + bytes.length + '）');
  return bytes;
}

// 把影片移到它所在分類資料夾裡的指定子資料夾（已上傳／失敗）
function ytMoveTo_(st, folder, targetName) {
  const file = DriveApp.getFileById(st.fileId);
  const parent = st.parentId ? DriveApp.getFolderById(st.parentId) : folder;
  ytSubFolder_(parent, targetName).addFile(file);
  parent.removeFile(file);
}

// 上傳成功：先移到「已上傳」，再清掉進度，最後通知
function ytFinish_(folder, st) {
  ytMoveTo_(st, folder, YT_UP_DONE_NAME_);
  ytStateClear_();
  setProp_('COVER_WAIT_UNTIL', '0');   // 有新影片上架：下一輪就去換封面，不等一小時
  if (!st.confirm) socYtPub_(socCatName_(st), st.publishAt);   // 2026-12-11：改成在 13:00／22:00 圖卡回報，不逐則通知
}

// 出錯：影片已上傳但移檔失敗，只重試移檔；其他錯誤累計次數，滿 3 次移到「失敗」資料夾
// 2026-12-22：一直卡在同一步（約 1 小時、連續 4 次）會通知，不再默默重試；YouTube 額度用完不算失敗，2 小時後自動再試
function ytOnError_(folder, st, e) {
  const why = netSafe_((e && e.message) || e).slice(0, 300);
  if (!st) {
    ytStuckTell_('挑下一支影片', why);
    return { keepGoing: false, msg: '⚠️ 上傳出錯：' + why };
  }
  if (st.videoId) {
    ytSaveState_(st);
    ytStuckTell_(st.name + '（已上傳到 YouTube，後續整理）', why);
    return { keepGoing: false, msg: '⚠️ ' + st.name + ' 已上傳，但移檔失敗，下次會再試移檔：' + why };
  }
  if (/quota|uploadLimitExceeded|exceeded the number of videos/i.test(why)) {
    st.waitUntil = Date.now() + 2 * 3600 * 1000;
    ytSaveState_(st);
    ytNotify_('⏸️ YouTube 今天的上傳額度用完了，' + st.name + ' 先暫停，額度恢復後會自動接著上傳。');
    return { keepGoing: false, msg: '⏸️ ' + st.name + ' 等 YouTube 額度恢復：' + why };
  }
  st.fails = (st.fails || 0) + 1;
  if (st.fails >= YT_UP_MAX_FAILS_) {
    let moved = true;
    try { ytMoveTo_(st, folder, YT_UP_FAIL_NAME_); } catch (e2) { moved = false; console.error('移到失敗資料夾沒成功（影片可能已被移走或刪除）：' + e2); }
    ytStateClear_();   // 就算搬不動也要清掉進度，不然後面的影片全部卡住
    socLog_('yt', socCatName_(st), 'fail', moved ? '上傳失敗，已移到失敗資料夾' : '上傳失敗，影片檔已不在原位置');
    ytNotify_('⚠️ ' + st.name + ' 連續失敗 ' + st.fails + ' 次，' + (moved ? '已移到「失敗」資料夾。' : '已停止上傳（影片檔不在原來的位置）。') + '\n原因：' + why);
    return { keepGoing: false, msg: '⚠️ ' + st.name + ' 已停止上傳：' + why };
  }
  ytSaveState_(st);
  return { keepGoing: false, msg: '⚠️ ' + st.name + ' 這次出錯（第 ' + st.fails + ' 次），下次會接著試：' + why };
}
// 同一步連續出錯 4 次（每 15 分鐘一次，約 1 小時）才通知；同樣內容 ytNotify_ 一天只送一次
function ytStuckTell_(what, why) {
  const cache = CacheService.getScriptCache(), k = 'ytstuck', n = Number(cache.get(k) || 0) + 1;
  cache.put(k, String(n), 3000);   // 50 分鐘內沒再出錯就歸零
  console.error('上傳卡住第 ' + n + ' 次：' + what + '：' + why);
  if (n >= 4) ytNotify_('⚠️ YouTube 自動上傳卡住了：' + what + '\n會繼續自動重試。原因：' + why);
}

// 這一集的標題、說明、標記：先看清單，沒有再讀劇本檔；都沒有回傳 null（不上傳）
// 解心結：各平台文案（社群文案.json 經 build_jiexinjie.py 合進 plans.json）
function ytJxPlan_(key) { return ytSeriesPlan_(key, 'shen/jiexinjie/plans.json') || {}; }
function ytMetaFor_(key, cat) {
  if (cat && cat.plans === 'jiexinjie') {   // 解心結：標題、說明、標記來自 shen/jiexinjie/plans.json
    const j = ytSeriesPlan_(key, 'shen/jiexinjie/plans.json');
    if (!j) return null;
    return ytFitMeta_(j.title, j.desc, j.tags);
  }
  if (cat && (cat.plans === 'zhenchen' || cat.plans === 'alien')) {
    const z = ytSeriesPlan_(key, cat.plans === 'alien' ? 'recruit/plans.json' : 'recruit/plans.json');
    if (!z) return null;
    return ytFitMeta_(z.title, z.desc, z.tags);
  }
  const plans = titlePlans_();
  let title = plans.ep && plans.ep[key];
  let desc = plans.desc && plans.desc[key];
  let tags = (plans.tags && plans.tags[key]) || [];
  if (key !== 'LONG' && (!title || !desc)) {
    const s = ytPlanFromScript_(key);
    if (s) { title = s.title; desc = s.desc; tags = s.tags; }
  }
  if (!title || !desc) return null;
  if (key === 'LONG') return ytFitMeta_(title, desc, tags);
  return ytFitMeta_(shenTitle_(title), shenSutraDesc_(desc, shenSutraId_()), tags);   // 標題從 EP 開始、說明掛《心經》古梵語（Code.gs）
}
function ytFitMeta_(title, desc, tags) {
  const kept = [];
  let len = 0;
  (tags || []).forEach(t => { if (len + t.length + 1 <= 450) { kept.push(t); len += t.length + 1; } });
  // 神對話、真誠同行的 YouTube 說明都加「（本影片使用 AI 生成）」（2026-12-18 彥彬指示）
  return { title: String(title).slice(0, 100), desc: socAiAdd_({ auto: true }, desc, 4800), tags: kept };
}
// 真誠同行：讀 recruit/plans.json（社群文案也用這份）
function ytZhenchenPlan_(key) { return ytSeriesPlan_(key, 'recruit/plans.json'); }
// 真誠同行、外星人版：讀 GitHub 上各系列的 plans.json（每集的標題、說明、標記，由網頁頁面整理而來）
function ytSeriesPlan_(key, planPath) {
  try {
    const sha = gitMainSha_();
    const res = netFetch_('https://raw.githubusercontent.com/yb131419/Tezhu/' + sha + '/' + planPath, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const j = JSON.parse(res.getContentText('UTF-8') || '{}');
    const e = j[key];
    return e && e.title && e.desc ? e : null;
  } catch (e) { console.error('讀取真誠同行清單失敗：' + e); return null; }
}

// 從 GitHub 上的劇本檔（shen/9x16/EpNN 劇本.md）讀出標題、影片說明與標記；讀不到回傳 null
function ytPlanFromScript_(key) {
  try {
    const sha = gitMainSha_();
    const path = encodeURI('shen/9x16/' + key.replace('EP', 'Ep') + ' 劇本.md');
    const res = netFetch_('https://raw.githubusercontent.com/yb131419/Tezhu/' + sha + '/' + path, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    const md = res.getContentText('UTF-8').replace(/\r/g, '');
    const t = md.match(/\*\*影片標題\*\*[^\n]*\n```\n([^\n]+)\n```/);
    const d = md.match(/\*\*影片說明\*\*[^\n]*\n```\n([\s\S]*?)\n```/);
    if (!t || !d) return null;
    const desc = d[1].trim();
    const last = desc.split('\n').pop() || '';
    const tags = last.split(/\s+/).filter(x => /^#/.test(x)).map(x => x.slice(1));
    const k = md.match(/### TikTok\n```\n([\s\S]*?)\n```/);   // 該集的 TikTok 貼文文案（給使用者貼到 TikTok 用）
    const ig = md.match(/### Instagram\n```\n([\s\S]*?)\n```/);   // 該集的 IG 貼文文案（IG Reels 用）
    const fb = md.match(/### Facebook\n```\n([\s\S]*?)\n```/);   // FB 貼文
    const th = md.match(/### Threads（主串）\n```\n([\s\S]*?)\n```/);   // Threads 主串
    const thr = md.match(/### Threads（第一則回覆）\n```\n([\s\S]*?)\n```/);   // Threads 第一則回覆（放網址與補充）
    const xh = md.match(/### 小紅書\n```\n([\s\S]*?)\n```/);   // 2026-12-19 小紅書文案（手動上傳用）
    const pin = md.match(/\*\*置頂留言\*\*：([^\n]+)/);   // 置頂留言（一行，發布後由頻道留言，彥彬再手動置頂）
    return { title: t[1].trim(), desc: desc, tags: tags, tk: k ? k[1].trim() : '', ig: ig ? ig[1].trim() : '',
      th: th ? th[1].trim() : '', thr: thr ? thr[1].trim() : '', fb: fb ? fb[1].trim() : '', xhs: xh ? xh[1].trim() : '', pin: pin ? pin[1].trim() : '' };
  } catch (e) { console.error('讀取劇本檔失敗：' + e); return null; }
}

function ytLoadState_() {
  try { const s = prop_(YT_UP_STATE_KEY_); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}
function ytSaveState_(st) { setProp_(YT_UP_STATE_KEY_, JSON.stringify(st)); }
function ytStateClear_() { PropertiesService.getScriptProperties().deleteProperty(YT_UP_STATE_KEY_); }
function ytNotedLoad_() {
  try { return JSON.parse(prop_(YT_UP_NOTED_KEY_) || '[]'); } catch (e) { return []; }
}
function ytNotedSave_(arr) { setProp_(YT_UP_NOTED_KEY_, JSON.stringify(arr.slice(-50))); }

function ytUpErr_(res) {
  try {
    const j = JSON.parse(res.getContentText() || '{}');
    return (j.error && j.error.message) || ('HTTP ' + res.getResponseCode());
  } catch (e) { return 'HTTP ' + res.getResponseCode(); }
}

// 傳到使用者的 LINE 與 Telegram（沒設定的就略過）
function ytNotify_(text, quiet) {
  // 2026-12-22 減少無意義通知：例行資訊（ℹ️、例行完成）只寫紀錄不推播；失敗、需要決定的才推
  if (quiet || String(text).indexOf('ℹ️') === 0) { console.log(text); return; }
  // 2026-12-22 同一件事一天只通知一次（例如「放在根目錄」「沒有分類」每 15 分鐘會出現一次，之前會一直洗版）
  try {
    const day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    let seen = {}; try { seen = JSON.parse(prop_('YT_NOTIFY_SEEN') || '{}'); } catch (e) { seen = {}; }
    if (seen.day !== day) seen = { day: day, keys: [] };
    const key = String(text).slice(0, 80);
    if (seen.keys.indexOf(key) >= 0) { console.log('今天已通知過，略過：' + key); return; }
    seen.keys.push(key); seen.keys = seen.keys.slice(-200);
    setProp_('YT_NOTIFY_SEEN', JSON.stringify(seen));
  } catch (e) { console.error('通知去重失敗：' + e); }
  if (nightCanWait_(text) && nightHold_(text)) return;   // Quiet.gs：23:00–08:00 的一般通知留到早上
  // 2026-12-23 彥彬「停在發佈的那一則就好」：例行成功通知（✅ 📤 🎉 開頭）不推 LINE，只走 Telegram；
  // 失敗、需要他決定或動手的事照舊推 LINE。影片發佈結果由「全平台發佈回報」圖卡負責，不經過這裡。
  const okOnly = /^(✅|📤|🎉)/.test(String(text));
  if (!okOnly) { try { const uid = prop_('OWNER_USER_ID'); if (uid) lineApi_('push', { to: uid, messages: withQuick_([{ type: 'text', text: String(text).slice(0, 5000) }]) }, { noFallback: true, allow: true, tier: 'must' }); } catch (e) { console.error('LINE 通知失敗：' + e); } }
  else console.log('例行成功通知不推 LINE：' + String(text).slice(0, 120));
  try { const tg = prop_('TG_OWNER_CHAT_ID'); if (tg) tgSend_(tg, text); } catch (e) { console.error('Telegram 通知失敗：' + e); }
}

/* ---- 置頂留言（2026-12-09）：神對話影片在 YouTube 公開的時間到了，頻道自動發一則劇本的「置頂留言」。
   YouTube API 沒有置頂功能，所以只留言，置頂由彥彬在 YouTube App 手動按。
   佇列存在 YT_PIN_QUEUE，每次 ytUploadNow（每 15 分鐘）檢查；失敗重試 2 次，都失敗就通知。 */
const YT_PIN_QUEUE_KEY_ = 'YT_PIN_QUEUE';
// 2027-01-02 彥彬「每一個影片上架後留言都要加上、並且檢查」：所有系列都留言；文字取各系列劇本／計畫的最後一個問句
function ytPinQueue_(st) {
  if (!st.publishAt || !st.videoId || !st.epKey) return;
  const text = ytAutoCommentText_(st);
  if (!text) { ytNotify_('⚠️ ' + st.name + ' 找不到留言文字，這支不會自動留言，請手動留言。'); return; }
  let q = []; try { q = JSON.parse(prop_(YT_PIN_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  q.push({ vid: st.videoId, at: Date.parse(st.publishAt), text: text, name: socCatName_(st), title: st.title || socCatName_(st), n: 0 });
  setProp_(YT_PIN_QUEUE_KEY_, JSON.stringify(q));
}
function ytAutoCommentText_(st) {
  if (st.coverDir === 'shen') { const s = ytPlanFromScript_(st.epKey) || {}; return s.pin || ''; }
  const p = st.coverDir === 'jiexinjie' ? ytJxPlan_(st.epKey) : st.coverDir === 'alien' ? ytSeriesPlan_(st.epKey, 'recruit/plans.json') : null;
  const qs = String((p && p.desc) || '').split('\n').map(l => l.trim()).filter(l => /[？?]$/.test(l));
  return qs.length ? qs[qs.length - 1] : '';
}
const YT_CHANNEL_ID_ = 'UCE4E-lnj5eEvFy2l-Ut-NHQ';
function ytPinHasOwn_(videoId) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&maxResults=100&order=time&videoId=' + encodeURIComponent(videoId), {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error(ytUpErr_(res));
  return (JSON.parse(res.getContentText() || '{}').items || []).some(it => {
    const c = it.snippet && it.snippet.topLevelComment && it.snippet.topLevelComment.snippet;
    return !!c && !!c.authorChannelId && c.authorChannelId.value === YT_CHANNEL_ID_;
  });
}
// 回傳留言編號：'' 表示已有頻道留言（略過），有編號表示送出成功。送出後不重貼；讀回確認由 ytPinRunQueue_ 稍後做。
function ytPinPost_(videoId, text) {
  if (ytPinHasOwn_(videoId)) return '';   // 已有頻道留言就不重複留
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ snippet: { videoId: videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
  });
  if (res.getResponseCode() !== 200) throw new Error(ytUpErr_(res));
  return String((JSON.parse(res.getContentText() || '{}') || {}).id || 'sent');
}
function ytPinHasCommentId_(videoId, id) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=id&maxResults=100&order=time&videoId=' + encodeURIComponent(videoId), {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error(ytUpErr_(res));
  return (JSON.parse(res.getContentText() || '{}').items || []).some(it => it.id === id);
}
// 2027-01-02 彥彬按卡片「確認修改」：補上 5 支舊影片的頻道留言（一次性，已有頻道留言的會略過）
function ytBackfillComments_() {
  const items = [
    ['LBiLs4Dtg98', '你也有等了很久、還沒說出口的話嗎？留言告訴我。'],
    ['_q1k9zfSY44', '你上次買了沒拆的東西，是什麼？留言告訴我。'],
    ['VqTolgO5-XY', '你有沒有一樣東西，捨不得放手？留言告訴我。'],
    ['d-miC-PO1Ds', '今年辛苦了，你願意對自己說一句話嗎？留言告訴我。'],
    ['Ud4YCiYZbMk', '你現在睡得好嗎？留言告訴我。'],
  ];
  const failed = [];
  items.forEach(([vid, text]) => { try { ytPinPost_(vid, text); } catch (e) { failed.push(vid + '：' + String((e && e.message) || e).slice(0, 80)); } });
  if (failed.length) ytNotify_('⚠️ 補留言有 ' + failed.length + ' 支沒貼上，請手動留言：\n' + failed.join('\n'));
}
function ytPinRunQueue_() {
  if (!prop_('YT_BACKFILL_20270102')) { setProp_('YT_BACKFILL_20270102', '1'); ytBackfillComments_(); }   // 一次性，之後不再執行
  let q = []; try { q = JSON.parse(prop_(YT_PIN_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  if (!q.length) return;
  const now = Date.now();
  const keep = [];
  q.forEach(item => {
    // 已送出的：隔 15 分鐘以上再讀回確認；查得到就完成，查不到也不重貼，連續 3 次查不到才通知
    if (item.id) {
      if (now - (item.vAt || 0) < 15 * 60 * 1000) { keep.push(item); return; }
      let seen = false;
      try { seen = ytPinHasCommentId_(item.vid, item.id); } catch (e) { seen = false; }
      if (seen) { socLog_('yt', item.name, 'ok', '留言已確認看得到'); return; }
      item.v = (item.v || 0) + 1; item.vAt = now;
      if (item.v >= 3) ytNotify_('⚠️ ' + item.title + ' 的留言送出後一直讀不到，請到 YouTube 確認。');
      else keep.push(item);
      return;
    }
    if (item.at > now) { keep.push(item); return; }
    try {
      const id = ytPinPost_(item.vid, item.text);
      if (id) { item.id = id; item.vAt = now; keep.push(item); socLog_('yt', item.name, 'ok', '留言已送出，等讀回確認'); }
    } catch (e) {
      item.n = (item.n || 0) + 1;
      if (item.n >= 3) ytNotify_('⚠️ ' + item.title + ' 的留言沒有送出，請到 YouTube 確認。原因：' + String((e && e.message) || e).slice(0, 120));
      else keep.push(item);
    }
  });
  setProp_(YT_PIN_QUEUE_KEY_, JSON.stringify(keep));
}

/* ---- TikTok 同步（2026-12-09）：YouTube 上傳成功的影片，同一支送到 TikTok（先試直接發佈，不行就送草稿匣）。
   草稿匣 API 不能帶文案，所以文案（該集劇本的 ### TikTok 區塊）會在通知裡附上，請在 TikTok 貼上再發佈。
   時間太緊（接近 Apps Script 6 分鐘上限）就先排進 TK_QUEUE，下一次 ytUploadNow 再送。 */
const YT_TK_QUEUE_KEY_ = 'TK_QUEUE';
function ytTikTokCaption_(st) {
  let cap = '';
  try { if (st.epKey && st.coverDir === 'shen') { const s = ytPlanFromScript_(st.epKey); cap = s && s.tk || ''; } } catch (e) { cap = ''; }
  try { if (!cap && st.epKey && st.coverDir === 'jiexinjie') cap = ytJxPlan_(st.epKey).tk || ''; } catch (e) { cap = ''; }
  try { if (!cap && st.epKey && st.coverDir === 'alien') { const a = ytSeriesPlan_(st.epKey, 'recruit/plans.json'); cap = a ? [a.title, (a.tags || []).map(t => '#' + t).join(' ')].filter(Boolean).join('\n') : ''; } } catch (e) { cap = ''; }
  if (!cap) cap = [st.title, (st.tags || []).map(t => '#' + t).join(' ')].filter(Boolean).join('\n');
  return cap;
}
function ytTikTokQueue_(st, started) {
  if (!prop_('TK_REFRESH')) return;   // TikTok 還沒連結：不排隊，通知裡會提醒
  const item = { id: st.fileId, name: socCatName_(st), cap: ytTikTokCaption_(st), publishAt: st.publishAt || '' };
  if (Date.now() - started > 2.5 * 60 * 1000) {   // 時間不夠：排進佇列，下一次再送
    let q = []; try { q = JSON.parse(prop_(YT_TK_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
    q.push(item); setProp_(YT_TK_QUEUE_KEY_, JSON.stringify(q));
    return;
  }
  ytTikTokSendOne_(item);
}
// 2026-12-10 彥彬問「TK 怎麼沒有到收件夾」：原本送失敗就丟掉、也沒有紀錄。
// 改成：每次送都記在試算表「TikTok紀錄」分頁；失敗會排回佇列自動重試（TikTok 24 小時上限／草稿太多：6 小時後再試，最多 4 次；其他錯誤 30 分鐘後再試，最多 3 次）。
// 送成功的記在 TK_DONE，同一支不會重複送（EP41 的一次性補送除外）。
const YT_TK_DONE_KEY_ = 'TK_DONE';
function ytTkDone_() { try { return JSON.parse(prop_(YT_TK_DONE_KEY_) || '[]'); } catch (e) { return []; } }
function ytTkLog_(item, mode, result) {
  try {
    const ss = ss_(), sh = ss.getSheetByName('TikTok紀錄') || ss.insertSheet('TikTok紀錄');
    if (sh.getLastRow() === 0) sh.appendRow(['時間（台北）', '影片', '第幾次', '方式', '結果']);
    sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), item.name, (item.tries || 0) + 1,
      mode === 'draft' ? '草稿匣' : mode === 'publish' ? '直接發佈（僅自己可見）' : '', result]);
  } catch (e) { console.error('TikTok 紀錄寫入失敗：' + e); }
}
// 2026-12-22 彥彬選「是，每集自動排定」：TikTok 與小紅書每集由小莫排定公開，時間與該集 YouTube 相同；每集只排一次，排之前先查重複。
// 程式仍不直接呼叫 TikTok 發佈 API，只開小莫任務單；小莫排定後回報。
function ytTikTokSendOne_(item) {
  if (!item.redo && ytTkDone_().indexOf(item.id) >= 0) return;   // 已經開過單，不重複
  try {
    museTkTaskCard_({ fileId: item.id, name: item.name, caption: item.cap, publishAt: item.publishAt });
    const d = ytTkDone_(); if (d.indexOf(item.id) < 0) { d.push(item.id); setProp_(YT_TK_DONE_KEY_, JSON.stringify(d.slice(-100))); }
    socLog_('tk', item.name, 'wait', '待小莫處理');
  } catch (e) {
    const why = String(e && e.message || e).slice(0, 200);
    ytNotify_('⚠️ ' + item.name + ' 的 TikTok 小莫任務單開單失敗：' + why + '\n（YouTube 已正常上傳）');
  }
}
// 2026-12-22 改為自動排定：任務單說明小莫到 TikTok 網頁版排定公開，時間與該集 YouTube 相同（publishAt），只排一次、排前先查重複。
// 小莫只在排定失敗、需要登入或掃碼、審核沒過時通知彥彬。
function museAutoSchedLines_(plat, publishAt, ytLink) {
  // 彥彬只同意「每集影片」自動排定；沒有 YouTube 公開時間的（「TK影片」「發社群」手動傳的影片）一律只存草稿，由彥彬自己發布。
  if (!publishAt) return [
    '- 目標：到' + plat + '網頁版，把這支影片存成草稿（不發布、不排定），附草稿頁截圖回報。',
    '- 規則：',
    '  1. 只存草稿，不按「發布」、不設定排程。這不是每集影片，發布由彥彬自己按。',
    '  2. 不登入其他帳號，帳密由彥彬本人在小莫裡登入，不進任務單。',
    '  3. 不提佛；文案不放網址。',
    '- 驗收：草稿存好後，附草稿頁截圖存進「回報」資料夾，寫明檔名與時間。',
    '- 回報格式：已存草稿（是／否）、截圖檔名；失敗就寫原因。',
  ];
  const when = '排定公開時間：' + publishAt + '（台北時間，與該集 YouTube 公開時間相同）';
  return [
    '- 目標：到' + plat + '網頁版，把這支影片排定公開（不是存草稿），附排定頁截圖回報。',
    '- ' + when,
    ytLink ? '- YouTube 連結：' + ytLink : '',
    '- 規則：',
    '  1. 每集只排一次。排之前先查「' + plat + '」的排程或內容列表，若這集已經排好，就不再排，直接回報「已存在」。',
    '  2. 只有排定失敗、需要登入或掃碼、審核沒過，才通知彥彬；其他小進度不回報。',
    '  3. 不登入其他帳號，帳密由彥彬本人在小莫裡登入，不進任務單。',
    '  4. 不提佛；文案不放網址（小紅書外部連結會降低觸及）。',
    '- 驗收：排定好後，附排定頁截圖存進「回報」資料夾，寫明檔名、排定時間與時間。',
    '- 回報格式：已排定（是／否）、排定時間、截圖檔名；失敗就寫原因。',
  ].filter(x => x !== '');
}
// TikTok 小莫任務單（2026-12-19 起，2026-12-22 改為自動排定）：在雲端硬碟「Muse交接／任務單」開一張【待執行】單，
// 內含影片連結與 TikTok 文案；小莫到 TikTok 網頁版排定公開。
function museTkTaskCard_(st) {
  const root = DriveApp.getFolderById(MUSE_HANDOFF_FOLDER_ID_);
  const it = root.getFoldersByName('任務單');
  if (!it.hasNext()) throw new Error('找不到「任務單」資料夾');
  const tasks = it.next();
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd');
  const label = String(st.name || st.fileId).replace(/[\\\/:*?"<>|]/g, '');
  const title = '【待執行】' + today + '-TikTok-' + label + '.md';
  const cap = String(st.caption || '').trim();
  if (!cap) { ytNotify_('⚠️ ' + (st.name || st.fileId) + ' 還沒有 TikTok 文案，先不開小莫任務單，請補上文案後再開。'); return; }
  const body = [
    '# 任務單：' + (st.name || st.fileId) + ' TikTok ' + (st.publishAt ? '排定公開' : '存草稿'),
    '',
    '狀態：【待執行】（由小乖自動開單，' + (st.videoId ? '影片已上傳 YouTube' : '影片來源見下方') + '）',
    '',
    '- 影片檔（雲端硬碟）：https://drive.google.com/file/d/' + st.fileId + '/view',
    st.videoId ? '- YouTube 連結（公開時間前是私人）：https://youtu.be/' + st.videoId : '',
    '',
    '## TikTok 文案（直接複製貼上）',
    '```',
    cap,
    '```',
    '',
    ...museAutoSchedLines_('TikTok', st.publishAt, null),
    ''
  ].filter(x => x !== '').join('\n');
  tasks.createFile(title, body, 'text/markdown');
  console.log('已開 TikTok 任務單：' + title);
}
// 每次檢查時把排隊中、時間到了的 TikTok 送出（一次最多 3 支，避免超時）
function ytTikTokRunQueue_() {
  let q = []; try { q = JSON.parse(prop_(YT_TK_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  if (!q.length) return;
  if (!prop_('TK_REFRESH')) { setProp_(YT_TK_QUEUE_KEY_, '[]'); ytNotify_('⚠️ TikTok 還沒連結，排隊的 ' + q.length + ' 支先沒送。打「TK設定」連結後再說。'); return; }
  const now = Date.now(), ready = [], wait = [];
  q.forEach(x => ((!x.after || x.after <= now) && ready.length < 3 ? ready : wait).push(x));
  if (!ready.length) return;
  setProp_(YT_TK_QUEUE_KEY_, JSON.stringify(wait));   // 先存「還沒到時間」的；送失敗的會由 ytTikTokSendOne_ 自己排回去
  ready.forEach(ytTikTokSendOne_);
}
// 一次性補送（2026-12-10 彥彬問「TK 怎麼沒有到收件夾」）：12/9 晚上之後傳上 YouTube、但沒送到 TikTok 的影片，
// 等 TikTok 24 小時上限過了（12/11 05:30 後）排進佇列補送。EP41 已有自己的補送，這裡跳過。
function ytTkBackfillOnce_() {
  const tag = 'tk-backfill-2026-12-11';
  if (prop_('TK_BACKFILL_ONCE') === tag) return;
  if (Date.now() < Date.parse('2026-12-11T05:30:00+08:00')) return;
  setProp_('TK_BACKFILL_ONCE', tag);
  const done = ytTkDone_(), found = [];
  const it = DriveApp.searchFiles('createdDate > "2026-12-09T12:00:00" and mimeType contains "video/" and trashed = false');
  while (it.hasNext()) {
    const f = it.next(), ep = ytEpKey_(f.getName());
    if (!ep || ep === 'EP41' || done.indexOf(f.getId()) >= 0) continue;
    const ps = f.getParents(); if (!ps.hasNext()) continue;
    const up = ps.next(); if (up.getName() !== YT_UP_DONE_NAME_) continue;
    const cp = up.getParents(); if (!cp.hasNext()) continue;
    const cat = ytCatOf_(cp.next().getName()); if (!cat) continue;
    const st = { fileId: f.getId(), name: f.getName(), epKey: ep, coverDir: YT_UP_CATS_[cat].plans, title: f.getName().replace(/\.[^.]+$/, ''), tags: [] };
    found.push({ id: st.fileId, name: socCatName_(st), cap: ytTikTokCaption_(st) });
  }
  if (!found.length) return;
  let q = []; try { q = JSON.parse(prop_(YT_TK_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  found.forEach(x => { if (!q.some(y => y.id === x.id)) q.push(x); });
  setProp_(YT_TK_QUEUE_KEY_, JSON.stringify(q));
  ytNotify_('🎵 TikTok 補送：' + found.map(x => x.name).join('、') + ' 已排進佇列，接下來會一支一支送。', true);
}

/* ---- IG Reels 同步（2026-12-09）：影片在 YouTube 排定的公開時間到了，同一支影片也發到 IG Reels。
   時間跟 YouTube 的 publishAt 一樣（每 15 分鐘檢查一次，最晚會慢 15 分鐘）；文案用劇本的 ### Instagram 區塊。
   排隊存在 IG_YT_QUEUE，發文本身交給 Code.gs 的 IG_JOB（igJob）處理。 */
const YT_IG_QUEUE_KEY_ = 'IG_YT_QUEUE';
// 去重（2026-12-10）：同一支影片、同一個平台只發一次。已發成功的記在 IG_YT_DONE；佇列裡已經有的不重複排。
const YT_IG_DONE_KEY_ = 'IG_YT_DONE';
function ytIgKey_(p, id) { return p + ':' + id; }
function ytIgDone_() { try { return JSON.parse(prop_(YT_IG_DONE_KEY_) || '[]'); } catch (e) { return []; } }
function ytIgMarkDone_(p, id) {
  const d = ytIgDone_(), k = ytIgKey_(p, id);
  if (d.indexOf(k) < 0) { d.push(k); setProp_(YT_IG_DONE_KEY_, JSON.stringify(d.slice(-100))); }
}
// 2026-12-19 修正（A）：失敗的重試插到佇列最前面（原本排最後，會等前面全部發完才輪到，今晚 EP50 IG 因此拖到 22:55）
function ytIgPushFront_(q, item) {
  const k = ytIgKey_(item.p, item.id);
  if (ytIgDone_().indexOf(k) >= 0) return false;
  if (q.some(x => ytIgKey_(x.p, x.id) === k)) return false;
  q.unshift(item);
  return true;
}
// 放進佇列前檢查：已發過、或佇列裡已經有同一支同一平台，就不放
function ytIgPush_(q, item) {
  const k = ytIgKey_(item.p, item.id);
  if (ytIgDone_().indexOf(k) >= 0) return false;
  if (q.some(x => ytIgKey_(x.p, x.id) === k)) return false;
  q.push(item);
  return true;
}
// 這一集、這個平台要發的文案（IG 用 ### Instagram；Threads 主串用 ### Threads（主串），回覆用 ### Threads（第一則回覆））
function ytSocCaps_(st) {
  const out = { ig: '', th: '', thr: '', fb: '', xhs: '' };
  try {
    if (st.epKey && st.coverDir === 'shen') { const s = ytPlanFromScript_(st.epKey) || {}; out.ig = s.ig || ''; out.th = s.th || ''; out.thr = s.thr || ''; out.fb = s.fb || ''; out.xhs = s.xhs || ''; }
    if (st.epKey && st.coverDir === 'zhenchen') { const z = ytZhenchenPlan_(st.epKey) || {}; out.ig = z.ig || ''; out.th = z.th || ''; out.thr = z.thr || ''; out.fb = z.fb || ''; out.xhs = z.xhs || ''; }
    if (st.epKey && st.coverDir === 'alien') { const a = ytSeriesPlan_(st.epKey, 'recruit/plans.json') || {}; out.ig = a.ig || ''; out.th = a.th || ''; out.thr = a.thr || ''; out.fb = a.fb || ''; out.xhs = a.xhs || ''; }   // 外星人版（2026-12-13）
    if (st.epKey && st.coverDir === 'jiexinjie') { const j = ytJxPlan_(st.epKey); out.ig = j.ig || ''; out.th = j.th || ''; out.fb = j.fb || ''; out.xhs = j.xhs || ''; }   // 解心結（2027-01-01）
  } catch (e) { console.error('讀取社群文案失敗：' + e); }
  const fallback = [st.title, (st.tags || []).map(t => '#' + t).join(' ')].filter(Boolean).join('\n\n');
  if (!out.ig) out.ig = fallback;
  if (!out.th) out.th = st.title || fallback;
  return out;
}
/* ---- 小紅書（2026-12-19 使用者選「先做文案加手動上傳」）：不碰小紅書 API。
   影片已在雲端硬碟，這裡把小紅書版文案（沿用 IG 寫法，加標籤）與影片連結通知彥彬，由他手動上傳。
   每支影片只通知一次（XHS_NOTED 記已通知的檔案 ID）。 */
const XHS_NOTED_KEY_ = 'XHS_NOTED';
function ytXhsNotice_(st, caps) {
  try {
    const done = JSON.parse(prop_(XHS_NOTED_KEY_) || '[]');
    if (done.indexOf(st.fileId) >= 0) return;
    const tags = (st.tags || []).slice(0, 5).map(t => '#' + String(t).replace(/^#/, '')).join(' ');
    const body = String((caps && caps.ig) || st.title || '').replace(/\n{3,}/g, '\n\n').trim();
    const copy = ((caps && caps.xhs) || [String(st.title || '').trim(), body, tags].filter(Boolean).join('\n\n')).slice(0, 1000);
    ytNotify_('📕 小紅書待手動上傳：' + (st.name || st.title || '') + '\n'
      + '影片：https://drive.google.com/file/d/' + st.fileId + '/view\n'
      + '發佈時間：' + Utilities.formatDate(new Date(st.publishAt), TZ, 'MM/dd HH:mm') + '（排定）\n\n'
      + '文案（可複製）：\n' + copy);
    done.push(st.fileId);
    setProp_(XHS_NOTED_KEY_, JSON.stringify(done.slice(-300)));
  } catch (e) { console.error('小紅書通知失敗：' + e); }
}
// 2026-12-19 彥彬指示：FB 第一則留言放播放清單網址（神對話用心經清單，其他用該系列自己的清單）
function ytFbCommentText_(st) {
  try {
    if (st.coverDir === 'shen') return '心經播放清單：https://youtube.com/playlist?list=PLNKdwy1idVEM';
    const cat = socCatName_(st);
    const pl = (YT_UP_CATS_[cat] || {}).playlist;
    if (!pl) return '';
    const id = ytPlaylistId_(cat, pl);
    return id ? '播放清單：https://youtube.com/playlist?list=' + id : '';
  } catch (e) { console.error('FB 留言播放清單失敗：' + e); return ''; }
}
function ytIgQueue_(st, only) {
  if (!st.publishAt) return;   // 沒有排定時間（不是神對話／真誠同行）就不發
  const caps = ytSocCaps_(st);
  const at = Date.parse(st.publishAt);
  const plats = [];
  if (SOC.ig.ok() && (!only || only === 'ig')) plats.push({ p: 'ig', id: st.fileId, cap: caps.ig, at: at, name: socCatName_(st) });
  if (SOC.th.ok() && (!only || only === 'th')) plats.push({ p: 'th', id: st.fileId, cap: caps.th, thr: caps.thr, at: at, name: socCatName_(st) });
  if (SOC.fb.ok() && (!only || only === 'fb')) plats.push({ p: 'fb', id: st.fileId, cap: caps.fb || caps.ig, at: at, name: socCatName_(st), fbc: ytFbCommentText_(st) });
  if (!plats.length) { ytNotify_('ℹ️ IG、Threads、FB 都還沒設定好，' + st.name + ' 這支先不發社群（YouTube 正常上傳）。'); return; }
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  const added = plats.filter(x => ytIgPush_(q, x));
  setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  if (!added.length) return;   // 都已經發過或已在排隊，不重複
}
// 只重發 EP41 的 IG Reels 與 TikTok（2026-12-09）：在編輯器執行「ytIgRetryEp41」一次。
// 發文失敗的原因會直接用 LINE／Telegram 通知（例如「這次都沒發出去：IG：…」）。
function ytIgRetryEp41() { return ytRetryEp41_('ig'); }
function ytFbRetryEp41() { return ytRetryEp41_('fb'); }
function ytRetryEp41_(only) {
  const EP = 'EP41';
  const files = [];
  const it = DriveApp.searchFiles('title contains "' + EP + '" and trashed = false');
  while (it.hasNext()) { const f = it.next(); if (/^video\//.test(f.getMimeType()) && ytEpKey_(f.getName()) === EP) files.push(f); }
  if (!files.length) { ytNotify_('⚠️ 找不到 ' + EP + ' 的影片檔，IG 沒有重發。'); return '找不到影片'; }
  const f = files[0];
  let cat = '', dir = f.getParents().hasNext() ? f.getParents().next() : null;
  for (let i = 0; i < 4 && dir && !cat; i++) { cat = ytCatOf_(dir.getName()); const ps = dir.getParents(); dir = ps.hasNext() ? ps.next() : null; }
  if (!cat) { ytNotify_('⚠️ ' + f.getName() + ' 不在神對話或真誠同行資料夾裡，IG 沒有重發。'); return '分類不對'; }
  const st = { fileId: f.getId(), name: f.getName(), epKey: EP, coverDir: YT_UP_CATS_[cat].plans, title: '', tags: [],
    publishAt: Utilities.formatDate(new Date(), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00") };
  ytIgQueue_(st, only);
  if (only === 'ig') ytTikTokSendOne_({ id: st.fileId, name: socCatName_(st), cap: ytTikTokCaption_(st), redo: true });   // 上次 TikTok 因記憶體不足沒送出，這次一併補送
  return '已排入 ' + only + ' 重發';
}
// 只補送 EP41 的 TikTok（2026-12-09）：在編輯器執行「ytTikTokRetryEp41」一次（不會重發 IG，避免重複）。
// 2026-12-10 彥彬要 EP41 再補送一次 TikTok：排進 TikTok 佇列一次（只做一次）
function ytTkRedoOnce_() {
  const tag = 'tk-ep41-2026-12-11';   // 12-10 那次撞到 TikTok 24 小時上限，改成 12/11 05:00 後再送一次
  if (prop_('TK_REDO_ONCE') === tag) return;
  if (Date.now() < Date.parse('2026-12-11T05:00:00+08:00')) return;
  setProp_('TK_REDO_ONCE', tag);
  const it = DriveApp.searchFiles('title contains "EP41" and trashed = false');
  let f = null;
  while (it.hasNext() && !f) { const x = it.next(); if (/^video\//.test(x.getMimeType()) && ytEpKey_(x.getName()) === 'EP41') f = x; }
  if (!f) { ytNotify_('⚠️ 找不到 EP41 的影片檔，TikTok 沒有補送。'); return; }
  const st = { fileId: f.getId(), name: f.getName(), epKey: 'EP41', coverDir: 'shen', title: '', tags: [] };
  let q = []; try { q = JSON.parse(prop_(YT_TK_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  q.push({ id: st.fileId, name: socCatName_(st), cap: ytTikTokCaption_(st), redo: true });
  setProp_(YT_TK_QUEUE_KEY_, JSON.stringify(q));
}
function ytTikTokRetryEp41() {
  const EP = 'EP41';
  const files = [];
  const it = DriveApp.searchFiles('title contains "' + EP + '" and trashed = false');
  while (it.hasNext()) { const f = it.next(); if (/^video\//.test(f.getMimeType()) && ytEpKey_(f.getName()) === EP) files.push(f); }
  if (!files.length) { ytNotify_('⚠️ 找不到 ' + EP + ' 的影片檔，TikTok 沒有補送。'); return '找不到影片'; }
  const f = files[0];
  const st = { fileId: f.getId(), name: f.getName(), epKey: EP, coverDir: 'shen', title: '', tags: [] };
  ytTikTokSendOne_({ id: st.fileId, name: socCatName_(st), cap: ytTikTokCaption_(st), redo: true });
  return 'TikTok 已送出';
}
// 一次性補發（2026-12-09）：影片在 IG 同步功能上線前就傳到 YouTube 的，不會自動排進 IG／Threads。
// 在 Apps Script 編輯器選「ytIgBackfill」按「執行」一次，會找出 EP41 的影片，排進 IG／Threads 佇列；
// 之後 15 分鐘內會發出（或手動執行 ytUploadNow 立刻發）。已經發過的平台不會重複發（只看佇列）。
function ytIgBackfill() {
  const EP = 'EP41';
  const files = [];
  const it = DriveApp.searchFiles('title contains "' + EP + '" and trashed = false');
  while (it.hasNext()) {
    const f = it.next();
    if (!/^video\//.test(f.getMimeType())) continue;
    if (ytEpKey_(f.getName()) !== EP) continue;
    files.push(f);
  }
  if (!files.length) { ytNotify_('⚠️ 找不到 ' + EP + ' 的影片檔（雲端硬碟搜尋不到），沒有補發到 IG。'); return '找不到影片'; }
  const f = files[0];
  // 從所在資料夾往上找分類（神對話／真誠同行）
  let cat = '', dir = f.getParents().hasNext() ? f.getParents().next() : null;
  for (let i = 0; i < 4 && dir && !cat; i++) {
    cat = ytCatOf_(dir.getName());
    const ps = dir.getParents();
    dir = ps.hasNext() ? ps.next() : null;
  }
  if (!cat) { ytNotify_('⚠️ ' + f.getName() + ' 不在神對話或真誠同行資料夾裡，沒有補發到 IG。'); return '分類不對'; }
  const st = { fileId: f.getId(), name: f.getName(), epKey: EP, coverDir: YT_UP_CATS_[cat].plans, title: '', tags: [],
    publishAt: Utilities.formatDate(new Date(), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00") };   // 台北時間（ytPubText_ 用字串前 16 碼取時間，不能用 UTC）
  ytIgQueue_(st);
  const q = []; try { q.push(...JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]')); } catch (e) { /* 忽略 */ }
  return '已排入補發：' + q.filter(x => x.id === st.fileId).map(x => x.p).join('、');
}
// 補發 Threads 第一則回覆（2026-12-09）：主串已經發出、第一則回覆沒有發出時，在編輯器執行一次。
// 主串文字要跟劇本「Threads（主串）」一樣才會對上；已經有回覆就不重複發。
function threadsFixReply() {
  const EP = 'EP41';
  const z = ytPlanFromScript_(EP) || {};
  const main = String(z.th || '').trim(), rp = String(z.thr || '').trim();
  if (!main || !rp) { ytNotify_('⚠️ 劇本裡找不到 ' + EP + ' 的 Threads 文案，沒有補回覆。'); return '沒有文案'; }
  const th = prop_('TH_USER');
  const list = thCall_('get', th + '/threads', { fields: 'id,text', limit: 25 });
  const post = (list.data || []).filter(p => String(p.text || '').trim() === main)[0];
  if (!post) { ytNotify_('⚠️ 找不到 ' + EP + ' 的 Threads 主串，沒有補回覆。'); return '找不到主串'; }
  let rep;
  try { rep = thCall_('get', post.id + '/replies', { fields: 'id,text' }); }
  catch (e) { ytNotify_('⚠️ 無法確認 ' + EP + ' 的 Threads 是否已有回覆，為了不重複發，這次先不補：' + String(e.message).slice(0, 160)); return '無法確認'; }
  if ((rep.data || []).length) { ytNotify_(EP + ' 的 Threads 第一則回覆已經有了，不用補。', true); return '已有回覆'; }
  const rc = thCall_('post', th + '/threads', { media_type: 'TEXT', text: thText_(rp), reply_to_id: post.id });
  thCall_('post', th + '/threads_publish', { creation_id: rc.id });
  ytNotify_('✅ ' + EP + ' 的 Threads 第一則回覆已補上。', true);
  return '已補上';
}
// 一次性（2026-12-13）：若熙版真誠同行 EP01–EP08 劇本刪除前，完整備份到試算表「神對話劇本歷史」分頁（從刪除前的 commit 讀）
const YT_ZC_BACKUP_SHA_ = 'dbf13d3f52d609c556620f0f3b20df1579938939';
function ytZhenchenBackupOnce_() {
  if (prop_('ZC_BACKUP') === YT_ZC_BACKUP_SHA_) return;
  const sh = ss_().getSheetByName('神對話劇本歷史');
  if (!sh) return;
  const rows = [];
  for (let n = 1; n <= 8; n++) {
    const ep = 'EP' + ('0' + n).slice(-2);
    const res = netFetch_('https://raw.githubusercontent.com/yb131419/Tezhu/' + YT_ZC_BACKUP_SHA_ + '/recruit/' + ep + '.html', { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error(ep + ' 讀不到（HTTP ' + res.getResponseCode() + '）');
    const m = res.getContentText('UTF-8').match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/);
    const plain = m ? m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&') : '';
    const pin = (plain.match(/置頂留言\n(.+)/) || [])[1] || '';
    rows.push(['2026-12-13', '真誠同行 ' + ep, '若熙版備份（停用）', plain.split('\n')[0], '', pin,
      '使用者指示「原本的真誠同行劇本刪除，用外星人全面取代」；這是刪除前的完整劇本備份（已上架影片不刪）', '', plain.slice(0, 45000), '', 'recruit/' + ep + '.html（' + YT_ZC_BACKUP_SHA_.slice(0, 7) + '）']);
  }
  sheetAppend_(sh, rows);
  setProp_('ZC_BACKUP', YT_ZC_BACKUP_SHA_);
}
// 一次性（2026-12-13 使用者指示「原本的真誠同行劇本刪除，用外星人全面取代」）：已上傳的外星人版影片（標題有「外星人版 EPxx」），
// 標題、說明、標記改成 recruit/plans.json 的「真誠同行 EPxx」，並加進真誠同行播放清單（已在清單就不重複加）
const YT_ALIEN_RENAME_TAG_ = 'alien-to-zhenchen-2026-12-13';
function ytAlienRetitleOnce_() {
  if (prop_('ALIEN_RENAME') === YT_ALIEN_RENAME_TAG_) return;
  setProp_('ALIEN_RENAME', YT_ALIEN_RENAME_TAG_);
  const auth = { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  const get = url => { const r = UrlFetchApp.fetch(url, auth); if (r.getResponseCode() !== 200) throw new Error(ytUpErr_(r)); return JSON.parse(r.getContentText() || '{}'); };
  const up = ((((get('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true').items || [])[0] || {}).contentDetails || {}).relatedPlaylists || {}).uploads;
  if (!up) return;
  const items = get('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(up)).items || [];
  const plId = ytPlaylistId_('真誠同行', YT_UP_CATS_['真誠同行'].playlist);
  let have = [];
  try { have = (get('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(plId)).items || []).map(it => ((it.snippet || {}).resourceId || {}).videoId); } catch (e) { have = []; }
  const done = [];
  items.forEach(it => {
    const sn = it.snippet || {}, vid = (sn.resourceId || {}).videoId, t = sn.title || '';
    const m = ytNorm_(t).match(/外星人版(EP\d+)/);
    if (!vid || !m) return;
    const z = ytSeriesPlan_(m[1], 'recruit/plans.json');
    if (!z) return;
    const f = ytFitMeta_(z.title, z.desc, z.tags);
    titleWrite_(vid, f.title, f.desc, f.tags);
    if (have.indexOf(vid) < 0) { ytAddToPlaylist_(plId, vid); have.push(vid); }
    done.push(m[1]);
  });
  if (done.length) ytNotify_('✅ 外星人版已併入真誠同行：' + done.join('、') + ' 的 YouTube 標題、說明、標記已改成「真誠同行」，並加進真誠同行播放清單。');
}
// 一次性自動補發（2026-12-13）：外星人版 EP01 的 Threads 主串已發、第一則回覆因「media cannot be found」沒發出。
// 下一輪自動執行一次：找到主串、確認還沒有回覆才補，不重發主串。
const YT_TH_FIX_TAG_ = 'th-reply-alien-ep01-2026-12-13';
function ytThReplyFixOnce_() {
  if (prop_('TH_REPLY_FIX') === YT_TH_FIX_TAG_) return;
  setProp_('TH_REPLY_FIX', YT_TH_FIX_TAG_);
  const EP = 'EP01', label = '外星人版 ' + EP;
  const z = ytSeriesPlan_(EP, 'recruit/plans.json') || {};
  const head = String(z.th || '').trim().split('\n')[0], rp = String(z.thr || '').trim();
  if (!head || !rp) { ytNotify_('⚠️ 找不到 ' + label + ' 的 Threads 文案，沒有補回覆。'); return; }
  const th = prop_('TH_USER');
  const list = thCall_('get', th + '/threads', { fields: 'id,text', limit: 25 });
  const post = (list.data || []).filter(p => String(p.text || '').trim().indexOf(head) === 0)[0];
  if (!post) { ytNotify_('⚠️ 找不到 ' + label + ' 的 Threads 主串，沒有補回覆。'); return; }
  let rep;
  try { rep = thCall_('get', post.id + '/replies', { fields: 'id,text' }); }
  catch (e) { ytNotify_('⚠️ 無法確認 ' + label + ' 的 Threads 是否已有回覆，為了不重複發先不補：' + String(e.message).slice(0, 160)); return; }
  if ((rep.data || []).length) return;
  const rc = thCall_('post', th + '/threads', { media_type: 'TEXT', text: thText_(rp), reply_to_id: post.id });
  thCall_('post', th + '/threads_publish', { creation_id: rc.id });
  ytNotify_('✅ ' + label + ' 的 Threads 第一則回覆已補上。', true);
}
// 一次性自動補發 EP41 的 IG（2026-12-09）：改用網址讓 Meta 抓影片後，下一次檢查自動排進 IG，不用手動執行。
// 2026-12-10：一次性補發的時間誤用「現在」，EP42 提早發到 IG，彥彬已刪掉。
// 改成：EP41 記成已發（不再發）；EP42 的 IG 照 YouTube 公開時間（今晚）重新發一次。
const YT_IG_FIX_TAG_ = 'ig-fix-2026-12-10';
function ytIgRedoOnce_() {
  if (prop_('IG_POSTED_FIX') === YT_IG_FIX_TAG_) return;
  setProp_('IG_POSTED_FIX', YT_IG_FIX_TAG_);
  const find = EP => { const out = []; const it = DriveApp.searchFiles('title contains "' + EP + '" and trashed = false');
    while (it.hasNext()) { const f = it.next(); if (/^video\//.test(f.getMimeType()) && ytEpKey_(f.getName()) === EP) out.push(f.getId()); } return out; };
  const ep41 = find('EP41'), ep42 = find('EP42');
  ep41.forEach(id => ytIgMarkDone_('ig', id));
  let d = ytIgDone_(); d = d.filter(k => !ep42.some(id => k === ytIgKey_('ig', id))); setProp_(YT_IG_DONE_KEY_, JSON.stringify(d));
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  const now = Date.now();
  let at = 0;   // EP42 原本排好的公開時間（佇列裡還有就沿用）
  q.forEach(x => { if (x.p === 'ig' && ep42.indexOf(x.id) >= 0 && x.at > now) at = Math.max(at, x.at); });
  q = q.filter(x => !(x.p === 'ig' && (ep41.indexOf(x.id) >= 0 || ep42.indexOf(x.id) >= 0)));
  setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  if (!at) at = Date.parse('2026-12-10T21:00:00+08:00');
  ytIgRedoEp_('EP42', YT_IG_FIX_TAG_, Utilities.formatDate(new Date(at), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00"));
}
// 2027-01-01：判斷佇列裡的檔案是不是解心結第1集（檔案會在「已上傳」子資料夾，要往上找分類）
function ytJxIsMine_(file) {
  try {
    let dir = file.getParents().hasNext() ? file.getParents().next() : null, cat = '';
    for (let i = 0; i < 6 && dir && !cat; i++) { cat = ytCatOf_(dir.getName()); const ps = dir.getParents(); dir = ps.hasNext() ? ps.next() : null; }
    return cat === '解心結' && ytEpKey_(file.getName(), '解心結') === 'JX01';
  } catch (e) { return false; }
}
// 2027-01-01 一次性：第 1 集（影片 LBiLs4Dtg98）換成確認版說明，並把還沒發的 IG／FB／Threads 佇列文案換成確認版。只跑一次，不動其他影片。
const YT_JX01_TAG_ = 'jx01-confirmed-2027-01-01';
const YT_JX01_VIDEO_ = 'LBiLs4Dtg98';
// 說明更新不需要鎖，放在上傳鎖之外，避免鎖被占用或前面的步驟出錯時跳過
function ytJxDescOnce_() {
  if (prop_('JX01_DESC_DONE') === YT_JX01_TAG_) return;
  setProp_('JX01_DESC_DONE', YT_JX01_TAG_);   // 先記下，只試一次
  const j = ytJxPlan_('JX01');
  if (!j.desc) { ytNotify_('⚠️ 解心結第1集的確認版文案讀不到（plans.json），這次先不更新說明，其他不受影響。'); return; }
  try { titleWrite_(YT_JX01_VIDEO_, null, j.desc, null); } catch (e) { ytNotify_('⚠️ 解心結第1集 YouTube 說明更新失敗：' + String((e && e.message) || e).slice(0, 120)); }
}
// 2027-01-01 解心結第1集狀態：每次上傳前寫進試算表「解心結第1集狀態」分頁（整頁覆寫，只讀佇列與紀錄，不改任何排程）
function ytJxStatusSheet_() {
  const ss = ss_();
  const sh = ss.getSheetByName('解心結第1集狀態') || ss.insertSheet('解心結第1集狀態');
  const j = ytJxPlan_('JX01');
  const exp = ytSocCaps_({ epKey: 'JX01', coverDir: 'jiexinjie', title: j.title, tags: j.tags });
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  const mine = [];
  q.forEach(x => {
    try { if (ytJxIsMine_(DriveApp.getFileById(x.id))) mine.push(x); } catch (e) { /* 忽略 */ }
  });
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
  const rows = [
    ['項目', '值', '備註'],
    ['更新時間（台北）', now, '每次上傳前更新'],
    ['YouTube 說明一次性更新', prop_('JX01_DESC_DONE') || '尚未執行', '標記值為確認版時代表已執行'],
    ['IG／FB／Threads 佇列一次性更新', prop_('JX01_COPY_DONE') || '尚未執行', ''],
    ['確認版說明（前 40 字）', String(j.desc || '').slice(0, 40), ''],
    ['補排結果', prop_('JX01_REQ_LOG') || '尚未執行', prop_('JX01_REQ2_DONE') ? '已完成' : '未完成（下一輪再試）']
  ];
  if (!mine.length) rows.push(['佇列', '沒有第 1 集項目', '已發出、或尚未排入（看下方紀錄）']);
  mine.forEach(x => {
    const want = exp[x.p] || '';
    const ok = String(x.cap || '') === String(want);
    rows.push(['佇列 ' + x.p, x.at ? Utilities.formatDate(new Date(x.at), 'Asia/Taipei', 'MM-dd HH:mm') : '', (ok ? '確認版' : '不是確認版，文案前 40 字：' + String(x.cap || '').slice(0, 40))]);
  });
  sh.clear();
  sh.getRange(1, 1, rows.length, 3).setValues(rows.map(r => r.map(v => String(v))));
}
// 2027-01-01 一次性補排：解心結第1集若沒有排進 IG／FB／Threads 佇列，就用確認版文案補排 21:00（去重：已發過的不排）
const YT_JX01_REQ_TAG_ = 'jx01-requeue2-2027-01-01';   // 換新的旗標：舊旗標已被 #1225 的版本設成已完成（但沒有排入）
function ytJxRequeueOnce_() {
  if (prop_('JX01_REQ2_DONE') === YT_JX01_REQ_TAG_) return;
  const log = [];
  const rec = (m) => { log.push(m); setProp_('JX01_REQ_LOG', log.join('；').slice(0, 450)); };
  try {
    const j = ytJxPlan_('JX01');
    if (!j.desc) { rec('讀不到確認版文案'); return; }
    let f = null, n = 0;
    const it = DriveApp.searchFiles('title contains "Ep01" and trashed = false');
    while (it.hasNext()) {
      const c = it.next();
      if (!/^video\//.test(c.getMimeType()) || ytEpKey_(c.getName(), '解心結') !== 'JX01') continue;
      n++;
      if (ytJxIsMine_(c)) { f = c; break; }
    }
    if (!f) { rec('找不到解心結資料夾裡的 Ep01 影片（找到同名 ' + n + ' 個）'); return; }
    let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
    const done = ytIgDone_();
    const already = ['ig', 'th', 'fb'].filter(p => done.indexOf(ytIgKey_(p, f.getId())) >= 0);
    if (already.length === 3) { setProp_('JX01_REQ2_DONE', YT_JX01_REQ_TAG_); rec('三個平台都已發過，不補排'); return; }
    if (q.some(x => x.id === f.getId())) { setProp_('JX01_REQ2_DONE', YT_JX01_REQ_TAG_); rec('佇列已有，不補排'); return; }
    const st = { fileId: f.getId(), name: f.getName(), epKey: 'JX01', coverDir: 'jiexinjie', title: j.title || '', tags: j.tags || [],
      publishAt: '2027-01-01T13:00:00Z', videoId: YT_JX01_VIDEO_ };
    ytIgQueue_(st);
    let q2 = []; try { q2 = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q2 = []; }
    const mine = q2.filter(x => x.id === f.getId()).map(x => x.p);
    if (mine.length) { setProp_('JX01_REQ2_DONE', YT_JX01_REQ_TAG_); rec('已排入：' + mine.join('、')); }
    else rec('ytIgQueue_ 沒有排入任何平台（可能 SOC 未設定或 publishAt 問題）');
  } catch (e) {
    rec('錯誤：' + String((e && e.message) || e).slice(0, 200));
  }
}
// 佇列文案：在上傳鎖之內執行（會寫 IG 佇列）
// 2027-01-01：確認版文案（與 shen/jiexinjie/plans.json 的 JX01 相同）。讀 GitHub 計畫檔失敗時用這份。
const YT_JX01_CONFIRMED_ = {
  "ig": "有些話，等了很久才說出口。\n\n她把便當準備好，等他打開。\n他忙到忘了吃，只說：再拚一下嘛。\n\n收藏起來，哪天想跟另一半開口時再看。\n你也有等很久、還沒說出口的話嗎？\n\n#解心結 #夫妻 #溝通 #家庭",
  "fb": "她把便當準備好，等他打開看看。\n他說今天太忙，忘了吃，還說再拚一下嘛，我們就能換大房子了。\n她把便當往他那邊推近一點，問了一句：那今天的便當，你真的沒打開看？\n有些話放在心裡很久，連對方都不一定聽得出來。\n這一集，從一個便當開始，慢慢把心結解開。\n你也有等很久、還沒說出口的話嗎？留言跟我說說看。",
  "th": "有些話，你會現在說，還是等到來不及？"
};
// 2027-01-01：兩支（21:06、21:53）都查不到、21:53 為 error 後，用一般影片（/videos）發一次。先再查粉專，有了就跳過。
function fbVideosJx01Once_() {
  const tag = 'fbvideos-jx01-v2';
  if (prop_('FB_VIDEOS_JX01') === tag) return;
  setProp_('FB_VIDEOS_JX01', tag);   // 只試一次
  const pg = prop_('FB_PAGE'), cap = YT_JX01_CONFIRMED_.fb, tok = prop_('FB_TOKEN');
  let seen = false;
  try { seen = fbSeePageVideo_(pg, cap, 1); }
  catch (e) { socSheetLog_('fb', '解心結 Ep01 /videos', 0, '粉專查詢失敗，未發：' + String(e.message || e).slice(0, 200)); return; }
  if (seen) { socSheetLog_('fb', '解心結 Ep01 /videos', 0, '粉專已有這支，跳過不發'); return; }
  // 送出前再讀 21:53 那支的 video_status：只有 error 才發；其他狀態（ready、處理中）就不發，留紀錄
  let vs = '';
  try {
    const st = metaCall_('https://graph.facebook.com/' + IG_VER + '/', 'get', '1956999838799551', { fields: 'status' }, tok);
    vs = String(st && st.status && st.status.video_status || '');
  } catch (e) { socSheetLog_('fb', '解心結 Ep01 /videos', 0, '讀 21:53 影片狀態失敗，未發：' + String(e.message || e).slice(0, 200)); return; }
  if (vs !== 'error') { socSheetLog_('fb', '解心結 Ep01 /videos', 0, '21:53 影片狀態為 ' + vs + '（不是 error），先不發'); return; }
  let id = '';
  try { id = fbPostVideo_(pg, cap, '1amyFYR2zAmB5fdY0lcN5hFOKDWFvsiBL', false); }
  catch (e) { socSheetLog_('fb', '解心結 Ep01 /videos', 0, '一般影片送出失敗：' + String(e.message || e).slice(0, 200)); return; }
  socSheetLog_('fb', '解心結 Ep01 /videos', 0, '一般影片已送出 id=' + id);
  let info = '';
  try { info = JSON.stringify(metaCall_('https://graph.facebook.com/' + IG_VER + '/', 'get', String(id), { fields: 'id,status,published,permalink_url,length' }, tok)); }
  catch (e) { info = '查狀態失敗：' + String(e.message || e).slice(0, 150); }
  for (let i = 0; i < info.length && i < 840; i += 280) socSheetLog_('fb', '解心結 Ep01 /videos 狀態' + (i / 280 + 1), 0, info.slice(i, i + 280));
}
// 2027-01-01 一次性（第二次）：IG 上已公開的 mp4 直接上傳位元組（不用網址）。先查條件，全過才送一次；error 就停，不重試。EP62 對照獨立執行。
function fbSendIgCopyOnce_() {
  const tag = 'fbsend-igbytes-v2';
  if (prop_('FB_SEND_IGCOPY') === tag) return;
  setProp_('FB_SEND_IGCOPY', tag);   // 只試一次
  const L = (t) => socSheetLog_('fb', '解心結 Ep01 IG副本', 0, String(t).slice(0, 290));
  const pg = prop_('FB_PAGE'), tok = prop_('FB_TOKEN'), host = 'https://graph.facebook.com/' + IG_VER + '/';
  const cap = YT_JX01_CONFIRMED_.fb;
  const ep62 = () => {
    try { const j = JSON.stringify(metaCall_(host, 'get', '1172349305688320', { fields: 'id,status,published,permalink_url,length' }, tok)); for (let i = 0; i < j.length && i < 560; i += 280) socSheetLog_('fb', 'EP62 對照' + (i / 280 + 1), 0, j.slice(i, i + 280)); }
    catch (e) { socSheetLog_('fb', 'EP62 對照', 0, '查詢失敗：' + String(e.message || e).slice(0, 200)); }
  };
  let bytes = null, blob = null, secs = -1, dims = '';
  let seen = false;
  try { seen = fbSeePageVideo_(pg, cap, 1); } catch (e) { L('粉專查詢失敗，未發：' + String(e.message || e).slice(0, 150)); ep62(); return; }
  if (seen) { L('粉專已有這支，未發'); ep62(); return; }
  for (const id of ['1956999838799551', '1546655343990209']) {
    let vs = '';
    try { const st = metaCall_(host, 'get', id, { fields: 'status' }, tok); vs = String(st && st.status && st.status.video_status || ''); }
    catch (e) { L('讀 ' + id + ' 狀態失敗，未發：' + String(e.message || e).slice(0, 150)); ep62(); return; }
    if (vs !== 'error') { L(id + ' 狀態為 ' + vs + '，未發'); ep62(); return; }
  }
  try {
    const r = igCall_('get', prop_('IG_USER') + '/media', { fields: 'id,shortcode,media_url,permalink', limit: '50' });
    const hit = (r.data || []).filter(m => m.shortcode === 'Dhp3Jr0PFXN' || String(m.permalink || '').indexOf('Dhp3Jr0PFXN') >= 0)[0];
    if (!hit || !hit.media_url) { L('找不到 IG 影片或沒有 media_url，未發'); ep62(); return; }
    const res = netFetch_(hit.media_url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) { L('下載 IG 影片 HTTP ' + res.getResponseCode() + '，未發'); ep62(); return; }
    blob = res.getBlob(); bytes = blob.getBytes();
  } catch (e) { L('取得 IG 影片失敗，未發：' + String(e.message || e).slice(0, 150)); ep62(); return; }
  const u8 = (j) => ((bytes[j] & 255) * 16777216) + ((bytes[j + 1] & 255) << 16) + ((bytes[j + 2] & 255) << 8) + (bytes[j + 3] & 255);
  const isTag = (i, a, b, c, d) => bytes[i] === a && bytes[i + 1] === b && bytes[i + 2] === c && bytes[i + 3] === d;
  for (let i = 4; i < bytes.length - 40; i++) {
    if (isTag(i, 0x6d, 0x76, 0x68, 0x64)) {   // 'mvhd'
      if (bytes[i + 4] === 0) secs = u8(i + 20) / u8(i + 16);
      else secs = (u8(i + 32) + u8(i + 28) * 4294967296) / u8(i + 24);
      break;
    }
  }
  for (let i = 4; i < bytes.length - 100; i++) {
    if (isTag(i, 0x74, 0x6b, 0x68, 0x64)) {   // 'tkhd'
      const off = bytes[i + 4] === 0 ? 80 : 92;
      const w = u8(i + off) / 65536, h = u8(i + off + 4) / 65536;
      if (w > 0) { dims = w + 'x' + h; break; }
    }
  }
  const mb = (bytes.length / 1048576).toFixed(1);
  if (!(secs >= 50 && secs <= 58)) { L('IG 影片長度 ' + String(secs) + ' 秒（' + mb + ' MB），不在 50–58 秒，未發'); ep62(); return; }
  L('IG 副本檢查通過：' + mb + ' MB，' + String(secs.toFixed ? secs.toFixed(1) : secs) + ' 秒，' + dims + '，直接上傳');
  let file = null;
  try {
    const it = DriveApp.getFilesByName('fbcopy_jx01.mp4');
    while (it.hasNext()) { const f = it.next(); if (f.getSize() === bytes.length) { file = f; break; } }
    if (!file) file = DriveApp.createFile(blob.setName('fbcopy_jx01.mp4'));
  } catch (e) { L('存副本失敗，未發：' + String(e.message || e).slice(0, 150)); ep62(); return; }
  let vid = '';
  try {
    vid = fbPostVideoChunked_(pg, cap, file.getId());
    L('直接上傳已送出（一般影片）id=' + vid + ' 畫質 ' + dims + ' ' + mb + 'MB');
  } catch (e) { L('直接上傳失敗：' + String(e.message || e).slice(0, 250)); }
  if (vid) {
    let info = '';
    try { info = JSON.stringify(metaCall_(host, 'get', String(vid), { fields: 'id,status,published,permalink_url,length,created_time' }, tok)); }
    catch (e) { info = '查狀態失敗：' + String(e.message || e).slice(0, 150); }
    for (let i = 0; i < info.length && i < 840; i += 280) socSheetLog_('fb', '解心結 Ep01 IG副本狀態' + (i / 280 + 1), 0, info.slice(i, i + 280));
  }
  ep62();
}
// 2027-01-01 唯讀探針（一次）：讀 Ep01.mov 與 EP62.mov 檔頭與檔尾的 tkhd／mdhd／stsd／stts，比對寬高、編碼、幀率；並讀 1265945796390560 的狀態。只讀，不發。
function ytProbeU32_(b, j) { return ((b[j] & 255) * 16777216) + ((b[j + 1] & 255) << 16) + ((b[j + 2] & 255) << 8) + (b[j + 3] & 255); }
function ytProbeFind_(b, name) {
  const c = [name.charCodeAt(0), name.charCodeAt(1), name.charCodeAt(2), name.charCodeAt(3)], out = [];
  for (let i = 0; i < b.length - 4; i++) if ((b[i] & 255) === c[0] && (b[i + 1] & 255) === c[1] && (b[i + 2] & 255) === c[2] && (b[i + 3] & 255) === c[3]) out.push(i);
  return out;
}
function ytProbeTracks_(b) {
  const res = [], tk = ytProbeFind_(b, 'tkhd'), md = ytProbeFind_(b, 'mdhd'), sd = ytProbeFind_(b, 'stsd'), st = ytProbeFind_(b, 'stts');
  tk.forEach(i => {
    const off = (b[i + 4] & 255) === 0 ? 80 : 92;
    const w = ytProbeU32_(b, i + off) / 65536, h = ytProbeU32_(b, i + off + 4) / 65536;
    if (!(w > 0)) return;
    const nx = (arr) => arr.filter(x => x > i && x - i < 30000)[0];
    let ts = 0, fps = 0, codec = '';
    const m = nx(md);
    if (m !== undefined) ts = (b[m + 4] & 255) === 0 ? ytProbeU32_(b, m + 16) : ytProbeU32_(b, m + 24);
    const d = nx(sd);
    if (d !== undefined) codec = String.fromCharCode(b[d + 16] & 255, b[d + 17] & 255, b[d + 18] & 255, b[d + 19] & 255);
    const t = nx(st);
    if (t !== undefined) { const delta = ytProbeU32_(b, t + 16); if (delta > 0 && ts > 0) fps = ts / delta; }
    res.push(w + 'x' + h + ' ' + codec + ' ' + (fps ? fps.toFixed(2) + 'fps' : 'fps?') + ' ts=' + ts);
  });
  return res;
}
function fbProbeOnce_() {
  const tag = 'fbprobe-ep01-ep62-v1';
  if (prop_('FB_PROBE') === tag) return;
  setProp_('FB_PROBE', tag);
  const L = (name, t) => { for (let i = 0; i < t.length && i < 840; i += 280) socSheetLog_('fb', name + (i / 280 + 1), 0, t.slice(i, i + 280)); };
  const probe = (fileId) => {
    const size = DriveApp.getFileById(fileId).getSize();
    const n = Math.min(size, 3145728);
    const parts = [ytDownloadRange_(fileId, 0, n - 1)];
    if (size > n) parts.push(ytDownloadRange_(fileId, Math.max(n, size - 3145728), size - 1));
    const out = [];
    parts.forEach(b => ytProbeTracks_(b).forEach(x => out.push(x)));
    return 'size=' + size + ' ' + (out.length ? out.join(' | ') : '讀不到 tkhd');
  };
  try { L('Ep01 探針', 'Ep01.mov ' + probe('1amyFYR2zAmB5fdY0lcN5hFOKDWFvsiBL')); }
  catch (e) { L('Ep01 探針', 'Ep01.mov 失敗：' + String(e.message || e).slice(0, 200)); }
  try { L('EP62 探針', 'EP62.mov ' + probe('1hcPrpecbrIcJrVcrWcVOwnSI7UqX8vMR')); }
  catch (e) { L('EP62 探針', 'EP62.mov 失敗：' + String(e.message || e).slice(0, 200)); }
  try {
    const j = JSON.stringify(metaCall_('https://graph.facebook.com/' + IG_VER + '/', 'get', '1265945796390560', { fields: 'id,status,published,permalink_url,length,created_time' }, prop_('FB_TOKEN')));
    L('直接上傳狀態', j);
  } catch (e) { L('直接上傳狀態', '查詢失敗：' + String(e.message || e).slice(0, 200)); }
}
// 2027-01-01 唯讀：找 IG 上已公開的第 1 集（shortcode Dhp3Jr0PFXN），確認 media_url 能抓、大小正常。只讀，不發。
function fbIgSourceOnce_() {
  const tag = 'igsrc-Dhp3Jr0PFXN-v1';
  if (prop_('FB_IG_SRC') === tag) return;
  setProp_('FB_IG_SRC', tag);
  const out = [];
  try {
    const r = igCall_('get', prop_('IG_USER') + '/media', { fields: 'id,shortcode,media_type,timestamp,permalink,media_url', limit: '50' });
    const hit = (r.data || []).filter(m => m.shortcode === 'Dhp3Jr0PFXN' || String(m.permalink || '').indexOf('Dhp3Jr0PFXN') >= 0)[0];
    if (!hit) { out.push('找不到 Dhp3Jr0PFXN（列出 ' + (r.data || []).length + ' 則）'); }
    else {
      out.push('IG 媒體 id=' + hit.id + ' 類型=' + hit.media_type + ' 時間=' + hit.timestamp);
      if (!hit.media_url) out.push('沒有 media_url');
      else {
        const res = netFetch_(hit.media_url, { muteHttpExceptions: true });
        const bytes = res.getBlob().getBytes().length;
        out.push('下載 HTTP ' + res.getResponseCode() + '，大小 ' + bytes + ' bytes（' + (bytes / 1048576).toFixed(1) + ' MB）');
      }
    }
  } catch (e) { out.push('讀取失敗：' + String(e.message || e).slice(0, 200)); }
  const line = out.join(' ｜ ');
  for (let i = 0; i < line.length && i < 840; i += 280) socSheetLog_('fb', '解心結 Ep01 IG 來源檢查' + (i / 280 + 1), 0, line.slice(i, i + 280));
}
// 2027-01-01 唯讀：記下第 1 集 FB 影片（1956999838799551）的完整處理狀態，只讀不發。
function fbStatusJx01Once_() {
  const tag = 'fbstatus-1546655343990209-v4';
  if (prop_('FB_STATUS_JX01') === tag) return;
  setProp_('FB_STATUS_JX01', tag);
  const vid = '1546655343990209', tok = prop_('FB_TOKEN');   // 2027-01-01 v2：分段寫，看到錯誤全文
  let line = '';
  try {
    const r = metaCall_('https://graph.facebook.com/' + IG_VER + '/', 'get', vid, { fields: 'id,status,published,permalink_url,length,created_time,title' }, tok);
    line = JSON.stringify(r);
  } catch (e) { line = '查詢失敗：' + String(e.message || e).slice(0, 300); }
  for (let i = 0; i < line.length && i < 2800; i += 280) socSheetLog_('fb', '解心結 Ep01 /videos 23:36 狀態' + (i / 280 + 1), 0, line.slice(i, i + 280));   // 紀錄每格上限 300 字，分段寫
}
// 2027-01-01：粉專確認查不到第 1 集 FB 貼文（唯讀診斷 21:36 確認），只重排 FB 一次；IG／Threads 已發，不動。
function fbRepostJx01Once_() {
  if (prop_('FB_REPOST_JX01') === 'fbrepost-2027-01-01-v1') return;
  setProp_('FB_REPOST_JX01', 'fbrepost-2027-01-01-v1');   // 只試一次
  let f = null;
  const it = DriveApp.searchFiles('title contains "Ep01" and trashed = false');
  while (it.hasNext()) {
    const c = it.next();
    if (!/^video\//.test(c.getMimeType()) || ytEpKey_(c.getName(), '解心結') !== 'JX01') continue;
    if (ytJxIsMine_(c)) { f = c; break; }
  }
  if (!f) { socSheetLog_('fb', '解心結 Ep01', 0, 'FB 重排：找不到影片，未重排'); return; }
  let done = ytIgDone_();
  const k = ytIgKey_('fb', f.getId());
  if (done.indexOf(k) >= 0) { done = done.filter(x => x !== k); setProp_(YT_IG_DONE_KEY_, JSON.stringify(done)); }
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  if (q.some(x => x.id === f.getId() && x.p === 'fb')) { socSheetLog_('fb', '解心結 Ep01', 0, 'FB 重排：佇列已有，未重排'); return; }
  const j = ytJxPlan_('JX01');
  const st = { fileId: f.getId(), name: f.getName(), epKey: 'JX01', coverDir: 'jiexinjie', title: j.title || '', tags: j.tags || [],
    publishAt: '2027-01-01T13:00:00Z', videoId: YT_JX01_VIDEO_ };
  ytIgQueue_(st, 'fb');
  let q2 = []; try { q2 = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q2 = []; }
  q2.forEach(x => { if (x.id === f.getId() && x.p === 'fb') x.cap = YT_JX01_CONFIRMED_.fb; });   // 文案用內建的確認版
  setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q2));
  socSheetLog_('fb', '解心結 Ep01', 0, 'FB 重排：粉專查不到，已重排一次（只 FB，IG／Threads 不動）');
}
function ytJxCopyOnce_() {
  if (prop_('JX01_CAP3_DONE') === YT_JX01_TAG_) return;
  setProp_('JX01_CAP3_DONE', YT_JX01_TAG_);   // 先記下，只試一次
  const j = ytJxPlan_('JX01');
  const src = j.ig ? j : YT_JX01_CONFIRMED_;
  const caps = { ig: src.ig, th: src.th, fb: src.fb || src.ig };
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  let n = 0;
  q.forEach(x => {
    let mine = false;
    try { mine = ytJxIsMine_(DriveApp.getFileById(x.id)); } catch (e) { mine = false; }
    if (!mine) return;
    if (x.p === 'ig') x.cap = caps.ig;
    else if (x.p === 'th') { x.cap = caps.th; x.thr = ''; }
    else if (x.p === 'fb') x.cap = caps.fb;
    else return;
    n++;
  });
  if (n) setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  const log = prop_('JX01_REQ_LOG') || '';
  setProp_('JX01_REQ_LOG', (log ? log + '；' : '') + '佇列文案換成確認版：' + n + ' 筆');
}
function ytIgRedoEp_(EP, tag, publishAt) {
  if (prop_('IG_REDO_DONE_' + EP) === tag) return;
  setProp_('IG_REDO_DONE_' + EP, tag);   // 先記下，只試一次
  const files = [];
  const it = DriveApp.searchFiles('title contains "' + EP + '" and trashed = false');
  while (it.hasNext()) { const f = it.next(); if (/^video\//.test(f.getMimeType()) && ytEpKey_(f.getName()) === EP) files.push(f); }
  if (!files.length) { ytNotify_('⚠️ 找不到 ' + EP + ' 的影片，IG 沒有自動補發。'); return; }
  const f = files[0];
  let cat = '', dir = f.getParents().hasNext() ? f.getParents().next() : null;
  for (let i = 0; i < 4 && dir && !cat; i++) { cat = ytCatOf_(dir.getName()); const ps = dir.getParents(); dir = ps.hasNext() ? ps.next() : null; }
  if (!cat) { ytNotify_('⚠️ ' + f.getName() + ' 不在神對話或真誠同行資料夾裡，IG 沒有自動補發。'); return; }
  const st = { fileId: f.getId(), name: f.getName(), epKey: EP, coverDir: YT_UP_CATS_[cat].plans, title: '', tags: [],
    publishAt: publishAt || Utilities.formatDate(new Date(), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00") };
  ytIgQueue_(st, 'ig');
}
// 排程發文失敗：重新排進佇列（下一次檢查再發），最多 2 次
function ytIgRequeueFailed_(job) {
  try {
    let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
    const p = job.targets[0], c = job.caps || {};
    ytIgPushFront_(q, { p: p, id: job.items[0].drive, cap: c[p] || c.ig || '', thr: c.thr || '', at: Date.now() + 2 * 60 * 1000, name: job.name || '', n: (job.n || 0) + 1, err: String((job.res[p] || {}).err || '').slice(0, 60), fbc: job.fbc || '' });
    setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  } catch (e) { console.error('重排失敗：' + e); }
}
// 卡住的發文（例如上次執行記憶體不足而中斷，IG_JOB 沒有清掉）：清掉，並重新排進佇列（最多重排 2 次）
function ytIgRequeueStuck_(busy, q) {
  const p = (busy.targets || [])[0];
  const n = (busy.n || 0) + 1;
  const name = busy.name || '';
  setProp_('IG_JOB', '');
  try { igCleanup_(busy); } catch (e) { console.error(e); }   // 公開的暫存複本要收回
  if (!p || !busy.items || !busy.items[0] || n > 2) { if (p) socLog_(p, name, 'fail', '一直卡住，已停止重試'); ytNotify_('⚠️ ' + name + ' 的 ' + (p ? SOC[p].name : '') + ' 發文一直卡住，已停止重試，請告訴我。'); return false; }
  const c = busy.caps || {};
  const added = ytIgPushFront_(q, { p: p, id: busy.items[0].drive, cap: c[p] || c.ig || '', thr: c.thr || '', at: Date.now() - 1000, name: name, n: n, fbc: busy.fbc || '' });
  return added;
}
// 社群發文每一次的結果寫進試算表「社群發佈紀錄」分頁（含失敗原因），查原因不用看執行紀錄（2026-12-14）
function socSheetLog_(p, name, n, result) {
  try {
    const ss = ss_(), sh = ss.getSheetByName('社群發佈紀錄') || ss.insertSheet('社群發佈紀錄');
    if (sh.getLastRow() === 0) sh.appendRow(['時間（台北）', '平台', '影片', '第幾次', '結果']);
    sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), (SOC[p] && SOC[p].name) || p, name || '', (n || 0) + 1, String(result || '').slice(0, 300)]);
  } catch (e) { console.error('社群發佈紀錄寫入失敗：' + e); }
}
// 2026-12-14 一次性補發：最近 3 天上傳、YouTube 已公開時間已過，但 IG 還沒發成功（重試用完被停掉）的影片，重新排 IG
// 2026-12-14 彥彬「全平台檢查外星人 EP02」：擴大成 IG、Threads、FB 都檢查；先把每支影片各平台的狀態寫進「社群發佈紀錄」
// 2026-12-14 14:00 DriveApp.searchFiles 一直回「下列引數無效：q」：改成直接走「全平台自動上傳」各分類資料夾（含已上傳），不再用搜尋語法
const YT_IG_RESCUE_TAG_ = 'soc-rescue-2026-12-19a';   // f：FB 改網址上傳後，再補一次 EP02 的 FB
function ytIgRescueOnce_() {
  if (prop_('IG_RESCUE_ONCE') === YT_IG_RESCUE_TAG_) return;
  setProp_('IG_RESCUE_ONCE', YT_IG_RESCUE_TAG_);
  const sinceMs = Date.now() - 3 * 86400000;
  const files = [];   // [{ f, cat }]：分類資料夾（與神對話、真誠同行、外星人版…）與其「已上傳」裡，最近 3 天放進來的影片
  const take = (dir, cat) => { const fit = dir.getFiles(); while (fit.hasNext()) { const f = fit.next(); if (/^video\//.test(f.getMimeType()) && f.getDateCreated().getTime() > sinceMs) files.push({ f: f, cat: cat }); } };
  const sit = ytFolder_().getFolders();
  while (sit.hasNext()) {
    const sub = sit.next(), cat = ytCatOf_(sub.getName());
    if (!cat) continue;
    take(sub, cat);
    const dit = sub.getFoldersByName(YT_UP_DONE_NAME_);
    while (dit.hasNext()) take(dit.next(), cat);
  }
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  const done = ytIgDone_(), now = Date.now(), list = [];
  for (const x of files) {
    const f = x.f, cat = x.cat;
    const st = { fileId: f.getId(), name: f.getName(), epKey: ytEpKey_(f.getName()), coverDir: YT_UP_CATS_[cat].plans, catName: cat, title: '', tags: [],
      publishAt: Utilities.formatDate(new Date(now), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00") };
    // 只補「公開時間已經過了」的：還在資料夾等上傳或還沒公開的不動
    const pub = (JSON.parse(prop_(SOC_YT_PUB_KEY_) || '[]')).filter(x => x.name === socShortName_(socCatName_(st)) && x.at <= now);
    const tkDone = ytTkDone_().indexOf(f.getId()) >= 0;
    const stat = ['ig', 'th', 'fb'].map(p => SOC[p].name + '：' + (done.indexOf(ytIgKey_(p, f.getId())) >= 0 ? '已發' : q.some(x => ytIgKey_(x.p, x.id) === ytIgKey_(p, f.getId())) ? '排隊中' : '沒發')).join('、') + '、TikTok：' + (tkDone ? '已送' : '沒送');
    socSheetLog_('yt', socCatName_(st), 0, '狀態檢查｜YouTube：' + (pub.length ? '已公開' : '未公開或查無') + '、' + stat);
    if (!pub.length) continue;
    ['ig', 'th', 'fb'].forEach(p => {
      const k = ytIgKey_(p, f.getId());
      if (!SOC[p].ok() || done.indexOf(k) >= 0 || q.some(x => ytIgKey_(x.p, x.id) === k)) return;
      ytIgQueue_(st, p); list.push(socCatName_(st) + ' ' + SOC[p].name);
    });
  }
  socSheetLog_('ig', list.join('、') || '（沒有要補的）', 0, '一次性補發排入佇列');
}
// Threads 第一則回覆：主串剛發出時常「media cannot be found」，當下試 5 次還不行，就排進 TH_REPLY_Q，每 15 分鐘再補（最多 4 次），不馬上通知（2026-12-14）
function thReplyQueue_(postId, text, name) {
  let q = []; try { q = JSON.parse(prop_('TH_REPLY_Q') || '[]'); } catch (e) { q = []; }
  if (q.some(x => x.id === postId)) return;
  q.push({ id: postId, text: text, name: name || '', n: 0, at: Date.now() + 10 * 60 * 1000 });
  setProp_('TH_REPLY_Q', JSON.stringify(q));
  socSheetLog_('th', name || postId, 0, '第一則回覆暫時發不出，稍後自動再補');
}
function thReplyRunQueue_() {
  let q = []; try { q = JSON.parse(prop_('TH_REPLY_Q') || '[]'); } catch (e) { q = []; }
  if (!q.length) return;
  const now = Date.now(), keep = [], th = prop_('TH_USER');
  q.forEach(x => {
    if (x.at > now) { keep.push(x); return; }
    try {
      const rep = thCall_('get', x.id + '/replies', { fields: 'id' });
      if (!(rep.data || []).length) {
        const rc = thCall_('post', th + '/threads', { media_type: 'TEXT', text: thText_(x.text), reply_to_id: x.id });
        thCall_('post', th + '/threads_publish', { creation_id: rc.id });
      }
      socSheetLog_('th', x.name || x.id, x.n + 1, '第一則回覆補發成功');
    } catch (e) {
      x.n++; x.at = now + 15 * 60 * 1000;
      socSheetLog_('th', x.name || x.id, x.n, '第一則回覆補發失敗：' + String(e.message).slice(0, 160));
      if (x.n < 4) keep.push(x);
      else ytNotify_('⚠️ ' + (x.name || '') + ' 的 Threads 第一則回覆補了 4 次還是沒發出：' + String(e.message).slice(0, 160) + '\n請告訴我。');
    }
  });
  setProp_('TH_REPLY_Q', JSON.stringify(keep));
}
// 一次性（2026-12-14）：與神對話 EP46 的 Threads 回覆 21:25 試了 5 次沒發出 → 找主串排進回覆佇列
function thReplyEp46Once_() {
  if (prop_('TH_REPLY_EP46') === 'ep46-2026-12-14') return;
  setProp_('TH_REPLY_EP46', 'ep46-2026-12-14');
  const s = ytPlanFromScript_('EP46') || {};
  const head = String(s.th || '').trim().split('\n')[0], rp = String(s.thr || '').trim();
  if (!head || !rp) { socSheetLog_('th', '與神對話 EP46', 0, '找不到 Threads 文案，沒有補回覆'); return; }
  const list = thCall_('get', prop_('TH_USER') + '/threads', { fields: 'id,text', limit: 25 });
  const post = (list.data || []).filter(p => String(p.text || '').trim().indexOf(head) === 0)[0];
  if (!post) { socSheetLog_('th', '與神對話 EP46', 0, '找不到 Threads 主串，沒有補回覆'); return; }
  const q = JSON.parse(prop_('TH_REPLY_Q') || '[]');
  q.push({ id: post.id, text: rp, name: '與神對話 EP46', n: 0, at: 0 });
  setProp_('TH_REPLY_Q', JSON.stringify(q));
}
// 手動清除卡住的發文：在編輯器執行「ytIgClearStuck」一次，會回報狀態並重排
function ytIgClearStuck() {
  const busy = igState_('IG_JOB');
  if (!busy) { ytNotify_('ℹ️ 目前沒有卡住的發文（IG_JOB 是空的）。'); return '沒有卡住的發文'; }
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  const ok = ytIgRequeueStuck_(busy, q);
  setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  return ok ? '已清除並重排' : '已清除，未重排';
}
// 每次檢查時：時間到了的那一筆交給 Code.gs 的發文流程（一次一個平台，前一則還在發就等下一次）
// 2026-12-21 修正（發佈間隔）：每則發完立刻接著派下一則，不再等 15 分鐘的上傳輪詢（原本一則一個 tick，三個平台要等 45 分鐘）。
// 沒有到時間的項目：若一小時內（20 分鐘內）就到，安裝一次性的 ytIgKick 觸發器準時派送。
function ytIgKickLocked_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { ytIgKickLater_(120 * 1000); return; }   // 上傳那一輪正在派，2 分鐘後再試
  try { ytIgRunQueue_(); } finally { lock.releaseLock(); }
}
function ytIgKickLater_(ms) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'ytIgKick').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('ytIgKick').timeBased().after(ms).create();
}
function ytIgKick_body() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'ytIgKick').forEach(t => ScriptApp.deleteTrigger(t));
  ytIgKickLocked_();
}
function ytIgArmKick_(q) {
  const due = q.filter(x => SOC[x.p] && SOC[x.p].ok()).map(x => x.at);
  if (!due.length) return;
  const wait = Math.max(60 * 1000, Math.min.apply(null, due) - Date.now());
  if (wait > 20 * 60 * 1000) return;   // 還很久才到，交給 15 分鐘的上傳輪詢
  ytIgKickLater_(wait);
}
function ytIgRunQueue_() {
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  const done = ytIgDone_();
  const before = q.length;
  q = q.filter(x => done.indexOf(ytIgKey_(x.p, x.id)) < 0);   // 已經發過的直接拿掉
  if (q.length !== before) setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  const now = Date.now();
  const nextDue = () => q.findIndex(x => x.at <= now && SOC[x.p] && SOC[x.p].ok());
  if (nextDue() < 0) { ytIgArmKick_(q); return; }
  const busy = igState_('IG_JOB');
  if (busy && now - (busy.at || 0) < 30 * 60 * 1000) return;   // 上一則還在發
  if (busy) ytIgRequeueStuck_(busy, q);   // 卡住：清掉並重排到佇列最前面
  // 2026-12-22：重排會改變順序，一定要重新找「時間到了」的那一筆；以前沿用舊位置，可能把還沒公開的影片提早發出去
  const item = q.splice(nextDue(), 1)[0];
  setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  const to = prop_('TG_OWNER_CHAT_ID') ? { p: 'tg', to: prop_('TG_OWNER_CHAT_ID') } : { p: 'line', to: prop_('OWNER_USER_ID') };
  const job = Object.assign({ tries: 0, res: {}, targets: [item.p], items: [{ t: 'video', drive: item.id }],
    cap: item.cap, caps: { ig: item.cap, th: item.cap, fb: item.cap, thr: item.thr || '' }, at: now, auto: true, n: item.n || 0, name: item.name || '', fbc: item.fbc || '' }, to);
  setProp_('IG_JOB', JSON.stringify(job));
  igSchedule_(1000);
}

// 檢查用：列出排程數量、進行中的進度、資料夾內容，以及頻道最近 20 支影片的處理狀態；結果傳到 LINE／Telegram
function ytUploadCheck() {
  const lines = [];
  const trig = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'ytUploadNow');
  lines.push('排程數量：' + trig.length + '（應該是 1，多於 1 就執行「ytUploadOn」重設）');
  const st = ytLoadState_();
  lines.push('進行中：' + (st ? st.name + '，' + Math.floor(100 * st.offset / st.size) + '%，失敗 ' + (st.fails || 0) + ' 次' : '無'));
  const folder = ytFolder_();
  const names = [];
  const it = folder.getFiles();
  while (it.hasNext()) names.push(it.next().getName());
  lines.push('待上傳資料夾：' + (names.join('、') || '無'));
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  usageAdd_('YT上傳檢查', 'YouTube配額', 100);
  const sr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=20', { muteHttpExceptions: true, headers: auth });
  if (sr.getResponseCode() !== 200) {
    lines.push('查詢頻道影片失敗：' + ytUpErr_(sr));
  } else {
    const ids = (JSON.parse(sr.getContentText() || '{}').items || []).map(i => i.id.videoId).filter(Boolean);
    if (ids.length) {
      const vr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet,status,processingDetails&id=' + ids.join(','), { muteHttpExceptions: true, headers: auth });
      if (vr.getResponseCode() !== 200) {
        lines.push('查詢影片狀態失敗：' + ytUpErr_(vr));
      } else {
        (JSON.parse(vr.getContentText() || '{}').items || []).forEach(v => {
          const stt = v.status || {}, pd = v.processingDetails || {};
          let s = (v.snippet.title || '').slice(0, 12) + ' ｜ 上傳:' + (stt.uploadStatus || '-') + ' ｜ 處理:' + (pd.processingStatus || '-');
          if (pd.processingFailureReason) s += ' ｜ 處理失敗:' + pd.processingFailureReason;
          if (stt.failureReason) s += ' ｜ 上傳失敗:' + stt.failureReason;
          if (stt.rejectionReason) s += ' ｜ 拒絕:' + stt.rejectionReason;
          lines.push(s);
        });
      }
    } else {
      lines.push('頻道沒有查到影片');
    }
  }
  const text = '🔎 YouTube 上傳檢查\n' + lines.join('\n');
  ytNotify_(text);
  return text;
}

// 一次性：把頻道上已經是私人、還沒排定公開時間的神對話影片（EP 集數），依集數順序排定每天晚上 9 點公開，一天一支。
// 從今天（或下一個空的日子）開始排。在編輯器選「ytScheduleExisting」按「執行」一次，結果會傳到 LINE／Telegram。
function ytScheduleExisting() {
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const ids = [];
  let token = '';
  for (let i = 0; i < 4; i++) {
    usageAdd_('YT上傳檢查', 'YouTube配額', 100);
    const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=50' + (token ? '&pageToken=' + token : '');
    const sr = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: auth });
    if (sr.getResponseCode() !== 200) throw new Error('查詢影片失敗：' + ytUpErr_(sr));
    const j = JSON.parse(sr.getContentText() || '{}');
    (j.items || []).forEach(x => { if (x.id && x.id.videoId) ids.push(x.id.videoId); });
    token = j.nextPageToken || '';
    if (!token) break;
  }
  const vids = [];
  for (let i = 0; i < ids.length; i += 50) {
    const vr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=' + ids.slice(i, i + 50).join(','), { muteHttpExceptions: true, headers: auth });
    if (vr.getResponseCode() !== 200) throw new Error('查詢影片狀態失敗：' + ytUpErr_(vr));
    (JSON.parse(vr.getContentText() || '{}').items || []).forEach(v => vids.push(v));
  }
  const todo = [];
  const skipped = [];
  vids.forEach(v => {
    const st = v.status || {};
    if (st.publishAt) return;                       // 已經排定
    if (st.privacyStatus !== 'private') return;     // 已經公開
    const m = ytEpOf_((v.snippet && v.snippet.title) || '').match(/(\d+)/);
    if (!m) return;                                 // 不是 EP 集數的影片
    if (st.uploadStatus !== 'processed') { skipped.push(v.snippet.title.slice(0, 12)); return; }
    todo.push({ id: v.id, ep: parseInt(m[1], 10), status: st });
  });
  todo.sort((a, b) => a.ep - b.ep);
  const assigned = [];
  const lines = [];
  for (const t of todo) {
    const iso = ytNextSlot_(21, assigned, undefined, '神對話');
    assigned.push(iso.slice(0, 10));
    const status = { privacyStatus: 'private', publishAt: iso, selfDeclaredMadeForKids: !!t.status.selfDeclaredMadeForKids };
    if (t.status.containsSyntheticMedia !== undefined) status.containsSyntheticMedia = t.status.containsSyntheticMedia;
    const ur = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=status', {
      method: 'put', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true, headers: auth,
      payload: JSON.stringify({ id: t.id, status: status }),
    });
    if (ur.getResponseCode() !== 200) lines.push('❌ EP' + t.ep + '：' + ytUpErr_(ur));
    else lines.push('✅ EP' + t.ep + ' → ' + iso.slice(0, 10).replace(/-/g, '/') + ' ' + ytPubText_(iso));
  }
  let text = '📅 排定已上傳的與神對話影片（台北時間，一天一支）\n' + (lines.join('\n') || '沒有需要排定的影片');
  if (skipped.length) text += '\n\n略過（還在處理中，等處理完再執行一次）：' + skipped.join('、');
  ytNotify_(text);
  return text;
}

// 2026-12-19：封面自動處理（每 15 分鐘，跟著 ytUploadNow 跑），不再是一次性旗標：
// 「封面匯出」分頁 E 欄含「新版」的列 → ① 先存進雲端硬碟「影片封面」（同名覆蓋）② 再換到 YouTube 影片。
// 每一集的結果寫在 G 欄；存檔或換封面失敗會馬上通知 LINE／Telegram。每天 9:15 新增的集數也會自動接著做。
// 2027-01-01 彥彬選「影片畫面，新片也照這樣」：停用自動換設計封面，已上架的改回影片自己的畫面（見 YT_COVER_SWAP_OFF_）。
function ytCoversBackfillOnce_() {
  if (YT_COVER_SWAP_OFF_) { try { ytFrameProbeOnce_(); } catch (e) { console.error('畫面探測失敗：' + e); } ytRevertRun_(); return; }
  ytCoverAutoRun_(30, 15);
}
const YT_COVER_SWAP_OFF_ = true;
// 上傳後直接設成 covers/<系列>/EPnn.jpg（設計封面）；沒有這一集的封面圖回傳 false，改走預覽畫面。
function ytSetRepoCover_(st) {
  return false; // 2026-12-19：絲絨版封面要重做，暫停上傳時換設計封面（等新樣張確認後再開）。
  const series = st.coverDir === 'shen' ? 'shen' : st.coverDir === 'zhenchen' ? 'zhenchen' : '';
  if (!series || !st.epKey || !st.videoId || st.epKey === 'LONG') return false;
  try { const b = ytCoverExportBytes_(series, st.epKey); if (!b) return false; ytSetThumb_(st.videoId, b); return true; }
  catch (e) { console.error('設計封面失敗，改用預覽畫面：' + e); return false; }
}
// 2026-12-19：Canva 封面匯出網址寫在試算表「封面匯出」分頁（A 系列、B 集數、C 網址）。先抓這個 PNG；沒有或抓不到才用 GitHub 的文字版封面。
const COVER_EXPORT_SHEET_ID_ = '1SUDSmq_wZcLG67HsK9WgYm620hj224lGkFQY1GCP9Cw';
function ytCoverExportBytes_(seriesDir, key) {
  const sh = SpreadsheetApp.openById(COVER_EXPORT_SHEET_ID_).getSheetByName('封面匯出');
  if (!sh) return null;
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (String(r[0]).trim() !== seriesDir || String(r[1]).trim().toUpperCase() !== key) continue;
    const url = String(r[2] || '').trim();
    // 網址有效：抓下來，順便存進雲端硬碟「影片封面」資料夾（之後網址過期也能讀）
    if (/^https:\/\//.test(url)) {
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) {
        const bytes = res.getContent();
        try { ytCoverSaveToDrive_(seriesDir, key, bytes); }
        catch (e) { console.error('封面存雲端失敗：' + e); ytNotify_('⚠️ 封面存雲端硬碟失敗：' + seriesDir + ' ' + key + '\n' + String((e && e.message) || e).slice(0, 150), true); }
        return bytes;
      }
      console.error('封面匯出網址失效 HTTP ' + res.getResponseCode() + '，改讀雲端硬碟');
    }
    // 網址失效或沒有網址：讀雲端硬碟已存的 PNG
    const cached = ytCoverReadFromDrive_(seriesDir, key);
    if (cached) return cached;
    throw new Error('封面匯出網址失效且雲端沒有備份（需重新匯出）');
  }
  return null;
}
// 雲端硬碟「影片封面」資料夾（找不到就在根目錄建立）
function ytCoverFolder_() {
  const saved = prop_('COVER_DRIVE_FOLDER_ID');
  if (saved) { try { return DriveApp.getFolderById(saved); } catch (e) { console.error('記下的封面資料夾讀不到，重新找：' + e); } }
  const it = DriveApp.getFoldersByName('影片封面');
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder('影片封面');
  setProp_('COVER_DRIVE_FOLDER_ID', folder.getId());
  return folder;
}
function ytCoverFileName_(seriesDir, key) { return seriesDir + '-' + key + '.png'; }
function ytCoverSaveToDrive_(seriesDir, key, bytes) {
  const folder = ytCoverFolder_();
  const name = ytCoverFileName_(seriesDir, key);
  const old = folder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true);
  folder.createFile(Utilities.newBlob(bytes, 'image/png', name));
}
// 雲端的封面檔是不是在這次匯出時間（D 欄，UTC）之後存的。D 欄讀不出時間就當作不新。
function ytCoverDriveIsFresh_(seriesDir, key, ver) {
  const t = Date.parse(String(ver || ''));
  if (!t) return false;
  const it = ytCoverFolder_().getFilesByName(ytCoverFileName_(seriesDir, key));
  while (it.hasNext()) { if (it.next().getLastUpdated().getTime() >= t) return true; }
  return false;
}
// 卡住檢查（每天最多通知一次）：封面匯出分頁有寫集數、E 欄是待套用，但匯出超過 6 小時還沒存進雲端，
// 或存了雲端、影片也在 YouTube 上，卻超過 24 小時還沒換上封面 → 通知，避免像真誠同行 EP07–09 一樣默默停住。
function ytCoverStuckCheck_(vids) {
  const day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  if (prop_('COVER_STUCK_DAY') === day) return '';
  const sh = SpreadsheetApp.openById(COVER_EXPORT_SHEET_ID_).getSheetByName('封面匯出');
  if (!sh) return '';
  const nowMs = Date.now(), stuck = [];
  sh.getDataRange().getValues().forEach((r, i) => {
    if (i === 0) return;
    const s0 = String(r[0]).trim(), k = String(r[1]).trim().toUpperCase(), e = String(r[4]), g = String(r[6] || '');
    if (!/^EP\d{2,3}$/.test(k) || !/待套用/.test(e) || g.indexOf('已換封面') >= 0) return;
    const s = /與神對話|神對話/.test(s0) ? 'shen' : /真誠同行/.test(s0) ? 'zhenchen' : s0.toLowerCase();
    const t = Date.parse(String(r[3] || '').trim());
    const age = t ? (nowMs - t) / 3600000 : 999;
    const label = s0 + ' ' + k;
    if (g.indexOf('已存雲端') < 0 && age > 6) stuck.push(label + '：匯出 ' + Math.round(age) + ' 小時還沒存進雲端（' + (g ? g.replace(/^[^｜]*｜/, '').slice(0, 40) : '程式沒處理這列') + '），要重新匯出');
    else if (g.indexOf('已存雲端') >= 0 && age > 24 && vids && vids[s + ':' + k]) stuck.push(label + '：影片已上傳但 ' + Math.round(age) + ' 小時還沒換上封面');
  });
  setProp_('COVER_STUCK_DAY', day);
  if (!stuck.length) return '';
  const text = '⚠️ 影片封面卡住 ' + stuck.length + ' 集：\n' + stuck.slice(0, 10).join('\n');
  ytNotify_(text);
  return text;
}
function ytCoverReadFromDrive_(seriesDir, key) {
  const it = ytCoverFolder_().getFilesByName(ytCoverFileName_(seriesDir, key));
  return it.hasNext() ? it.next().getBlob().getBytes() : null;
}
// 找「封面匯出」分頁 F 欄的 Canva 設計連結（小紅書任務單用）。找不到回傳空字串。
function ytCoverLink_(st) {
  const series = st.coverDir === 'shen' ? 'shen' : st.coverDir === 'zhenchen' ? 'zhenchen' : '';
  if (!series || !st.epKey) return '';
  try {
    const sh = SpreadsheetApp.openById(COVER_EXPORT_SHEET_ID_).getSheetByName('封面匯出');
    if (!sh) return '';
    const rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === series && String(rows[i][1]).trim().toUpperCase() === st.epKey) return String(rows[i][5] || '').trim();
    }
  } catch (e) { console.error('找封面連結失敗：' + e); }
  return '';
}
function ytCoverExportOrRepo_(seriesDir, key) {
  const exp = ytCoverExportBytes_(seriesDir, key);
  if (exp) return exp;
  return ytCoverBytes_(seriesDir, key);
}
// 封面圖：從 GitHub（固定最新 commit）讀取 covers/<系列>/EPnn.jpg，再上傳到影片的縮圖
function ytCoverBytes_(seriesDir, key) {
  const sha = gitMainSha_();
  const res = netFetch_('https://raw.githubusercontent.com/yb131419/Tezhu/' + sha + '/covers/' + seriesDir + '/' + key + '.jpg', { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('找不到封面圖 ' + seriesDir + '/' + key + '.jpg');
  return res.getContent();
}
// 批次只會換這幾支（系列:集數）：2026-12-08 自動設成文字封面、還不是首幀的影片。其他集數已正確，不動。
const YT_BACKFILL_ONLY_ = ['shen:EP41', 'zhenchen:EP03'];
// 2026-12-19：改回原本封面。把先前換成文字版的集數（shen EP01–44、真誠同行 EP01–05）改回雲端硬碟的預覽畫面；不含 Canva 絲絨版的集數。
const YT_RESTORE_ONLY_ = (() => {
  const out = [];
  // EP01–09 雲端硬碟已找不到影片檔（自動清理丟掉），沒有預覽畫面，不再重試；EP44 改用 Canva 樣張，不還原
  for (let i = 10; i <= 43; i++) out.push('shen:EP' + ('0' + i).slice(-2));
  for (let i = 1; i <= 5; i++) out.push('zhenchen:EP' + ('0' + i).slice(-2));
  return out;
})();
// 自動執行（不用人工執行）：沒有「未處理」才記下版本，否則下一輪再接著做。
function ytRestoreDriveOnce_() {
  const VER = 'restore-2026-12-19';
  if (prop_('COVERS_RESTORE') === VER) return;
  YT_BACKFILL_ONLY_.splice(0, YT_BACKFILL_ONLY_.length, ...YT_RESTORE_ONLY_);
  const text = ytBackfillDriveThumbs();
  if (String(text).indexOf('未處理') < 0) setProp_('COVERS_RESTORE', VER);
}
// 一次性：用雲端硬碟為每支影片產生的預覽畫面，替頻道上舊的神對話、真誠同行影片換封面（只改封面，不改影片）。
// 在編輯器選「ytBackfillDriveThumbs」按「執行」一次，結果傳到 LINE／Telegram。沒做完就再執行一次。
function ytBackfillDriveThumbs(e) {
  // 舊的每小時重試觸發：收到就直接刪掉自己，不再重跑、不再通知。
  if (e && e.triggerUid) {
    ScriptApp.getProjectTriggers().forEach(t => { if (t.getUniqueId() === e.triggerUid) ScriptApp.deleteTrigger(t); });
    return '已停止重試';
  }
  const started = Date.now();
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const cats = { '神對話': 'shen', '真誠同行': 'zhenchen' };
  const files = {};
  const walk = (folder, seriesKey) => {
    const fit = folder.getFiles();
    while (fit.hasNext()) {
      const f = fit.next();
      const ep = ytEpOf_(f.getName());
      if (!ep) continue;
      const k = seriesKey + ':' + ep;
      if (!files[k]) files[k] = f.getId();
    }
    const sit = folder.getFolders();
    while (sit.hasNext()) walk(sit.next(), seriesKey);
  };
  const root = ytFolder_();
  const rit = root.getFolders();
  while (rit.hasNext()) {
    const sub = rit.next();
    const sk = cats[YT_UP_ALIAS_[sub.getName()] || sub.getName()];
    if (sk) walk(sub, sk);
  }
  const ids = [];
  let token = '';
  for (let i = 0; i < 4; i++) {
    usageAdd_('YT上傳檢查', 'YouTube配額', 100);
    const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=50' + (token ? '&pageToken=' + token : '');
    const sr = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: auth });
    if (sr.getResponseCode() !== 200) throw new Error('查詢影片失敗：' + ytUpErr_(sr));
    const j = JSON.parse(sr.getContentText() || '{}');
    (j.items || []).forEach(x => { if (x.id && x.id.videoId) ids.push(x.id.videoId); });
    token = j.nextPageToken || '';
    if (!token) break;
  }
  const lines = [];
  let ok = 0, fail = 0, left = 0, pending = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const vr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet,status&id=' + ids.slice(i, i + 50).join(','), { muteHttpExceptions: true, headers: auth });
    if (vr.getResponseCode() !== 200) throw new Error('查詢影片標題失敗：' + ytUpErr_(vr));
    const items = JSON.parse(vr.getContentText() || '{}').items || [];
    for (const v of items) {
      const title = String((v.snippet && v.snippet.title) || '');
      const key = ytEpOf_(title);
      const series = /#真誠同行/.test(title) ? 'zhenchen' : /#與神對話/.test(title) ? 'shen' : '';
      if (!key || !series) continue;
      if (YT_BACKFILL_ONLY_.indexOf(series + ':' + key) < 0) continue;
      if (Date.now() - started > 4.5 * 60 * 1000) { left++; continue; }
      const fileId = files[series + ':' + key];
      if (!fileId) { fail++; lines.push('❌ ' + key + '（' + series + '）：雲端硬碟找不到影片檔'); continue; }
      // 還沒公開（已排定）的影片，封面先照設；公開後下一次自動執行會再設一次，確保生效。
      if (!v.status || v.status.privacyStatus !== 'public') pending++;
      try {
        const meta = Drive.Files.get(fileId, { fields: 'thumbnailLink' });
        if (!meta.thumbnailLink) throw new Error('雲端硬碟還沒產生預覽畫面，稍後再執行一次');
        const link = meta.thumbnailLink.replace(/=s\d+$/, '') + '=s1280';
        const r = UrlFetchApp.fetch(link, { muteHttpExceptions: true, headers: auth });
        if (r.getResponseCode() !== 200) throw new Error('下載預覽畫面失敗 HTTP ' + r.getResponseCode());
        ytSetThumb_(v.id, r.getBlob().getBytes());
        ok++;
      } catch (e) {
        fail++; lines.push('❌ ' + key + '（' + series + '）：' + String((e && e.message) || e).slice(0, 120));
      }
    }
  }
  // 只設一次，不再排程重試。
  const text = '🖼️ 用影片預覽畫面換封面：成功 ' + ok + ' 支、失敗 ' + fail + ' 支' + (pending ? '、' + pending + ' 支尚未公開（封面已先設定）' : '') + (left ? '、未處理 ' + left + ' 支' : '') + (lines.length ? '\n' + lines.join('\n') : '');
  ytNotify_(text);
  return text;
}
// 新影片封面佇列：存在指令碼屬性 YT_THUMB_PENDING，由 ytRetryThumbs 處理（約 2 分鐘後第一次、之後每 5 分鐘，最多 15 次）。
function ytThumbPendingLoad_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('YT_THUMB_PENDING') || '[]'); } catch (e) { return []; }
}
function ytThumbPendingSave_(list) {
  PropertiesService.getScriptProperties().setProperty('YT_THUMB_PENDING', JSON.stringify(list));
}
function ytThumbTrigger_(minutes) {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'ytRetryThumbs') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('ytRetryThumbs').timeBased().after(minutes * 60 * 1000).create();
}
function ytQueueThumb_(fileId, videoId) {
  if (YT_COVER_SWAP_OFF_) return;
  const list = ytThumbPendingLoad_();
  list.push({ fileId: fileId, videoId: videoId, tries: 0 });
  ytThumbPendingSave_(list);
  ytThumbTrigger_(2);
}
// 用雲端硬碟預覽畫面設成封面；預覽還沒產生回傳 false，其他錯誤會丟出。
function ytTryPreviewThumb_(fileId, videoId) {
  const meta = Drive.Files.get(fileId, { fields: 'thumbnailLink' });
  if (!meta.thumbnailLink) return false;
  const link = meta.thumbnailLink.replace(/=s\d+$/, '') + '=s1280';
  const r = UrlFetchApp.fetch(link, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (r.getResponseCode() !== 200) throw new Error('下載預覽畫面失敗 HTTP ' + r.getResponseCode());
  ytSetThumb_(videoId, r.getBlob().getBytes());
  return true;
}
function ytRetryThumbs_body() {
  if (YT_COVER_SWAP_OFF_) { ytThumbPendingSave_([]); return; }
  const list = ytThumbPendingLoad_();
  const rest = [];
  list.forEach(item => {
    let done = false, err = '';
    try { done = ytTryPreviewThumb_(item.fileId, item.videoId); }
    catch (e) { err = String((e && e.message) || e).slice(0, 150); }
    if (done) return;
    item.tries = (item.tries || 0) + 1;
    if (item.tries >= 15) { ytNotify_('⚠️ 影片 ' + item.videoId + ' 封面沒有設定成功（影片已上傳）：' + (err || '雲端硬碟預覽一直沒有產生')); return; }
    rest.push(item);
  });
  ytThumbPendingSave_(rest);
  if (rest.length) ytThumbTrigger_(5);
}
function ytIsPng_(bytes) { return !!bytes && bytes.length > 3 && (bytes[0] & 0xff) === 0x89 && (bytes[1] & 0xff) === 0x50 && (bytes[2] & 0xff) === 0x4e && (bytes[3] & 0xff) === 0x47; }
function ytSetThumb_(videoId, bytes) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=media&videoId=' + encodeURIComponent(videoId), {
    // 2026-12-19：Canva 匯出的是 PNG，原本一律標成 image/jpeg，YouTube 可能拒收；依檔頭判斷格式。
    method: 'post', contentType: ytIsPng_(bytes) ? 'image/png' : 'image/jpeg', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: bytes,
  });
  if (res.getResponseCode() !== 200) throw new Error(ytUpErr_(res));
}

// 「封面匯出」分頁要處理的列：E 欄含「新版」、B 欄是 EPnn。回傳 [{row, series, key, url, ver, g}]（row 從 1 起算）。
function ytCoverRows_() {
  const out = [];
  const sh = SpreadsheetApp.openById(COVER_EXPORT_SHEET_ID_).getSheetByName('封面匯出');
  if (!sh) return { sh: null, rows: out };
  sh.getDataRange().getValues().forEach((r, i) => {
    if (i === 0) return;
    // A 欄寫中文系列名也認得（2026-12-22：寫成「與神對話」時配不到影片，封面一直沒換）
    const s0 = String(r[0]).trim(), k = String(r[1]).trim().toUpperCase();
    const s = /與神對話|神對話/.test(s0) ? 'shen' : /真誠同行/.test(s0) ? 'zhenchen' : s0.toLowerCase();
    // 2026-12-22：E 欄只寫「待套用」沒寫「新版」的列以前會被整列略過（真誠同行 EP07–09 因此停住、網址過期），現在兩種都認
    const e = String(r[4]);
    if (!s || !/^EP\d{2,3}$/.test(k) || !/新版|待套用/.test(e)) return;
    out.push({ row: i + 1, series: s, key: k, url: String(r[2] || '').trim(), ver: String(r[3] || '').trim(), g: String(r[6] || '') });
  });
  return { sh: sh, rows: out };
}
// 相容舊名：編輯器手動執行＝全部重做一輪（存雲端＋換封面），結果傳到 LINE／Telegram。
function ytSetCoversExisting() { return ytCoverAutoRun_(1e9, 1e9, true); }
// G 欄格式：「<匯出時間>｜已存雲端 時間｜已換封面 時間」或「…｜換封面失敗×n：原因」。匯出時間變了（重新匯出）就重新處理。
function ytCoverAutoRun_(saveLimit, thumbLimit, manual) {
  if (YT_COVER_SWAP_OFF_) return manual ? '已停用自動換設計封面（影片畫面）' : '';
  // 每天中午 12 點後做一次卡住檢查（9:47 新封面匯出、上午幾輪處理完之後才查，避免誤報）
  if (!manual) {
    try {
      const tw = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd|HH').split('|');
      if (Number(tw[1]) >= 12 && prop_('COVER_STUCK_DAY') !== tw[0]) ytCoverStuckCheck_(ytMyVideoKeys_());
    } catch (e) {}
  }
  const data = ytCoverRows_();
  if (!data.sh || !data.rows.length) return manual ? '封面匯出分頁沒有標「新版」或「待套用」的集數' : '';
  const sh = data.sh;
  const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd HH:mm');
  const okLines = [], failLines = [], finalFails = [];
  let saved = 0, saveFail = 0;
  // ① 存雲端：G 欄還沒有「這次匯出時間｜已存雲端」的先存（網址只有幾小時效期，所以先做這一步）
  data.rows.forEach(r => {
    if (r.g.indexOf(r.ver + '｜已存雲端') === 0) return;
    // 同一次匯出已失敗 3 次就停（網址過期再試也沒用），等重新匯出（匯出時間變了）再接著做
    const tried = r.g.indexOf(r.ver + '｜存雲端失敗') === 0 ? Number((r.g.match(/存雲端失敗×(\d+)/) || [])[1] || 1) : 0;
    if (tried >= 3 && !manual) return;
    if (saved + saveFail >= saveLimit) return;
    try {
      if (!/^https:\/\//.test(r.url)) throw new Error('沒有匯出網址');
      const res = UrlFetchApp.fetch(r.url, { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error('匯出網址失效（HTTP ' + res.getResponseCode() + '），需要重新匯出');
      ytCoverSaveToDrive_(r.series, r.key, res.getContent());
      r.g = r.ver + '｜已存雲端 ' + now;
      saved++;
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 100);
      // 雲端已經有同名檔、而且是這次匯出之後存的才沿用；比匯出時間舊的是舊封面，不能拿來換（2026-12-22 修）
      if (ytCoverDriveIsFresh_(r.series, r.key, r.ver)) { r.g = r.ver + '｜已存雲端（沿用舊檔）' + now; saved++; }
      else {
        saveFail++; r.g = r.ver + '｜存雲端失敗×' + (tried + 1) + '：' + msg; failLines.push('❌ 存雲端 ' + r.key + '（第 ' + (tried + 1) + ' 次）：' + msg);
        if (tried + 1 >= 3) finalFails.push(r.key);
      }
    }
    sh.getRange(r.row, 7).setValue(r.g);
  });
  // ② 換 YouTube 封面：已存雲端、還沒換成功、失敗未滿 3 次的
  const todo = data.rows.filter(r => r.g.indexOf(r.ver + '｜已存雲端') === 0 && r.g.indexOf('已換封面') < 0 && !/失敗×[3-9]/.test(r.g));
  let thumbOk = 0, thumbFail = 0, waiting = 0;
  // YouTube 有「短時間換太多封面」的上限：碰到就暫停 6 小時再自動接著換，不算失敗次數、只通知一次
  const pauseUntil = Number(prop_('COVER_THUMB_PAUSE_UNTIL') || 0);
  const paused = Date.now() < pauseUntil;
  let hitLimit = false;
  // 剩下的都是「影片還沒上傳」時，一小時才查一次頻道（2026-12-24：原本每 15 分鐘查一次，是最花時間的步驟）；存了新封面或有影片剛上架會馬上查
  const onlyWaiting = !manual && !saved && Date.now() < Number(prop_('COVER_WAIT_UNTIL') || 0);
  if (todo.length && !paused && !onlyWaiting) {
    const vids = ytMyVideoKeys_();   // { 'shen:EP01': videoId }
    todo.forEach(r => {
      const vid = vids[r.series + ':' + r.key];
      if (!vid) { waiting++; return; }          // 影片還沒上傳，之後上傳了再換
      if (hitLimit || thumbOk + thumbFail >= thumbLimit) return;
      const base = r.g.replace(/｜(已換封面|換封面失敗|等 YouTube 上限).*$/, '');
      try {
        const b = ytCoverReadFromDrive_(r.series, r.key);
        if (!b) throw new Error('雲端硬碟找不到 ' + ytCoverFileName_(r.series, r.key));
        ytSetThumb_(vid, b);
        r.g = base + '｜已換封面 ' + now; thumbOk++; okLines.push(r.key);
      } catch (e) {
        const msg = String((e && e.message) || e).slice(0, 100);
        if (/too many thumbnails/i.test(msg)) {
          hitLimit = true;
          const until = Date.now() + 6 * 3600 * 1000;
          setProp_('COVER_THUMB_PAUSE_UNTIL', String(until));
          r.g = base + '｜等 YouTube 上限解除，' + Utilities.formatDate(new Date(until), 'Asia/Taipei', 'MM/dd HH:mm') + ' 後自動再換';
          sh.getRange(r.row, 7).setValue(r.g);
          return;
        }
        const n = ((r.g.match(/換封面失敗×(\d)/) || [])[1] | 0) + 1;
        r.g = base + '｜換封面失敗×' + n + '：' + msg; thumbFail++;
        failLines.push('❌ 換封面 ' + r.key + '（第 ' + n + ' 次）：' + msg);
        if (n >= 3) finalFails.push(r.key);   // 2026-12-22 只有重試三次還失敗才算最終失敗
      }
      sh.getRange(r.row, 7).setValue(r.g);
    });
    setProp_('COVER_WAIT_UNTIL', String(waiting === todo.length ? Date.now() + 55 * 60000 : 0));
  }
  const remain = data.rows.filter(r => r.g.indexOf('已換封面') < 0 && !/失敗×[3-9]/.test(r.g) && r.g.indexOf('存雲端失敗') < 0).length - waiting;
  // 每日回報用：累計今天的成功／失敗數
  try {
    const day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    let c = {}; try { c = JSON.parse(prop_('COVER_DAY_STAT') || '{}'); } catch (e) {}
    if (c.day !== day) c = { day: day, saved: 0, saveFail: 0, ok: 0, fail: 0 };
    c.saved += saved; c.saveFail += saveFail; c.ok += thumbOk; c.fail += thumbFail;
    setProp_('COVER_DAY_STAT', JSON.stringify(c));
  } catch (e) {}
  const limitNote = hitLimit ? '\n⏸️ YouTube 短時間內換太多封面被擋，' + Utilities.formatDate(new Date(Number(prop_('COVER_THUMB_PAUSE_UNTIL'))), 'Asia/Taipei', 'MM/dd HH:mm') + ' 後自動接著換（不算失敗）' : '';
  const did = saved + saveFail + thumbOk + thumbFail + (hitLimit ? 1 : 0);
  if (!did) return manual ? '封面沒有需要處理的集數' : '';
  let text = '🖼️ 影片封面：存雲端成功 ' + saved + '、失敗 ' + saveFail + '；換 YouTube 封面成功 ' + thumbOk + '、失敗 ' + thumbFail;
  if (okLines.length) text += '\n✅ 已換：' + okLines.join('、');
  if (failLines.length) text += '\n' + failLines.slice(0, 15).join('\n');
  text += limitNote;
  if (remain > 0 && !hitLimit) text += '\n⏳ 還有 ' + remain + ' 集，15 分鐘後自動接著做';
  if (waiting > 0) text += '\n（' + waiting + ' 集影片還沒上傳，上傳後自動換）';
  // 有失敗一定馬上通知；全部成功時只在這一批做完（沒有剩下的）才通知一次，避免洗版
  // 2026-12-22：中途進度與會自動重試的失敗不推播；全部做完、或重試三次仍失敗、或手動執行才通知一次
  // 2026-12-23 彥彬「停在發佈的那一則就好」：晚上 LINE 到「全平台發佈回報」為止，封面換成功不再推播（結果看表格 G 欄）；
  // 只有重試三次仍失敗、或手動執行才通知。卡住另由每日卡住檢查通知。
  if (manual || (finalFails.length && !nightHold_(text))) ytNotify_(text);
  return text;
}
// 自己頻道的影片 → { '系列:EPnn': videoId }（用上傳清單，每頁只花 1 單位配額）
function ytMyVideoKeys_() {
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const cr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true', { muteHttpExceptions: true, headers: auth });
  if (cr.getResponseCode() !== 200) throw new Error('查詢頻道失敗：' + ytUpErr_(cr));
  const up = (((JSON.parse(cr.getContentText()).items || [])[0] || {}).contentDetails || {}).relatedPlaylists;
  const map = {};
  if (!up || !up.uploads) return map;
  let token = '';
  for (let i = 0; i < 6; i++) {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=' + up.uploads + (token ? '&pageToken=' + token : ''), { muteHttpExceptions: true, headers: auth });
    if (r.getResponseCode() !== 200) throw new Error('查詢影片清單失敗：' + ytUpErr_(r));
    const j = JSON.parse(r.getContentText() || '{}');
    (j.items || []).forEach(x => {
      const sn = x.snippet || {}, title = String(sn.title || ''), vid = sn.resourceId && sn.resourceId.videoId;
      const ep = ytEpOf_(title);
      const series = /#?真誠同行/.test(title) ? 'zhenchen' : /#與神對話/.test(title) ? 'shen' : '';
      if (!vid || !ep || !series) return;
      const k = series + ':' + ep;
      if (!map[k]) map[k] = vid;   // 清單由新到舊，同集只取最新上傳的那支
    });
    token = j.nextPageToken || '';
    if (!token) break;
  }
  return map;
}

// 只為了讓使用者在編輯器執行一次，跳出上傳影片的授權（新權限第一次要按一次）
function 授權YT上傳() {
  UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true', { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  DriveApp.getRootFolder().getName();
  Logger.log('授權完成');
}

/* ---- 全平台發佈回報圖卡（2026-12-11 彥彬指示）：YouTube、IG、Threads、FB、TikTok 的同步結果不再一則一則通知，
   改成每天 13:00、22:00 各傳一張圖卡（LINE＋Telegram）。結果先記在 SOC_LOG，排隊／處理中的從佇列即時讀。
   兩次都失敗、需要彥彬處理的，仍會另外馬上通知。 */
const SOC_LOG_KEY_ = 'SOC_LOG';
const SOC_CARD_LAST_KEY_ = 'SOC_CARD_LAST';
const SOC_PLATS_ = [['yt', 'YouTube'], ['ig', 'Instagram'], ['th', 'Threads'], ['fb', 'Facebook'], ['tk', 'TikTok'], ['xhs', '小紅書']];  // 2026-12-19 加小紅書（小莫存草稿，狀態由 MuseWatch 的小莫回報判斷）
// 記一筆結果：s＝ok／fail；info＝短說明（例如「12:00 已公開」「Reels 已發布」）
function socLog_(p, name, s, info, at, t) {
  try {
    let a = []; try { a = JSON.parse(prop_(SOC_LOG_KEY_) || '[]'); } catch (e) { a = []; }
    a.push(Object.assign({ t: t || Date.now(), p: p, name: socShortName_(name), s: s, info: String(info || '').slice(0, 40) }, at ? { at: at } : {}));
    setProp_(SOC_LOG_KEY_, JSON.stringify(a.slice(-60)));
  } catch (e) { console.error('發布紀錄寫入失敗：' + e); }
}
// 名稱前面補分類（神對話／真誠同行），兩個系列都有 EP04 時才分得出來
function socCatName_(st) {
  const n = String(st.name || '');
  const c = st.coverDir === 'shen' || st.catName === '神對話' ? '與神對話' : st.coverDir === 'zhenchen' || st.catName === '真誠同行' ? '真誠同行' : st.coverDir === 'alien' || st.catName === '外星人版' ? '真誠同行｜外星人版' : (st.catName || '');
  if (!c || n.indexOf(c) >= 0) return n;
  if (c === '與神對話' && n.indexOf('神對話') >= 0) return n.replace('神對話', '與神對話');   // 檔名「神對話 EP41」顯示成「與神對話 EP41」
  return c + ' ' + n;
}
// 「神對話 EP41.mov」→「神對話 EP41」：去掉副檔名
function socShortName_(name) {
  const n = String(name || '影片').replace(/\.[A-Za-z0-9]{2,4}$/, '');
  return n.slice(0, 18);
}
function socHm_(ms) { return Utilities.formatDate(new Date(ms), 'Asia/Taipei', 'HH:mm'); }
function socMd_(ms) {
  const d = new Date(ms), today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd'), md = Utilities.formatDate(d, 'Asia/Taipei', 'MM/dd');
  return (md === today ? '' : md + ' ') + socHm_(ms);
}
// TikTok、小紅書（小莫發）每一集現在的狀態（2026-12-24 彥彬：「還沒發佈，要一樣顯示已排程」）
// kind：pub 已公開｜sched 排定、時間還沒到｜due 時間到了但小莫還沒回報｜draft 只存草稿｜fail 失敗｜wait 還沒做
// 小莫的回報檔名可能是任務單名稱（例如換封面），所以只認集數，名稱用 YouTube 排程裡的「系列 EP」
function socMuseEps_(log, now) {
  let pub = []; try { pub = JSON.parse(prop_(SOC_YT_PUB_KEY_) || '[]'); } catch (e) { pub = []; }
  const epOf = n => (String(n || '').match(/EP\d+/i) || [''])[0].toUpperCase(), last = {};
  log.filter(x => x.p === 'tk' || x.p === 'xhs').forEach(x => {
    const ep = epOf(x.name), k = x.p + '|' + (ep || x.name), yt = ep ? pub.filter(v => epOf(v.name) === ep).pop() : null;
    let kind = x.s === 'fail' ? 'fail' : x.s === 'wait' ? 'wait' : /已排定/.test(x.info) ? 'sched' : /草稿/.test(x.info) ? 'draft' : 'pub';
    const at = x.at || (yt && yt.at) || 0;
    if (kind === 'pub' && at > x.t) kind = 'sched';   // 還沒到公開時間就收到的回報，不可能是已公開
    if (kind === 'sched' && at && at <= now) kind = 'due';
    const old = last[k];
    if (old && old.kind === 'pub') return;   // 2027-01-01：以最新結論為準，只有已公開不會被後來的失敗或等待蓋掉
    const series = /真誠|外星人/.test(x.name) ? '真誠同行 ' : /神對話/.test(x.name) ? '與神對話 ' : '';
    last[k] = { p: x.p, ep: ep, name: !ep ? x.name : yt ? yt.name : series + ep, kind: kind, at: at, t: x.t, info: x.info || '' };
  });
  return Object.keys(last).map(k => last[k]);
}
// 整理這一場的資料：每個平台 { st:'ok'|'wait'|'fail'|'none', lines:[] }
function socCardData_(sinceOverride) {
  const since = sinceOverride || Number(prop_(SOC_CARD_LAST_KEY_) || 0) || (Date.now() - 12 * 3600 * 1000);
  let log = []; try { log = JSON.parse(prop_(SOC_LOG_KEY_) || '[]'); } catch (e) { log = []; }
  const now = Date.now(), muse = socMuseEps_(log, now);
  log = log.filter(x => x.t > since && x.p !== 'tk' && x.p !== 'xhs');
  // 2026-12-14：同一支影片、同一平台後來補發成功，就不再列之前的失敗（只留最後結果）
  const okSet = {}; log.forEach(x => { if (x.s === 'ok') okSet[x.p + '|' + x.name] = 1; });
  log = log.filter(x => x.s === 'ok' || !okSet[x.p + '|' + x.name]);
  const rows = {};
  SOC_PLATS_.forEach(([p]) => rows[p] = { ok: 0, wait: 0, fail: 0, sched: 0, lines: [] });
  log.forEach(x => { const r = rows[x.p]; if (!r) return; r[x.s === 'ok' ? 'ok' : x.s === 'wait' ? 'wait' : 'fail']++; r.lines.push({ s: x.s, text: x.name + '　' + (x.info || (x.s === 'ok' ? '已發布' : '沒成功')) }); });
  // TikTok、小紅書：排定的一直列到公開為止，時間過了還沒回報就寫「等小莫回報」，回報已公開才算成功
  muse.forEach(x => {
    const r = rows[x.p], add = (s, t) => { r[s]++; r.lines.push({ s: s, text: x.name + '　' + t }); };
    if (x.kind === 'sched' && x.at) add('sched', '排定 ' + socMd_(x.at) + ' 公開');
    else if (x.kind === 'due') { if (x.at > Math.min(since, now - 86400000)) { add('wait', socMd_(x.at) + ' 已到，等小莫回報'); r.due = true; } }
    else if (x.t <= since) return;
    else if (x.kind === 'sched') add('sched', '已排定公開');
    else if (x.kind === 'draft') { add('sched', '已存草稿，還沒公開'); r.draft = true; }
    else if (x.kind === 'pub') add('ok', x.at ? socMd_(x.at) + ' 已公開' : '已公開');
    else add(x.kind, x.info || (x.kind === 'fail' ? '沒成功' : '待小莫處理'));
  });
  // 處理中／排程中：IG／Threads／FB 佇列、正在發的、TikTok 佇列、YouTube 排定公開
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  // 2026-12-11 修正：還沒到時間的（排定明天 12:00 發）是「已排程」，不算處理中，也不蓋過已成功的狀態
  q.forEach(x => { const r = rows[x.p]; if (!r) return;
    if (x.at > now) { r.sched++; r.lines.push({ s: 'sched', text: socShortName_(x.name) + '　排定 ' + socMd_(x.at) + ' 發' }); }
    else { r.wait++; r.lines.push({ s: 'wait', text: socShortName_(x.name) + '　' + (x.n ? '自動重試中' + (x.err ? '：' + String(x.err).slice(0, 12) : '') : '即將發佈') }); } });
  const job = igState_('IG_JOB');
  if (job && job.auto && job.targets) job.targets.forEach(p => { const r = rows[p]; if (r) { r.wait++; r.lines.push({ s: 'wait', text: socShortName_(job.name) + '　平台處理中' }); } });
  let tq = []; try { tq = JSON.parse(prop_(YT_TK_QUEUE_KEY_) || '[]'); } catch (e) { tq = []; }
  tq.forEach(x => { rows.tk.wait++; rows.tk.lines.push({ s: 'wait', text: socShortName_(x.name) + '　' + (x.after && x.after > now ? socMd_(x.after) + ' 自動再送' : '即將送出') }); });
  let pub = []; try { pub = JSON.parse(prop_(SOC_YT_PUB_KEY_) || '[]'); } catch (e) { pub = []; }
  const keep = [];
  pub.forEach(x => {
    if (x.at > now) { rows.yt.sched++; rows.yt.lines.push({ s: 'sched', text: x.name + '　排定 ' + socMd_(x.at) + ' 公開' }); keep.push(x); }
    else if (x.at > since) { rows.yt.ok++; rows.yt.lines.push({ s: 'ok', text: x.name + '　' + socMd_(x.at) + ' 已公開' }); }
  });
  setProp_(SOC_YT_PUB_KEY_, JSON.stringify(keep.concat(pub.filter(x => x.at <= now && x.at > now - 2 * 86400000)).slice(-30)));
  // 狀態以這段時間的結果為準：有失敗→失敗；有成功→成功；只有正在發→處理中；只有排定的→已排程
  const order = { fail: 0, ok: 1, wait: 2, sched: 3 };
  SOC_PLATS_.forEach(([p]) => { const r = rows[p];
    r.lines.sort((a, b) => (order[a.s] || 0) - (order[b.s] || 0));
    r.st = r.fail ? 'fail' : r.ok ? 'ok' : r.wait ? 'wait' : r.sched ? 'sched' : 'none'; });
  return rows;
}
// YouTube 上傳成功時記下排定公開的時間（卡片顯示「排定 21:00 公開」「12:00 已公開」）
const SOC_YT_PUB_KEY_ = 'SOC_YT_PUB';
function socYtPub_(name, publishAt) {
  try {
    let a = []; try { a = JSON.parse(prop_(SOC_YT_PUB_KEY_) || '[]'); } catch (e) { a = []; }
    a.push({ name: socShortName_(name), at: publishAt ? Date.parse(publishAt) : Date.now() });
    setProp_(SOC_YT_PUB_KEY_, JSON.stringify(a.slice(-30)));
  } catch (e) { console.error(e); }
}
// 2026-12-25 彥彬選「一起改」：和每日回報同一套 A4 直式滿版（尺寸、頁首、字級算法共用 ShenDaily.gs 的 RPT_*、rptFit_、shenCardPage_）
function socCardLayout_(rows, title) {
  const W = RPT_W_, H = RPT_H_, P = RPT_PAD_, IN = RPT_IN_, SANS = 'Noto Sans TC', SERIF = 'Noto Serif TC';
  const COLOR = { ok: '#4F7350', fail: '#9C4A3A', wait: SC_.GOLD_D, sched: SC_.SOFT, none: SC_.MUTE };
  const word = { ok: '成功', fail: '失敗', wait: '處理中', sched: '已排程', none: '無新發佈' };
  // 2026-12-14 彥彬：「成功也顯示三個處理中」→ 統計算「平台」，和下面每個平台的狀態一致；2026-12-17：只留「成功」「失敗」兩格
  const count = s => SOC_PLATS_.filter(([p]) => rows[p].st === s).length, nOk = count('ok'), nFail = count('fail');
  // 每個平台最多列 4 行，放不下就少列，沒列到的寫「另 n 則」；字級放大後剩下的高度平均分給六個平台，排滿整頁
  const NAME = 60, LINE = 38, GAP = 18, TOP = 446, room = RPT_END_ - RPT_FOOT_ - TOP;
  const show = m => SOC_PLATS_.map(([p]) => {
    const all = rows[p].lines, ls = (all.length ? all : [{ s: 'none', text: '這段時間沒有新的發佈' }]).slice(0, m);
    const more = all.length - ls.length;
    return ls.map((l, i) => ({ s: l.s, text: l.text, more: more > 0 && i === ls.length - 1 ? '（另 ' + more + ' 則）' : '' }));
  });
  const need = L => L.reduce((n, ls) => n + NAME + ls.length * LINE + GAP, 0);
  let m = 4; while (m > 1 && need(show(m)) > room) m--;
  const lists = show(m), k = Math.min(1.4, room / need(lists)), px = v => Math.round(v * k * 10) / 10;
  const spare = (room - need(lists) * k) / SOC_PLATS_.length;
  return shenCardPage_(W, H, d => {
    rptHead_(d, '全平台發佈回報', title, '', true);
    const w = (IN - 16) / 2;
    [[nOk, '成功', COLOR.ok], [nFail, '失敗', COLOR.fail]].forEach((c, i) => {
      const x = P + i * (w + 16);
      d.rect(x, 338, w, 104, SC_.BOX, SC_.FRAME);
      d.text(x, 336, w, 70, String(c[0]), { font: SERIF, size: 52, bold: true, color: c[0] ? c[2] : SC_.MUTE, middle: true });
      d.text(x, 394, w, 44, c[1], { font: SANS, size: 26, color: SC_.SOFT, middle: true });
    });
    let y = TOP;
    SOC_PLATS_.forEach(([p, label], idx) => {
      const r = rows[p], ls = lists[idx], h = px(NAME + ls.length * LINE + GAP) + spare, top = y + (h - px(NAME + ls.length * LINE)) / 2;
      const st = (p === 'xhs' || p === 'tk') && r.st === 'wait' ? (r.due ? '等小莫回報' : '待小莫處理') : r.st === 'sched' && r.draft && r.sched === 1 ? '已存草稿' : word[r.st];
      d.image(P + px(4), top + px(9), px(42), px(42), PLAT_ICON_URL_ + p + '.png');
      d.text(P + px(58), top, px(260), px(NAME), label, { font: SANS, size: px(32), bold: true, color: SC_.INK, align: 'START', middle: true });
      d.text(P + IN - px(220), top, px(220), px(NAME), st, { font: SANS, size: px(30), bold: true, color: COLOR[r.st], align: 'END', middle: true });
      const lw = IN - px(58);
      ls.forEach((l, i) => {
        // 太長先縮小，縮到 20 還放不下才截掉尾巴，「另 n 則」一定留著
        let t = l.text; const size = Math.max(20, rptFit_(t + l.more, px(26), lw));
        if ((rptTextW_(t + l.more)) * size > lw - 16) { t = Array.from(t); while (t.length && rptTextW_(t.join('') + '…' + l.more) * size > lw - 16) t.pop(); t = t.join('') + '…'; }
        d.text(P + px(58), top + px(NAME + i * LINE), lw, px(LINE), t + l.more, { font: SANS, size: size, color: l.s === 'fail' ? COLOR.fail : SC_.SOFT, align: 'START', middle: true });
      });
      y += h;
      if (idx < SOC_PLATS_.length - 1) d.rect(P, y, IN, 1, SC_.RULE, null);
    });
    d.text(40, H - 66, W - 80, 40, '失敗會自動再試，兩次都沒成功才馬上通知你　·　每天 13:00、22:00', { font: SANS, size: 22, color: SC_.MUTE });
  });
}
// 文字版（圖卡畫失敗時用）
function socCardText_(rows, title) {
  const word = { ok: '✅', fail: '⚠️', wait: '⏳', sched: '🗓️', none: '－' };
  return '📊 全平台發佈回報｜' + title + '\n\n' + SOC_PLATS_.map(([p, label]) => {
    const r = rows[p];
    return word[r.st] + ' ' + label + (r.lines.length ? '\n' + r.lines.slice(0, 3).map(l => '　' + l.text).join('\n') : '：沒有新的發佈');
  }).join('\n');
}
// 由時間觸發器執行（每天 13:00、22:00）；也可在編輯器手動執行 socCardReport 立即看一次
// 測試（2026-12-11 彥彬「先發一次測試的給我」）：照樣畫圖卡傳出，但不更新「上次回報時間」，不影響 13:00／22:00 正式回報
function socCardTest() { return socCardReport(true); }
function socCardReport_body(test, opt) {
  test = test === true; opt = opt || {};
  const now = Date.now();
  const wk = '日一二三四五六'.charAt(Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'u')) % 7);
  const title = Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd') + '（' + wk + '）' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'HH:mm') + (test ? '　' + (opt.tag || '測試') : '') + '　上次回報後的結果';
  const rows = socCardData_(opt.since);
  const text = socCardText_(rows, title);
  let png = null;
  try { png = layoutPng_(socCardLayout_(rows, title), '全平台發佈回報_' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd_HHmm') + '.png'); } catch (e) { console.error('圖卡失敗：' + e); }
  const owner = prop_('OWNER_USER_ID'), tg = prop_('TG_OWNER_CHAT_ID');
  if (owner && !(tg && lineQuotaExhausted_())) {   // LINE 額度用完就只走 Telegram，不要兩份
    try {
      if (!png) throw new Error('沒有圖卡');
      const u = shenCardUrl_(png);
      shenLinePush_(owner, withQuick_([{ type: 'flex', altText: '全平台發佈回報', contents: { type: 'bubble', size: 'giga',
        hero: { type: 'image', url: u, size: 'full', aspectRatio: RPT_W_ + ':' + RPT_H_, aspectMode: 'cover', action: { type: 'uri', label: '放大', uri: u } } } }]));   // 回報後也帶快速回覆（2026-12-13 使用者指示）
    } catch (e) { console.error('LINE 圖卡失敗：' + e); try { push_(owner, text); } catch (e2) { console.error(e2); } }
  }
  if (tg && prop_('TELEGRAM_BOT_TOKEN')) {
    try { if (!png) throw new Error('沒有圖卡'); shenTgSend_(tg, { png: png, text: '📊 全平台發佈回報' }); }
    catch (e) { console.error('Telegram 圖卡失敗：' + e); try { tgSend_(tg, text); } catch (e2) { console.error(e2); } }
  }
  if (!test) setProp_(SOC_CARD_LAST_KEY_, String(now));
  return text;
}
// 確保每天 13:00、22:00 的觸發器存在（ytUploadNow 每次順便檢查）
function socCardEnsure_() {
  const have = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'socCardReport').length;
  if (have >= 2) return;
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'socCardReport').forEach(t => ScriptApp.deleteTrigger(t));
  [13, 22].forEach(h => ScriptApp.newTrigger('socCardReport').timeBased().atHour(h).nearMinute(0).everyDays(1).inTimezone('Asia/Taipei').create());
}

// 2026-12-19 修正（C）：每天 20:00 先檢查 IG、Threads、FB 權杖。失效或 14 天內到期就馬上通知，不等到發文時才發現。正常時不通知。
function socTokenEnsure_() {
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'socTokenCheck')) return;
  ScriptApp.newTrigger('socTokenCheck').timeBased().atHour(20).nearMinute(0).everyDays(1).inTimezone('Asia/Taipei').create();
}
// 權杖到期時間（秒）；0 代表不會到期，抓不到就回傳 null
function socTokenExpiry_(tok) {
  try {
    const r = netFetch_('https://graph.facebook.com/' + IG_VER + '/debug_token?input_token=' + encodeURIComponent(tok) + '&access_token=' + encodeURIComponent(tok), { muteHttpExceptions: true });
    const d = (JSON.parse(r.getContentText() || '{}').data) || {};
    return typeof d.expires_at === 'number' ? d.expires_at : null;
  } catch (e) { return null; }
}
function socTokenCheck_body() {
  const bad = [], soon = [];
  const WARN_MS = 14 * 86400000;
  const check = (name, fn, tok) => {
    try { fn(); } catch (e) { bad.push(name + '：' + String((e && e.message) || e).slice(0, 120)); return; }
    const exp = tok ? socTokenExpiry_(tok) : null;
    if (exp && exp * 1000 - Date.now() < WARN_MS) soon.push(name + '：約 ' + Utilities.formatDate(new Date(exp * 1000), 'Asia/Taipei', 'MM/dd') + ' 到期');
  };
  if (SOC.ig.ok()) check('IG', () => igCall_('get', prop_('IG_USER'), { fields: 'id' }), prop_('IG_TOKEN'));
  if (SOC.th.ok()) check('Threads', () => thCall_('get', 'me', { fields: 'id' }), null);
  if (SOC.fb.ok()) check('FB 粉專', () => fbCall_('get', prop_('FB_PAGE'), { fields: 'id' }), prop_('FB_TOKEN'));
  if (!bad.length && !soon.length) return 'ok';
  const lines = [];
  if (bad.length) lines.push('❌ 權杖已失效（今晚的發文會失敗）：\n' + bad.join('\n') + '\n請重新產生權杖，傳「設定 IG金鑰」「設定 Threads金鑰」「設定 FB金鑰」再設定一次。');
  if (soon.length) lines.push('⏳ 權杖快到期，請提前延長：\n' + soon.join('\n'));
  // 已失效：每天提醒；只是快到期：三天提醒一次（2026-12-22 以前快到期只寫紀錄、沒有通知到）
  if (bad.length || throttleDue_('socTokSoon', 3 * 86400000 - 3600000)) ytNotify_('🔑 社群權杖每日檢查\n' + lines.join('\n\n'));
  return lines.join('\n');
}

// 2026-12-22 修正（EP55 沒上傳）：上傳程式只看分類資料夾，直接放進「已上傳」的影片不會被上傳，原本沒有任何提醒。
// 每天檢查一次：「已上傳」裡的集數，若頻道上查不到，就通知一次（只通知，不自動上傳）。
function ytOrphanDaily_() {
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  if (prop_('ORPHAN_CHECK_DAY') === today) return;
  setProp_('ORPHAN_CHECK_DAY', today);
  const chan = ytMyVideoKeys_();   // 分系列比對（與神對話、真誠同行都有 EP08），而且只花 1～2 單位配額
  const noted = ytNotedLoad_();
  const folder = ytFolder_();
  const subs = folder.getFolders();
  const lines = [];
  while (subs.hasNext()) {
    const cat = subs.next();
    const plan = (YT_UP_CATS_[ytCatOf_(cat.getName())] || {}).plans;
    if (!plan) continue;
    const done = cat.getFoldersByName(YT_UP_DONE_NAME_);
    if (!done.hasNext()) continue;
    const fit = done.next().getFiles();
    while (fit.hasNext()) {
      const f = fit.next();
      const key = ytEpKey_(f.getName());
      if (!key || key === 'LONG' || !/\.(mp4|mov)$/i.test(f.getName())) continue;
      if (chan[(plan === 'shen' ? 'shen' : 'zhenchen') + ':' + key]) continue;
      const k = 'orphan:' + f.getId();
      if (noted.indexOf(k) >= 0) continue;
      noted.push(k);
      lines.push('・' + cat.getName() + ' ' + key + '（' + f.getName() + '）');
    }
  }
  if (noted.length) ytNotedSave_(noted);
  if (lines.length) ytNotify_('⚠️ 「已上傳」裡有影片，但頻道上查不到，所以不會自動上傳：\n' + lines.join('\n') + '\n如果要上傳，請把檔案移回分類資料夾（例如「與神對話」）。');
}
// 2026-12-19 彥彬指示「不要全部保留，只保留最近 7 集」：每個分類的「已上傳」資料夾只留集數最大的 7 支，其餘移到垃圾桶（30 天內可還原）。
// 只動「已上傳」裡已經上傳到 YouTube 的 EPxx 影片；分類資料夾本身、一念之間、還沒上傳的檔案都不動。
const YT_KEEP_LATEST_ = 7;
function ytInUse_(id) {
  return [YT_IG_QUEUE_KEY_, YT_TK_QUEUE_KEY_, 'IG_JOB', 'YT_THUMB_PENDING', YT_UP_STATE_KEY_].some(k => prop_(k).indexOf(id) >= 0);
}
function ytKeepLatest_(folder) {
  const out = [];
  const subs = folder.getFolders();
  while (subs.hasNext()) {
    const cat = subs.next();
    if (!ytCatOf_(cat.getName())) continue;
    const done = cat.getFoldersByName(YT_UP_DONE_NAME_);
    if (!done.hasNext()) continue;
    const fit = done.next().getFiles();
    const list = [];
    while (fit.hasNext()) {
      const f = fit.next();
      const m = /^EP(\d+)$/.exec(ytEpKey_(f.getName()));
      if (m) list.push({ f: f, n: parseInt(m[1], 10) });
    }
    if (list.length <= YT_KEEP_LATEST_) continue;
    list.sort((a, b) => b.n - a.n);
    // 還排著要發 IG／Threads／FB／TikTok 或等封面的影片先留著，等發完再清
    list.slice(YT_KEEP_LATEST_).filter(x => !ytInUse_(x.f.getId())).forEach(x => { x.f.setTrashed(true); out.push(x.f.getName()); });
  }
  if (out.length) ytNotify_('🗑️ 只保留最近 7 集，已移到垃圾桶（30 天內可還原）：' + out.join('、'), true);
  return out;
}

// 2026-12-19：小紅書沒有給個人創作者的公開上傳 API，所以改由小莫用網頁版操作。
// 2026-12-22 改為自動排定：時間與該集 YouTube 相同，每集只排一次，排前先查重複；只在失敗、要登入或掃碼、審核沒過時通知。
// 每集上傳成功後，在雲端硬碟「Muse交接／任務單」自動開一張【待執行】任務單，內含影片連結與劇本裡的小紅書文案。
// 封面還沒有時寫「待補」，之後由封面流程補上連結。
function museXhsTaskCard_(st) {
  const root = DriveApp.getFolderById(MUSE_HANDOFF_FOLDER_ID_);
  const it = root.getFoldersByName('任務單');
  if (!it.hasNext()) throw new Error('找不到「任務單」資料夾');
  const tasks = it.next();
  // 2027-01-01：改讀各系列的文案欄位（解心結讀 plans.json，其餘照舊）。沒有文案就不開可直接貼上的單，只提醒
  const xhs = ytSocCaps_(st).xhs || '';
  if (!xhs) { ytNotify_('⚠️ ' + (st.epKey || st.name) + ' 還沒有小紅書文案，先不開小莫任務單，請補上文案後再開。'); return; }
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd');
  const title = '【待執行】' + today + '-小紅書-' + (st.epKey || st.name) + '.md';
  const body = [
    '# 任務單：' + (st.epKey || st.name) + ' 小紅書' + (st.publishAt ? '排定公開' : '存草稿'),
    '',
    '狀態：【待執行】（由小乖自動開單，影片已上傳 YouTube）',
    '',
    '- 影片檔（雲端硬碟）：https://drive.google.com/file/d/' + st.fileId + '/view',
    '- YouTube 連結（公開時間前是私人）：https://youtu.be/' + st.videoId,
    '- 封面（Canva 設計，可下載 PNG）：' + (ytCoverLink_(st) || '待補（新版封面到位後會補上連結）'),
    '',
    '## 小紅書文案（直接複製貼上）',
    '```',
    xhs,
    '```',
    '',
    ...museAutoSchedLines_('小紅書', st.publishAt, null),
    ''
  ].join('\n');
  tasks.createFile(title, body, 'text/markdown');
  console.log('已開小紅書任務單：' + title);
}

// 一次性（2026-12-20）：EP51 上傳後 IG／Threads／FB 沒有排進佇列、也沒有任何結果紀錄，YouTube 已於 21:00 公開。
// 這裡把這支影片的三個平台立即排進佇列（由 ytIgRunQueue_ 發出），只跑一次。已成功發過的會被 IG_YT_DONE 擋掉。
const SOC_EP51_FILE_ID_ = '13ModMAuvaYv1zZjHj-j-i-yBYybQsxMY';
function ytSocEp51Once_() {
  if (prop_('SOC_EP51_FIX') === 'v1-2026-12-20') return;
  setProp_('SOC_EP51_FIX', 'v1-2026-12-20');
  const f = DriveApp.getFileById(SOC_EP51_FILE_ID_);
  const st = { fileId: f.getId(), name: f.getName(), epKey: 'EP51', coverDir: 'shen', title: '', tags: [],
    publishAt: Utilities.formatDate(new Date(), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00") };
  ytIgQueue_(st);
}

// 一次性（2026-12-21）：到粉專列表核對 EP51、EP52 的 FB 貼文，結果（含列表樣本）寫進「社群發佈紀錄」。只查詢，不重發。
function fbVerifyEpOnce_() {
  ['EP51', 'EP52'].forEach(ep => {
    const key = 'FB_VERIFY2_' + ep;
    if (prop_(key)) return;
    setProp_(key, 'v2-2026-12-22');
    const host = 'https://graph.facebook.com/' + IG_VER + '/', tok = prop_('FB_TOKEN'), pg = prop_('FB_PAGE');
    const parts = [];
    try {
      ['videos', 'video_reels'].forEach(edge => {
        const j = metaCall_(host, 'get', pg + '/' + edge, { fields: 'id,description,published', limit: '8' }, tok);
        if (j.error) { parts.push(edge + ' 錯誤：' + String(j.error.message).slice(0, 60)); return; }
        const rows = j.data || [];
        const hit = rows.some(v => String(v.description || '').indexOf(ep) >= 0);
        parts.push(edge + '(' + rows.length + ')' + (hit ? '找到' : '沒有') + '：' + rows.slice(0, 3).map(v => String(v.description || '').slice(0, 14) + (v.published === false ? '[未發]' : '')).join(' / '));
      });
    } catch (e) { parts.push('核對失敗：' + String(e && e.message || e).slice(0, 80)); }
    socSheetLog_('fb', ep + ' 粉專核對2', 0, parts.join('；'));
  });
}

// 2027-01-01 彥彬選「影片畫面」：已換過設計封面的影片改回影片自己的畫面。
// 用雲端硬碟裡這支影片檔（EPnn.mov）產生的預覽畫面，設回 YouTube 封面。
// 影片檔只留最近幾集；找不到的回傳「沒有影片檔」，交給小莫到 YouTube 後台選影片畫面。
// 手動執行：ytRevertOne_('shen', 'EP56') 一集；ytRevertBatch_(['shen:EP56', ...]) 一批（最多 4 分鐘）。
function ytRevertOne_(series, key) {
  const vids = ytMyVideoKeys_();
  const vid = vids[series + ':' + key];
  if (!vid) return key + '：YouTube 上沒有這一集';
  const it = DriveApp.searchFiles('title = "' + key + '.mov" and trashed = false');
  if (!it.hasNext()) return key + '：雲端沒有影片檔（需小莫在後台選影片畫面）';
  const f = it.next();
  const meta = Drive.Files.get(f.getId(), { fields: 'thumbnailLink' });
  if (!meta.thumbnailLink) return key + '：雲端還沒產生預覽畫面，稍後再試';
  const link = meta.thumbnailLink.replace(/=s\d+$/, '') + '=s1280';
  const r = UrlFetchApp.fetch(link, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (r.getResponseCode() !== 200) return key + '：下載預覽畫面失敗 HTTP ' + r.getResponseCode();
  const bytes = r.getBlob().getBytes();
  const sent = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes).map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  const setRes = ytSetThumbResp_(vid, bytes);
  // 驗證：換完後到 i.ytimg.com 抓一次（加隨機參數避開快取），比大小與雜湊
  let check = 'ytimg 抓取失敗';
  try {
    const c = UrlFetchApp.fetch('https://i.ytimg.com/vi/' + vid + '/maxresdefault.jpg?nc=' + Date.now(), { muteHttpExceptions: true });
    const cb = c.getContent();
    const ch = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, cb).map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
    check = 'ytimg HTTP ' + c.getResponseCode() + ' 大小 ' + cb.length + ' md5 ' + ch.slice(0, 8) + (ch === sent ? '（與送出的相同）' : '（與送出的不同）');
  } catch (e) { check = 'ytimg 抓取錯誤 ' + String((e && e.message) || e).slice(0, 80); }
  // 驗證用：把「送出的圖」和「從 ytimg 抓回的圖」各存一份到雲端「改回驗證」資料夾，方便直接看圖分辨
  try {
    const ext = ytIsPng_(bytes) ? '.png' : '.jpg';
    const fd = DriveApp.getFoldersByName('改回驗證');
    const dir = fd.hasNext() ? fd.next() : DriveApp.createFolder('改回驗證');
    dir.createFile(Utilities.newBlob(bytes, ytIsPng_(bytes) ? 'image/png' : 'image/jpeg', key + '-送出' + ext));
    dir.createFile(Utilities.newBlob(UrlFetchApp.fetch('https://i.ytimg.com/vi/' + vid + '/maxresdefault.jpg?nc=' + Date.now(), { muteHttpExceptions: true }).getContent(), 'image/jpeg', key + '-ytimg抓回.jpg'));
  } catch (e) { console.error('驗證圖存檔失敗：' + e); }
  return key + '：已改回影片畫面 | 來源雲端檔 ' + f.getId() + ' 預覽 ' + meta.thumbnailLink.replace(/^https?:\/\/([^/]+).*$/, '$1') + ' 送出 ' + bytes.length + ' bytes md5 ' + sent.slice(0, 8) + ' | thumbnails.set HTTP ' + setRes.code + ' ' + String(setRes.body).slice(0, 80) + ' | ' + check;
}
function ytSetThumbResp_(videoId, bytes) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=media&videoId=' + encodeURIComponent(videoId), {
    method: 'post', contentType: ytIsPng_(bytes) ? 'image/png' : 'image/jpeg', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: bytes,
  });
  return { code: res.getResponseCode(), body: res.getContentText() };
}
function ytRevertBatch_(list) {
  const started = Date.now(), out = [];
  for (const item of list) {
    if (Date.now() - started > 4 * 60 * 1000) { out.push('未處理：' + item); continue; }
    const [series, key] = item.split(':');
    try { out.push(series + ' ' + ytRevertOne_(series, key)); }
    catch (e) { out.push(item + '：失敗 ' + String((e && e.message) || e).slice(0, 120)); }
  }
  return out.join('\n');
}

// 2027-01-01 改回影片畫面：依 YT_REVERT_LIST 的順序，每次（每 15 分鐘的封面檢查）最多處理 YT_REVERT_PER_RUN 集，結果記在指令碼屬性 YT_REVERT_DONE。
const YT_REVERT_LIST = ['shen:EP56'];   // 2027-01-01 彥彬選「不包含，封面照改」：只改封面，文案不動；先試 EP56
const YT_REVERT_PER_RUN = 2;
function ytRevertRun_() {
  const done = JSON.parse(prop_('YT_REVERT_DONE') || '{}');
  // 2027-01-01：改用 v4| 開頭的記號，舊版（沒有寫記錄表前）已記下的結果不再擋住重試
  const todo = YT_REVERT_LIST.filter(k => !done['v4|' + k]).slice(0, YT_REVERT_PER_RUN);
  if (!todo.length) return;
  todo.forEach(item => {
    const [series, key] = item.split(':');
    let msg;
    try { msg = ytRevertOne_(series, key); } catch (e) { msg = key + '：失敗 ' + String((e && e.message) || e).slice(0, 120); }
    done['v4|' + item] = msg;
    ytRevertLog_(series, key, msg);
    ytNotify_('🖼️ 改回影片畫面 ' + series + ' ' + msg);
  });
  setProp_('YT_REVERT_DONE', JSON.stringify(done));
}
// 結果寫進試算表「改回影片畫面」分頁（時間、系列、集數、結果），之後從表判斷，不靠通知。
function ytRevertLog_(series, key, msg) {
  try {
    const ss = SpreadsheetApp.openById(COVER_EXPORT_SHEET_ID_);
    let sh = ss.getSheetByName('改回影片畫面');
    if (!sh) { sh = ss.insertSheet('改回影片畫面'); sh.appendRow(['時間', '系列', '集數', '結果']); }
    sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'), series, key, msg]);
  } catch (e) { console.error('改回影片畫面記錄失敗：' + e); }
}

// 2027-01-01 彥彬「要沒有字的畫面」：分批探測「已上架」全部集數的 YouTube 自動擷取畫面（oar1–3），只存圖到雲端「畫面探測」、不換封面。
// 每次最多處理 YT_PROBE_PER_RUN 集（不影響 15 分鐘一次的上傳），全部跑完就停；每集結果寫進「改回影片畫面」分頁（key 為 YT_PROBE）。
const YT_PROBE_NAMES = ['oar1', 'oar2', 'oar3'];
const YT_PROBE_PER_RUN = 8;
function ytFrameProbeOnce_() {
  let st = JSON.parse(prop_('YT_PROBE_V2') || 'null');
  if (!st) {
    const vids = ytMyVideoKeys_();
    const todo = Object.keys(vids).filter(k => /^(shen|zhenchen):/.test(k)).sort().map(k => ({ k: k, vid: vids[k] }));
    st = { todo: todo, done: 0 };
  }
  if (!st.todo.length) return;
  const fd = DriveApp.getFoldersByName('畫面探測');
  const dir = fd.hasNext() ? fd.next() : DriveApp.createFolder('畫面探測');
  const batch = st.todo.slice(0, YT_PROBE_PER_RUN);
  batch.forEach(item => {
    const [series, key] = item.k.split(':');
    const parts = [];
    YT_PROBE_NAMES.forEach(name => {
      const r = UrlFetchApp.fetch('https://i.ytimg.com/vi/' + item.vid + '/' + name + '.jpg?nc=' + Date.now(), { muteHttpExceptions: true });
      const code = r.getResponseCode();
      if (code === 200) {
        const b = r.getContent();
        dir.createFile(Utilities.newBlob(b, 'image/jpeg', series + '-' + key + '-' + name + '.jpg'));
        parts.push(name + ' ' + b.length);
      } else {
        parts.push(name + ' ' + code);
      }
    });
    ytRevertLog_('probe', 'YT_PROBE ' + series + ' ' + key, parts.join(' ; '));
  });
  st.todo = st.todo.slice(YT_PROBE_PER_RUN);
  st.done += batch.length;
  setProp_('YT_PROBE_V2', JSON.stringify(st));
}

// 2027-01-02 EP63（與神對話）：上傳時因試行時段誤排到 1/4 18:00。一次性改成今晚最快可公開的時間（至少 15 分鐘後），
// 並同步改 IG／Threads／FB 佇列與置頂留言佇列的時間。只改這一支（檔案 ID 11w82HY83YkIz6gtRF0xZtlV3Xbqwx-cn），已經是今晚就不動。
const EP63_FILE_ = '11w82HY83YkIz6gtRF0xZtlV3Xbqwx-cn';
function ytEp63FixOnce_() {
  const tag = 'ep63-publish-v1';
  if (prop_('EP63_FIX') === tag) return;
  setProp_('EP63_FIX', tag);
  const vid = 'PD3nGgNttdI';   // EP63 的 YouTube 影片 ID（2027-01-02 上傳時記下）
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const g = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=' + vid, { muteHttpExceptions: true, headers: auth });
  if (g.getResponseCode() !== 200) throw new Error('查詢 EP63 失敗：' + ytUpErr_(g));
  const v = (JSON.parse(g.getContentText() || '{}').items || [])[0];
  if (!v) throw new Error('YouTube 沒有這支影片：' + vid);
  const cur = v.status.publishAt || '';
  const today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  const curDay = cur ? Utilities.formatDate(new Date(cur), 'Asia/Taipei', 'yyyy-MM-dd') : '';
  if (curDay === today && Date.parse(cur) > Date.now()) { ytNotify_('✅ EP63 已排今天 ' + cur + '，不用改'); return; }
  const target = Math.ceil((Date.now() + 20 * 60000) / 300000) * 300000;   // 至少 15 分鐘後，對齊 5 分鐘
  const iso = Utilities.formatDate(new Date(target), 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00");
  const ur = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=status', {
    method: 'put', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true, headers: auth,
    payload: JSON.stringify({ id: vid, status: { privacyStatus: 'private', publishAt: iso, selfDeclaredMadeForKids: !!v.status.selfDeclaredMadeForKids, containsSyntheticMedia: v.status.containsSyntheticMedia } }),
  });
  if (ur.getResponseCode() !== 200) throw new Error('改 EP63 時間失敗：' + ytUpErr_(ur));
  // 佇列同步
  let q = []; try { q = JSON.parse(prop_(YT_IG_QUEUE_KEY_) || '[]'); } catch (e) { q = []; }
  let n1 = 0; q.forEach(x => { if (x.id === EP63_FILE_) { x.at = target; n1++; } });
  setProp_(YT_IG_QUEUE_KEY_, JSON.stringify(q));
  let pq = []; try { pq = JSON.parse(prop_(YT_PIN_QUEUE_KEY_) || '[]'); } catch (e) { pq = []; }
  let n2 = 0; pq.forEach(x => { if (x.vid === vid) { x.at = target; n2++; } });
  setProp_(YT_PIN_QUEUE_KEY_, JSON.stringify(pq));
  ytNotify_('✅ EP63 公開時間改為 ' + iso + '（原 ' + (cur || '無') + '）；IG／Threads／FB 佇列 ' + n1 + ' 筆、置頂佇列 ' + n2 + ' 筆已同步。');
}
