// 測試 Code.gs 四段流程（全部用假的服務，不會真的發文或動日曆）：
// 1. 自動發文準備影片失敗要重排  2. 對話刪行程要連提醒一起刪  3. 日曆刪除失敗要留著下次再刪  4. LINE 語音長度。執行：node tools/test_flows.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = f => fs.readFileSync(path.join(__dirname, '../line-bot', f), 'utf8');
const code = src('Code.gs'), yt = src('YtUpload.gs');
const fn = (s, name) => { const m = s.match(new RegExp('^function ' + name + '\\([\\s\\S]*?^}', 'm')); assert(m, '找不到 ' + name); return m[0]; };
const load = (bodies, env, ret) => new Function(...Object.keys(env), 'console', bodies.join('\n') + '\nreturn ' + ret + ';')(...Object.values(env), { error() {}, log() {} });

/* 1. 自動發文 */
function runJob(job) {
  const db = { IG_JOB: JSON.stringify(job), Q: '[]' }, out = { tell: [], sheet: [], log: [], kick: 0 };
  load([fn(code, 'igJob_body'), fn(yt, 'ytIgRequeueFailed_')], {
    ScriptApp: { getProjectTriggers: () => [] }, IG_BTN: '發社群', SOC: { ig: { name: 'IG' }, fb: { name: 'FB' } }, YT_IG_QUEUE_KEY_: 'Q',
    igState_: k => JSON.parse(db[k] || 'null'), prop_: k => db[k] || '', setProp_: (k, v) => { db[k] = v; },
    socMedia_: () => { throw new Error('雲端硬碟暫時連不上'); }, socCaps_: () => ({}), noTok_: s => s,
    igCleanup_: () => {}, igTell_: (j, t) => { out.tell.push(t); }, ytIgKickLocked_: () => { out.kick++; },
    ytIgPushFront_: (q, x) => q.unshift(x), ytIgMarkDone_: () => assert.fail('不該記成已發'),
    socSheetLog_: (p, n, i, r) => out.sheet.push(r), socLog_: (p, n, s) => out.log.push(s),
  }, 'igJob_body')();
  assert.strictEqual(db.IG_JOB, '');
  return Object.assign(out, { q: JSON.parse(db.Q) });
}
const auto = n => ({ auto: true, n: n, name: 'EP55', targets: ['ig'], items: [{ t: 'video', drive: 'f1' }], caps: { ig: '文案', thr: '回覆' }, res: {} });
let o = runJob(auto(0));
assert.strictEqual(o.q.length, 1); assert.strictEqual(o.q[0].id, 'f1'); assert.strictEqual(o.q[0].cap, '文案'); assert.strictEqual(o.q[0].n, 1);
assert.strictEqual(o.kick, 1); assert.strictEqual(o.tell.length, 0); assert(/會自動再試/.test(o.sheet[0]));
o = runJob(auto(2));
assert.strictEqual(o.q.length, 0); assert.deepStrictEqual(o.log, ['fail']); assert(/EP55/.test(o.tell[0]) && /雲端硬碟/.test(o.tell[0]));
o = runJob({ targets: ['ig'], items: [], res: {} });   // 手動發文：照舊請他再按一次
assert.strictEqual(o.q.length, 0); assert.strictEqual(o.tell.length, 1); assert(/可以再按一次/.test(o.tell[0]));

/* 2. 對話刪行程 */
const applyActions_ = load([fn(code, 'applyActions_')], { uid_: () => 'x', parseAt_: () => 1 }, 'applyActions_');
const d = { todos: [], notes: [], deleted: {}, events: [{ id: 'e1', title: '開會' }, { id: 'e2', title: '看診' }],
  reminders: [{ id: 'h1_e1', src: 'e1' }, { id: 'h1_e2', src: 'e2' }, { id: 'r1', text: '喝水' }] };
applyActions_(d, [{ type: 'delete', id: '[e1]' }]);
assert.deepStrictEqual(d.reminders.map(r => r.id), ['h1_e2', 'r1']); assert(d.deleted.e1 && d.deleted.h1_e1);

/* 3. 日曆 */
const db = { GCAL_MAP: JSON.stringify({ gone: ['c1', '2099-01-01', 'x'], moved: ['c2', '2099-01-01', '舊'] }) };
let fail = '服務暫時無法使用'; const deleted = [], made = [];
const gcalSync_ = load([fn(code, 'gcalSync_')], {
  prop_: k => db[k] || '', setProp_: (k, v) => { db[k] = v; }, TZ: '', hm_: t => t || '', parseAt_: () => 0,
  Utilities: { formatDate: () => '2026-12-24' },
  CalendarApp: {
    getEventById: id => ({ deleteEvent: () => { if (fail) throw new Error(fail); deleted.push(id); } }),
    getDefaultCalendar: () => ({ createAllDayEvent: t => { made.push(t); return { getId: () => 'new', removeAllReminders() {} }; } }),
  },
}, 'gcalSync_');
const data = { events: [{ id: 'moved', date: '2099-01-02', title: '改期' }] }, map = () => JSON.parse(db.GCAL_MAP);
gcalSync_(data); assert.strictEqual(map().gone[3], 1); assert.strictEqual(made.length, 0, '舊的還沒刪掉就不能先建新的');
fail = ''; gcalSync_(data); assert.deepStrictEqual(deleted, ['c1', 'c2']); assert.deepStrictEqual(made, ['改期']); assert(!map().gone && map().moved[0] === 'new');
db.GCAL_MAP = JSON.stringify({ gone: ['c1', '2099-01-01', 'x'] });
fail = 'The calendar event does not exist, or it has already been deleted.'; gcalSync_({ events: [] }); assert.deepStrictEqual(map(), {});
db.GCAL_MAP = JSON.stringify({ gone: ['c1', '2099-01-01', 'x'] });
fail = '壞了'; for (let i = 0; i < 5; i++) gcalSync_({ events: [] }); assert.deepStrictEqual(map(), {}, '最多試 5 次');
/* 4. LINE 語音長度：逐格加總（Apps Script 的位元組是 -128～127） */
const mp3Ms_ = load([fn(code, 'mp3Ms_')], {}, 'mp3Ms_');
const frame = (h, len) => h.concat(Array(len - h.length).fill(0));
const mp3 = frames => Array.from(new Int8Array(Uint8Array.from([].concat(...frames))));
const voice = Array(100).fill(frame([0xff, 0xf3, 0x64, 0xc4], 144));   // 24kHz 48kbps，每格 24 毫秒
assert.strictEqual(mp3Ms_(mp3(voice)), 2400);
assert.strictEqual(mp3Ms_(mp3([frame([0xff, 0xf3, 0x84, 0xc4], 192)].concat(voice))), 2424);   // 檔頭那格位元率不同也不影響
assert.strictEqual(mp3Ms_(Array(80000).fill(0)), 10000);
/* 5. 公開時段：與神對話一律 21:00（2027-01-02 試行已結束）；真誠同行一律 12:00 */
const trial = yt.match(/^const YT_HOUR_TRIAL_ = .*$/m)[0];
const fmtTw = (d, tz, f) => { const s = new Date(d.getTime() + 8 * 3600000).toISOString(); return f === 'yyyy-MM-dd' ? s.slice(0, 10) : s.slice(0, 16) + ':00+08:00'; };
const slotAt = (now, hour, slots, ref) => {
  const ms = Date.parse(now + '+08:00');
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } };
  return load(['const YT_SLOT_CUTOFF_MIN_ = 30, YT_SLOT_LATE_MS_ = 3 * 3600 * 1000;', 'const YT_ALT_CATS_ = { \'神對話\': 1, \'解心結\': 1 };', trial, fn(yt, 'ytHourOn_'), fn(yt, 'ytSlotHour_'), fn(yt, 'ytSlotTaken_'), fn(yt, 'ytDayOwner_'), fn(yt, 'ytNextSlot_')],
    { Date: FakeDate, Utilities: { formatDate: fmtTw }, ytScheduledSlots_: () => slots || [], prop_: () => '' }, 'ytNextSlot_')(hour, null, ref ? Date.parse(ref + '+08:00') : ms);
};
const on = (day, hour) => ({ day: day, hour: hour });
assert.strictEqual(slotAt('2026-12-27T10:00:00', 21), '2026-12-27T21:00:00+08:00');
assert.strictEqual(slotAt('2026-12-27T10:00:00', 21, [on('2026-12-27', 21)]), '2026-12-28T21:00:00+08:00');
assert.strictEqual(slotAt('2026-12-28T20:40:00', 21, [], '2026-12-28T20:25:00'), '2026-12-28T21:00:00+08:00', '21:30 前放進雲端算當天');
assert.strictEqual(slotAt('2026-12-28T21:40:00', 21, [], '2026-12-28T21:35:00'), '2026-12-29T21:00:00+08:00', '21:30 後排隔天');
assert.strictEqual(slotAt('2026-12-28T10:00:00', 21, [on('2026-12-28', 21)]), '2026-12-29T21:00:00+08:00', '當天已排 21:00 不能再排一支');
assert.strictEqual(slotAt('2026-12-28T10:00:00', 21, [on('2026-12-28', 12)]), '2026-12-28T21:00:00+08:00', '真誠同行不佔晚上時段');
assert.strictEqual(slotAt('2027-01-10T19:00:00', 21), '2027-01-10T21:00:00+08:00', '1/10 也是 21:00（試行已結束）');
assert.strictEqual(slotAt('2026-12-28T10:00:00', 12), '2026-12-28T12:00:00+08:00');
/* 7. 解心結檔名：資料夾裡的 Ep01.mov 認成 JX01，不會變成與神對話的 EP01 */
{
  const ek = load([fn(yt, 'ytEpPad_'), fn(yt, 'ytEpOf_'), fn(yt, 'ytEpKey_')], {}, 'ytEpKey_');
  assert.strictEqual(ek('Ep01.mov', '解心結'), 'JX01');
  assert.strictEqual(ek('EP01.mov', '解心結'), 'JX01');
  assert.strictEqual(ek('解心結 第01集｜便當.mov', '解心結'), 'JX01');
  assert.strictEqual(ek('EP05｜x.mp4', '神對話'), 'EP05');
  assert.strictEqual(ek('Ep01.mov', '神對話'), 'EP01');
}
/* 8. 解心結截止 20:00：21:00 的影片，20:00 前放進來才算當天 */
{
  const mk = (now, ref) => {
    const ms = Date.parse(now + '+08:00');
    const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } };
    return load(['const YT_SLOT_CUTOFF_MIN_ = 30, YT_SLOT_LATE_MS_ = 3 * 3600 * 1000;', 'const YT_JX_CUTOFF_HOUR_ = 20;', 'const YT_ALT_CATS_ = { \'神對話\': 1, \'解心結\': 1 };', trial,
      fn(yt, 'ytHourOn_'), fn(yt, 'ytSlotHour_'), fn(yt, 'ytSlotTaken_'), fn(yt, 'ytDayOwner_'), fn(yt, 'ytNextSlot_')],
      { Date: FakeDate, Utilities: { formatDate: fmtTw }, ytScheduledSlots_: () => [], prop_: k => (k === 'JX_START' ? '2027-01-01' : '') }, 'ytNextSlot_')(21, null, Date.parse(ref + '+08:00'), '解心結');
  };
  assert.strictEqual(mk('2027-01-01T18:00:00', '2027-01-01T17:57:00'), '2027-01-01T21:00:00+08:00', '17:57 放進來，今晚 21:00');
  assert.strictEqual(mk('2027-01-01T20:10:00', '2027-01-01T20:10:00'), '2027-01-03T21:00:00+08:00', '20:10 才放進來，排到下一個解心結日');
}
/* 6. 解心結與神對話隔天輪流：解心結那天 20:00 前沒有影片不改給與神對話，20:00 後沒有解心結影片才改（補位排 21:00） */
{
  const JX = { start: '2027-01-02' };
  const wait = { v: false };
  const mk = (now) => {
    const ms = Date.parse(now + '+08:00');
    const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } };
    return load(['const YT_SLOT_CUTOFF_MIN_ = 30, YT_SLOT_LATE_MS_ = 3 * 3600 * 1000;', 'const YT_JX_CUTOFF_HOUR_ = 20;', 'const YT_ALT_CATS_ = { \'神對話\': 1, \'解心結\': 1 };', trial,
      fn(yt, 'ytHourOn_'), fn(yt, 'ytSlotHour_'), fn(yt, 'ytSlotTaken_'), fn(yt, 'ytDayOwner_'), fn(yt, 'ytJxDayOpen_'), fn(yt, 'ytNextSlot_')],
      { Date: FakeDate, Utilities: { formatDate: fmtTw }, ytScheduledSlots_: () => [], prop_: k => (k === 'JX_START' ? JX.start : ''),
        ytJxWaiting_: () => wait.v, ytFolder_: () => null }, 'ytNextSlot_');
  };
  const pick = (now, hour, cat, waiting) => { wait.v = !!waiting; return mk(now)(hour, null, undefined, cat); };
  // 1/2 是解心結的日子，1/3 是與神對話的日子
  assert.strictEqual(pick('2027-01-02T10:00:00', 21, '神對話', false), '2027-01-03T21:00:00+08:00', '解心結那天 20:00 前不改給與神對話');
  assert.strictEqual(pick('2027-01-02T20:30:00', 21, '神對話', false), '2027-01-02T21:00:00+08:00', '20:00 後沒有解心結影片，與神對話補上，排 21:00');
  assert.strictEqual(pick('2027-01-02T20:30:00', 21, '神對話', true), '2027-01-03T21:00:00+08:00', '20:00 後解心結有影片，就留給解心結');
  assert.strictEqual(pick('2027-01-02T10:00:00', 21, '解心結', false), '2027-01-02T21:00:00+08:00', '解心結 21:00，試行期間不變成 18:00');
  assert.strictEqual(pick('2027-01-03T10:00:00', 21, '解心結', false), '2027-01-04T21:00:00+08:00', '解心結不排與神對話的日子');
}
console.log('發文、刪行程、日曆、公開時段流程測試通過');
