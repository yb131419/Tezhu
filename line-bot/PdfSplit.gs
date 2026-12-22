// 長 PDF 分段（2026-12-22）：Google 雲端把 PDF 轉成文件時只轉前 80 頁，後面的內容會直接不見。
// 做法：算出 PDF 的總頁數，超過 80 頁就做出「只列第 1–80 頁」「第 81–160 頁」…的版本，各轉一次再接起來。
// 不改原檔。分段是在檔案尾端加一小段更新（PDF 標準的增量更新），把頁面清單換成那一段。
// PDF 內容以 ISO-8859-1 字串處理（一個字元＝一個位元組）。這個檔案沒有呼叫任何 Google 服務，可離線測試：node tools/test_pdf_split.js
const PDS_PAGES_ = 80;   // Google 雲端單次轉換的頁數上限

// 解開 zlib 壓縮（Apps Script 沒有內建 zlib 解壓）。s 是壓縮資料、從 pos 開始；回傳解開後的字串
function pdsInflate_(s, pos) {
  pos += 2;   // zlib 開頭兩個位元組
  let bitBuf = 0, bitCnt = 0, len = 0, out = new Uint8Array(65536);
  const need = n => { if (len + n > out.length) { const b = new Uint8Array(Math.max(out.length * 2, len + n)); b.set(out); out = b; } };
  const bits = n => {
    while (bitCnt < n) {
      if (pos >= s.length) throw new Error('壓縮資料不完整');
      bitBuf |= (s.charCodeAt(pos++) & 255) << bitCnt; bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n; bitCnt -= n;
    return v;
  };
  const build = lens => {
    const count = new Array(16).fill(0), offs = new Array(16).fill(0), symbol = [];
    lens.forEach(l => { count[l]++; });
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    lens.forEach((l, i) => { if (l) symbol[offs[l]++] = i; });
    return { count: count, symbol: symbol };
  };
  const decode = h => {
    let code = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      code |= bits(1);
      const c = h.count[l];
      if (code - c < first) return h.symbol[index + (code - first)];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('壓縮資料錯誤');
  };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0;
      const n = (s.charCodeAt(pos) & 255) | ((s.charCodeAt(pos + 1) & 255) << 8);
      pos += 4; need(n);
      for (let i = 0; i < n; i++) out[len++] = s.charCodeAt(pos++) & 255;
      continue;
    }
    if (type === 3) throw new Error('壓縮資料錯誤');
    let lh, dh;
    if (type === 1) {
      const l = [];
      for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
      lh = build(l); dh = build(new Array(30).fill(5));
    } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Array(19).fill(0), l = [];
      const ord = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      for (let i = 0; i < nc; i++) cl[ord[i]] = bits(3);
      const ch = build(cl);
      while (l.length < nl + nd) {
        const sym = decode(ch);
        if (sym < 16) { l.push(sym); continue; }
        const v = sym === 16 ? l[l.length - 1] : 0;
        let n = sym === 16 ? 3 + bits(2) : sym === 17 ? 3 + bits(3) : 11 + bits(7);
        while (n--) l.push(v);
      }
      lh = build(l.slice(0, nl)); dh = build(l.slice(nl, nl + nd));
    }
    for (;;) {
      const sym = decode(lh);
      if (sym < 256) { need(1); out[len++] = sym; continue; }
      if (sym === 256) break;
      const n = LB[sym - 257] + bits(LE[sym - 257]), ds = decode(dh), dist = DB[ds] + bits(DE[ds]);
      if (dist > len) throw new Error('壓縮資料錯誤');
      need(n);
      for (let i = 0; i < n; i++) { out[len] = out[len - dist]; len++; }
    }
  }
  const parts = [];
  for (let i = 0; i < len; i += 8192) parts.push(String.fromCharCode.apply(null, out.subarray(i, Math.min(len, i + 8192))));
  return parts.join('');
}

// 讀 PDF 結構，回傳 { pages: [頁面物件編號…], rootPages, dict, size, root, prev, stream }；看不懂的格式（加密、損壞）丟例外
function pdsParse_(s) {
  const lastOf = re => { let m, r = null; while ((m = re.exec(s))) r = m; return r; };
  if (lastOf(/\/Encrypt\s+\d+\s+\d+\s+R/g)) throw new Error('PDF 有加密');
  const root = lastOf(/\/Root\s+(\d+)\s+(\d+)\s+R/g), sx = lastOf(/startxref\s+(\d+)/g);
  if (!root || !sx) throw new Error('找不到 PDF 目錄');
  // 所有未壓縮物件的位置（同編號以最後出現的為準）
  const at = {};
  let m, max = 0;
  const reObj = /(?:^|[\r\n\s])(\d{1,8}) (\d{1,5}) obj\b/g;
  while ((m = reObj.exec(s))) { at[m[1]] = reObj.lastIndex; max = Math.max(max, Number(m[1])); }
  // 壓縮物件包（ObjStm）裡的物件
  const packed = {};
  const reStm = /\/Type\s*\/ObjStm\b/g;
  while ((m = reStm.exec(s))) {
    const objAt = s.lastIndexOf(' obj', m.index), st = s.indexOf('stream', m.index);
    if (objAt < 0 || st < 0) continue;
    const d = s.slice(objAt + 4, st);
    const n = /\/N\s+(\d+)/.exec(d), first = /\/First\s+(\d+)/.exec(d);
    if (!n || !first) continue;
    let p = st + 6;
    if (s[p] === '\r') p++;
    if (s[p] === '\n') p++;
    let body;
    if (/\/Filter\s*\[?\s*\/FlateDecode\s*\]?/.test(d) && !/\/Predictor/.test(d)) body = pdsInflate_(s, p);
    else if (!/\/Filter/.test(d)) body = s.slice(p, s.indexOf('endstream', p));
    else throw new Error('不支援的 PDF 壓縮方式');
    const head = body.slice(0, Number(first[1])).trim().split(/\s+/).map(Number);
    for (let i = 0; i < Number(n[1]); i++) {
      const from = Number(first[1]) + head[i * 2 + 1], to = i + 1 < Number(n[1]) ? Number(first[1]) + head[i * 2 + 3] : body.length;
      packed[head[i * 2]] = body.slice(from, to);
      max = Math.max(max, head[i * 2]);
    }
  }
  const get = n => {
    if (packed[n] !== undefined) return packed[n];
    if (at[n] === undefined) throw new Error('找不到 PDF 物件 ' + n);
    const e = s.indexOf('endobj', at[n]);
    return s.slice(at[n], e < 0 ? at[n] + 100000 : e);
  };
  const ref = /\/Pages\s+(\d+)\s+\d+\s+R/.exec(get(root[1]));
  if (!ref) throw new Error('找不到頁面清單');
  const pages = [], seen = {};
  const walk = n => {
    if (seen[n]) throw new Error('頁面清單重複');
    seen[n] = true;
    const d = get(n), kids = /\/Kids\s*\[([^\]]*)\]/.exec(d);
    if (!kids) { pages.push(n); return; }
    (kids[1].match(/\d+\s+\d+\s+R/g) || []).forEach(r => walk(r.split(/\s+/)[0]));
  };
  walk(ref[1]);
  const dict = get(ref[1]).trim(), count = /\/Count\s+(\d+)/.exec(dict);
  if (!count || Number(count[1]) !== pages.length) throw new Error('頁數對不上（清單 ' + pages.length + '、標示 ' + (count && count[1]) + '）');
  const prev = Number(sx[1]);
  return { pages: pages, rootPages: ref[1], dict: dict, size: max + 1, root: root[1] + ' ' + root[2] + ' R', prev: prev, stream: s.slice(prev, prev + 4) !== 'xref' };
}

// 做出只含第 from+1 到 to 頁的版本
function pdsSlice_(s, p, from, to) {
  const kids = p.pages.slice(from, to);
  const dict = p.dict.replace(/\/Kids\s*\[[^\]]*\]/, '/Kids[' + kids.map(n => n + ' 0 R').join(' ') + ']').replace(/\/Count\s+\d+/, '/Count ' + kids.length);
  let out = s + '\n';
  const a = out.length;
  out += p.rootPages + ' 0 obj\n' + dict + '\nendobj\n';
  const x = out.length;
  if (!p.stream) {
    out += 'xref\n' + p.rootPages + ' 1\n' + ('0000000000' + a).slice(-10) + ' 00000 n \ntrailer\n<</Size ' + p.size + '/Root ' + p.root + '/Prev ' + p.prev + '>>\n';
  } else {   // 原檔用壓縮索引，更新段也要用同一種
    const row = v => String.fromCharCode(1, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255, 0);
    const data = row(a) + row(x);
    out += p.size + ' 0 obj\n<</Type/XRef/Size ' + (p.size + 1) + '/W[1 4 1]/Index[' + p.rootPages + ' 1 ' + p.size + ' 1]/Root ' + p.root + '/Prev ' + p.prev + '/Length ' + data.length + '>>\nstream\n' + data + '\nendstream\nendobj\n';
  }
  return out + 'startxref\n' + x + '\n%%EOF\n';
}
