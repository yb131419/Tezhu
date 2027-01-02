# -*- coding: utf-8 -*-
"""與神對話影片提示詞的標準組法（EP56 起，2026-12-22 使用者指示「重點在於 優化劇本 提示詞、人物、場景」）。
角色、服裝、場景、人物位置都是彥彬定版的內容，這裡只把互相矛盾和重複的句子整理好，每集只要寫動作：
  acts = [(說話者的動作與語氣, 另一個人的反應, 固定場景裡的小變化), …]，動作從誰寫起就是誰說話。
用法：from shen_prompt import build；build(acts, near) 回傳每段的 9:16 提示詞，near 是拍近景的段號，不給就用 default_near()。
     段數與誰先開口每集輪換（2026-12-26 彥彬選「確認修改」：結構輪換，不要每集同一個模子），寫檔用 tools/shen_apply.py。
     16:9 只把開頭「9:16 直式」換成「16:9 橫式」。一念之間長影片用 tools/build_yinian.py，人物沿用這裡，場景是四成水墨、六成真實。
     python3 tools/shen_prompt.py EP70 可列出某一集每段的動作，方便當範本。
"""
import re, sys, pathlib

SCENE = ("晨霧竹林蓮池，左右高大翠綠竹幹成排向上延伸，竹葉間透下數道金色晨光光束，遠處山崖與山谷薄霧繚繞，兩隻白鷺在光束中飛過，"
         "中央一條平靜的蓮花池水道向遠方延伸，水面浮著粉白蓮花與圓形荷葉，倒映竹影與晨光，兩岸是長滿青苔的大石與蕨類，左右岸邊各立著點亮暖光的石燈籠，"
         "左側池邊有一塊低矮寬平的石座，石座後方有小石階，一隻白鷺立在淺水邊，柔和晨光，色調清透淡雅，整體飽和度降低10%，全片相同")
YANBIN = ("彥彬，約35歲，短髮，圓框銀色眼鏡，自然膚質有血色與細微毛孔紋路，白色長袍有真實織紋與自然皺褶，淡金色披肩，左手腕戴紅棕木雕佛珠手串，"
          "盤坐於緊貼石座右側、與石座同一排的池邊蒲團上，空手不拿東西，雙手姿勢照本段動作")
FOZU = ("佛祖，二十五歲年輕女相，真人女性，有真實的呼吸起伏與自然眨眼，皮膚有血色、自然毛孔與細微紋路，膚色自然不蒼白，避免磨皮與光滑塑膠感，"
        "眼神有焦點，表情有真實的微表情變化，髮絲與披紗隨呼吸自然微動，臉型圓潤，五官有真人臉的細節，"
        "不是雕像、不是蠟像、不是瓷器、不是3D或CG塑膠皮膚，不是模特兒擺拍，神情慈悲寧靜，慈眼半垂，視線落在彥彬身上，額頭淡金色閉合天目，"
        "頭戴淡金色寶冠，寶冠正中嵌一尊小型金色坐佛，覆白色薄紗，黑髮長垂，耳垂金色垂墜耳環，月白絲綢長袍，袖口與衣襟鑲淡金邊線，外披白色輕薄紗巾，"
        "布料有真實織紋、接縫與自然皺褶，右手輕執楊枝，左手自然放於膝上，盤坐於粉色蓮台上，蓮台固定安放在畫面左側池邊的平石座上，"
        "佛光在佛祖頭部正後方，與頭部同心，緊貼佛祖身後一起移動，不單獨漂浮")
# 中景：全身入鏡、佛祖約三分之一。近景（第 1、5、7 段）：2026-12-22 使用者選「確認修改」，取景真的拉近到膝上，看得清楚臉和手；
# 直式畫面要放得下並排的兩個人，所以上半身約占畫面高度一半，不寫更大。
FRAME_MID = "人物位置每段相同：佛祖為畫面主體，固定在畫面左側，身形約占畫面高度三分之一，從寶冠到蓮台完整入鏡；彥彬固定在畫面右側，完整入鏡。"
FRAME_NEAR = ("人物位置每段相同：佛祖固定在畫面左側，彥彬固定在畫面右側。本段取景拉近，只拍到兩人的膝上，兩人的上半身約占畫面高度一半，"
              "臉部神情、彥彬的雙手與佛珠清楚可見，佛祖的寶冠、佛光與右手的楊枝都在畫面內，頭頂不裁切，蓮台與蒲團可以在畫面外。")
LAYOUT = ("兩人並排在同一條水平線上、離鏡頭一樣遠，彥彬與佛祖在同一深度並排，相距約半個身寬，在畫面中大小相近，彥彬不可比佛祖更靠近鏡頭，佛祖不可退到彥彬後方遠處。"
          "兩人身體轉向對方，四分之三側面相對，視線相接，近距離面對面對話，佛祖不背對彥彬。攝影機在兩人正前方略偏，與兩人距離相同。"
          "佛祖是清晰實體，不透明、不漂浮、不放大。畫面中只有一位彥彬與一位佛祖，各只出現一次。")
CLOSE = ("人物為真人質感，對白一律為中文發音，不使用其他語言，無字幕、無對白字幕、無任何畫面文字、無水印。"
         "聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。")
NEG = "人物不換位、不互換、不多出人物，手指不黏連。"   # 2027-01-02 站位負面句，EP64 起才加
CLOSE_NEG = CLOSE.replace("聲音乾淨", NEG + "聲音乾淨")
NEAR = "近景（呈現人物的手與神情，拉近與觀眾的距離）"
MID = "中景（交代人物與空間的關係）"
def _cam(name, move, speed, who, why):
    return f"{name}（移動方式：{move}，速度：{speed}，角度：平視，主體：{who}），{why}"
STILL = _cam("固定鏡頭", "不移動", "靜止", "彥彬的神情與雙手", "讓安靜與冥想感被放大")
PUSH = _cam("緩慢推近", "小幅推近，兩人始終完整入鏡", "慢速", "佛祖的神情", "帶出專注與內觀")
LEFT = _cam("緩慢左移", "左移約一小步，兩人始終完整入鏡", "慢速", "彥彬與佛祖", "讓安靜與冥想感被放大")
LEFT_NEAR = _cam("緩慢左移", "左移約一小步，兩人的臉與手始終在畫面內", "慢速", "彥彬與佛祖", "讓安靜與冥想感被放大")
PULL = _cam("緩慢拉遠", "拉遠", "慢速", "兩人與環境", "用於收尾與淡出")
STILL_F = _cam("固定鏡頭", "不移動", "靜止", "佛祖的神情", "讓安靜與冥想感被放大")
# 十段、彥彬開口、一人一句的原始結構沿用這張表；其他結構由 cams() 依段數與說話者決定運鏡
SHOTS = [(NEAR, STILL), (MID, PUSH), (MID, LEFT), (MID, PUSH), (NEAR, STILL), (MID, PUSH), (NEAR, LEFT_NEAR), (MID, PUSH), (MID, STILL), (MID, PULL)]
CLASSIC = ["彥彬", "佛祖"] * 5

def default_near(whos):
    """預設近景：第 1 段，加上中間之後彥彬說話的兩段。最後一段一定是中景拉遠。"""
    if whos == CLASSIC: return {1, 5, 7}
    mid = [i for i, w in enumerate(whos, 1) if w == "彥彬" and len(whos) / 2 <= i < len(whos)]
    return {1, *mid[:2]}

def cams(whos, near):
    """依說話者順序與近景段號，回傳每段的（景別, 運鏡）。"""
    if whos == CLASSIC and near == {1, 5, 7}: return SHOTS
    out, k = [], 0
    for i, w in enumerate(whos, 1):
        if i == len(whos): out.append((MID, PULL))
        elif i in near:
            out.append((NEAR, (STILL if w == "彥彬" else STILL_F) if k % 2 == 0 else LEFT_NEAR)); k += 1
        elif w == "佛祖": out.append((MID, PUSH))
        else: out.append((MID, LEFT if i % 2 else STILL))
    return out

def speaker(act):
    return "彥彬" if act[0].startswith("彥彬") else "佛祖"

def act_text(i, act):
    """第 i 段（從 1 起算）的動作整句。說話的人寫在最前面，另一人只聽不開口。"""
    a, b, c = act
    who = speaker(act); other = "佛祖" if who == "彥彬" else "彥彬"
    assert a.startswith(who), f"第 {i} 段動作要從說話的人寫起：{a}"
    assert b.startswith(other), f"第 {i} 段另一人的反應要從{other}寫起：{b}"
    return f"{a}；{b}；{c}；本段只有{who}開口說話，{other}閉口聆聽、嘴唇不動"

def shell(i, whos=None, near=None, ep=0):
    """第 i 段提示詞在動作前、後的固定文字（audit_shen.py 用來確認每集的人物與場景一字不差）。"""
    whos = whos or CLASSIC
    shot, cam = cams(whos, default_near(whos) if near is None else near)[i - 1]
    frame = FRAME_NEAR if shot == NEAR else FRAME_MID
    return (f"9:16 直式，景別：{shot}，運鏡：{cam}，無字幕、無文字、無對白字幕、無水印，紀錄片隨手拍風格，膠片顆粒感，色彩克制偏自然，固定場景與光線：{SCENE}，",
            f"。{YANBIN}。{FOZU}。{frame}{LAYOUT}{CLOSE_NEG if ep >= 64 else CLOSE}")

def craft(i, n, who, scene=True):
    """2027-01-02 影片製作五條（彥彬選「確認修改」，EP64 起）：表情強度、剪輯點、配音記號。
    只寫進提示詞，台詞一字不動；配音記號不寫進台詞，免得被唸出來或影響字數檢查。"""
    if i == n: expr, cut = "落點（情緒在這一句收住）", "末尾留白一秒後淡出"
    elif who == "彥彬" or i == 1: expr, cut = "起伏（語氣有變化）", "直切"
    else: expr, cut = "平（靜靜聽，不動聲色）", "直切"
    scene = "；場景數量：1（晨霧竹林蓮池，全集不換場）" if i == 1 and scene else ""
    return f"{scene}；表情強度：{expr}；剪輯點：{cut}；配音記號：語速平穩，句中停頓約0.3秒，句末停頓約0.5秒"

def build(acts, near=None, ep=0):
    whos = [speaker(a) for a in acts]
    parts = [(shell(i, whos, near, ep), act_text(i, a)) for i, a in enumerate(acts, 1)]
    if ep < 64: return [h + t + e for (h, e), t in parts]
    return [h + t + craft(i, len(acts), whos[i - 1]) + e for i, ((h, e), t) in enumerate(parts, 1)]

if __name__ == "__main__":
    ep = int(re.search(r"\d+", sys.argv[1])[0]) if len(sys.argv) > 1 else 70
    p = pathlib.Path(__file__).resolve().parent.parent / "shen" / "9x16" / f"Ep{ep:02d} 劇本.md"
    for i, m in enumerate(re.finditer(r"全片相同，(.*?)。彥彬，約35歲", p.read_text(encoding="utf-8"), re.S), 1): print(i, m[1])
