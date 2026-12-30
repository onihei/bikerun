"""docs/voice.md の表 (人物と行の一覧) を、台本・指図書・picks.json から書き直す。表の外の文章には触らない。

  python doc.py
"""
import json
import re

from build import ALL, PACKS, PICKS, paths
from cast import CAST
from gen import HERE, RECIPES

DOC = HERE.parents[3] / 'docs/voice.md'
NAME = {'hero': '出前持ち', 'okami': '女将', 'kozo': '小僧', 'taisho': '大将', 'call0': '大工の棟梁', 'call1': '銭湯の番台', 'call2': '相撲部屋の親方', 'call3': '新聞社のデスク', 'call4': 'お寺の和尚', 'kami': '紙芝居屋', 'crowd': '道ばたの人', 'people': '大勢', 'sumo': '力士たち'}


def said(take):
    """採用した録音で、実際に読ませた文。(声の説明, タグ, 文, 種)"""
    who, batch, i = take.split('/')
    r = json.loads((RECIPES / f'{who}_{batch}.json').read_text())
    text = r['chunks'][int(i)][1]
    how, rest = re.match(r'\[([^\]]*)\](.*)', text).groups()
    tag = ''.join(re.findall(r'\[[^\]]*\]', rest))
    return how, tag, re.sub(r'\[[^\]]*\]', '', rest), r['seed']


def people():
    yield '| 人物 | 声の説明 | 基準の文 | 種 | 回転数 | 早さ |'
    yield '| --- | --- | --- | --- | --- | --- |'
    for who, c in CAST.items():
        how, text = re.match(r'\[([^\]]*)\](.*)', c['anchor']).groups()
        yield f'| {who} {NAME[who]} | {how} | {text} | {c["seed"]} | {c.get("speed", 1)} | {c.get("tempo", 1)} |'


def lines():
    picks = json.loads(PICKS.read_text())
    index = {n: v for pack in PACKS for n, v in json.loads(paths(pack)[1].read_text()).items()}
    yield '| 声の名前 | セリフ | 言い方 | タグ | 読ませた文 | 採用 | 秒 |'
    yield '| --- | --- | --- | --- | --- | --- | --- |'
    for name in [n for n in ALL if n in picks]:
        p = picks[name]
        if 'mix' in p:
            how, tag, text, _ = said(p['mix'][0][0])
            use = f'{len(p["mix"])} 人を重ねる'
        else:
            how, tag, text, seed = said(p['take'])
            who = p['take'].split('/')[0]
            if who in CAST:
                how = how.removeprefix(CAST[who]['base'])
            use = p['take'] + ('' if who in CAST else f' (種 {seed})')
        yield f'| `{name}` | {ALL[name]["show"]} | {how} | {tag} | {text.replace("|", " ／ ")} | {use} | {index[name][1]:.2f} |'


def main():
    s = DOC.read_text()
    for key, rows in (('人物', people()), ('行', lines())):
        a, b = f'<!-- {key}の表 ここから -->', f'<!-- {key}の表 ここまで -->'
        assert a in s and b in s, f'{DOC} に {a} がない'
        s = s[:s.index(a) + len(a)] + '\n\n' + '\n'.join(rows) + '\n\n' + s[s.index(b):]
    DOC.write_text(s)
    print(DOC)


if __name__ == '__main__':
    main()
