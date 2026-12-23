/* ============ 試聽聲音：每個女聲各念一句，一次傳到 Telegram ============
   2026-12-22 使用者：「一次給我」——在 Telegram 打「試聽聲音」，小乖把可選的女聲各念一句傳過來，
   聽完打「換聲音 名字」換（微軟的聲音要先設定 Azure 金鑰）。 */

const VOICE_SAMPLE_TEXT_ = '你好，我是小乖。今天也辛苦了，有什麼事交給我就好。';

function voiceSample_() {
  const chatId = CURRENT_TG_CHAT_;
  if (!chatId) return '🎧 試聽請到 Telegram 打「試聽聲音」，小乖會把每個女聲各念一句傳給你。';
  const list = [
    ['marin', '1｜marin（現在的「原本」）', b => ttsAudio_(VOICE_SAMPLE_TEXT_, 'mp3', 'marin')],
    ['coral', '2｜coral（溫暖）', b => ttsAudio_(VOICE_SAMPLE_TEXT_, 'mp3', 'coral')],
    ['shimmer', '3｜shimmer（柔和）', b => ttsAudio_(VOICE_SAMPLE_TEXT_, 'mp3', 'shimmer')],
    ['sage', '4｜sage（沉穩）', b => ttsAudio_(VOICE_SAMPLE_TEXT_, 'mp3', 'sage')],
  ];
  if (azureReady_()) {
    list.push(['曉臻', '5｜微軟曉臻（台灣口音）', b => ttsAzure_(VOICE_SAMPLE_TEXT_, 'mp3', 'zh-TW-HsiaoChenNeural')]);
    list.push(['曉雨', '6｜微軟曉雨（台灣口音）', b => ttsAzure_(VOICE_SAMPLE_TEXT_, 'mp3', 'zh-TW-HsiaoYuNeural')]);
  }
  tgApi_('sendChatAction', { chat_id: chatId, action: 'record_voice' });
  const failed = [];
  list.forEach(x => {
    try {
      const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendVoice', {
        method: 'post', muteHttpExceptions: true, payload: { chat_id: String(chatId), voice: x[2](), caption: x[1] },
      });
      if (res.getResponseCode() !== 200) failed.push(x[0]);
    } catch (e) { console.error('試聽 ' + x[0] + ' 失敗：' + e.message); failed.push(x[0]); }
  });
  usageAdd_('語音合成', 'OpenAI次數', 4);
  return '🎧 上面是每個聲音念同一句。喜歡哪個就打「換聲音 名字」，例如「換聲音 sage」。'
    + (azureReady_() ? '' : '\n微軟台灣女聲（曉臻、曉雨）要先設定 Azure 金鑰才能試聽；Reels 影片的配音就是曉臻。')
    + (failed.length ? '\n（這幾個沒念出來：' + failed.join('、') + '）' : '');
}

/* ============ 語音檢查：查 Telegram 語音為什麼沒出來 ============
   2026-12-23 使用者回報 Telegram 傳語音只回文字。打「語音檢查」：
   列出語音回覆模式、上一次語音的結果，再當場做一句語音送過來，回報花幾秒、成功或失敗原因。 */
function voiceCheck_() {
  const m = voiceMode_();
  const lines = ['🔧 語音檢查',
    '・語音回覆模式：' + (m === 'always' ? '開' : m === 'off' ? '關（只回文字）' : '自動（傳語音才用語音回）'),
    '・上一次語音：' + (prop_('TG_VOICE_LAST') || '沒有紀錄（新版上線後還沒有語音訊息）')];
  const chatId = CURRENT_TG_CHAT_;
  if (!chatId) return lines.concat(['・當場試做：請到 Telegram 打「語音檢查」']).join('\n');
  const t0 = Date.now();
  try {
    const blob = ttsAudio_(VOICE_SAMPLE_TEXT_, 'mp3');
    const made = Math.round((Date.now() - t0) / 1000);
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('TELEGRAM_BOT_TOKEN') + '/sendVoice', {
      method: 'post', muteHttpExceptions: true, payload: { chat_id: String(chatId), voice: blob, caption: '語音檢查' },
    });
    usageAdd_('語音合成', 'OpenAI次數', 1);
    lines.push(res.getResponseCode() === 200
      ? '・當場試做：成功，做語音花 ' + made + ' 秒（上面那則就是）'
      : '・當場試做：語音做好了（' + made + ' 秒），但 Telegram 不收：' + res.getContentText().slice(0, 150));
  } catch (e) {
    lines.push('・當場試做：失敗（' + Math.round((Date.now() - t0) / 1000) + ' 秒）：' + String(e.message).slice(0, 200));
  }
  return lines.join('\n');
}
