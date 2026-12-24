// 測試 Code.gs 的 prop_／setProp_：太長的內容會自動分段存、讀回來一字不差。執行：node tools/test_props.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../line-bot/Code.gs'), 'utf8');
const from = src.indexOf('const PROP_MAX_BYTES_'), to = src.indexOf('/* ============ 一次性安裝');
assert(from > 0 && to > from, '找不到 prop_／setProp_');
const db = {}, LIMIT = 9 * 1024;
let onRead = null;
const store = {
  getProperty: k => { if (onRead) onRead(k); return k in db ? db[k] : null; },
  setProperty: (k, v) => { if (Buffer.byteLength(String(v)) > LIMIT) throw new Error('屬性太長：' + k); db[k] = String(v); },
};
const { prop_, setProp_ } = new Function('PropertiesService', 'Utilities', src.slice(from, to) + '\nreturn { prop_, setProp_ };')(
  { getScriptProperties: () => store }, { sleep: () => {} });

setProp_('a', '短'); assert.strictEqual(db.a, '短'); assert.strictEqual(prop_('a'), '短');
assert.strictEqual(prop_('沒有'), '');
setProp_('ascii', 'x'.repeat(8500)); assert(!('ascii#1' in db), '沒超過上限不該分段');

const item = n => ({ p: 'ig', id: 'f' + n, cap: ('先替對方想一下🙏\n').repeat(40), at: n });
const q = Array.from({ length: 18 }, (_, i) => item(i));   // 6 集 × 3 個平台
const s = JSON.stringify(q);
assert.throws(() => store.setProperty('old', s), '這個長度原本就存不進去');
setProp_('q', s); assert.strictEqual(prop_('q'), s);
for (let i = 2790; i < 2810; i++) { const t = 'a'.repeat(i) + '🙏'.repeat(4000); setProp_('e', t); assert.strictEqual(prop_('e'), t); }

// 由長變短、再變長，不會讀到舊的分段
setProp_('q', '[]'); assert.strictEqual(prop_('q'), '[]');
const s2 = JSON.stringify(q.slice(0, 9)); setProp_('q', s2); assert.strictEqual(prop_('q'), s2);

// 讀到一半剛好被別的排程改寫：會重讀，拿到新的完整內容
let hit = false;
onRead = k => { if (k === 'q#2' && !hit) { hit = true; onRead = null; setProp_('q', s); } };
assert.strictEqual(prop_('q'), s); onRead = null;
// 分段壞掉：丟出錯誤，不回傳殘缺內容
delete db['q#2']; assert.throws(() => prop_('q'), /不完整/);
console.log('prop_／setProp_ 測試通過');
