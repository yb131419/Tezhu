"""《解心結》連貫短劇：shen/jiexinjie/第NN集.txt ＋ 固定設定.txt → 劇本頁用的內文。
由 tools/build_shen_from_repo.py 匯入；單獨執行 python3 tools/build_jiexinjie.py 只做檢查。
和與神對話分開：不進 shen/9x16，所以每日更新、自動上傳、集數計算都不會讀到。"""
import glob, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'shen', 'jiexinjie')
CAST = ('小禾', '安安', '阿誠', '彥彬', '佛祖', '小陳', '客人', '老闆')
PROPS = ('便當', '縫紉機')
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
    """場景文字只留這一段會出現的人與道具，避免多生出人。"""
    keep = lambda l: not any(l.startswith(c + '，') for c in CAST + PROPS) or any(
        l.startswith(c + '，') for c in names) or any(l.startswith(p + '，') and p in text.replace('小便當', '') for p in PROPS)
    return '\n'.join(l for l in sc[place] if keep(l))


def clock(t):
    return '%d:%02d' % divmod(t, 60)


def chars(line):
    return len(re.findall(r'[^\s，。？！…、：；「」]', line))


def check(eps):
    bad, seen = [], {}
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


def render(d, sc):
    segs = d['segs']
    out = ['# 解心結 第 %d 集：%s' % (d['n'], d['標題']), '', '**置頂留言**：' + d['置頂留言'], '',
           '## 影片標題', '', '```', ytitle(d), '```', '',
           '**封面大字**：' + d['封面大字'], '', '## 影片說明', '', '```', ydesc(d), '```', '',
           '## 全部台詞', '', d['場景'] + '沒有回憶、沒有旁白，誰說話就拍誰。', '']
    out += ['%d. %s：「%s」' % (i, s['who'], s['line']) for i, s in enumerate(segs, 1)]
    out += ['', '## 這一集的設計', ''] + ['- %s：%s' % (k, d[k]) for k in ('痛點', '五毒', '四階段', '疑問', '接回')]
    out += ['', '## 複製貼上專區', '', '先做九宮格分鏡圖，臉和衣服沒問題，再一段一段做影片。每一段都已經包含人物和場景，按「複製」就能直接貼。', '']
    rows, t = ['位置：' + d['位置']], 0
    for i, s in enumerate(segs, 1):
        rows.append('第 %d 格｜%s–%s｜%s｜%s\n　看誰的眼睛：%s\n　嘴巴：%s動，其他人閉著\n　動作與道具：%s\n　視線接下一格：%s' % (
            i, clock(t), clock(t + s['sec']), spot(s), s['shot'], s['eyes'], s['who'], s['act'], s['next']))
        t += s['sec']
    out += ['**九宮格：視線、嘴型、動作**', '\n'.join(rows), '', '']
    places = list(dict.fromkeys(s['place'] for s in segs))
    grid = [GRID_INTRO]
    for p in places:
        mine = [s for s in segs if s['place'] == p]
        names = [c for c in CAST if any(c in cast_of(s) for s in mine)]
        grid.append('【%s】\n%s' % (spot({'place': p}), scene_text(sc, p, names, ''.join(s['play'] for s in mine))))
    grid += ['第%s格，%s，%s：%s。' % ('一二三四五六七八九'[i], spot(s), s['shot'], s['pic']) for i, s in enumerate(segs)]
    grid.append('沒寫到的人不出現在那一格。手機、存摺、紙張都看不到內容。無字幕、無文字、無編號、無水印。')
    out += ['**九宮格分鏡圖提示詞**', '```', '\n'.join(grid), '```', '', '']
    t = 0
    for i, s in enumerate(segs, 1):
        out += ['### %d｜%s–%s（%d 秒）｜%s｜9:16' % (i, clock(t), clock(t + s['sec']), s['sec'], s['shot']),
                '\n'.join(sc['共同']), scene_text(sc, s['place'], cast_of(s), s['play']),
                '%s，%s。%s' % (spot(s), s['shot'], s['play']), '%s說：「%s」' % (s['who'], s['line']), '']
        t += s['sec']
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
    return {'JX%02d' % d['n']: {'title': ytitle(d), 'desc': ydesc(d), 'tags': re.findall(r'#(\S+)', d['標籤'])} for d in eps}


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
