# 產生 YouTube 封面圖（1280×720）：文字取自劇本的「封面大字」。
# 神對話：shen/9x16/EpNN 劇本.md；真誠同行：recruit/EPNN.html。輸出到 covers/shen/、covers/zhenchen/。
# 用法（在 repo 根目錄）：python3 tools/build_covers.py
import glob, os, re
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FONT_PATHS = [
    '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
    '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc',
    '/System/Library/Fonts/PingFang.ttc',
]
W, H = 1280, 720
THEMES = {
    # 神對話：深色木質調，金色細線
    'shen': ((27, 20, 16), (58, 42, 30), (246, 236, 220), (201, 166, 106)),
    # 真誠同行：米白底，深棕字
    'zhenchen': ((246, 240, 231), (226, 212, 192), (55, 42, 32), (176, 132, 80)),
}

def font(size):
    for p in FONT_PATHS:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    raise SystemExit('找不到繁體中文字型，請安裝 wqy-zenhei 或 Noto Sans CJK')

def gradient(top, bottom):
    img = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        d.line([(0, y), (W, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return img

def clean(raw):
    # 去掉「（唯一文字…）」之類的備註
    text = re.split(r'[（(]', raw)[0].strip()
    return text

def render(text, theme, out):
    bg1, bg2, fg, accent = THEMES[theme]
    img = gradient(bg1, bg2)
    d = ImageDraw.Draw(img)
    n = len(text)
    size = 150 if n <= 5 else 128 if n <= 7 else 112
    f = font(size)
    box = d.textbbox((0, 0), text, font=f, stroke_width=2)
    tw, th = box[2] - box[0], box[3] - box[1]
    x = (W - tw) // 2 - box[0]
    y = int(H * 0.15) - box[1]            # 上方約 15%，與劇本封面規則一致
    d.text((x, y), text, font=f, fill=fg, stroke_width=2, stroke_fill=fg)
    ly = y + box[1] + th + 36
    d.rectangle([(W - 160) // 2, ly, (W + 160) // 2, ly + 4], fill=accent)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img.save(out, 'JPEG', quality=92)

def main():
    done = {'shen': [], 'zhenchen': []}
    for f in sorted(glob.glob(os.path.join(ROOT, 'shen', '9x16', 'Ep*.md'))):
        m = re.search(r'Ep(\d+)', os.path.basename(f))
        c = re.search(r'\*\*封面大字\*\*[：:]\s*(.+)', open(f, encoding='utf-8').read())
        if not m or not c:
            continue
        key = 'EP%02d' % int(m.group(1))
        text = clean(c.group(1))
        render(text, 'shen', os.path.join(ROOT, 'covers', 'shen', key + '.jpg'))
        done['shen'].append(key + ' ' + text)
    for f in sorted(glob.glob(os.path.join(ROOT, 'recruit', 'EP*.html'))):
        m = re.search(r'EP(\d+)', os.path.basename(f))
        c = re.search(r'封面大字[：:]\s*([^<\n]+)', open(f, encoding='utf-8').read())
        if not m or not c:
            continue
        key = 'EP%02d' % int(m.group(1))
        text = clean(c.group(1))
        render(text, 'zhenchen', os.path.join(ROOT, 'covers', 'zhenchen', key + '.jpg'))
        done['zhenchen'].append(key + ' ' + text)
    for k, v in done.items():
        print(k, len(v))
        for line in v:
            print('  ', line)

if __name__ == '__main__':
    main()
