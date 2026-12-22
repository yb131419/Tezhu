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
