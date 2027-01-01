# 用法：python3 tools/build_shen_scripts.py <來源 HTML 檔> [輸出檔，預設 ShenScripts.html]
# 來源需含 <h2> 分段，以及 <details><summary>檔名</summary><pre>內文</pre></details> 的劇本區塊。
# 產出的頁面有快速導覽：上方是集數按鈕（點了展開該集並跳過去）、搜尋（檔名與劇本內文）、全部收合。
# 各集預設收合，只顯示標題；每次產生都會同時更新 shen-latest.json。
import datetime
import html as _html
import json
import os
import re
import sys

src = open(sys.argv[1], encoding='utf-8').read()
JXJ = os.path.basename(sys.argv[2] if len(sys.argv) > 2 else '') == 'JieXinJie.html'   # 《解心結》自己一頁，共用同一套版面
YNZ = os.path.basename(sys.argv[2] if len(sys.argv) > 2 else '') == 'YiNianZhiJian.html'   # 《一念之間》自己一頁（2026-12-31）
body = src[src.index('<h2>'):]
tokens = re.finditer(r'<h2>(.*?)</h2>|<details><summary>(.*?)</summary>.*?<pre>(.*?)</pre></details>', body, re.S)

sections = []  # 每段：{'title': 段名, 'items': [{'id', 'label', 'summary', 'pre'}]}
ids_seen = set()
for m in tokens:
    if m.group(1) is not None:
        sections.append({'title': m.group(1), 'items': []})
        continue
    if not sections:
        sections.append({'title': '', 'items': []})
    summary, pre = m.group(2), m.group(3)
    ep = re.match(r'Ep(\d+)', summary)
    jx = re.match(r'解心結 第(\d+)集', summary)   # 另一個系列，按鈕寫「第 N 集」，不和與神對話的 EP 混在一起
    if jx:
        label = '第 %d 集' % int(jx[1])
        base = 'jxj-' + jx[1]
    elif summary == '解心結 人物定裝板.md':
        label, base = '人物', 'jxj-board'
    elif summary == '解心結 場景定裝板.md':
        label, base = '場景', 'jxj-scenes'
    elif summary == '一念之間 人物定裝板.md':
        label, base = '人物', 'ynz-board'
    elif summary == '一念之間 場景定裝板.md':
        label, base = '場景', 'ynz-scenes'
    elif summary == '與神對話 人物定裝板.md':
        label, base = '人物', 'shen-board'
    elif summary == '與神對話 場景定裝板.md':
        label, base = '場景', 'shen-scenes'
    elif ep:
        label = 'EP' + ep.group(1)
        base = 'ep' + ep.group(1) + ('-169' if '16x9' in summary else '-916')
    else:
        yn = re.search(r'第(\d+)部', summary)
        label = '第%s部' % yn[1] if yn else summary.replace('.md', '')
        base = 'long-%s' % yn[1] if yn else 'long'
    item_id = base
    if item_id in ids_seen:
        item_id = base + '-' + str(len(ids_seen))
    ids_seen.add(item_id)
    sections[-1]['items'].append({'id': item_id, 'label': label, 'summary': summary, 'pre': pre})

count = sum(len(s['items']) for s in sections)


def row_label(title):
    if '直式' in title:
        return '9:16'
    if '橫式' in title:
        return '16:9'
    if '一念之間' in title:
        return '一念之間'
    return title


def nav_row(sec):
    chips = ''.join('<a class="chip" href="#%s" data-target="%s">%s</a>' % (it['id'], it['id'], it['label'])
                    for it in sec['items'])
    return '<div class="jrow"><span class="jlab">%s</span>%s</div>' % (row_label(sec['title']), chips)


# 劇本內文的標題行（# 主標題、## 子標題、### 分段標題）顯示成標題大小（2026-11-30 使用者指示「每段標題改成子標題的大小」）。
# 只加樣式，文字與 # 符號都保留，複製全文和搜尋的內容不變。
HEAD_RE = re.compile(r'^(#{1,3}) (.+)$', re.M)


def style_heads(pre):
    return HEAD_RE.sub(lambda m: '<span class="h%d"><span class="hm">%s </span>%s</span>' % (len(m.group(1)), m.group(1), m.group(2)), pre)


def split_platform(pre):
    """「六、各平台貼文」拆成一張一張的卡片，每張一鍵複製（2026-12-08 使用者指示「神對話劇本頁也要一鍵複製」）。
    pre 是已經 html 跳脫的文字；回傳（前面的文字, 卡片 HTML）。"""
    k = pre.find('六、各平台貼文')
    if k < 0:
        return pre, ''
    start = pre.rfind('\n', 0, k) + 1
    head, tail = pre[:start], pre[start:]
    raw = _html.unescape(tail)
    cards = []
    for m in re.finditer(r'### (.+?)\n```\n(.*?)\n```', raw, re.S):
        label, body = m.group(1), m.group(2)
        cards.append('<div class="pl"><div class="plh">%s</div><pre class="plpre">%s</pre>'
                     '<button type="button" class="cp pcp" data-text="%s">複製%s</button></div>'
                     % (_html.escape(label, quote=False), _html.escape(body, quote=False),
                        _html.escape(body, quote=True), _html.escape(label, quote=False)))
    return head, '<div class="plwrap"><div class="plh0">六、各平台貼文</div>' + ''.join(cards) + '</div>' if cards else (pre, '')


SEG_SPLIT = re.compile(r'^(?=### )', re.M)

# 2026-12-18 使用者指示「劇本置頂留言要能複製」：置頂留言（開頭那行與「三、YouTube 發布內容」的框）後面各加一個「複製置頂留言」按鈕。
# 按鈕放在 <pre> 外面（把 pre 切成兩段），複製全文、搜尋與下載用的原文不會多出按鈕字。
PIN_RE = re.compile(r'(^\*\*置頂留言\*\*：(.+)$|\*\*置頂留言\*\*[^\n]*\n```\n(.+?)\n```)', re.M)
# 2026-12-28 彥彬「視線和台詞要先寫進九宮格」：九宮格的說明與出圖提示詞各自收合，出圖提示詞可以一鍵複製。文字不變。
GRID_RE = re.compile(r'^\*\*(九宮格[^\n]*)\*\*\n((?:(?!\n\n\*\*).)*)\n', re.M | re.S)


def grid_html(m):
    body = m.group(2); code = re.fullmatch(r'```\n(.*)\n```', body, re.S)
    btn = '<div class="pinbar"><button type="button" class="cp pcp">複製這張九宮格</button></div>' if code else ''
    return '<details class="seg"><summary><span class="stitle">%s</span></summary>%s<pre>\n%s</pre></details>' % (m.group(1), btn, code.group(1) if code else body)


def plain_pre(text):
    """一般段落；九宮格切出來收合，其餘交給 pin_pre。text 是已跳脫的文字。"""
    out, pos = [], 0
    for m in GRID_RE.finditer(text):
        if text[pos:m.start()].strip():
            out.append(pin_pre(text[pos:m.start()].strip('\n')))
        out.append(grid_html(m))
        pos = m.end()
    out.append(pin_pre(text[pos:].lstrip('\n') if pos else text))
    return ''.join(out)


def pin_pre(text):
    """一般段落的 <pre>；遇到置頂留言就在它後面切開、插入複製按鈕。text 是已跳脫的文字。"""
    out, pos = [], 0
    for m in PIN_RE.finditer(text):
        pin = _html.unescape(m.group(2) or m.group(3) or '').strip()
        if not pin:
            continue
        out.append('<pre>\n%s</pre>' % style_heads(text[pos:m.end()]))
        out.append('<div class="pinbar"><button type="button" class="cp pcp" data-text="%s">複製置頂留言</button></div>'
                   % _html.escape(pin, quote=True))
        pos = m.end()
    out.append('<pre>\n%s</pre>' % style_heads(text[pos:]))
    return ''.join(out)


def segments_html(body):
    """2026-12-15 使用者指示「每一個分段要能縮小」：每個 ### 分段（例：1｜0:00–0:04（4 秒）｜近景）
    各自是一個可收合的 details，預設收起（點分段標題才展開）；標題前的文字（例：二、複製貼上專區）是最前面的一般段落。
    只改版面，文字不變（複製與搜尋用的是 template 裡的原文）。"""
    out = []
    for chunk in SEG_SPLIT.split(body):
        if not chunk:
            continue
        if chunk.startswith('### '):
            first, _, rest = chunk.partition('\n')
            # 2026-12-15 使用者回報「第十段複製會連帶複製到其他」：最後一段後面接的 ## 小節（三、四、五…）與「**片尾字幕卡**」不屬於該段，切開放在段落外面
            m = re.search(r'^(?:#{1,2} |\*\*片尾)', rest, re.M)  # 片尾字幕卡（字尾卡）也不屬於第十段
            tail = ''
            if m:
                tail, rest = rest[m.start():], rest[:m.start()]
            out.append('<details class="seg"><summary><button type="button" class="segcp">複製</button><span class="stitle"><span class="hm">### </span>%s</span></summary>'
                       '<pre>\n%s</pre></details>' % (first[4:], style_heads(rest)))  # 開頭多一個換行：HTML 會吃掉 <pre> 後第一個換行
            if tail.strip():
                out.append(plain_pre(tail))
        elif chunk.strip():
            out.append(plain_pre(chunk))
    return ''.join(out)


def display_name(it):
    """2026-12-15：9:16 與 16:9 各自的集數標題都標明版本，避免混在一起。只改顯示文字，檔名與來源不變。"""
    name = it['summary'].replace('.md', '').replace(' 16x9', '')
    if it['id'].startswith('jxj'):
        m = re.search(r'^# (解心結 第 \d+ 集：.+)$', it['pre'], re.M)
        return m[1] if m else name
    if it['id'].startswith('long'):   # 一念之間各部：標題後面加上故事名
        m = re.search(r'^# 一念之間 第 \d+ 部：(.+)$', it['pre'], re.M)
        return name + '｜' + m[1] if m else name
    if it['id'].endswith('-169'):
        return name + ' · 16:9 橫式'
    if it['id'].endswith('-916'):
        return name + ' · 9:16 直式'
    return name


def group_html(sec):
    parts = ['<section class="grp">']
    if sec['title']:
        parts.append('<h2 class="sec">%s</h2>' % sec['title'])
    for it in sec['items']:
        # 顯示名稱不帶 .md（只改顯示，檔名與來源不變）
        body, plat = split_platform(it['pre'])
        parts.append('<details class="item" id="%s"><summary>%s</summary>'
                     '<div class="bar"><button type="button" class="cp">複製全文</button>'
                     '<button type="button" class="cp dl">下載 .md 檔（匯入備忘錄）</button></div>'
                     '%s%s</details>' % (it['id'], display_name(it), segments_html(body), plat))
    parts.append('</section>')
    return ''.join(parts)


nav = ('<nav class="jump" aria-label="快速導覽">'
       '<div class="jtools"><input id="q" type="search" placeholder="搜尋集數或內文，例如 %s" autocomplete="off">'
       '<button type="button" id="collapse">全部收合</button></div>'
       '<p class="jstat" id="jstat"></p>'
       .replace('%s', '便當' if JXJ else '第1部' if YNZ else 'EP10')
       + ''.join(nav_row(s) for s in sections if s['items']) +
       '</nav>')

TEMPLATE = r'''<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>__SERIES__劇本全集</title>
<style>
  :root{--paper:#F5F0E3;--paper-2:#FFFCF6;--ink:#1E1A14;--ink-soft:#5C5343;--ink-faint:#A0937A;--line:rgba(30,25,18,.11);--gold:#A8782E;--gold-deep:#7E5A22;--gold-soft:#D9B873;--gold-wash:rgba(168,120,46,.12);--shadow:0 1px 2px rgba(30,25,18,.04),0 16px 36px rgba(30,25,18,.08);--serif:"Noto Serif TC","Songti TC","PMingLiU",serif;--sans:-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;}
  @media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--paper:#17140F;--paper-2:#1F1B15;--ink:#F1EADB;--ink-soft:#BDB39C;--ink-faint:#867D68;--line:rgba(255,245,225,.10);--gold:#D9B873;--gold-deep:#E8CB92;--gold-wash:rgba(217,184,115,.12);--shadow:0 16px 36px rgba(0,0,0,.35);}}
  *{box-sizing:border-box;}
  [hidden]{display:none!important;}
  html,body{margin:0;padding:0;background:var(--paper);color:var(--ink);}
  body{font-family:var(--sans);font-size:15px;line-height:1.7;-webkit-text-size-adjust:100%;padding:env(safe-area-inset-top,0) max(16px,env(safe-area-inset-right,0px)) 56px max(16px,env(safe-area-inset-left,0px));}
  .wrap{max-width:760px;margin:0 auto;}
  .top{display:flex;align-items:center;gap:12px;padding:18px 0 6px;}
  .back{display:inline-flex;align-items:center;gap:6px;min-height:44px;text-decoration:none;color:var(--gold-deep);font-size:14px;border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:6px 14px;}
  .cats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:14px 0 4px;}
  .cat{font:inherit;font-size:13px;min-height:44px;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;text-align:center;text-decoration:none;color:var(--ink-soft);border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:10px 2px;letter-spacing:0;}
  .cat.on{color:var(--gold-deep);border-color:rgba(168,120,46,.45);background:var(--gold-wash);font-weight:600;}
  header{padding:14px 0 14px;}
  .kicker{font-family:var(--serif);font-size:13px;letter-spacing:5px;color:var(--gold);font-weight:600;margin:0 0 6px;}
  h1{font-family:var(--serif);font-size:26px;letter-spacing:3px;margin:0 0 8px;font-weight:700;}
  .note{color:var(--ink-soft);font-size:13px;margin:0;}
  .ver{margin-left:auto;color:var(--ink-soft);font-size:13px;letter-spacing:.5px;white-space:nowrap;font-variant-numeric:tabular-nums;}
  /* 快速導覽：固定在上方，集數按鈕橫向捲動，省空間 */
  .jump{position:sticky;top:0;z-index:5;background:var(--paper);padding:8px 0 8px;border-bottom:1px solid var(--line);margin-bottom:6px;}
  .jtools{display:flex;gap:8px;align-items:center;}
  #q{flex:1;min-width:0;font:inherit;font-size:15px;padding:9px 14px;border-radius:999px;border:1px solid var(--line);background:var(--paper-2);color:var(--ink);outline:none;}
  #q:focus{border-color:var(--gold);}
  #collapse{font:inherit;font-size:14px;min-height:44px;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:10px 16px;white-space:nowrap;cursor:pointer;}
  .jstat{font-size:13px;color:var(--ink-soft);margin:6px 2px 2px;min-height:18px;}
  .jrow{display:flex;align-items:center;gap:6px;overflow-x:auto;white-space:nowrap;padding:4px 0;scrollbar-width:none;-webkit-overflow-scrolling:touch;}
  .jrow::-webkit-scrollbar{display:none;}
  .jlab{flex:0 0 auto;font-size:13px;color:var(--ink-soft);letter-spacing:1px;margin-right:4px;}
  .chip{flex:0 0 auto;font-size:14px;min-height:44px;display:inline-flex;align-items:center;color:var(--gold-deep);text-decoration:none;border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:10px 15px;}
  .chip:active{background:var(--gold-wash);}
  .sec{font-family:var(--serif);font-size:15px;letter-spacing:4px;color:var(--gold-deep);font-weight:600;margin:26px 2px 12px;}
  details.item{scroll-margin-top:316px;background:var(--paper-2);border:1px solid var(--line);border-radius:18px;margin:0 0 10px;overflow:hidden;box-shadow:var(--shadow);}
  details.item[open]{border-color:var(--gold-soft);}
  summary{cursor:pointer;padding:15px 18px;font-family:var(--serif);font-weight:700;letter-spacing:1px;word-break:break-all;list-style:none;}
  summary::-webkit-details-marker{display:none;}
  summary::after{content:"›";float:right;color:var(--gold);font-size:22px;line-height:1;transition:transform .2s;}
  details[open] summary::after{transform:rotate(90deg);}
  .bar{padding:0 18px 12px;display:flex;flex-wrap:wrap;gap:8px;}
  .cp{font:inherit;font-size:14px;min-height:44px;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:10px 18px;cursor:pointer;}
  .cp.done{color:#1F8A72;}
  pre{white-space:pre-wrap;word-break:break-word;font-family:var(--sans);font-size:14px;line-height:1.75;margin:0;padding:14px 18px 20px;border-top:1px solid var(--line);}
  pre .h1,pre .h2,pre .h3{display:inline-block;width:100%;box-sizing:border-box;font-family:var(--serif);font-weight:700;color:var(--gold-deep);letter-spacing:1px;line-height:1.5;}
  pre .h1{font-size:19px;margin:4px 0 2px;}
  pre .h2,pre .h3{font-size:16px;margin:6px 0 0;}
  pre .h3{padding-top:8px;border-top:1px dashed var(--line);}
  pre .hm{color:var(--ink-faint);font-weight:400;}
  /* 每個分段可收合（2026-12-15）：分段之間用細線分開，標題與集數標題同一套字型 */
  details.seg{border-top:1px solid var(--line);}
  details.seg>summary{list-style:none;display:flex;align-items:baseline;gap:10px;padding:13px 18px 11px;font-family:var(--serif);font-size:15px;font-weight:600;color:var(--gold-deep);letter-spacing:.5px;word-break:break-all;cursor:pointer;}
  details.seg>summary::-webkit-details-marker{display:none;}
  details.seg>summary::after{content:none;}
  details.seg>summary .stitle{flex:1 1 auto;min-width:0;}
  .segcp{flex:0 0 auto;font-family:var(--sans);font-size:13px;min-height:40px;font-weight:400;letter-spacing:0;line-height:1.4;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:8px 13px;cursor:pointer;}
  details.seg>summary::before{content:"›";flex:0 0 auto;color:var(--gold);font-size:20px;line-height:1;transition:transform .2s;}
  details.seg[open]>summary::before{transform:rotate(90deg);}
  details.seg>summary .hm{color:var(--ink-faint);font-weight:400;}
  details.seg>summary:hover{background:var(--gold-wash);}
  details.seg>pre{border-top:none;padding-top:0;}
  .cp:focus-visible,summary:focus-visible,.back:focus-visible,.chip:focus-visible,#collapse:focus-visible{outline:2px solid var(--gold);outline-offset:2px;}
.pl{margin:12px 0 4px;}
  .pinbar{padding:0 18px 4px;}
  .pinbar+pre{border-top:none;padding-top:0;}
  pre:has(+.pinbar){padding-bottom:10px;}
  .plwrap{margin-top:18px;border-top:1px solid var(--line);padding-top:12px;}
  .plh0{font-family:var(--serif);font-weight:700;margin:0 0 6px;}
  .plh{font-weight:600;color:var(--gold-deep);margin:10px 0 4px;}
  .plpre{white-space:pre-wrap;word-break:break-word;background:var(--paper-2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:14px;margin:0 0 6px;}
</style>
</head>
<body>
<div class="wrap">
  <div class="top"><a class="back" href="Assistant.html">‹ 回小乖主頁</a><span class="ver">__STAMP__</span></div>
  <nav class="cats" aria-label="劇本分類"><a class="cat__ON_SHEN__" href="ShenScripts.html">與神對話</a><a class="cat__ON_JXJ__" href="JieXinJie.html">解心結</a><a class="cat__ON_YNZ__" href="YiNianZhiJian.html">一念之間</a><a class="cat" href="recruit/index.html">真誠同行</a></nav>
  <header>
    <p class="kicker">__SERIES__</p>
    <h1>__SERIES__劇本全集</h1>
    <p class="note">點上方的集數可直接跳到該集，也可以搜尋；點標題展開，按「複製全文」即可複製。最新版排在最上面。</p>
  </header>
  __NAV__
  __GROUPS__
</div>
<script>
(function(){
  var q = document.getElementById('q');
  var stat = document.getElementById('jstat');
  var items = [].slice.call(document.querySelectorAll('details.item'));
  var chips = [].slice.call(document.querySelectorAll('.chip'));
  var groups = [].slice.call(document.querySelectorAll('.grp'));
  var total = items.length - document.querySelectorAll('#jxj-board, #jxj-scenes, #shen-board, #shen-scenes, #ynz-board, #ynz-scenes').length;   // 定裝板不算一集
  // 複製全文、下載、搜尋用的原文：依序取各段（### 標題＋換行＋內文），與原本的劇本文字相同
  function rawOf(d){
    return [].slice.call(d.children).filter(function(c){ return c.tagName === 'PRE' || c.classList.contains('seg'); }).map(function(c){
      if (c.tagName === 'PRE') return c.textContent;
      return c.querySelector('.stitle').textContent + '\n' + c.querySelector('pre').textContent;
    }).join('');
  }
  var texts = items.map(function(d){ return (d.querySelector('summary').textContent + ' ' + rawOf(d)).toLowerCase(); });

  function apply(){
    var k = q.value.trim().toLowerCase();
    var shown = 0, vis = {};
    items.forEach(function(d, i){
      var on = !k || texts[i].indexOf(k) >= 0;
      d.hidden = !on; vis[d.id] = on; if (on && !/^jxj-[bs]/.test(d.id)) shown++;
    });
    groups.forEach(function(g){ g.hidden = !g.querySelector('details.item:not([hidden])'); });
    chips.forEach(function(c){ c.hidden = !vis[c.getAttribute('data-target')]; });
    stat.textContent = k ? ('找到 ' + shown + ' 集（共 ' + total + ' 集）') : ('共 ' + total + ' 集');
  }
  q.addEventListener('input', apply);

  // 點集數：展開該集並捲到標題
  document.addEventListener('click', function(e){
    var c = e.target.closest('a.chip');
    if (!c) return;
    e.preventDefault();
    var d = document.getElementById(c.getAttribute('data-target'));
    if (!d) return;
    d.open = true;
    history.replaceState(null, '', '#' + d.id);
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('collapse').addEventListener('click', function(){
    items.forEach(function(d){ d.open = false; });
  });

  // 複製全文（2026-11-30 照使用者「心經3」在 Mac 備忘錄的樣子）：純文字照舊（貼到影片工具不變），
  // 另外附一份格式文字給備忘錄：# / ## / ### 變成一般大小的粗體（不顯示 # 符號），``` 框變成灰色區塊，其餘是一般段落。
  // 用 copy 事件寫入，不帶網頁樣式，也不需要剪貼簿權限。
  function esc(s){ return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  // 2026-11-30 使用者：貼到備忘錄後「段落之間要用空格區分開」→ 原文的空行都保留成空白行，每個標題前後也留一行；**粗體** 轉成粗體不顯示星號。
  function inline(s){ return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  function toHtml(txt){
    var out = [], block = null;
    var blank = function(){ if (out.length && out[out.length - 1] !== '<div><br></div>') out.push('<div><br></div>'); };
    txt.split('\n').forEach(function(l){
      if (/^```/.test(l)) {
        if (block === null) block = [];
        else { out.push('<pre>' + block.join('\n') + '</pre>'); block = null; }
        return;
      }
      if (block !== null) { block.push(esc(l)); return; }
      var m = l.match(/^(#{1,3}) (.+)$/);
      // 2026-12-06 使用者回報貼到備忘錄「字變很大、又無法縮小」：標題不再用 h1–h3（備忘錄會放大字、又不會變成可收合標題），
      // 改成一般大小的粗體，和 PR #573 的結論一致；要收合時在備忘錄手動設「子標題」。
      if (m) { blank(); out.push('<div><b>' + inline(m[2]) + '</b></div>'); return; }
      if (!l.trim() || /^-{3,}$/.test(l.trim())) { blank(); return; }
      out.push('<div>' + inline(l) + '</div>');
    });
    if (block !== null) out.push('<pre>' + block.join('\n') + '</pre>');
    return '<meta charset="utf-8">' + out.join('');
  }
  document.addEventListener('click', function(e){
    var b = e.target.closest('.cp'); if (!b || b.classList.contains('dl') || b.classList.contains('pcp')) return;  // 單段複製（各平台、置頂留言）另有處理
    e.preventDefault();
    var txt = rawOf(b.closest('details')), rich = toHtml(txt);
    var done = function(){ b.textContent = '已複製 ✓'; b.classList.add('done'); setTimeout(function(){ b.textContent = '複製全文'; b.classList.remove('done'); }, 1600); };
    var set = false;
    var onCopy = function(ev){ ev.clipboardData.setData('text/plain', txt); ev.clipboardData.setData('text/html', rich); ev.preventDefault(); set = true; };
    document.addEventListener('copy', onCopy);
    var ta = document.createElement('textarea');
    ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (err) {}
    document.removeEventListener('copy', onCopy); document.body.removeChild(ta);
    if (set) return done();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function(){ b.textContent = '請手動長按複製'; });
    else b.textContent = '請手動長按複製';
  });

  // 下載 .md 檔（2026-11-30）：Mac 備忘錄用「檔案 > 匯入 Markdown」匯入，#、##、### 會變成標題、標頭、子標頭，每段可收合。
  // 備忘錄貼上格式文字時不會套用標題樣式，所以另外提供這個方式。
  document.addEventListener('click', function(e){
    var b = e.target.closest('.cp.dl'); if (!b) return;
    e.preventDefault();
    var d = b.closest('details');
    // 檔名用英數字（部分瀏覽器遇到中文檔名會變成「download」）；匯入後備忘錄的標題取自劇本第一行
    var name = d.id.replace(/^ep(\d+)-916$/, 'EP$1_9x16').replace(/^ep(\d+)-169$/, 'EP$1_16x9').replace(/^long-?(\d*)$/, 'YiNianZhiJian_$1').replace(/^jxj-(\d+)$/, 'JieXinJie_$1').replace('jxj-board', 'JieXinJie_characters').replace('jxj-scenes', 'JieXinJie_scenes').replace('ynz-board', 'YiNianZhiJian_characters').replace('ynz-scenes', 'YiNianZhiJian_scenes') + '.md';
    var blob = new Blob([rawOf(d)],{ type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
    var old = b.textContent; b.textContent = '已下載 ✓'; b.classList.add('done');
    setTimeout(function(){ b.textContent = old; b.classList.remove('done'); }, 1800);
  });

  // 《解心結》已搬到自己的頁面，舊連結（#jxj-01）自動帶過去
  if (/^#jxj-/.test(location.hash) && !/JieXinJie/.test(location.pathname)) { location.replace('JieXinJie.html' + location.hash); return; }

  // 網址帶 #EP10 之類的錨點時，直接展開那一集
  var h = decodeURIComponent(location.hash.slice(1));
  var t = h && document.getElementById(h);
  if (t && t.tagName === 'DETAILS') {
    t.open = true;
    setTimeout(function(){ t.scrollIntoView({ block: 'start' }); }, 60);
  }
  apply();
})();
</script>
<script>(function(){document.addEventListener('click',function(e){var b=e.target.closest('.pcp');if(!b)return;
  var t=b.getAttribute('data-text')||((b.parentNode.nextElementSibling||{}).textContent||'').trim();var old=b.textContent;  // 九宮格沒有 data-text，直接複製下面那一框
  function done(ok){b.textContent=ok?'已複製 ✓':'複製失敗';setTimeout(function(){b.textContent=old;},1600);}
  function fb(){var ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(x){}document.body.removeChild(ta);done(ok);}
  if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(t).then(function(){done(true);},fb);}else{fb();}
});})();</script>
<script>(function(){document.addEventListener('click',function(e){var b=e.target.closest('.segcp');if(!b)return;e.preventDefault();e.stopPropagation();var s=b.closest('details.seg');if(!s)return;var st=s.querySelector('.stitle');var parts=[].slice.call(s.children).filter(function(c){return c.tagName!=='SUMMARY';}).map(function(c){return c.textContent;});var txt=st.textContent+'\n'+parts.join('\n');var old=b.textContent;function done(ok){b.textContent=ok?'已複製 ✓':'複製失敗';setTimeout(function(){b.textContent=old;},1600);}function fb(){var ta=document.createElement('textarea');ta.value=txt;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;left:0;top:0;opacity:0;';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(x){}document.body.removeChild(ta);done(ok);}if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(txt).then(function(){done(true);},fb);}else{fb();}});})();</script>
</body>
</html>
'''

import hashlib
_content_hash = hashlib.sha1((nav + ''.join(group_html(s) for s in sections if s['items'])).encode('utf-8')).hexdigest()[:7]
STAMP = 'v ' + _content_hash + ' · ' + datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y/%m/%d %H:%M')
html = (TEMPLATE.replace('__SERIES__', '解心結' if JXJ else '一念之間' if YNZ else '與神對話').replace('__ON_SHEN__', ' on' if not (JXJ or YNZ) else '').replace('__ON_JXJ__', ' on' if JXJ else '').replace('__ON_YNZ__', ' on' if YNZ else '')
        .replace('__STAMP__', STAMP).replace('__NAV__', nav).replace('__GROUPS__', '\n'.join(group_html(s) for s in sections if s['items'])))
out_path = sys.argv[2] if len(sys.argv) > 2 else 'ShenScripts.html'
open(out_path, 'w', encoding='utf-8').write(html)
print('sections items:', count, 'bytes:', len(html.encode()))

if JXJ or YNZ:   # shen-latest.json 只記與神對話
    sys.exit()

# 同一次執行同時產生 shen-latest.json（目前沒有頁面讀取它，保留是因為排程 shen-page.yml 會一併提交它；確認不再需要後可一起移除）
vert = next((s for s in sections if '直式' in s['title'] and s['items']), None)
latest = vert['items'][0]['summary'].replace('.md', '') if vert else ''
updated = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y/%m/%d')
json_path = os.path.join(os.path.dirname(os.path.abspath(out_path)), 'shen-latest.json')
open(json_path, 'w', encoding='utf-8').write(json.dumps({'latest': latest, 'updated': updated, 'count': count}, ensure_ascii=False) + '\n')
print('latest:', latest, 'updated:', updated)
