# -*- coding: utf-8 -*-
"""九宮格分鏡（2026-12-28 彥彬：「視線和台詞要先寫進九宮格。每格寫看誰眼睛、說話者嘴動不說話閉嘴，台詞對應動作道具，上一格視線接下一格。劇本要加上這個，回憶的畫面有問題」）。
三個系列共用。一格就是一段，每格寫四件事：看誰、嘴型、台詞對動作、接上一格。九格一張圖，從左到右、從上到下。
寫法：看＝「男主>伴侶的眼睛；伴侶>先看碗，再看男主」；對＝「台詞裡的詞=對應的動作或道具」。
段落的資料格式（cell）：dict(place, at（給人看的場景名）, home（蓮池或天台）, act, look, match, says, voice, sound, card)。voice 是「說話」「旁白」「無」。
"""
import re
MAIN = re.compile(r"男主|彥彬")   # 主角固定在畫面右側、臉朝左；對方在左側。蓮池、天台、回憶都一樣，切鏡時視線方向才接得起來

def look(text):
    return [tuple(x.strip().split(">", 1)) for x in text.split("；") if x.strip()]

def match(text):
    return tuple(text.split("=", 1)) if text else None

def _verb(t): return t if re.match(r"先|閉著|旁邊沒有", t) else "看著" + t
def says_look(lk): return "；".join(w + _verb(t) for w, t in lk)

def last(w, t):
    """這個人在這一段最後看哪裡。"""
    return w + (t[t.rindex("再") + 1:] if "，再" in t else _verb(t))

def sides(cast):
    """回憶段的左右站位：主角在右、對方在左，和蓮池、天台一樣。"""
    main = [c for c in cast if MAIN.search(c)][:1]; rest = [c for c in cast if c not in main]
    if not main or not rest: return ""
    return f"{main[0]}在畫面右側，{'、'.join(rest)}在畫面左側，整段不交換"

def _bridge(prev, cur):
    """前後兩段都在、而且接得上的人：同一個場景就接他最後看的地方；換了場景，只有他看的人這一段也在才算。回傳（名字, 那句話）。"""
    if not prev or prev["home"] != cur["home"]: return None
    now, ends = dict(cur["look"]), dict(prev["look"])
    for w in now:
        if w in ends and (prev["place"] == cur["place"] or any(o != w and o in last("", ends[w]) for o in now)): return w, last(w, ends[w])
    return None

HOME_SEE = [(r"看(?:著|見|了看|了一眼)?自己(?:攤開|空空|握到發白)?的[^，；]*?(雙手|手掌|掌心|手腕|腳|手指|手)", "自己的{0}"), (r"看著(?:膝|膝蓋)|落到膝", "自己的膝蓋"), (r"低頭(?:看了一眼)?(?!看著水|的樣子|去看|，像)|視線垂|垂下眼|垂下來", "自己的手"),
            (r"水面|池水|水裡", "水面"), (r"夜空|竹梢|往上看|往上想|抬頭往上", "上方"), (r"遠方|遠處|很遠|同一個方向|盡頭|山崖|街燈|燈火", "遠處"), (r"薄霧", "飄過的薄霧"),
            (r"手機", "手機"), (r"畫紙", "畫紙"), (r"蠟燭", "那包蠟燭"), (r"旁邊|避開|不敢看|轉開|別過", "旁邊"),
            (r"(?:看|望)(?:著|向|了看)?(?:他|佛祖|彥彬|外星人)[^，；看]{0,6}(手指|拇指|雙手|小手|手)", "{1}的{0}"),
            (r"(?:看著|看向|望向|盯著)(?!他|她|自己|對方|前方|彥彬|佛祖|外星人)([^，；]{1,10}?)(?:笑了)?(?=[，；]|$)", "{0}")]

def home_look(who, other, clause):
    """蓮池、天台：動作裡有寫先看哪裡就照寫，最後一定回到對方的眼睛（固定場景的文字也寫視線相接）。"""
    see = clause if re.search("看|望|視線|眼|低頭|別過", clause) else ""
    for rx, t in HOME_SEE:
        m = re.search(rx, see)
        if m and (t.startswith("自己") or re.search("看|望|視線|眼|避開|別過", see)): return who, f"先看{t.format(*(m.groups() or ['']), other)}，再看{other}的眼睛"
    return who, other + "的眼睛"

def carry(prev, cur):
    """上一格的視線怎麼接到這一格。同一個人就從他最後看的地方接，換場景就用一樣的方向接。"""
    if not prev: return "第一格，直接從這個視線開始"
    hit = _bridge(prev, cur)
    if hit: return f"上一格最後{hit[1]}，這一格從這個視線接著演"
    ends, now = dict(prev["look"]), dict(cur["look"])
    a = next((w for w in ends if MAIN.search(w)), list(ends)[0]); b = next((w for w in now if MAIN.search(w)), list(now)[0])
    end = last(a, ends[a])
    if MAIN.search(a) and MAIN.search(b): return f"上一格最後{end}；切過來時{b}一樣在畫面右側、臉朝左，方向接得上"
    return f"上一格最後{end}；切過來第一眼就看到{b}{_verb(now[b])}"

def mouth(c):
    ws = [w for w, _t in c["look"]]
    if c.get("card"): return f"沒有台詞，{'、'.join(ws)}的嘴都閉著"
    if c["voice"] == "旁白":
        out = "旁白的人不在畫面裡，" if c["says"][0][0].replace("旁白", "") not in ws else "這句是旁白，"
        return f"{out}{'、'.join(ws)}的嘴{'都' if len(ws) > 1 else ''}閉著"
    if c["voice"] == "無": return f"沒有台詞，{'、'.join(ws)}的嘴{'都' if len(ws) > 1 else ''}閉著"
    sp = [w for w, _l in c["says"]]; rest = [w for w in ws if w not in sp]
    talk = f"只有{sp[0]}的嘴在動" if len(sp) == 1 else f"先是{sp[0]}的嘴在動，再換{sp[1]}，沒輪到的人閉嘴"
    return talk + (f"，{'、'.join(rest)}的嘴閉著" if rest else "")

def words(c): return "".join(l for _w, l in c["says"])

def do(c):
    """台詞對到哪個動作或道具。沒有另外寫，就用說話的人在這一段的動作。"""
    parts = [x for x in re.split(r"；", c["act"]) if x]
    if c.get("card"): return "片名出現時，兩個人安靜看著對方"
    if not c["says"]: return f"沒有台詞，只有{c['sound']}，演到「{parts[0]}」"
    if c["match"]: return f"說到「{c['match'][0]}」的時候，{c['match'][1]}"
    who = c["says"][0][0].replace("旁白", "")
    return f"說「{c['says'][0][1].strip('…')}」的時候，{next((x for x in parts if who in x), parts[0])}"

def first(prev, cur):
    """提示詞用的說法：第一個畫面長什麼樣子，才接得上前一段最後的視線（影片是一段一段分開生成，不能寫「上一段」）。"""
    now, hit = dict(cur["look"]), _bridge(prev, cur)
    if hit: return f"第一個畫面是{hit[1]}，接著才演這一段的動作"
    if cur["home"]: return f"第一個畫面{'和'.join(now)}已經在看著對方"
    b = next((w for w in now if MAIN.search(w)), list(now)[0])
    return f"第一個畫面就看得到{b}的眼睛" + (f"，{b}在畫面右側、臉朝左" if MAIN.search(b) else "")

def lines(prev, cur):
    """一段影片提示詞裡的四句：視線、嘴型、台詞對動作、開頭視線。"""
    return f"視線：{says_look(cur['look'])}。嘴型：{mouth(cur)}" + ("，不做說話的嘴型" if cur["voice"] != "說話" else "") + \
        (f"。台詞對動作：{do(cur)}" if cur["says"] else "") + f"。開頭視線：{first(prev, cur)}"

def rows(cells):
    out = []
    for i, c in enumerate(cells):
        out.append(f"第 {i + 1} 段（第 {i // 9 + 1} 張第 {i % 9 + 1} 格，{c['at']}）\n　看誰：{says_look(c['look'])}\n　嘴型：{mouth(c)}\n　台詞對動作：{do(c)}\n　接上一格：{carry(cells[i - 1] if i else None, c)}")
    return out

def picture(cells, start, ratio, people, scenes):
    """一張九宮格的出圖提示詞。people、scenes 是固定文字；圖裡不放任何文字。"""
    n = len(cells)
    body = "\n".join(f"第{i}格（{c['at']}）：{c['act']}。視線：{says_look(c['look'])}。嘴型：{mouth(c)}。" for i, c in enumerate(cells, 1))
    body = re.sub(r"旁白的人不在畫面裡，|這句是旁白，|沒有台詞，", "", body)
    return (f"一張 3×3 九宮格分鏡圖，每格都是 {ratio}，從左到右、從上到下照順序演，{'九格都用' if n == 9 else f'只用前 {n} 格，其餘留白'}，格與格之間是細白線。"
            f"同一個人物每一格都是同一張臉、同一套衣服、同一種體型；同一個場景每一格都一樣。\n場景：{'；'.join(scenes)}。\n人物：{'。'.join(people)}。\n{body}\n"
            "人物看著對方或道具，不看鏡頭（有寫看鏡頭的那一格除外）；雙眼看得到，臉比背景亮，不拍背影。真人質感，紀錄片風格，自然光。圖裡不出現任何文字、數字、字幕、水印。")

def sheets(cells, ratio, people, scenes):
    """每九段一張。people(角色清單)、scenes(場景清單) 由各系列提供固定文字。"""
    out = []
    for a in range(0, len(cells), 9):
        part = cells[a:a + 9]
        out.append((f"九宮格出圖提示詞：第 {a // 9 + 1} 張（第 {a + 1} 到 {a + len(part)} 段）", [picture(part, a + 1, ratio, people(part), scenes(part))]))
    return out

def is_code(head): return head.startswith("九宮格出圖提示詞")

def check(cells, cast_of):
    """每格都要寫齊；cast_of(cell) 回傳畫面裡的角色。回傳問題清單。"""
    bad = []
    for i, c in enumerate(cells, 1):
        ws = [w for w, _t in c["look"]]; cast = cast_of(c)
        if len(set(ws)) != len(ws) or set(ws) != set(cast): bad.append(f"第 {i} 段「看誰」要剛好寫到 {'、'.join(cast)}，現在是 {'、'.join(ws) or '沒寫'}")
        if any(re.search("佛(?!祖)|呼吸|背對|字幕", t) for _w, t in c["look"]) or (c["match"] and re.search("佛(?!祖)|呼吸|背對|字幕", c["match"][1])): bad.append(f"第 {i} 段「看誰」或「對」有不能寫的詞")
        if c["match"]:
            if len(c["match"]) != 2 or not all(c["match"]): bad.append(f"第 {i} 段「對」要寫「詞=動作」")
            elif c["match"][0] not in words(c): bad.append(f"第 {i} 段「對」的「{c['match'][0]}」不在台詞裡：{words(c)}")
        elif c["voice"] == "旁白" and not c["home"]: bad.append(f"第 {i} 段是回憶旁白，要寫「對：台詞裡的詞=動作或道具」")
        if c["voice"] != "說話" and re.search("大聲說|小聲說|開口說|說話", c["act"]): bad.append(f"第 {i} 段沒有人開口，動作卻寫到說話：{c['act']}")
        if "鏡頭" in "".join(t for _w, t in c["look"]) and i > 1 and "不入鏡" not in "".join(t for _w, t in c["look"]): bad.append(f"第 {i} 段看著鏡頭，要改成看人或道具")
    return bad
