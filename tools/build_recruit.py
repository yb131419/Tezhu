import re, html, unicodedata
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "recruit"
SUB = "約 57 秒｜9:16｜固定角色：彥彬、若熙｜場景：咖啡廳窗邊"
CAPTION = "收入依個人努力與經營而定，不保證獲利。"

# (seconds, kind, speaker, text)  kind: scene | line | caption
EPS = {
 "EP01": ("帳單壓得喘不過氣", [
  (4,"line","若熙","「帳單又來了。」"),
  (6,"line","彥彬","「每個月都這樣？我想先聽你說。」"),
  (6,"line","若熙","「我上班很穩，但總覺得少了點什麼。」"),
  (5,"line","彥彬","「少了什麼？你最先想到的畫面是什麼？」"),
  (6,"line","若熙","「小孩放學，我能在門口等孩子。」"),
  (5,"line","彥彬","「這就是你要的理由，我們先把它找到。」"),
  (6,"line","若熙","「找到了，我好像有點懂自己了。」"),
  (8,"line","彥彬","「先想清楚為什麼，再談要做什麼，兩件事分開。」"),
  (4,"line","若熙","「嗯，我先把理由寫下來。」"),
  (7,"line","彥彬","「寫完，我們再一起看它值不值得守。」"),
 ]),
 "EP02": ("想答應又猶豫", [
  (4,"line","若熙","「我想了一整週。」"),
  (6,"line","彥彬","「想到的結論是什麼？」"),
  (6,"line","若熙","「我不想為了錢，犧牲陪小孩的時間。」"),
  (5,"line","彥彬","「那這就是你的標準，對不對？」"),
  (6,"line","若熙","「對，時間是我的底線。」"),
  (5,"line","彥彬","「選擇在你，我只陪你看清楚標準。」"),
  (6,"line","若熙","「那如果不符合，你會不會失望？」"),
  (8,"line","彥彬","「會有一點，但我寧可你選得踏實，不要選得勉強。」"),
  (4,"line","若熙","「好，我照自己的標準來。」"),
  (7,"line","彥彬","「對，你的標準，就是最好的答案。」"),
 ]),
 "EP03": ("失敗三次還想做", [
  (4,"line","彥彬","「你知道我最喜歡哪一刻嗎？」"),
  (6,"line","若熙","「哪一刻？我很好奇。」"),
  (6,"line","彥彬","「是朋友聽懂了，眼睛亮起來的那一刻。」"),
  (5,"line","若熙","「你做這件事，是因為喜歡分享？」"),
  (6,"line","彥彬","「對，喜歡把好東西講給在乎的人聽。」"),
  (5,"line","若熙","「那失敗的時候，熱情還在嗎？」"),
  (6,"line","彥彬","「還在，因為我在乎的不是結果，是人。」"),
  (8,"line","若熙","「聽起來，你其實很享受這段過程。」"),
  (4,"line","彥彬","「是，慢慢來，才會真的喜歡。」"),
  (7,"line","若熙","「我也想找到那一刻。」"),
 ]),
 "EP04": ("怕學不會好孤單", [
  (4,"line","若熙","「我最怕影響到家人。」"),
  (6,"line","彥彬","「所以我們先守住三件事：時間、家人、自己。」"),
  (6,"line","若熙","「那其他的呢？能不能再多一點？」"),
  (5,"line","彥彬","「不能。守不住的，就不做。」"),
  (6,"line","若熙","「你會不會為了成績，犧牲掉朋友？」"),
  (5,"line","彥彬","「不會，朋友是先放在前面的。」"),
  (6,"line","若熙","「我相信你，但我還是要自己看著。」"),
  (8,"line","彥彬","「對，你看著最好，守住的東西，本來就該你來守。」"),
  (4,"line","若熙","「好，那我們說好。」"),
  (7,"line","彥彬","「說好了，我們一起守著。」"),
 ]),
 "EP05": ("家人擔心被騙", [
  (4,"line","媽媽","「你又在看那些東西？」"),
  (6,"line","若熙","「我在找我為什麼要做，想跟您說清楚。」"),
  (6,"line","媽媽","「我只怕你被騙，錢白花了。」"),
  (5,"line","若熙","「我知道您擔心，所以我先說理由。」"),
  (6,"line","媽媽","「理由？那你為什麼要做？」"),
  (5,"line","若熙","「因為想陪小孩吃飯，也想守住時間。」"),
  (6,"line","媽媽","「好，那你每天要做什麼？」"),
  (8,"line","若熙","「每天先顧家，再把喜歡的事，慢慢做。」"),
  (4,"line","媽媽","「好，我等你回家吃飯。」"),
  (7,"line","若熙","「媽，今晚我煮湯，您來嚐嚐。」"),
 ]),
}
EP01_TITLE = "先問再說"

def count_chars(s):
    return sum(1 for ch in s if unicodedata.category(ch)[0] not in ("P","Z"))

def check(ep, segs):
    for sec, kind, spk, text in segs:
        if kind == "line":
            body = re.sub(r"^「|」$", "", text)
            n = count_chars(body)
            assert sec >= 4, (ep, text)
            assert n <= 3*sec, (ep, text, n, sec)
    total = sum(s[0] for s in segs)
    assert total == 57, (ep, total)
    assert len(segs) == 10, (ep, len(segs))
    return total

import datetime
STAMP = "更新 " + datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y/%m/%d %H:%M")

CSS = """
  :root{--paper:#F5F0E3;--paper-2:#FFFCF6;--ink:#1E1A14;--ink-soft:#5C5343;--ink-faint:#A0937A;--line:rgba(30,25,18,.11);--gold:#A8782E;--gold-deep:#7E5A22;--gold-soft:#D9B873;--gold-wash:rgba(168,120,46,.12);--shadow:0 1px 2px rgba(30,25,18,.04),0 16px 36px rgba(30,25,18,.08);--serif:"Noto Serif TC","Songti TC","PMingLiU",serif;--sans:-apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;}
  @media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--paper:#17140F;--paper-2:#1F1B15;--ink:#F1EADB;--ink-soft:#BDB39C;--ink-faint:#867D68;--line:rgba(255,245,225,.10);--gold:#D9B873;--gold-deep:#E8CB92;--gold-wash:rgba(217,184,115,.12);--shadow:0 16px 36px rgba(0,0,0,.35);}}
  *{box-sizing:border-box;}
  html,body{margin:0;padding:0;background:var(--paper);color:var(--ink);}
  body{font-family:var(--sans);font-size:15px;line-height:1.7;-webkit-text-size-adjust:100%;padding:env(safe-area-inset-top,0) max(16px,env(safe-area-inset-right,0px)) 56px max(16px,env(safe-area-inset-left,0px));}
  .wrap{max-width:760px;margin:0 auto;}
  .top{display:flex;align-items:center;gap:12px;padding:18px 0 6px;}
  .back{display:inline-flex;align-items:center;gap:6px;text-decoration:none;color:var(--gold-deep);font-size:14px;border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:6px 14px;}
  .ver{margin-left:auto;color:var(--ink-faint);font-size:12px;letter-spacing:.5px;white-space:nowrap;font-variant-numeric:tabular-nums;}
  .cats{display:flex;gap:8px;margin:14px 0 4px;}
  .cat{font:inherit;font-size:14px;text-decoration:none;color:var(--ink-soft);border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:7px 16px;}
  .cat.on{color:var(--gold-deep);border-color:rgba(168,120,46,.45);background:var(--gold-wash);font-weight:600;}
  header{padding:14px 0 14px;}
  .kicker{font-family:var(--serif);font-size:12px;letter-spacing:5px;color:var(--gold);font-weight:600;margin:0 0 6px;}
  h1{font-family:var(--serif);font-size:26px;letter-spacing:3px;margin:0 0 8px;font-weight:700;}
  .sub{color:var(--ink-soft);font-size:13px;margin:0 0 18px;}
  .sec{font-family:var(--serif);font-size:15px;letter-spacing:4px;color:var(--gold-deep);font-weight:600;margin:26px 2px 12px;}
  .card{background:var(--paper-2);border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:0 0 10px;box-shadow:var(--shadow);}
  .seg-head{font-family:var(--serif);font-size:14px;font-weight:700;color:var(--gold-deep);letter-spacing:1px;margin-bottom:6px;}
  .seg-head span{font-family:var(--sans);font-weight:400;color:var(--ink-faint);margin-left:6px;letter-spacing:0;}
  .line{font-size:17px;}
  .bar{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 14px;}
  .cp{font:inherit;font-size:13px;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:6px 16px;cursor:pointer;}
  .cp.done{color:#1F8A72;}
  .jump{position:sticky;top:0;z-index:5;background:var(--paper);padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:6px;}
  .jtools{display:flex;gap:8px;align-items:center;}
  #q{flex:1;min-width:0;font:inherit;font-size:15px;padding:9px 14px;border-radius:999px;border:1px solid var(--line);background:var(--paper-2);color:var(--ink);outline:none;}
  #collapse{font:inherit;font-size:13px;color:var(--gold-deep);background:var(--gold-wash);border:1px solid rgba(168,120,46,.3);border-radius:999px;padding:8px 14px;white-space:nowrap;cursor:pointer;}
  .jrow{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}
  .chip{font-size:13px;color:var(--gold-deep);text-decoration:none;border:1px solid var(--line);background:var(--paper-2);border-radius:999px;padding:4px 11px;}
  .jstat{font-size:13px;color:var(--ink-faint);margin-top:6px;}
  details.item{scroll-margin-top:200px;background:var(--paper-2);border:1px solid var(--line);border-radius:18px;margin:0 0 10px;overflow:hidden;box-shadow:var(--shadow);}
  details.item[open]{border-color:var(--gold-soft);}
  details.item summary{cursor:pointer;padding:15px 18px;font-family:var(--serif);font-weight:700;letter-spacing:1px;list-style:none;}
  details.item summary::-webkit-details-marker{display:none;}
  details.item summary::after{content:"›";float:right;color:var(--gold);font-size:22px;line-height:1;transition:transform .2s;}
  details.item[open] summary::after{transform:rotate(90deg);}
  details.item .bar{padding:0 18px 12px;}
  details.item pre{white-space:pre-wrap;word-break:break-word;font-family:var(--sans);font-size:14px;line-height:1.75;margin:0;padding:14px 18px 20px;border-top:1px solid var(--line);}
  pre.prompt{white-space:pre-wrap;word-break:break-word;background:#0f0d0a;color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-family:ui-monospace,Menlo,monospace;font-size:13px;line-height:1.7;margin:6px 0 10px;}
  .line b{color:var(--gold-deep);font-weight:700;margin-right:2px;}
  .scene{color:var(--ink-soft);font-size:14px;font-style:italic;}
  .ep-list a{display:block;text-decoration:none;color:var(--ink);}
  .ep-list .card{transition:border-color .2s;}
  .ep-list a:hover .card,.ep-list a:active .card{border-color:var(--gold-soft);}
  .ep-list .seg-head{margin-bottom:2px;}
  .ep-list .ttl{font-family:var(--serif);font-size:18px;font-weight:700;letter-spacing:1px;}
  .note{margin-top:26px;font-size:13px;color:var(--ink-faint);border-top:1px solid var(--line);padding-top:14px;}
  a{color:var(--gold-deep);}
  :focus-visible{outline:2px solid var(--gold);outline-offset:2px;}
"""

CHARS = [
  ("若熙", "女性，35 歲，160 公分，體型正常。長捲髮，側邊編成麻花辮；開朗溫暖的表情。服裝：米白荷葉邊上衣、米色長裙、淺色平底鞋。色彩：米白、米色、深棕髮色。"),
  ("彥彬", "男性，35 歲，體型正常。圓框銀色細邊眼鏡，短黑髮。服裝：白色格紋襯衫、深灰長褲、咖啡色皮帶與皮鞋。色彩：白、深灰、咖啡、眼鏡銀。"),
]

def char_block():
    rows = "".join(f'<div class="card"><div class="seg-head">{html.escape(n)}</div><div class="line">{html.escape(d)}</div></div>' for n, d in CHARS)
    return '<div class="sec">角色設定</div>' + rows

# 兩人同框的段落（集數, 段號）；沒列在這裡的段落只放說話者一人。目前沒有兩人同框的段落。
TWO_SHOT = set()

SEG_CHAR = {
  "若熙": "若熙｜女性，35 歲，160 公分，體型正常。長捲髮，側邊編成麻花辮；開朗溫暖的表情。服裝：米白荷葉邊上衣、米色長裙、淺色平底鞋。色彩：米白、米色、深棕髮色。",
  "彥彬": "彥彬｜男性，35 歲，體型正常。圓框銀色細邊眼鏡，短黑髮。服裝：白色格紋襯衫、深灰長褲、咖啡色皮帶與皮鞋。色彩：白、深灰、咖啡、眼鏡銀。",
  "媽媽": "媽媽｜中年，米色針織外套，短髮。",
}

def page(title, body):
    body = body.replace('</a></div>', '</a><span class="ver">' + STAMP + '</span></div>', 1)
    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>{CSS}</style>
</head>
<body>
<main>
{body}
</main>
</body>
</html>
"""

SETTING = {"EP01": "咖啡廳窗邊", "EP02": "家裡餐桌", "EP03": "清晨廚房", "EP04": "社區圖書館長桌", "EP05": "晚餐餐桌"}
STORY = {
 "EP01": ("帳單壓得喘不過氣", "上班族為每月帳單煩惱，彥彬先問清楚，請她先找到最在意的三件事。", "每個月的帳單，你最想先解決哪一筆？", "先找到自己為什麼，再談要做什麼。", ["先問清楚，再談方向", "為什麼比做什麼更重要", "寫下最在意的三件事"]),
 "EP02": ("想答應又猶豫", "若熙差點答應，又收回去；彥彬把選擇權還給她，請她自己定標準。", "你的選擇標準，是誰定的？", "標準由自己定，選擇才踏實。", ["時間是底線，就照底線選", "不合適就停，不勉強", "被拒絕，也能照常前進"]),
 "EP03": ("失敗三次還想做", "彥彬一天失敗三次，仍然每晚記下做了什麼，若熙問他還好嗎。", "今天失敗了三次，你還會繼續嗎？", "熱愛在過程裡，不在結果裡。", ["每次失敗都改一個小地方", "每晚記下做了什麼", "在乎的是人，不只是結果"]),
 "EP04": ("怕學不會好孤單", "若熙怕自己學不會，彥彬分享第一週也記不住，教她每天問一題。", "你怕影響到家人嗎？", "先守住時間、家人與自己。", ["守不住的，就不做", "有問題就問，不硬撐", "沒有笨問題，只有沒問的問題"]),
 "EP05": ("家人擔心被騙", "媽媽擔心若熙被騙，若熙先說理由，再把每一筆寫在紙上給家人看。", "家人問你為什麼，你會怎麼說？", "把為什麼說清楚，家人才會放心。", ["先講理由，再講做法", "每一筆都寫在紙上", "答應了，就每一步都先講"]),
}
TAGS = "#真誠同行 #經營理念 #找到為什麼 #溝通 #陪伴"
PIN = {
 "EP01": "你最在意的三件事是什麼？留言告訴我。",
 "EP02": "你的選擇標準是什麼？留言分享。",
 "EP03": "你最喜歡工作裡的哪一刻？留言告訴我。",
 "EP04": "你最想守住的是什麼？留言分享。",
 "EP05": "家人是怎麼看待你的選擇的？留言告訴我。",
}


COPY_JS = "<script>\n(function(){\n  // 複製全文：純文字照舊，另附格式文字（標題、灰色區塊），貼到 Mac 備忘錄可用。\n  var b = document.getElementById('copyall'); if (!b) return;\n  b.addEventListener('click', function(e){\n    e.preventDefault();\n    var txt = document.getElementById('fulltxt').value;\n    var rich = document.getElementById('fullrich').innerHTML;\n    var done = function(){ b.textContent = '已複製 ✓'; b.classList.add('done'); setTimeout(function(){ b.textContent = '複製全文'; b.classList.remove('done'); }, 1600); };\n    var set = false;\n    var onCopy = function(ev){ ev.clipboardData.setData('text/plain', txt); ev.clipboardData.setData('text/html', rich); ev.preventDefault(); set = true; };\n    document.addEventListener('copy', onCopy);\n    var ta = document.createElement('textarea');\n    ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';\n    document.body.appendChild(ta); ta.select();\n    try { document.execCommand('copy'); } catch (err) {}\n    document.removeEventListener('copy', onCopy); document.body.removeChild(ta);\n    if (set) return done();\n    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function(){ b.textContent = '請手動長按複製'; });\n    else b.textContent = '請手動長按複製';\n  });\n})();\n</script>\n"

def quote(text):
    """台詞本身已帶「」時不再多包一層（避免提示詞出現「「…」」）。"""
    t = text.strip()
    return t if t.startswith("「") else f"「{t}」"

def full_script(ep, title, segs):
    """整集純文字與格式文字（複製全文用）：標題、全部台詞、基本資料、複製貼上提示詞、YT 發布內容。"""
    setting = SETTING[ep]
    main_title, story, hook, theme, bullets = STORY[ep]
    yt_title = f"真誠同行 {ep}｜{main_title} {TAGS.split()[0]}"
    desc = "\n".join([
        "關注頻道，每天一則真誠同行。",
        "覺得有幫助，就分享給需要的朋友，順手按個讚。",
        hook,
        f"真誠同行 {ep}，這段對話想告訴你：{theme}",
        "",
        "本集重點：",
    ] + ["・" + b for b in bullets] + ["", "本系列為經營理念分享，非收益承諾。", "", TAGS])
    L = []  # (kind, text): h1 / h2 / p / code
    L.append(("h1", f"真誠同行 {ep}｜{main_title}"))
    L.append(("h2", "全部台詞"))
    for sec, kind, spk, text in segs:
        if kind == "line":
            L.append(("p", f"{spk}：{text}"))
    L.append(("h2", "一、基本資料"))
    L.append(("p", f"影片標題：{yt_title}"))
    L.append(("p", f"劇情：{story}"))
    L.append(("p", f"畫面風格：紀錄片隨手拍風格，自然光，色彩柔和，固定場景：{setting}。"))
    L.append(("p", "格式：直式 9:16 與橫式 16:9 同一套台詞，約 57 秒，10 段。"))
    L.append(("p", f"封面大字：{main_title}"))
    L.append(("h2", "二、複製貼上專區"))
    L.append(("p", "每一段的提示詞只寫畫面中入鏡的角色：只有一人入鏡就只放一位角色，兩人同框才放兩位，直接複製即可。"))
    for label, prefix in (("9:16 直式", "9:16 直式"), ("16:9 橫式", "16:9 橫式")):
        L.append(("h3", label))
        t = 0
        for n, (sec, kind, spk, text) in enumerate(segs, 1):
            start, end = t, t + sec
            t = end
            ch = "，".join(SEG_CHAR[k] for k in ("彥彬", "若熙")) if (ep, n) in TWO_SHOT else SEG_CHAR.get(spk, spk)
            shot = "中景" if n % 3 == 1 else ("近景" if n % 3 == 2 else "中景")
            prompt = (f"{prefix}，景別：{shot}，運鏡：固定鏡頭不移動，{setting}，"
                      f"{ch}，{spk}說：{quote(text)}，溫暖自然光，紀錄片隨手拍風格，"
                      "無字幕、無文字、無對白字幕、無水印，聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。")
            L.append(("h3", f"{n}｜0:{start:02d}–0:{end:02d}（{sec} 秒）｜{shot}"))
            L.append(("p", f"{spk}：{text}"))
            L.append(("code", prompt))
    L.append(("h2", "三、YouTube 發布內容"))
    L.append(("h3", "影片標題")); L.append(("code", yt_title))
    L.append(("h3", "影片說明")); L.append(("code", desc))
    L.append(("h3", "置頂留言")); L.append(("code", PIN[ep]))
    L.append(("h3", "標籤")); L.append(("code", TAGS))
    L.append(("p", "本系列為經營理念分享，非收益承諾。"))
    # 2026-12-06 使用者回報貼到備忘錄「字變很大、又無法縮小」：照 PR #573 的結論，
    # 純文字段落之間留空行；格式文字的標題用一般大小的粗體（不用 h1–h3，備忘錄會放大字），
    # 提示詞是灰色區塊；要收合時在備忘錄手動設「子標題」。
    plain_lines = []
    esc_ = lambda x: html.escape(x, quote=False)
    rich = []
    def gap():
        if plain_lines and plain_lines[-1] != "": plain_lines.append("")
        if rich and rich[-1] != "<div><br></div>": rich.append("<div><br></div>")
    for k, t in L:
        if k in ("h1", "h2", "h3"):
            gap(); plain_lines.append(t); rich.append(f"<div><b>{esc_(t)}</b></div>")
        elif k == "code":
            plain_lines.append(t); rich.append(f"<pre>{esc_(t)}</pre>"); gap()
        else:
            for part in t.split("\n"):
                if part.strip():
                    plain_lines.append(part); rich.append(f"<div>{esc_(part)}</div>")
                else:
                    gap()
    while plain_lines and plain_lines[-1] == "": plain_lines.pop()
    plain = "\n".join(plain_lines)
    return plain, "<meta charset=\"utf-8\">" + "".join(rich)

def ep_page(ep, title, segs):
    total = check(ep, segs)
    esc = lambda x: html.escape(x, quote=False)
    setting = SETTING[ep]
    main_title, story, hook, theme, bullets = STORY[ep]
    ep_no = ep
    yt_title = f"真誠同行 {ep_no}｜{main_title} {TAGS.split()[0]}"
    desc = "\n".join([
        "關注頻道，每天一則真誠同行。",
        "覺得有幫助，就分享給需要的朋友，順手按個讚。",
        hook,
        f"真誠同行 {ep_no}，這段對話想告訴你：{theme}",
        "",
        "本集重點：",
    ] + ["・" + b for b in bullets] + ["", "本系列為經營理念分享，非收益承諾。", "", TAGS])
    plain_all, rich_all = full_script(ep, title, segs)
    parts = ['<div class="wrap"><div class="top"><a class="back" href="index.html">‹ 回真誠同行</a></div>',
             '<header><p class="kicker">真誠同行</p>', f'<h1>真誠同行 {ep_no}｜{main_title}</h1>', f'<p class="sub">{SUB}</p></header>',
             '<div class="bar"><button type="button" class="cp" id="copyall">複製全文</button></div>',
             f'<textarea id="fulltxt" hidden>{html.escape(plain_all, quote=False)}</textarea>',
             f'<template id="fullrich">{rich_all}</template>']
    # 全部台詞
    items = []
    for sec, kind, spk, text in segs:
        if kind == "line":
            items.append(f'<li><b>{esc(spk)}：</b>{esc(text)}</li>')
    parts.append('<div class="sec">全部台詞</div><div class="card"><ol class="dlg">' + "".join(items) + '</ol></div>')
    # 一、基本資料
    parts.append('<div class="sec">一、基本資料</div><div class="card">'
                 f'<div class="line"><b>影片標題：</b>{esc(yt_title)}</div>'
                 f'<div class="line"><b>劇情：</b>{esc(story)}</div>'
                 f'<div class="line"><b>畫面風格：</b>紀錄片隨手拍風格，自然光，色彩柔和，固定場景：{esc(setting)}。</div>'
                 f'<div class="line"><b>格式：</b>直式 9:16 與橫式 16:9 同一套台詞，約 57 秒，10 段。</div>'
                 f'<div class="line"><b>封面大字：</b>{esc(main_title)}</div></div>')
    # 二、複製貼上專區
    parts.append('<div class="sec">二、複製貼上專區</div>')
    parts.append('<div class="note">每一段的提示詞只寫畫面中入鏡的角色：只有一人入鏡就只放一位角色，兩人同框才放兩位，直接複製即可。</div>')
    shots = ["近景", "中景", "遠景"]
    for label, prefix in (("9:16 直式", "9:16 直式"), ("16:9 橫式", "16:9 橫式")):
        parts.append(f'<div class="sec">{label}</div>')
        t = 0
        for n, (sec, kind, spk, text) in enumerate(segs, 1):
            start, end = t, t + sec
            t = end
            ch = "，".join(SEG_CHAR[k] for k in ("彥彬", "若熙")) if (ep, n) in TWO_SHOT else SEG_CHAR.get(spk, spk)
            shot = "中景" if n % 3 == 1 else ("近景" if n % 3 == 2 else "中景")
            prompt = (f"{prefix}，景別：{shot}，運鏡：固定鏡頭不移動，{setting}，"
                      f"{ch}，{spk}說：{quote(text)}，溫暖自然光，紀錄片隨手拍風格，"
                      "無字幕、無文字、無對白字幕、無水印，聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。")
            parts.append(f'<div class="card"><div class="seg-head">{n}｜0:{start:02d}–0:{end:02d}<span>（{sec} 秒）｜{shot}</span></div>'
                         f'<div class="line"><b>{esc(spk)}：</b>{esc(text)}</div>'
                         f'<pre class="prompt">{esc(prompt)}</pre></div>')
    # 三、YouTube 發布內容
    parts.append('<div class="sec">三、YouTube 發布內容</div><div class="card">'
                 f'<div class="line"><b>影片標題</b></div><pre class="prompt">{esc(yt_title)}</pre>'
                 f'<div class="line"><b>影片說明</b></div><pre class="prompt">{esc(desc)}</pre>'
                 f'<div class="line"><b>置頂留言</b></div><pre class="prompt">{esc(PIN[ep])}</pre>'
                 f'<div class="line"><b>標籤</b></div><pre class="prompt">{esc(TAGS)}</pre></div>')
    parts.append('<div class="note">本系列為經營理念分享，非收益承諾。</div></div>')
    parts.append(COPY_JS)
    return page(f"真誠同行｜{ep_no} {main_title}", "\n".join(parts))

INDEX_JS = """<script>
(function(){
  var q = document.getElementById('q'), stat = document.getElementById('jstat');
  var items = [].slice.call(document.querySelectorAll('details.item'));
  var chips = [].slice.call(document.querySelectorAll('.chip'));
  var total = items.length;
  var texts = items.map(function(d){ return (d.querySelector('summary').textContent + ' ' + d.querySelector('pre').textContent).toLowerCase(); });
  function apply(){
    var k = q.value.trim().toLowerCase(), shown = 0, vis = {};
    items.forEach(function(d, i){ var on = !k || texts[i].indexOf(k) >= 0; d.hidden = !on; vis[d.id] = on; if (on) shown++; });
    chips.forEach(function(c){ c.hidden = !vis[c.getAttribute('data-target')]; });
    stat.textContent = k ? ('找到 ' + shown + ' 集（共 ' + total + ' 集）') : ('共 ' + total + ' 集');
  }
  q.addEventListener('input', apply);
  document.getElementById('collapse').addEventListener('click', function(){ items.forEach(function(d){ d.open = false; }); });
  document.addEventListener('click', function(e){
    var c = e.target.closest('a.chip'); if (!c) return;
    var t = document.getElementById(c.getAttribute('data-target')); if (!t) return;
    e.preventDefault(); t.open = true;
    setTimeout(function(){ t.scrollIntoView({ block: 'start' }); }, 60);
  });
  document.addEventListener('click', function(e){
    var b = e.target.closest('.cp'); if (!b) return;
    e.preventDefault();
    var d = b.closest('details'), txt = d.querySelector('textarea').value, rich = d.querySelector('template').innerHTML;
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
})();
</script>
"""

def index_page(entries):
    nav = ('<div class="top"><a class="back" href="../Assistant.html">‹ 回小乖主頁</a></div>'
           '<nav class="cats" aria-label="劇本分類"><a class="cat" href="../ShenScripts.html">神對話</a>'
           '<a class="cat on" href="index.html">真誠同行</a></nav>')
    chips = "".join(f'<a class="chip" href="#{ep}" data-target="{ep}">{ep}</a>' for ep, _ in entries)
    jump = ('<nav class="jump" aria-label="快速導覽"><div class="jtools">'
            '<input id="q" type="search" placeholder="搜尋集數或內文，例如 EP03" autocomplete="off">'
            '<button type="button" id="collapse">全部收合</button></div>'
            f'<div class="jrow">{chips}</div><div id="jstat" class="jstat">共 {len(entries)} 集</div></nav>')
    parts = ['<div class="wrap">', nav, '<header><p class="kicker">真誠同行</p><h1>真誠同行劇本全集</h1>',
             '<p class="sub">先問再說、尊重選擇、不給壓力。每集約 57 秒，最新的集數排在最上面。點上方集數可直接跳到該集，也可以搜尋；點標題展開，按「複製全文」即可複製。</p></header>',
             jump]
    esc = lambda x: html.escape(x, quote=False)
    for ep, title in entries:
        segs = EPS[ep][1]
        plain, rich = full_script(ep, title, segs)
        parts.append(f'<details class="item" id="{ep}"><summary>真誠同行 {esc(ep)}｜{esc(title)}</summary>'
                     f'<div class="bar"><button type="button" class="cp">複製全文</button></div>'
                     f'<textarea hidden>{esc(plain)}</textarea><template>{rich}</template>'
                     f'<pre>{esc(plain)}</pre></details>')
    parts.append('  <div class="note">收入依個人努力與經營而定。本系列為經營理念分享，非收益承諾。</div></div>')
    parts.append(INDEX_JS)
    return page("真誠同行｜系列總頁", "\n".join(parts))

for ep, (title, segs) in EPS.items():
    (OUT / f"{ep}.html").write_text(ep_page(ep, title, segs), encoding="utf-8")
    print(ep, "ok")

entries = [(ep, EPS[ep][0]) for ep in sorted(EPS, reverse=True)]
(OUT / "index.html").write_text(index_page(entries), encoding="utf-8")
print("index ok")
