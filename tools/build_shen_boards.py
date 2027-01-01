"""與神對話的定裝板（人物、場景）：生圖工具的參考圖，放在劇本頁最上面（build_shen_from_repo.py 會讀這裡）。
人物：彥彬、佛祖用現行定版（和 9:16 劇本提示詞一致，check() 會對照 Ep64）；回憶人物讀 shen_flash.CAST。
場景：晨霧竹林蓮池的六個時段與角度版本；回憶地點讀 shen_flash（只列未上架集數用到的）。
不改各集劇本的提示詞，也不分配每集用哪一版。"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shen_flash as sf

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FROM = 63   # 未上架從這集起（EP62 以前的影片已放進雲端）

LEAD = ('彥彬', '彥彬，約35歲，短髮，圓框銀色眼鏡，自然膚質有血色與細微毛孔紋路，白色長袍有真實織紋與自然皺褶，淡金色披肩，左手腕戴紅棕木雕佛珠手串，空手不拿東西。',
        '溫和微笑、認真傾聽、懊惱、苦笑')
BUDDHA = ('佛祖', '佛祖，二十五歲年輕女相，真人女性，皮膚有血色、自然毛孔與細微紋路，膚色自然不蒼白，慈眼半垂，額頭淡金色閉合天目，頭戴淡金色寶冠，寶冠正中嵌一尊小型金色坐佛，覆白色薄紗，黑髮長垂，耳垂金色垂墜耳環，月白絲綢長袍，袖口與衣襟鑲淡金邊線，外披白色輕薄紗巾。',
          '慈悲寧靜、淡淡微笑、溫柔傾聽、微微點頭')
FACES_RECALL = '平靜、微笑、皺眉、難過'

LOTUS = ('晨霧竹林蓮池，左右高大翠綠竹幹成排向上延伸，遠處山崖與山谷薄霧繚繞，中央一條平靜的蓮花池水道向遠方延伸，'
         '水面浮著粉白蓮花與圓形荷葉，倒映竹影與晨光，兩岸是長滿青苔的大石與蕨類，左右岸邊各立著點亮暖光的石燈籠，'
         '左側池邊有一塊低矮寬平的石座，石座後方有小石階。色調清透淡雅，紀錄片隨手拍風格，膠片顆粒感。')
LOTUS_VARIANTS = [
    ('晨光', '清晨薄霧，竹葉間透下數道金色晨光光束，兩隻白鷺在光束中飛過，柔和晨光（原版）。'),
    ('午後', '午後陽光較高，光束變成明亮的白光，水面反光多，霧已散開，色調清透。'),
    ('濃霧', '清晨濃霧，遠處山谷幾乎看不清，只看得到近處的石座與蓮花，畫面朦朧柔和。'),
    ('黃昏', '傍晚，天空與水面一片暖橘色，竹影拉長，石燈籠已點亮，光線由側面打來。'),
    ('雨後', '雨後清晨，石面與青苔濕亮，水面有細小漣漪，蓮葉上有水珠，霧氣很淡。'),
    ('低角度', '從池邊低角度平視，石座與蓮花在前景，遠處竹林與山谷在背景，晨光從側面打來。'),
]
SCENE_END = ('風格：真人質感的實景照片，膠片顆粒感，色彩自然，像真的有人去過的地方，不是 3D、不是插畫。鏡頭平視。\n'
             '畫面裡完全沒有人，不要文字、招牌字、標籤、編號、浮水印。')
INSTR = ['1. 一段提示詞做一張圖，按「複製」貼到生圖工具。',
         '2. 同一個人或同一個地方，先做第一張，再把它當參考圖附上去做其他張，臉和地點才會一樣。']


def unpublished():
    d = sf.load()
    return [ep for ep in sorted(d) if ep >= FROM]


def check():
    """彥彬、佛祖的定版要和 EP64 的 9:16 提示詞一致；不一致只印警告。"""
    path = os.path.join(ROOT, 'shen', '9x16', 'Ep64 劇本.md')
    text = open(path, encoding='utf-8').read().replace('\n', '') if os.path.exists(path) else ''
    bad = []
    for name, desc, _ in (LEAD, BUDDHA):
        for part in desc.split('，')[1:7]:
            if part and part not in text:
                bad.append('%s：定版「%s」在 Ep64 找不到' % (name, part))
    for b in bad:
        print('::warning::與神對話 定裝板 ' + b, file=sys.stderr)


def people_text():
    eps = unpublished()
    used = {}
    for ep in eps:
        for role in sf.load()[ep]['cast']:
            used.setdefault(role, []).append(ep)
    check()
    out = ['# 與神對話 人物定裝板', ''] + INSTR + ['3. 彥彬、佛祖附上與神對話正在用的參考圖，臉和之前的影片才會一樣。',
                                              '4. 回憶人物（男主、伴侶…）每集外型一樣，只換衣服時照用這張。', '']
    boards = [(LEAD[0], LEAD[1], LEAD[2], '全部集數', 'lead'), (BUDDHA[0], BUDDHA[1], BUDDHA[2], '全部集數', 'buddha')]
    boards += [('回憶｜' + r, sf.CAST[r], FACES_RECALL, '、'.join('第 %d 集' % e for e in used[r]), 'recall')
               for r in used if r in sf.CAST]
    for title, desc, faces, use, kind in boards:
        body = ('右邊是同一個人的三個全身視角，由左到右是正面、四分之三側面、正側面，都盤坐在粉色蓮台上，頭部正後方有柔和的圓形淡金色佛光，三個大小一樣，頭頂到蓮台底部完整入鏡。'
                if kind == 'buddha' else
                '右邊是同一個人的三個全身站姿，由左到右是正面、四分之三側面、背面，三個一樣高，穿簡單的素色鞋子，頭頂到鞋子完整入鏡，雙手自然垂放，空手不拿東西。')
        extra = '臉、髮型、年齡每一集都一樣，只換衣服。' if kind == 'recall' else ''
        out += ['### ' + title, '用在：' + use,
                '一張橫式 16:9 的人物定裝板，整張圖只有同一個人，臉、髮型、衣服在每個位置都一模一樣。',
                '人物：%s。%s' % (desc.rstrip('。'), extra),
                '版面：左邊是大張的臉部近照，四分之三側面，雙眼都看得到，表情平靜，嘴巴閉著。' + body +
                '最下面一排是四個小張的臉部表情，由左到右是%s。' % faces,
                '風格：真人質感，自然毛孔與細微膚紋，布料有真實織紋和自然皺褶，不磨皮，不是 3D、不是插畫。乾淨的淺灰色素面背景，柔和均勻的光，色彩自然。',
                '不要出現其他人，不要文字、標籤、編號、浮水印。', '']
    return '\n'.join(out)


def scenes_text():
    d = sf.load()
    out = ['# 與神對話 場景定裝板', ''] + INSTR + ['3. 晨霧竹林蓮池的六個版本是同一個池子，只換時段、天氣與角度；回憶地點每一集不同，不必互相對照。', '']
    out += ['## 晨霧竹林蓮池', '用在：蓮池（EP64 起各集，依需要選用版本）', '']
    for name, tail in LOTUS_VARIANTS:
        out += ['### 蓮池｜' + name, '一張直式 9:16 的場景照片，有附參考圖時，格局、石座、池水與石燈籠的位置完全照參考圖，只換時段、天氣與角度。',
                '場景：' + LOTUS, '這一張：' + tail, SCENE_END, '']
    out += ['## 回憶地點', '']
    for ep in unpublished():
        out += ['### 回憶｜第 %d 集' % ep, '用在：第 %d 集的回憶段' % ep,
                '一張直式 9:16 的場景照片，沒有人物。', '場景：' + d[ep]['place'] + '。', SCENE_END, '']
    return '\n'.join(out)


if __name__ == '__main__':
    print(people_text()[:400])
    print('---')
    print(scenes_text()[:400])
