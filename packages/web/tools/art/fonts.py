"""画面で使う字だけに絞った書体を作る。 fonts.py <書体の置き場>
かな・英数・記号と、src の中に出てくる漢字を入れる。名前の欄だけは端末の書体で出す"""
import re, sys
from pathlib import Path
from fontTools import subset
SRC = Path(sys.argv[1]); OUT = Path('media/fonts'); OUT.mkdir(parents=True, exist_ok=True)
text = ''.join(p.read_text() for p in [*Path('src').rglob('*.ts'), Path('index.html')])
# 注釈の字は要らない
text = re.sub(r'/\*.*?\*/', '', text, flags=re.S); text = re.sub(r'(?<!:)//.*', '', text)
chars = set(re.findall(r'[\u3400-\u9fff々〆]', text)) | {chr(c) for c in range(0x20, 0x7f)} | {chr(c) for c in range(0x3041, 0x3097)} | {chr(c) for c in range(0x30a1, 0x30fd)} | set('、。・「」『』!?ー〜…—×+－()〇一二三四五六七八九十百千枚')
for name, f in dict(dela='delagothicone/DelaGothicOne-Regular.ttf', potta='pottaone/PottaOne-Regular.ttf', kaisei='kaiseitokumin/KaiseiTokumin-ExtraBold.ttf').items():
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['palt', 'vert', 'kern', 'liga', 'calt']; o.notdef_outline = True
    ft = subset.load_font(str(SRC / f), o); s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in chars]); s.subset(ft)
    subset.save_font(ft, str(OUT / f'{name}.woff2'), o); print(name, len(chars), '字', (OUT / f'{name}.woff2').stat().st_size // 1024, 'KB')
