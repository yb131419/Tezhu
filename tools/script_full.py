# -*- coding: utf-8 -*-
"""劇本完整度（2026-12-27 彥彬傳《一念之間》第1部完整整理 PDF：「參考這個 劇本得完整度 去完善每一次的劇本」）。
每一集都要有：核心痛點一句話、四階段對應段號、框架判定與對應段號、角色檔案、每段一個重點與情緒、剪輯規劃、發布前檢查、還缺的資料。
手寫的內容在 shen/full/（shen.txt、zhenchen.txt、yinian.txt，格式見 shen/full/README.md），其餘由這裡從劇本算出來。
  python3 tools/script_full.py          更新與神對話 EP60 起的 9:16、16:9（真誠同行、一念之間由各自的產生器呼叫 sections()、beat()）
  python3 tools/script_full.py --check  只檢查，缺資料或不是最新時結束碼 1
"""
import functools, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import grid9
import shen_flash as sf
import shen_prompt as sp
from shen_times import mmss
SRC = os.path.join(ROOT, "shen", "full")
FROM = {"shen": 60, "zhenchen": 9, "yinian": 1}
NAME = {"shen": lambda n: f"EP{n:02d}", "zhenchen": lambda n: f"EP{n:02d}", "yinian": lambda n: f"第 {n} 部"}
STAGES = ("開場", "發展", "高潮", "結尾")
TASK = {"開場": "把痛點說出來，讓人想聽下去", "發展": "一問一答，把事情的經過問清楚", "高潮": "說破原因，或看見對方的心意", "結尾": "落到一個做得到的小動作，並且接得回開頭"}
# 一段接一段（2026-12-28 彥彬「每一集 都要有連貫性 讓人一直看下去的感覺」，卡片選「單集內一段接一段」）：開場留一個疑問，中間每一段都接上一句，
# 疑問留到後半段才揭曉。寫在 shen/full/ 的「懸念：疑問｜揭曉的段號」。HOOK_FROM 起每集都要有，揭曉不可以早於一半（這個比例是 Claude 定的）。
HOOK_FROM = {"shen": 62, "zhenchen": 9}
PARTS = {"TELL": ("觸發", "經歷", "教訓", "學習"), "SIP": ("情況", "洞察", "回報"), "HIC": ("鉤子", "洞察", "結論"), "-": ()}
YANBIN = ("彥彬", "約 35 歲，陪觀眾一起想事情的人。短髮、圓框銀色眼鏡，白色長袍、淡金色披肩，左手腕戴紅棕木雕佛珠。氣質溫和、會自責也願意改。")
FOZU = ("佛祖", "二十五歲女相，聽他說話、輕輕點醒他的人。淡金寶冠、白色薄紗、黑長髮，月白絲綢長袍，右手輕執楊枝。氣質慈悲寧靜，講話像朋友。")
YANBIN_A = ("彥彬", "約 35 歲，被外星人一問就停下來想的人。圓框銀色細邊眼鏡、短黑髮，白色格紋襯衫、深灰長褲、咖啡色皮帶與皮鞋。氣質溫和、會嘴硬也會心軟。")
ALIEN = ("外星人", "身高固定 110 公分，好奇又貼心的小朋友。淡藍色皮膚、棕色大圓眼睛、尖耳內側粉紅、兩根發光短觸角。負責問問題，不說教。")

@functools.lru_cache(None)
def data(series):
    out = {}
    for b in re.split(r"^## ", open(os.path.join(SRC, series + ".txt"), encoding="utf-8").read(), flags=re.M)[1:]:
        rows = [x for x in b.strip().split("\n") if x]
        n, fr = rows[0].split("｜"); kv = dict(r.split("：", 1) for r in rows[1:])
        a, _, f = kv.get("段號", "").partition("/")   # 一念之間的段號、重點寫在 shen/yinian/，由 build_yinian.py 填進來
        q, _, k = kv.get("懸念", "").partition("｜")
        out[int(n)] = dict(hook=(q, int(k)) if k else None, frame=fr, pain=kv["痛點"], why=kv["判定"], stage=[int(x) for x in a.split()], part=[int(x) for x in f.split()],
                           beats=[tuple(x.split("=")) for x in kv["重點"].split("｜")] if "重點" in kv else [])
    return out

def problems(series, n, count):
    """這一集的手寫資料有沒有寫齊；count 是台詞句數。"""
    d = data(series).get(n)
    if not d: return [f"缺完整整理的資料，請寫進 shen/full/{series}.txt"]
    bad = []
    if len(d["beats"]) != count: bad.append(f"重點 {len(d['beats'])} 個，台詞卻有 {count} 句，請改 shen/full/{series}.txt")
    if any(len(b) != 2 or not all(b) for b in d["beats"]): bad.append("每段都要寫「重點=情緒」")
    if d["hook"] and not count / 2 <= d["hook"][1] <= count: bad.append(f"懸念第 {d['hook'][1]} 段就揭曉，要留到後半段")
    if not d["hook"] and n >= HOOK_FROM.get(series, 10 ** 6): bad.append(f"缺「懸念：疑問｜揭曉的段號」，請寫進 shen/full/{series}.txt")
    for name, ends, want in (("四階段", d["stage"], 3), ("框架", d["part"], max(0, len(d.get("names", PARTS[d["frame"]])) - 1))):
        if len(ends) != want or ends != sorted(set(ends)) or (ends and not 1 <= ends[0] <= ends[-1] < count): bad.append(f"{name}的段號不對：{ends}")
    if d["frame"] != "-" and n - 1 in data(series) and data(series)[n - 1]["frame"] == d["frame"]: bad.append(f"敘事框架和上一集一樣，都是 {d['frame']}")
    return bad

def spans(ends, count):
    a = 1
    for e in [*ends, count]: yield a, e; a = e + 1

def where(a, b, segs):
    return f"{'第 %d 段' % a if a == b else f'第 {a} 到 {b} 段'}，{mmss(segs[a - 1]['a'])}–{mmss(segs[b - 1]['b'])}"

def beat(series, n, k, count):
    """每一段台詞下面那一行：重點、情緒、階段。"""
    d = data(series)[n]; st = next(s for s, (a, b) in zip(STAGES, spans(d["stage"], count)) if a <= k <= b)
    p, e = d["beats"][k - 1]
    return f"本段重點：{p}｜情緒：{e}｜階段：{st}"

def groups(ks):
    out = []
    for k in sorted(ks):
        if out and k == out[-1][1] + 1: out[-1][1] = k
        else: out.append([k, k])
    return out

def sections(series, n, segs, cover, card=None, long=None, grid=None, sheets=()):
    """回傳 [(小標題, [每一條])]。grid 是九宮格每一格的說明，sheets 是出圖提示詞（tools/grid9.py）。segs 是 [{who, line, a, b, shot}]，a、b 是秒數。"""
    d = data(series)[n]; count = len(segs)
    name = NAME[series]
    out = [("九宮格分鏡：每格寫看誰、嘴型、台詞對動作、接上一格", grid), *sheets] if grid else []   # 彥彬這次要看的改動放最前面
    out.append(("核心痛點", [d["pain"]]))
    flash = sf.load(series).get(n) if series in sf.SRC else None
    home = sf.HOME.get(series); at = {"shen": "蓮池裡", "zhenchen": "天台上"}.get(series)
    out.append(("四階段", [f"{s}（{where(a, b, segs)}）：{TASK[s]}。從「{segs[a - 1]['line']}」開始" for s, (a, b) in zip(STAGES, spans(d["stage"], count))]))
    if d["frame"] == "-": out.append(("敘事框架", [d["why"]]))
    else:
        near = [f"{'上' if m < n else '下'}一{'部' if series == 'yinian' else '集'}用 {data(series)[m]['frame']}" for m in (n - 1, n + 1) if m in data(series) and data(series)[m]["frame"] != "-"]
        out.append(("敘事框架", [f"這{'一部' if series == 'yinian' else '一集'}用 {d['frame']}：{d['why']}"] +
                    [f"{p}（{where(a, b, segs)}）" for p, (a, b) in zip(d.get("names", PARTS[d["frame"]]), spans(d["part"], count))] +
                    ([f"輪替：{'，'.join(near)}，相鄰不重複"] if near else [])))
    if d["hook"]: out.append(("讓人看到最後", [f"留給觀眾的疑問：{d['hook'][0]}", f"第 {d['hook'][1]} 段才揭曉：「{segs[d['hook'][1] - 1]['line']}」，前面不要先講破", "每一段都接上一句的話，剪接時段落之間不留空白"]))
    cast = [YANBIN_A, ALIEN] if series == "zhenchen" else [YANBIN, FOZU]
    rows = [f"{a}：{b}" for a, b in cast] + ["這兩位的固定提示詞已經寫在每一段裡，直接複製，不要自己改字"]
    if flash:
        rows += [f"回憶角色 {sf.CAST[c]}" for c in flash["cast"]] + [f"回憶裡的人和{at}的彥彬不是同一張臉；同一個角色每集都用同一段文字"]
    if long: rows = long["cast"] + ["同一個角色每一段都用同一段文字，不要自己改字；回憶戲的男主不用彥彬的臉"]
    out.append(("角色檔案", rows))
    top = d["stage"][1] + 1
    edit = [f"鏡頭順序：照段號 1 到 {count} 接，每段只演一個重點", f"停一拍：進入第 {top} 段之前停半秒，讓「{segs[top - 1]['line']}」有份量"]
    if flash:
        ks = [("第 %d 段" % a if a == b else f"第 {a} 到 {b} 段") for a, b in groups(flash["segs"])]
        edit.append(f"回憶畫面：{'、'.join(ks)}演「{flash['event']}」，直接切進去，演完切回{home}；這{'一' if len(flash['segs']) == 1 else '幾'}段的台詞是旁白，用{at}同一個人的聲音")
    if long:
        q = "、".join(map(str, long["quiet"]))
        edit += [f"哭點：第 {long['cry']} 段定格一拍再切，沒有台詞的第 {q} 段保留安靜，不要剪掉",
                 "聲音：只有說話的人動嘴，彥彬自然男聲、觀音溫柔女聲，語速偏慢；水聲、雨聲這類環境聲輕輕帶過，不加背景音樂",
                 f"字幕：影片裡不燒字幕；第 {long['card']} 段片名、紙上的字、最後一段的片尾字「{long['end']}」用大字幕後製",
                 f"結尾：最後一句「{segs[-1]['line']}」說完停一下，再出片尾字"]
    else: edit += ["聲音：只有人聲，不加背景音樂和環境音", "字幕：影片裡不放字幕" + (f"，片尾字幕卡「{card}」後製加上" if card else "")]
    if not long: edit.append(f"結尾：最後一句「{segs[-1]['line']}」要接得回開頭「{segs[0]['line']}」")
    edit.append(f"封面：大字只放「{cover}」")
    out.append(("剪輯規劃", edit))
    chk = [f"前 3 秒聽得懂在講什麼：「{segs[0]['line']}」", "人物的臉、衣服、身形每段一樣", "台詞和劇本一字不差，全部是中文發音",
           "只有該說話的人開口" + ("；回憶段是旁白，畫面裡的人沒有聲音" if flash else "；旁白段畫面裡的人嘴唇不動" if long else ""), "畫面沒有字幕、亂字、浮水印", "只有人聲，沒有音樂和雜音" if not long else "沒有背景音樂，環境聲不蓋過人聲"]
    if grid: chk += ["每一段都照九宮格：看對人、說話的人嘴動、其他人閉嘴，台詞說到那個詞時看得到動作或道具", "前一段最後看哪裡，下一段就從哪裡接，左右位置沒有對調"]
    if long: chk += ["彥彬的臉只在蓮池出現，回憶戲男主是同一張原創的臉", "每一段都看得到臉和眼睛，夜景、雨天、車內也不黑臉"]
    if flash: chk.append(f"回憶段沒有出現彥彬的臉{'、眼鏡和長袍' if series == 'shen' else '和外星人'}，{'人物看著該看的人或道具，看得到眼睛，沒有人對著鏡頭看' if grid else '人物的臉朝向鏡頭'}")
    chk += [f"全片約 {mmss(segs[-1]['b'])}，每段至少 4 秒，每句都唸得完", "最後一段接回開頭時不突兀" if not long else "看完最後一段，知道他做了什麼", f"封面大字「{cover}」、標題、說明、置頂留言都和這份劇本一樣"]
    out.append(("發布前檢查", ["□ " + x for x in chk]))
    out.append(("還缺的資料", ["分鏡圖還沒做，出圖時" + ("用上面的九宮格出圖提示詞，一次九格" if grid else "照每段的提示詞生成"), "這份劇本沒有附角色的側面、背面參考圖，目前靠固定提示詞維持一致"]))
    return out

def markdown(secs):
    row = lambda t, x: f"```\n{x}\n```" if grid9.is_code(t) else x if x.startswith("□") else "・" + x
    return "## 完整整理\n\n" + "\n\n".join(f"**{t}**\n" + "\n".join(row(t, x) for x in rows) for t, rows in secs) + "\n"

def cells(series, n, rows, acts, at):
    """短劇每一段變成九宮格的一格。acts 是蓮池或天台每段的（說話的人的動作, 另一人的反應, …），回憶段給 None。"""
    d, out = sf.load(series)[n], []
    for i, (r, a) in enumerate(zip(rows, acts), 1):
        if i in d["segs"]: out.append(sf.cell(n, i, r["who"], r["line"], series)); continue
        other = next(w for w in ("佛祖", "彥彬", "外星人") if w != r["who"] and a[1].startswith(w))
        out.append(dict(place=at, at=at, home=True, act="；".join(a), look=[grid9.home_look(r["who"], other, a[0]), grid9.home_look(other, r["who"], a[1])],
                        match=None, voice="說話", says=[(r["who"], r["line"])], sound="", card=False))
    return out

def grid(series, n, cs, ratio, people, scene):
    """（九宮格每格說明, 出圖提示詞）。people 是蓮池或天台兩個人的固定文字。"""
    d = sf.load(series)[n]
    bad = grid9.check(cs, lambda c: [w for w, _t in c["look"]] if c["home"] else sf.cast_in(d, c["act"]))
    assert not bad, (series, n, bad)
    return dict(grid=grid9.rows(cs), sheets=grid9.sheets(cs, ratio,
        lambda part: (people if any(c["home"] for c in part) else []) + [sf.CAST[k] for k in d["cast"] if any(k in c["act"] for c in part if not c["home"])],
        lambda part: ([f"{cs[-1]['at']}，{scene}"] if any(c["home"] for c in part) else []) + ([f"回憶，{d['place']}"] if any(not c["home"] for c in part) else [])))

# ── 與神對話：直接寫進 9:16、16:9 劇本檔 ──
def _path(ep, wide): return os.path.join(ROOT, "shen", "16x9" if wide else "9x16", f"Ep{ep:02d} 劇本{' 16x9' if wide else ''}.md")

def render_shen(ep, wide, text):
    from audit_shen import segs as read
    s = read(text); n9 = open(_path(ep, False), encoding="utf-8").read()
    g = lambda k: re.search(rf"^\*\*{k}\*\*：(.*)$", n9, re.M)[1]
    k = iter(range(1, len(s) + 1))
    text = re.sub(r"^本段重點：.*\n\n?", "", text, flags=re.M)
    text = re.sub(r"^(台詞：(?:彥彬|佛祖)：「.*」)$", lambda m: f"{m[1]}\n\n{beat('shen', ep, next(k), len(s))}", text, flags=re.M)
    text = re.sub(r"^## 完整整理\n.*?^---\n\n(?=## 二、)", "", text, flags=re.S | re.M)
    more = {}
    if ep >= sf.GRID_FROM["shen"]:
        acts = [tuple(m[1].split("；")) if (m := re.search(r"全片相同，(.*?)；本段只有.{2}開口說話", x["prompt"], re.S)) else None for x in s]
        more = grid("shen", ep, cells("shen", ep, s, acts, "蓮池"), "16:9 橫式" if wide else "9:16 直式", [sp.YANBIN, sp.FOZU], sp.SCENE)
    block = markdown(sections("shen", ep, s, g("封面大字"), g("片尾字幕卡"), **more))
    new, c = re.subn(r"^(?=## 二、複製貼上專區)", lambda m: block + "\n---\n\n", text, count=1, flags=re.M)
    assert c == 1, (ep, wide, "找不到「二、複製貼上專區」")
    return new

def write_shen(ep):
    for wide in (False,):   # 2027-01-01 與神對話取消 16:9
        p = _path(ep, wide); t = open(p, encoding="utf-8").read(); u = render_shen(ep, wide, t)
        if u != t: open(p, "w", encoding="utf-8").write(u)

def shen_eps():
    e = FROM["shen"]
    while os.path.exists(_path(e, False)): yield e; e += 1

def check_shen(ep):
    from audit_shen import segs as read
    bad = problems("shen", ep, len(read(open(_path(ep, False), encoding="utf-8").read())))
    if bad: return bad
    return [f"{'16:9' if w else '9:16'} 的完整整理不是最新，請執行 python3 tools/script_full.py" for w in (False, True)
            if render_shen(ep, w, t := open(_path(ep, w), encoding="utf-8").read()) != t]

if __name__ == "__main__":
    rc = 0
    for ep in shen_eps():
        if "--check" not in sys.argv: write_shen(ep)
        for x in check_shen(ep): print(f"✗ EP{ep:02d}：{x}"); rc = 1
    print("完整整理：", "有問題" if rc else "都是最新")
    sys.exit(rc)
