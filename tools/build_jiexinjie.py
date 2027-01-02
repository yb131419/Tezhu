"""《解心結》連貫短劇：shen/jiexinjie/第NN集.txt ＋ 固定設定.txt（人物）＋ 場景定裝板.txt（場景）→ 劇本頁用的內文。
由 tools/build_shen_from_repo.py 匯入；單獨執行 python3 tools/build_jiexinjie.py 只做檢查。
和與神對話分開：不進 shen/9x16，所以每日更新、自動上傳、集數計算都不會讀到。"""
import glob, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'shen', 'jiexinjie')
CAST = ('小禾', '安安', '阿誠', '彥彬', '佛祖', '小陳', '客人', '老闆')
PROPS = ('便當', '縫紉機')
NEG = '人物不換位、不互換、不多出人物，手指不黏連。'   # 2027-01-02 站位負面句，EP02 起才加
HEAD = ('標題', '標籤', '封面大字', '置頂留言', '說明', '問句', '場景', '位置', '痛點', '五毒', '四階段', '疑問', '接回')
SEG = ('sec', 'shot', 'place', 'who', 'line', 'eyes', 'act', 'next')
GRID_INTRO = ('一張直式 9:16 的九宮格分鏡圖，三列三欄，共九格，每格都是直式 9:16，由左到右、由上到下是第一格到第九格，格與格之間是細白線。'
              '真人質感，紀錄片隨手拍風格，膠片顆粒感，色彩自然。同一個人在每格的臉和衣服都一樣。'
              '說話的人嘴巴微張，其他人閉著嘴。人物四分之三側面，雙眼都看得到，不拍背影。')


def scenes():
    out = {}
    for block in re.split(r'^\[', open(os.path.join(SRC, '固定設定.txt'), encoding='utf-8').read(), flags=re.M)[1:]:
        name, _, body = block.partition(']')
        out[name] = body.strip().split('\n')
    return out


def looks():
    """場景定裝板.txt → [(地點, 格局, 總板, [(名稱, [(集, 格)…], 畫面)…])…]。"""
    out = []
    for block in re.split(r'^\[', open(os.path.join(SRC, '場景定裝板.txt'), encoding='utf-8').read(), flags=re.M)[1:]:
        place, _, body = block.partition(']')
        rows = [l.split('｜') for l in body.strip().split('\n') if l]
        one = lambda k: next((r[1] for r in rows if r[0] == k), '')
        out.append((place, one('格局'), one('總板'), [
            (r[1], [(int(ep), int(i)) for ep, _, segs in (x.partition(':') for x in r[2].split()) for i in segs], r[3]) for r in rows if r[0] == '版']))
    return out


def look_map():
    """(集, 格) → [(地點, 格局, 名稱, 畫面)]，每一格要剛好一個。"""
    out = {}
    for place, base, _, shots in looks():
        base = base.replace('一座空的粉色蓮台', '一座粉色蓮台').replace('兩個空的蒲團', '兩個蒲團')   # 劇本裡有人坐
        for name, used, pic in shots:
            for k in used:
                out.setdefault(k, []).append((place, base, name, pic))
    return out


def load(path):
    d = {'n': int(re.search(r'第(\d+)集', path)[1]), 'segs': []}
    for ln in open(path, encoding='utf-8').read().split('\n'):
        if not ln.strip():
            continue
        kind, _, rest = ln.partition('｜')
        if kind == '段':
            v = rest.split('｜')
            if len(v) != len(SEG):
                raise ValueError('%s：這一段應該有 %d 欄，現在 %d 欄：%s' % (path, len(SEG), len(v), ln))
            d['segs'].append(dict(zip(SEG, v), sec=int(v[0])))
        elif kind in ('圖', '演', '人'):
            d['segs'][-1][{'圖': 'pic', '演': 'play', '人': 'cast'}[kind]] = rest
        else:
            k, _, v = ln.partition('：')
            if k not in HEAD:
                raise ValueError('%s：看不懂這一行：%s' % (path, ln))
            d[k] = v
    return d


def cast_of(s):
    names = s['cast'].split('、') if 'cast' in s else [c for c in CAST if c in s.get('play', '')]
    if s['place'] == '蓮池（小禾）':   # 換小禾坐中間
        return ['小禾', '彥彬', '佛祖']
    if s['place'] == '蓮池（夫妻）':   # 第 50 集夫妻一起去，彥彬在家陪安安
        return ['小禾', '阿誠', '佛祖']
    return ['阿誠', '彥彬', '佛祖'] if s['place'] == '蓮池' else names


def scene_text(sc, place, names, text):
    """人物文字只留這一段會出現的人與道具，避免多生出人。"""
    keep = lambda l: not any(l.startswith(c + '，') for c in CAST + PROPS) or any(
        l.startswith(c + '，') for c in names) or any(l.startswith(p + '，') and p in text.replace('小便當', '') for p in PROPS)
    return '\n'.join(l for l in sc[place] if keep(l))


def craft(i, n, who, ep, places=()):
    """2027-01-02 影片製作五條（彥彬選「確認修改」）：EP02 起，表情強度、剪輯點、配音記號寫進提示詞，台詞不動。"""
    if ep < 2: return ''
    scene = '；場景數量：%d個（%s）' % (len(places), '、'.join(places)) if i == 1 and places else ''
    cam = '；運鏡：緩慢拉遠' if i == n else '；運鏡：固定鏡頭'
    if i == n: expr, cut = '落點（情緒在這一句收住）', '末尾留白一秒後淡出'
    elif who == '彥彬' or i == 1: expr, cut = '起伏（語氣有變化）', '直切'
    else: expr, cut = '平（靜靜聽，不動聲色）', '直切'
    return scene + cam + '；表情強度：%s；剪輯點：%s；配音記號：語速平穩，句中停頓約0.3秒，句末停頓約0.5秒' % (expr, cut)


def clock(t):
    return '%d:%02d' % divmod(t, 60)


def chars(line):
    return len(re.findall(r'[^\s，。？！…、：；「」]', line))


def check(eps):
    bad, seen, look = [], {}, look_map()
    for d in eps:
        w = '第 %d 集' % d['n']
        bad += ['%s：缺「%s」' % (w, k) for k in HEAD if not d.get(k)]
        if len(re.sub(r'\s', '', d.get('標題', ''))) > 9 or re.search(r'[，。？！]', d.get('標題', '')):
            bad.append(w + '：標題要 9 個字以內、不加標點')
        total, words = sum(s['sec'] for s in d['segs']), sum(chars(s['line']) for s in d['segs'])
        if not 53 <= total <= 58: bad.append('%s：全長 %d 秒，要 53 到 58 秒' % (w, total))
        if words > 150: bad.append('%s：台詞 %d 字，最多 150 字' % (w, words))
        if len(d['segs']) != 9: bad.append(w + '：要剛好 9 段，對九宮格')
        if '彥彬' not in [s['who'] for s in d['segs']]: bad.append(w + '：彥彬沒有出現')
        if (d['n'] % 2 == 0) != ('佛祖' in [s['who'] for s in d['segs']]): bad.append(w + '：雙數集才去蓮池')
        if d['n'] > 1 and not any('蓮花' in s.get('play', '') for s in d['segs']): bad.append(w + '：沒有蓮花')
        for i, s in enumerate(d['segs'], 1):
            p = '%s第 %d 段' % (w, i)
            if len(look.get((d['n'], i), [])) != 1: bad.append(p + '：場景定裝板.txt 要剛好指定一個版本')
            n = chars(s['line']) + 2 * s['line'].count('……')   # 停頓算 2 個字
            if s['sec'] < 4 or n > s['sec'] * 3: bad.append('%s：%d 秒唸不完 %d 字' % (p, s['sec'], n))
            if s['shot'] not in ('中景', '近景'): bad.append(p + '：只用中景、近景')
            if not s.get('pic') or not s.get('play'): bad.append(p + '：缺「圖」或「演」')
            if s['who'] not in cast_of(s): bad.append('%s：%s 說話卻不在畫面' % (p, s['who']))
            if re.search(r'佛|呼吸|[0-9]|[兩三四五六七八九十]點', s['line']): bad.append(p + '：台詞有不能用的字')
            if s['line'] in seen: bad.append('%s：台詞和%s一樣' % (p, seen[s['line']]))
            seen[s['line']] = p
    return bad


def ytitle(d):
    # 上傳標題不用 EP 開頭：和與神對話的 EP 編號會混在一起（YtUpload.gs 用 EP 認集數）
    return '解心結 第%02d集｜%s %s' % (d['n'], d['標題'], d['標籤'])


def ydesc(d):
    return ('關注頻道，跟著這對夫妻，把心結一個一個解開。\n覺得有共鳴，就分享給需要的朋友，順手按個讚。\n'
            '解心結 第%02d集：%s\n\n%s留言告訴我。\n\n%s' % (d['n'], d['說明'], d['問句'], d['標籤']))


def spot(s):
    return s['place'].split('（')[0]   # 「蓮池（小禾）」給人看時只寫「蓮池」


_COPY_CACHE = {}
def copy_of(n):
    """第 n 集的各平台文案：shen/jiexinjie/plans.json（社群文案.json 已合進去）。"""
    if not _COPY_CACHE:
        try:
            with open(os.path.join(SRC, 'plans.json'), encoding='utf-8') as f:
                _COPY_CACHE.update(json.load(f))
        except (OSError, ValueError):
            _COPY_CACHE[''] = {}
    return _COPY_CACHE.get('JX%02d' % n)

def render(d, sc):
    segs = d['segs']
    look = look_map()
    looks_ = [look[d['n'], i][0] for i in range(1, len(segs) + 1)]   # 每一格的（地點, 格局, 名稱, 畫面）
    num = lambda ii: '第%s格' % '、'.join('一二三四五六七八九'[i] for i in ii)
    out = ['# 解心結 第 %d 集：%s' % (d['n'], d['標題']), '', '**置頂留言**：' + d['置頂留言'], '',
           '## 影片標題', '', '```', ytitle(d), '```', '',
           '**封面大字**：' + d['封面大字'], '', '## 影片說明', '', '```', ydesc(d), '```', '',
           '## 全部台詞', '', d['場景'] + '沒有回憶、沒有旁白，誰說話就拍誰。', '']
    out += ['%d. %s：「%s」' % (i, s['who'], s['line']) for i, s in enumerate(segs, 1)]
    out += ['', '## 這一集的設計', ''] + ['- %s：%s' % (k, d[k]) for k in ('痛點', '五毒', '四階段', '疑問', '接回')]
    out += ['', '## 複製貼上專區', '', '先做九宮格分鏡圖，臉和衣服沒問題，再一段一段做影片。每一段都已經包含人物和場景，按「複製」就能直接貼。', '']
    rows, t = ['位置：' + d['位置']], 0
    for i, s in enumerate(segs, 1):
        rows.append('第 %d 格｜%s–%s｜%s｜%s\n　場景定裝板：%s\n　看誰的眼睛：%s\n　嘴巴：%s動，其他人閉著\n　動作與道具：%s\n　視線接下一格：%s' % (
            i, clock(t), clock(t + s['sec']), spot(s), s['shot'], '%s｜%s' % (looks_[i - 1][0], looks_[i - 1][2]), s['eyes'], s['who'], s['act'], s['next']))
        t += s['sec']
    out += ['**九宮格：視線、嘴型、動作**', '\n'.join(rows), '', '']
    grid = [GRID_INTRO]
    for loc in dict.fromkeys(l[:2] for l in looks_):   # 同一個地點格局只寫一次，再寫哪幾格是哪個角落和光線
        here = [i for i, l in enumerate(looks_) if l[:2] == loc]
        grid.append('【%s】\n場景：%s' % loc)
        for shot in dict.fromkeys(looks_[i][2:] for i in here):
            grid.append('%s：%s' % (num([i for i in here if looks_[i][2:] == shot]), shot[1]))
        places = list(dict.fromkeys(segs[i]['place'] for i in here))
        for p in places:
            ii = [i for i in here if segs[i]['place'] == p]
            names = [c for c in CAST if any(c in cast_of(segs[i]) for i in ii)]
            if len(places) > 1: grid.append('%s的人物：' % num(ii))
            grid.append(scene_text(sc, p, names, ''.join(segs[i]['play'] for i in ii)))
    grid += ['第%s格，%s，%s：%s。' % ('一二三四五六七八九'[i], spot(s), s['shot'], s['pic']) for i, s in enumerate(segs)]
    grid.append('沒寫到的人不出現在那一格。手機、存摺、紙張都看不到內容。無字幕、無文字、無編號、無水印。')
    out += ['**九宮格分鏡圖提示詞**', '```', '\n'.join(grid), '```', '', '']
    t = 0
    for i, s in enumerate(segs, 1):
        out += ['### %d｜%s–%s（%d 秒）｜%s｜9:16' % (i, clock(t), clock(t + s['sec']), s['sec'], s['shot']),
                '\n'.join(sc['共同'] + ([NEG] if d['n'] >= 2 else [])), '場景：' + looks_[i - 1][1] + looks_[i - 1][3], scene_text(sc, s['place'], cast_of(s), s['play']),
                '%s，%s。%s%s' % (spot(s), s['shot'], s['play'], craft(i, len(segs), s['who'], d['n'], list(dict.fromkeys(x['place'] for x in segs)))), '%s說：「%s」' % (s['who'], s['line']), '']
        t += s['sec']
    # 2027-01-01 彥彬「解心結寫好、改好都要同步」：每集最下面「六、各平台貼文」，格式同與神對話，一鍵複製
    cp = copy_of(d['n'])
    if cp:
        out += ['', '## 六、各平台貼文', '', '每一集都有各平台各自的寫法，發文時直接複製。', '']
        for label, key in (('Instagram', 'ig'), ('Facebook', 'fb'), ('Threads（主串）', 'th'), ('TikTok', 'tk'), ('小紅書', 'xhs')):
            if cp.get(key):
                out += ['### ' + label, '```', cp[key], '```', '']
    return '\n'.join(out)


# 人物定裝板（2026-12-31 彥彬「先幫我出 解心結 人物得提示詞 給我 我要參考圖/定裝板」）
# 外型、服裝直接讀固定設定.txt 的這個場景，改設定時定裝板會跟著改。(標題, 人物, 場景, 表情, 補充)
BASE = '有附參考圖時，臉、髮型、年齡、體型完全照參考圖，只換衣服。'
BOARDS = [
    ('小禾｜深色長裙', '小禾', '家裡（外出）', '溫柔微笑、失落低頭、眼眶微紅、生氣皺眉', ''),
    ('小禾｜淺灰色圍裙', '小禾', '家裡', '溫柔微笑、失落低頭、眼眶微紅、生氣皺眉', '圍裙下面是深色長裙。' + BASE),
    ('小禾｜淺灰色家居長褲', '小禾', '房間', '溫柔微笑、疲倦、眼眶微紅、愣住', BASE),
    ('阿誠｜淺灰色襯衫', '阿誠', '家裡', '溫和微笑、不耐煩皺眉、愣住、愧疚低頭', ''),
    ('安安｜淺黃色上衣', '安安', '家裡', '開心大笑、認真、委屈、好奇', '六歲孩子的自然比例。'),
    ('安安｜大樹服裝', '安安', '學校禮堂', '開心大笑、期待、失望、認真', '六歲孩子的自然比例。' + BASE),
    ('彥彬｜白色長袍', '彥彬', '蓮池', '溫和微笑、認真傾聽、關心、忍著笑', '有附參考圖時，臉、髮型、眼鏡完全照參考圖。'),
    ('佛祖｜月白長袍', '佛祖', '蓮池', '慈悲寧靜、淡淡微笑、溫柔傾聽、微微點頭', '有附參考圖時，臉、寶冠、服裝完全照參考圖。'),
    ('配角：小陳', '小陳', '辦公室', '疲倦、緊張、客氣微笑、意外', '深色長褲。'),
    ('配角：客人', '客人', '改衣服', '不高興、挑剔、驚訝、爽朗大笑', '深色長褲。'),
    ('配角：老闆', '老闆', '工作室', '親切微笑、認真看、滿意點頭、開心', '深色長褲。'),
]


def board(sc):
    """人物定裝板提示詞：一個造型一張圖，放在劇本頁最上面。"""
    out = ['# 解心結 人物定裝板', '',
           '1. 一段提示詞做一張圖，按「複製」貼到生圖工具。小禾先做深色長裙，安安先做淺黃色上衣。',
           '2. 小禾、安安換衣服的那幾張，把先做好的那張當參考圖一起附上，臉才會一樣。',
           '3. 彥彬、佛祖附上與神對話正在用的參考圖，臉和之前的影片才會一樣。',
           '4. 之後做每一集的九宮格和影片，附上這一集會出現的人的定裝板。', '']
    for title, name, place, faces, extra in BOARDS:
        line = next(l for l in sc[place] if l.startswith(name + '，'))
        look = re.split(r'，(?:在畫面|盤坐|背著)', line)[0].split('，', 1)[1]
        if name == '佛祖':
            body = ('右邊是同一個人的三個全身視角，由左到右是正面、四分之三側面、正側面，都盤坐在粉色蓮台上，頭部正後方有柔和的圓形淡金色佛光，'
                    '三個大小一樣，頭頂到蓮台底部完整入鏡。')
        else:
            body = '右邊是同一個人的三個全身站姿，由左到右是正面、四分之三側面、背面，三個一樣高，穿簡單的素色鞋子，頭頂到鞋子完整入鏡，雙手自然垂放，空手不拿東西。'
        out += ['### ' + title,
                '一張橫式 16:9 的人物定裝板，整張圖只有同一個人，臉、髮型、衣服在每個位置都一模一樣。',
                '人物：%s。%s' % (look, extra),
                '版面：左邊是大張的臉部近照，四分之三側面，雙眼都看得到，表情平靜，嘴巴閉著。' + body +
                '最下面一排是四個小張的臉部表情，由左到右是%s。' % faces,
                '風格：真人質感，自然毛孔與細微膚紋，布料有真實織紋和自然皺褶，不磨皮，不是 3D、不是插畫。乾淨的淺灰色素面背景，柔和均勻的光，色彩自然。',
                '不要出現其他人，不要文字、標籤、編號、浮水印。', '']
    return '\n'.join(out)


def scene_board():
    """場景定裝板提示詞：讀 場景定裝板.txt，同一個地點格局固定，換角落、時段、光線。"""
    end = ('風格：真人質感的實景照片，膠片顆粒感，色彩自然，像真的有人住、有人用的地方，不是樣品屋、不是 3D、不是插畫。鏡頭平視。\n'
           '畫面裡完全沒有人，不要文字、招牌字、標籤、編號、浮水印。')
    out = ['# 解心結 場景定裝板', '',
           '1. 一段提示詞做一張圖，按「複製」貼到生圖工具，圖裡都沒有人物。',
           '2. 每個地點先做第一張，再把它當參考圖附上去做其他張，才會像同一個地方。',
           '3. 同一個地點的格局和家具都一樣，變化放在角落、時段、天氣和光線。',
           '4. 每一集的九宮格說明都寫了要附哪一張場景定裝板。', '']
    for place, base, total, shots in looks():
        out += ['## ' + place, '', '用在：'] + ['- %s：第 %s 集' % (n, '、'.join(dict.fromkeys(str(ep) for ep, _ in used))) for n, used, _ in shots] + ['']
        if total:
            out += ['### %s｜總覽' % place, '一張橫式 16:9 的場景定裝板，兩排、每排三格，共六格，格與格之間是細白線，六格都是同一個地方。',
                    '場景：' + base, '六格由左到右、由上到下是：%s。白天的自然光。' % total, end, '']
        for n, _, pic in shots:
            out += ['### %s｜%s' % (place, n), '一張直式 9:16 的場景照片，有附參考圖時，格局、家具、顏色完全照參考圖，只換角度、時段和光線。',
                    '場景：' + base, '這一張：' + pic, end, '']
    return '\n'.join(out)


def episodes(strict=False):
    """回傳 [(檔名, 內文)]，最新一集在最前面。產生劇本頁時只印警告、跳過讀不懂的那一集，不能擋住與神對話的更新。"""
    eps, bad = [], []
    for p in sorted(glob.glob(os.path.join(SRC, '第*集.txt'))):
        try:
            eps.append(load(p))
        except (ValueError, KeyError, IndexError) as e:
            bad.append('%s 讀不懂：%s' % (os.path.basename(p), e))
    bad += check([d for d in eps])
    for b in bad:
        print('::warning::解心結 ' + b)
    if strict and bad:
        sys.exit(1)
    sc, out = scenes(), []
    for d in reversed(eps):
        try:
            out.append(('解心結 第%02d集.md' % d['n'], render(d, sc)))
        except KeyError as e:
            print('::warning::解心結 第 %d 集缺 %s，先不放上劇本頁' % (d['n'], e))
    return out


def plans(strict=False):
    """上傳用的標題、說明、標記：shen/jiexinjie/plans.json，鍵是 JX01、JX02…（YtUpload.gs 的解心結分類讀這個檔）。"""
    eps, bad = [], []
    for p in sorted(glob.glob(os.path.join(SRC, '第*集.txt'))):
        try:
            eps.append(load(p))
        except (ValueError, KeyError, IndexError) as e:
            bad.append('%s 讀不懂：%s' % (os.path.basename(p), e))
    bad += check(eps)
    if strict and bad:
        sys.exit('\n'.join(bad))
    out = {'JX%02d' % d['n']: {'title': ytitle(d), 'desc': ydesc(d), 'tags': re.findall(r'#(\S+)', d['標籤'])} for d in eps}
    # 社群文案.json：彥彬確認過的各平台文案（JX01 起），覆蓋說明，並加上 ig／fb／th／tk／xhs
    ov_path = os.path.join(SRC, '社群文案.json')
    if os.path.exists(ov_path):
        with open(ov_path, encoding='utf-8') as f:
            ov = json.load(f)
        for k, v in ov.items():
            if k not in out:
                bad.append('社群文案.json 有 %s，但沒有這一集' % k)
                continue
            for field in ('desc', 'ig', 'fb', 'th', 'tk', 'xhs'):
                if v.get(field):
                    out[k][field] = v[field]
    if strict and bad:
        sys.exit('\n'.join(bad))
    return out


if __name__ == '__main__':
    done = episodes(strict=True)
    print('解心結', len(done), '集，檢查通過')
    if '--plans' in sys.argv:
        import json
        pl = plans(strict=True)
        with open(os.path.join(SRC, 'plans.json'), 'w', encoding='utf-8') as f:
            json.dump(pl, f, ensure_ascii=False, indent=1)
        print('寫入 plans.json：', len(pl), '集')
    elif len(sys.argv) > 1 and sys.argv[1].isdigit():
        print(done[-int(sys.argv[1])][1])
