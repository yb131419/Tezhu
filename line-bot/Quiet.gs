/* ============ 深夜不吵你（2026-12-23 彥彬卡片「確認修改（四項都改）」）============
   台北 23:00–08:00 的一般通知先存起來，早上 8 點後第一次 ytUploadNow 合併成一則 Telegram 送出。
   發文或上傳失敗、行程提醒、彥彬自己按出來的結果都不經過這裡，照舊立即送。
   每則各存一個指令碼屬性（NQ_ 開頭）：不同觸發器同時寫也不會互相蓋掉，送成功才刪。 */
const NQ_PRE_ = 'NQ_';
const NQ_FROM_ = 23, NQ_TO_ = 8;

function nightQuiet_() {
  const h = Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'H'));
  return h >= NQ_FROM_ || h < NQ_TO_;
}
// 現在是深夜就先存起來並回傳 true；白天、或存不進去時回傳 false，由呼叫的地方照常送出
function nightHold_(text) {
  if (!nightQuiet_()) return false;
  try {
    setProp_(NQ_PRE_ + Date.now() + '_' + Math.floor(Math.random() * 1e6), Utilities.formatDate(new Date(), 'Asia/Taipei', 'HH:mm') + ' ' + String(text).slice(0, 1500));
    console.log('深夜先不傳，早上再送：' + String(text).slice(0, 120));
    return true;
  } catch (e) { console.error('夜間通知存不進去，改為立即送：' + e); return false; }
}
// ytNotify_ 用：這則是不是可以等到早上的一般通知（其他 ⚠️ 都是上傳或發文失敗，要立即送）
function nightCanWait_(text) {
  const t = String(text);
  return /^(✅|📤|🎉|🎵|📕|🔑|⏸️)/.test(t) || /^⚠️[^\n]*(封面|說明沒有更新|改名失敗)/.test(t);
}
function nightFlush_() {
  if (nightQuiet_()) return '深夜';
  const store = PropertiesService.getScriptProperties();
  const keys = store.getKeys().filter(k => k.indexOf(NQ_PRE_) === 0).sort();
  if (!keys.length) return '沒有留下的通知';
  const tg = prop_('TG_OWNER_CHAT_ID');
  if (!tg || !tgSend_(tg, '🌙 昨晚的通知（' + keys.length + ' 則）\n\n' + keys.map(k => prop_(k)).join('\n\n'))) throw new Error('夜間通知沒有送出，下一輪再試');
  keys.forEach(k => store.deleteProperty(k));
  return '已送出 ' + keys.length + ' 則';
}
