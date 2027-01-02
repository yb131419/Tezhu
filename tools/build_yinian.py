# -*- coding: utf-8 -*-
"""一念之間長影片產生器。來源：shen/yinian/第N部.txt。產出：shen/long/一念之間 第N部.md（不要直接改 .md，改 .txt 再執行）。
  python3 tools/build_yinian.py           產生全部
  python3 tools/build_yinian.py --check   只檢查規則與 .md 是否最新，有問題結束碼 1
2026-12-27 彥彬選卡片「10 部都改成有回憶戲」，標準是他的《一念之間》第1部完整整理 PDF（同日新版）：
  蓮池對話和真實生活的回憶戲交錯，每段 4 秒左右只講一個重點，片名卡是第 5 或第 6 段，片尾字放在最後一段。
  蓮池只有觀音（左）和彥彬（右）；回憶戲的男主是原創的臉，不用彥彬的臉。人物看著該看的人或道具，不看鏡頭（第 1 段對觀眾說話除外）。
每段一行：「場景｜段名｜說話的人：台詞｜畫面｜重點=情緒」，後面再接「｜看：誰>看哪裡；誰>看哪裡」「｜對：台詞裡的詞=動作或道具」。
  看、對（2026-12-28 彥彬「視線和台詞要先寫進九宮格」，做法在 tools/grid9.py）：回憶戲每段都要寫「看」，回憶旁白還要寫「對」；蓮池沒寫「看」就是兩個人看著對方的眼睛。
  場景寫「池」是蓮池，其他寫在前面的「場 名稱：說明」。沒有台詞寫「無：聲音」，片名卡寫「片名」，旁白寫「彥彬旁白：」「觀音旁白：」，兩個人說話用「／」隔開。
長度（2026-12-23 彥彬「合計3:00～3:30 就好」；2026-12-27「劇本也要用此標準去設計」）：台詞要在那一段的秒數內唸得完，4 秒最多 12 字，兩個人說話合計。
場景（2026-12-23 彥彬選「確認修改」）：蓮池四成水墨、六成真實。
YouTube 標題與說明（2026-12-28 彥彬選卡片「先用在一念之間」，參考他雲端的 SEO 課程）：「搜尋標題」用觀眾會搜尋的口語問法、講具體處境，影片要真的有回答；
  「回答」是說明邀約句之後的第一段，先直接回答標題，單獨讀也看得懂，只答這一題，不堆關鍵字，不宣稱療效或診斷。「標題」是故事名，用在畫面上的片名卡，和封面大字一樣不跟著改。
站位（2027-01-02 彥彬確認修改）：三人以上同框的畫面要寫「左、中、右」位置，男主（主角）在右側；同一場前後段左右要一致。--check 會檢查。
"""
import glob, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import grid9
import shen_flash as sf
import script_full
from shen_times import mmss, speak_sec
SRC, OUT = os.path.join(ROOT, "shen", "yinian"), os.path.join(ROOT, "shen", "long")
SCENE = ("晨霧竹林蓮池，畫面六成真實、四成水墨，由近到遠慢慢從真實轉成水墨。"
         "真實的部分是近景與中景：左側長滿青苔的岸邊有一塊低矮寬平的石座，石座右側緊貼一個圓形草編蒲團，石座後方有小石階，"
         "青苔、蕨類與岸石有真實質感，左右岸邊各立著點亮暖光的石燈籠，右側平靜的水面浮著粉白蓮花與圓形荷葉、映著倒影，一隻白鷺立在淺水邊，"
         "左右前方是真實的翠綠竹幹，竹葉間透下數道淡金色晨光。"
         "水墨的部分只在遠景：遠山、山谷薄霧、天空與遠處竹林，像水墨畫一樣墨色濃淡暈開、留白柔和，兩隻白鷺從薄霧前飛過。"
         "彥彬、觀音、石座與蒲團完全真實，不帶水墨筆觸，不是插畫；真實與水墨之間自然銜接，沒有明顯分界。色調清透淡雅，全片相同")
BAN = re.compile(r"佛|菩薩|菩提|利他|業力|輪迴|六道|般若|回向|迴向|功德|因果|引果|無常|執念|解脫|布施|忍辱|精進|呼吸|吸氣|吐氣|深吸"
                 r"|[一二三四五六七八九十兩\d]+點(?:了|半|多|鐘)|\d{1,2}:\d{2}")
INVITE = "關注頻道，一起看與神對話。覺得有幫助，就分享給需要的朋友，順手按個讚。"
LIST = "心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM"
TOTAL = (180, 210)   # 整部秒數範圍
# 蓮池兩位：照 PDF 角色檔案。這裡的觀音、彥彬和短劇的佛祖、彥彬各自一套，不要互相複製
GUANYIN = ("觀音，莊嚴端正、成熟神聖，真人女性，長黑髮中分，淡金色鏤空寶冠、中央一尊小金佛、兩側珍珠流蘇，額心淡金色閉合天目，金耳墜垂著珍珠，"
           "月白色絲綢長袍鑲淡金邊、莊重全覆蓋，披帛端正，右手執楊枝，左手持淨瓶，挺直盤坐在畫面左側石座的粉色蓮台上，淡金色光環在頭後正中，與彥彬保持莊重距離")
YANBIN = ("彥彬，約35歲，略蓬的自然側分短髮，圓框細銀色眼鏡，長瘦臉、清晰下顎，右頰有淡淡的痣，暖白色交領長袍，淡金色披肩與腰帶流蘇，左手腕戴紅棕木雕佛珠手串，"
          "赤腳盤坐在畫面右側的圓形草編蒲團上")
_MAN = "台灣男性，原創的年輕帥氣臉，五官立體清爽，俐落中長黑髮，不戴眼鏡，臉上沒有痣"
_BOY = "台灣男孩，五官清爽，不戴眼鏡，臉上沒有痣"
CAST = {**sf.CAST,
    "男主": f"男主，約25到27歲，{_MAN}，深色居家上衣（場景有寫衣服就照場景）",
    "小時候的男主": f"小時候的男主，約七歲，{_BOY}，黑色短髮，國小運動服，藍色書包",
    "學生時代的男主": f"學生時代的男主，約17歲，{_BOY}，學生短髮，白色短袖制服襯衫配深藍長褲",
    "學生時代的朋友": "學生時代的朋友，約17歲的台灣男生，微捲短黑髮，白色短袖制服襯衫配深藍長褲",
    "伴侶": "伴侶，年紀和男主差不多的台灣女性，原創的臉，長直黑髮，淺色居家服，表情克制，眼眶紅但不輕易落淚",
    "孩子": "孩子，約六歲的台灣男孩，黑色短髮，圓圓的臉，灰色上衣",
    "年輕主管": "年輕主管，約24歲的台灣男性，黑色短髮，斯文乾淨，淺灰色襯衫，神情認真又有點緊張",
    "舊朋友": "舊朋友，約28歲的台灣男性，平頭，黑色外套",
    "前任": "前任，約26歲的台灣女性，棕色捲髮，米色風衣，笑容客氣",
    "新住戶": "新住戶，約40歲的台灣女性，短髮，格子圍裙，神情客氣",
}
FACE = sf.FACE_LOOK
FRONT = "人物正面面對鏡頭，像在跟觀眾說話，雙眼看得到，臉比背景亮，不拍背影"   # 只有第 1 段可以看鏡頭
CLOSE = "人物為真人質感，皮膚有自然毛孔與血色，衣服有真實織紋，不是插畫，無字幕、無對白字幕、無任何畫面文字、無水印。"
STILL = "固定鏡頭（移動方式：不移動，速度：靜止，角度：平視）"
PUSH = "緩慢推近（移動方式：小幅推近，人物的臉始終完整入鏡，速度：慢速，角度：平視）"
POND = "池"
PARTS = {"TELL": ("觸發", "經歷", "教訓"), "SIP": script_full.PARTS["SIP"], "HIC": script_full.PARTS["HIC"]}   # PDF 的 TELL 只分三段

def clen(s): return len(re.sub(r"\W", "", s))

def need(x):
    """這一段的台詞連停頓要幾秒；兩個人說話，中間多留 0.3 秒。"""
    return sum(speak_sec(l) for _w, l in x["says"]) + .3 * max(0, len(x["says"]) - 1)

def load(path):
    p = {"n": int(re.search(r"第(\d+)部", os.path.basename(path))[1]), "segs": [], "place": {}}
    for ln in open(path, encoding="utf-8").read().split("\n"):
        if not ln.strip(): continue
        if ln.startswith("## "): p["segs"].append((ln[3:].strip(), [])); continue
        if ln.startswith("場 "): k, v = ln[2:].split("：", 1); p["place"][k] = v; continue
        if p["segs"]:
            place, name, say, act, b, *more = ln.split("｜")
            more = dict(m.split("：", 1) for m in more)
            x = dict(place=place, name=name, act=act, beat=tuple(b.split("=")), says=[], sound="", card=say == "片名", d=4, home=place == POND, at="蓮池" if place == POND else place,
                     look=grid9.look(more.get("看", "觀音>彥彬的眼睛；彥彬>觀音的眼睛" if place == POND else "")), match=grid9.match(more.get("對", "")))
            if say.startswith("無："): x["sound"] = say[2:]
            elif not x["card"]: x["says"] = [tuple(s.split("：", 1)) for s in say.split("／")]
            x["voice"] = "無" if not x["says"] else "旁白" if x["says"][0][0].endswith("旁白") else "說話"
            x["prev"] = next((ls[-1] for _n, ls in reversed(p["segs"]) if ls), None)
            p["segs"][-1][1].append(x)
        else:
            k, v = ln.split("：", 1); p[k] = v.strip()
    flat = [x for _n, ls in p["segs"] for x in ls]
    # 不到 3 分鐘就把哭點、最後一段和台詞長的段落各多留 1 秒，讓情緒停一下
    rank = sorted(range(len(flat)), key=lambda i: ("最大哭點" not in flat[i]["beat"][1], "哭點" not in flat[i]["beat"][1], i != len(flat) - 1, -need(flat[i]), i))
    for i in rank[:max(0, TOTAL[0] - 4 * len(flat))]: flat[i]["d"] = 5
    return p

def cast_in(act):
    """這一段畫面寫到的回憶角色，照先後排；「學生時代的男主」不會被當成「男主」。"""
    hit, rest = [], act
    for c in sorted(CAST, key=len, reverse=True):
        if c in rest: hit.append((act.index(c), c)); rest = rest.replace(c, "＿" * len(c))
    return [c for _i, c in sorted(hit)]

def is_push(p, k): return k in {p["turn"], *(i for i, b in enumerate(p["beats"], 1) if "哭點" in b[1])}

def craft(p, x, k):
    """2027-01-02 影片製作五條（彥彬選「確認修改」）：場景數量（每部第 1 段寫明）、表情強度、剪輯點、配音記號。台詞不動。"""
    n, who = len(p["flat"]), (x["says"][0][0] if x["says"] else "")
    scene = ""
    if k == 1:
        places = list(dict.fromkeys("蓮池" if y["place"] == POND else p["place"][y["place"]] for y in p["flat"]))
        scene = f"；場景數量：{len(places)}個（{'、'.join(places)}）"
    if k == n: expr, cut = "落點（情緒在這一句收住）", "末尾留白一秒後淡出"
    elif who == "彥彬" or k == 1: expr, cut = "起伏（語氣有變化）", "直切"
    else: expr, cut = "平（靜靜聽，不動聲色）", "直切"
    return f"{scene}；表情強度：{expr}；剪輯點：{cut}；配音記號：語速平穩，句中停頓約0.3秒，句末停頓約0.5秒"

def prompt(p, x, k):
    says, voice = x["says"], ""
    if x["card"]: voice = "本段沒有台詞，兩人安靜坐著"
    elif not says: voice = f"本段沒有台詞，只有很輕的{x['sound']}"
    elif x["voice"] == "旁白": voice = f"本段只聽得到{says[0][0]}"
    else: voice = f"本段只有{'和'.join(w for w, _l in says)}{'先後' if len(says) > 1 else ''}開口說話"
    side = "" if x["home"] else grid9.sides(cast_in(x["act"]))
    voice = f"{side + '。' if side else ''}{grid9.lines(x['prev'], x)}。{voice}"
    if x["place"] == POND:
        where, who, only = f"固定場景與光線：{SCENE}", f"{GUANYIN}。{YANBIN}", "畫面中只有一位觀音與一位彥彬，兩人並排、離鏡頭一樣遠"
    else:
        cs = cast_in(x["act"])
        where, who, only = f"回憶畫面，場景與光線：{p['place'][x['place']]}", "。".join(CAST[c] for c in cs), f"主要人物只有{'、'.join(cs)}，各只出現一次"
    return (f"16:9 橫式，景別：中近景，運鏡：{PUSH if is_push(p, k) else STILL}，無字幕、無文字、無對白字幕、無水印，明亮寫實，紀錄片質感，{where}。"
            f"{x['act']}。情緒：{x['beat'][1]}。{who}。{only}。{FACE if not x["look"][0][1].startswith("鏡頭，") else FRONT}。{voice}{craft(p, x, k)}。{CLOSE}對白一律為中文發音，語速偏慢，人物不換位、不互換、不多出人物，手指不黏連。聲音乾淨，沒有背景音樂。")

def said(x): return "（片名）" if x["card"] else f"（{x['sound']}）" if not x["says"] else "　".join(f"{w}：{l}" for w, l in x["says"])

def prepare(p):
    """算出每段時間、四階段與框架的段號，交給 script_full。"""
    flat, t, ends, k = [], 0, [], 0
    for _name, ls in p["segs"]:
        for x in ls: x["a"], x["b"] = t, t + x["d"]; t += x["d"]; k += 1; flat.append(x)
        ends.append(k)
    p["flat"], p["ends"], p["beats"] = flat, ends, [x["beat"] for x in flat]
    d = script_full.data("yinian").get(p["n"])
    if d:
        d["beats"], d["stage"] = p["beats"], [ends[0], ends[-4], ends[-2]]
        d["names"], d["part"] = PARTS[d["frame"]], [1 if d["frame"] == "HIC" else ends[0], ends[-2]]
        p["turn"] = d["stage"][1] + 1
    return p

def render(p):
    n, flat, total = p["n"], p["flat"], len(p["flat"])
    body, script, k = [], [], 0
    for name, ls in p["segs"]:
        body.append(f"## {name}\n"); script.append(f"**{name}**")
        for x in ls:
            k += 1
            line = "台詞：無" if not x["says"] else "台詞：" + "　".join(f"{w}：「{l}」" for w, l in x["says"])
            extra = f"\n\n**後製文字**：一念之間　{p['標題']}" if x["card"] else "\n\n**後製文字**：紙上的字用大字幕後製，逐行出現" if "後製放字" in x["act"] else f"\n\n**後製文字**：片尾字「{p['片尾']}」" if k == total else ""
            body.append(f"### {k}｜{mmss(x['a'])}–{mmss(x['b'])}（{x['d']} 秒）｜{x['name']}｜16:9\n\n```\n{prompt(p, x, k)}\n```\n\n{line}{extra}\n\n{script_full.beat('yinian', n, k, total)}\n")
            script.append(f"{k}. {said(x)}")
        script.append("")
    tags = p["標籤"].split()
    title = f"一念之間｜{p['搜尋標題']} " + " ".join("#" + x for x in ["與神對話", "一念之間"] + tags)
    desc = "\n".join([INVITE, p["回答"], "", p["摘要"], "", "本集重點："] + ["・" + x for x in p["重點"].split("／")] +
                     ["", "時間軸："] + [f"{mmss(ls[0]['a'])} {name}" for name, ls in p["segs"]] +
                     ["", LIST, "", "喜歡這一集，請訂閱並分享給需要的朋友。", p["結尾提問"] + "留言告訴我。", "", " ".join(title.split()[1:])])
    cry = max(range(total), key=lambda i: ("最大哭點" in flat[i]["beat"][1], "哭點" in flat[i]["beat"][1], i))
    rows = [dict(who=x["says"][0][0] if x["says"] else "", line="／".join(l for _w, l in x["says"]) or x["name"], a=x["a"], b=x["b"]) for x in flat]
    cast = [c for c in CAST if any(c in cast_in(x["act"]) for x in flat if x["place"] != POND)]
    full = script_full.markdown(script_full.sections("yinian", n, rows, p["封面"], long=dict(
        cast=[f"（蓮池左）{GUANYIN}", f"（蓮池右，只在蓮池出現）{YANBIN}"] + ["（回憶戲）" + CAST[c] for c in cast],
        quiet=[i for i, x in enumerate(flat, 1) if not x["says"] and not x["card"]], cry=cry + 1, end=p["片尾"],
        card=next(i for i, x in enumerate(flat, 1) if x["card"])),
        grid=grid9.rows(flat), sheets=grid9.sheets(flat, "16:9 橫式",
            lambda part: ([GUANYIN, YANBIN] if any(x["home"] for x in part) else []) + [CAST[c] for c in CAST if any(c in cast_in(x["act"]) for x in part if not x["home"])],
            lambda part: ([f"蓮池，{SCENE}"] if any(x["home"] for x in part) else []) + [f"{k}，{v}" for k, v in p["place"].items() if any(x["place"] == k for x in part)])))
    return "\n".join([
        f"# 一念之間 第 {n} 部：{p['標題']}\n",
        f"**片長**：{mmss(flat[-1]['b'])}，{total} 段，16:9 橫式，畫面不燒字幕，片名、紙上的字和片尾字由後製加上。",
        f"**劇情**：{p['摘要']}", f"**取材**：{p['取材']}",
        "**結構**：蓮池對話和真實生活的回憶戲交錯，每段只講一個重點。回憶戲的男主是原創的臉，彥彬的臉只在蓮池出現。",
        "**場景**：蓮池四成水墨、六成真實；回憶戲是明亮寫實的台灣生活場景。\n", "---\n", full, "---\n",
        "## 全部台詞\n", "\n".join(script), "---\n", "\n".join(body), "---\n", "## YouTube 發布內容\n",
        f"**影片標題**（複製下面這一行）\n```\n{title}\n```\n", f"**影片說明**（複製下面整段）\n```\n{desc}\n```\n",
        f"**置頂留言**（發布後手動留言並置頂）\n```\n{p['置頂']}\n```\n", f"**封面大字**：{p['封面']}\n",
        f"封面底圖提示詞（文字由後製加上）\n```\n{prompt(p, flat[cry], cry + 1)}\n```\n"])

def check(parts):
    bad, seen = [], {}
    for p in parts:
        w = f"一念之間第{p['n']}部"; flat = p["flat"]
        for k in ("標題", "搜尋標題", "封面", "片尾", "標籤", "回答", "摘要", "重點", "結尾提問", "置頂", "取材"):
            if not p.get(k): bad.append(f"{w}：缺「{k}」")
            elif k != "取材" and BAN.search(p[k]): bad.append(f"{w}：「{k}」有禁用詞：{BAN.search(p[k])[0]}")
        if not 4 <= clen(p["封面"]) <= 9: bad.append(f"{w}：封面大字要 4 到 9 字：{p['封面']}")
        if not 8 <= clen(p["搜尋標題"]) <= 16 or clen(p["搜尋標題"]) != len(p["搜尋標題"]): bad.append(f"{w}：搜尋標題要 8 到 16 字、不用符號：{p['搜尋標題']}")
        if not 40 <= clen(p["回答"]) <= 80: bad.append(f"{w}：說明的回答段要 40 到 80 字：{clen(p['回答'])} 字")
        if re.search(r"療癒|治療|治好|憂鬱|焦慮症|失眠", p["搜尋標題"] + p["回答"]): bad.append(f"{w}：搜尋標題和回答不寫療效或診斷")
        if re.search(r"留言|告訴我", p["置頂"]): bad.append(f"{w}：置頂留言只留一段話，不邀人留言")
        sec = flat[-1]["b"]
        if not TOTAL[0] <= sec <= TOTAL[1]: bad.append(f"{w}：片長 {mmss(sec)}，要在 3:00 到 3:30")
        if sum(x["card"] for x in flat[:7]) != 1 or sum(x["card"] for x in flat) != 1: bad.append(f"{w}：片名卡要有一張，放在前 7 段")
        mem = [x for x in flat if x["place"] != POND]
        if not .4 * len(flat) <= len(mem) <= .75 * len(flat): bad.append(f"{w}：回憶戲 {len(mem)} 段，要占四成到七成五")
        if flat[-1]["place"] == POND: bad.append(f"{w}：最後要回到真實生活，看到做了什麼")
        bad += [f"{w}{b}" for b in grid9.check(flat, lambda x: ["觀音", "彥彬"] if x["home"] else cast_in(x["act"]))]
        acts = set()
        for i, x in enumerate(flat, 1):
            q = f"{w}第 {i} 段"; words = "".join(l for _w, l in x["says"])
            if clen(words) > 3 * x["d"]: bad.append(f"{q}：{clen(words)} 字配 {x['d']} 秒：{words}")
            elif need(x) > x["d"]: bad.append(f"{q}：連停頓約要 {need(x):.1f} 秒，{x['d']} 秒內唸不完：{words}")
            if len(x["says"]) > 2: bad.append(f"{q}：一段最多兩個人說話")
            if len(x["beat"]) != 2 or not all(x["beat"]): bad.append(f"{q}：要寫「重點=情緒」")
            if BAN.search(words): bad.append(f"{q}：台詞有禁用詞「{BAN.search(words)[0]}」：{words}")
            if re.search("呼吸|背對|遮住眼睛", x["act"]): bad.append(f"{q}：畫面不要寫「{re.search('呼吸|背對|遮住眼睛', x['act'])[0]}」")
            extra = 2 if re.search("兩位|幾位|大家|們|一家人|三個|幾個|旁邊的人", x["act"]) else 0
            if len(cast_in(x["act"])) + extra >= 3 and not re.search("左|右|中間", x["act"]): bad.append(f"{q}：三人以上同框要寫左、中、右位置：{x['act']}")
            if "鏡頭" in x["act"] and i > 1: bad.append(f"{q}：畫面寫到鏡頭，要改成看著人或道具：{x['act']}")
            if x["act"] in acts: bad.append(f"{q}：畫面重複：{x['act']}")
            acts.add(x["act"])
            cs = cast_in(x["act"])
            if x["place"] == POND:
                if "彥彬" not in x["act"] or "觀音" not in x["act"]: bad.append(f"{q}：蓮池畫面要寫到觀音和彥彬")
                if cs: bad.append(f"{q}：蓮池不放回憶角色：{'、'.join(cs)}")
                on = ("彥彬", "觀音", "彥彬旁白", "觀音旁白")
            else:
                if x["place"] not in p["place"]: bad.append(f"{q}：沒有寫場景「{x['place']}」的說明")
                if "彥彬" in x["act"] or "觀音" in x["act"]: bad.append(f"{q}：彥彬和觀音只在蓮池出現")
                if not cs: bad.append(f"{q}：回憶畫面要寫到角色")
                on = (*cs, "彥彬旁白", "觀音旁白")
            for who, l in x["says"]:
                if who not in on: bad.append(f"{q}：{who}有台詞，畫面卻沒有寫到")
                if clen(l) > 3 and l in seen: bad.append(f"{q}：台詞和{seen[l]}重複：{l}")
                seen[l] = q
    return bad

def parts_all():
    return sorted((prepare(load(f)) for f in glob.glob(os.path.join(SRC, "第*部.txt"))), key=lambda p: p["n"])

# 定裝板（2026-12-31 彥彬「加上定裝版的提示詞 人物/場景，排版跟解心結一樣」）：版面比照 build_jiexinjie.py
def person_block(title, look, seated):
    body = ("右邊是同一個人的三個全身視角，由左到右是正面、四分之三側面、正側面，都盤坐在蓮台或蒲團上，頭頂到膝蓋完整入鏡。" if seated else
            "右邊是同一個人的三個全身站姿，由左到右是正面、四分之三側面、背面，三個一樣高，穿簡單的素色鞋子，頭頂到鞋子完整入鏡，雙手自然垂放，空手不拿東西。")
    return ["### " + title,
            "一張橫式 16:9 的人物定裝板，整張圖只有同一個人，臉、髮型、衣服在每個位置都一模一樣。",
            "人物：" + look,
            "版面：左邊是大張的臉部近照，四分之三側面，雙眼都看得到，表情平靜，嘴巴閉著。" + body +
            "最下面一排是四個小張的臉部表情，由左到右是溫和微笑、認真傾聽、難過、愣住。",
            "風格：真人質感，自然毛孔與細微膚紋，布料有真實織紋和自然皺褶，不磨皮，不是 3D、不是插畫。乾淨的淺灰色素面背景，柔和均勻的光，色彩自然。",
            "不要出現其他人，不要文字、標籤、編號、浮水印。", ""]

def people_text(parts):
    used = {c for p in parts for x in p["flat"] if x["place"] != POND for c in cast_in(x["act"])}
    people = [("觀音", GUANYIN, True), ("彥彬", YANBIN, True)] + [(c, CAST[c], False) for c in CAST if c in used]
    out = ["# 一念之間 人物定裝板", "",
           "1. 一段提示詞做一張圖，按「複製」貼到生圖工具。",
           "2. 觀音與彥彬附上與神對話正在用的參考圖，臉和之前的影片才會一樣。",
           "3. 回憶戲的人物先做第一張，之後同一個人的其他張都附上它當參考圖，臉才會一樣。", ""]
    for title, look, seated in people:
        out += person_block(title, look, seated)
    return "\n".join(out)

def scenes_text(parts):
    end = "風格：{style}\n畫面裡完全沒有人，不要文字、招牌字、標籤、編號、浮水印。"
    out = ["# 一念之間 場景定裝板", "",
           "1. 一段提示詞做一張圖，按「複製」貼到生圖工具，圖裡都沒有人物。",
           "2. 同一個地點的格局和家具都一樣，不同的版本是不同的時段、天氣和光線。", ""]
    out += ["## 蓮池", "", "用在：" + "、".join(f"第{p['n']}部" for p in parts if any(x["place"] == POND for x in p["flat"])), "",
            "### 蓮池", "一張橫式 16:9 的場景定裝板，畫面裡完全沒有人。", "場景：" + SCENE,
            end.format(style="真實的近景與中景，遠景水墨暈開，色彩清透淡雅，整體飽和度降低 10%。鏡頭平視，固定不動。"), ""]
    variants = {}   # 場景名 → {描述: [部數]}
    for p in parts:
        for k, v in p["place"].items(): variants.setdefault(k, {}).setdefault(v, []).append(p["n"])
    for k, vs in variants.items():
        out += [f"## {k}", ""]
        for i, (v, ns) in enumerate(vs.items(), 1):
            out += [f"### {k}" if len(vs) == 1 else f"### {k}（{i}）",
                    "用在：" + "、".join(f"第{n}部" for n in ns),
                    "一張橫式 16:9 的場景定裝板，畫面裡完全沒有人。", "場景：" + v,
                    end.format(style="真人質感的實景照片，膠片顆粒感，色彩自然，像真的有人住、有人用的地方，不是樣品屋、不是 3D、不是插畫。鏡頭平視，固定不動。"), ""]
    return "\n".join(out)

def main():
    parts = parts_all()
    only = "--check" in sys.argv
    miss = [f"一念之間第{p['n']}部：{x}" for p in parts for x in script_full.problems("yinian", p["n"], len(p["flat"]))]
    if miss:   # 完整整理的資料沒寫齊，先列出來，不產生
        for x in miss: print("✗", x)
        return 1
    bad, want = check(parts), {}
    for p in parts: want[f"一念之間 第{p['n']}部.md"] = render(p)
    for name, text in want.items():
        path = os.path.join(OUT, name)
        if only:
            if not os.path.exists(path) or open(path, encoding="utf-8").read() != text: bad.append(f"{name} 不是最新，請執行 python3 tools/build_yinian.py")
        else: open(path, "w", encoding="utf-8").write(text)
    for f in glob.glob(os.path.join(OUT, "*.md")):
        if os.path.basename(f) not in want: bad.append(f"shen/long/{os.path.basename(f)} 沒有對應的來源檔")
    for x in bad: print("✗", x)
    if not only:
        for p in parts: print(p["n"], p["標題"], mmss(p["flat"][-1]["b"]), f"{len(p['flat'])} 段，回憶 {sum(x['place'] != POND for x in p['flat'])} 段")
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main())
