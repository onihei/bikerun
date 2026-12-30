"""ぬれた道・雪の道の、危機の書き文字。小さく寄せて、こらえる"""
import json
import sys
W = ['art/raw/w_otto.png', 'art/raw/w_yurari.png']
J = []
def word(name, text, how):
    J.append(dict(out=f'art/raw/{name}.png', size='1536x1024', quality='high', background='transparent', refs=W, prompt=
        "Hand-drawn Japanese comic sound-effect lettering in exactly the same style as the reference images (thick rounded brush-cut letters, mustard-yellow fill with coarse halftone shading, very thick deep navy outline, thin cream paper border around the whole word as if cut out with scissors, flat 1958 print colours). "
        f"The word is exactly: 「{text}」 — these characters only, every character complete, correct and clearly readable, in one line from left to right. {how} Mustard yellow fill only, no red, no green. Fully transparent background, nothing else."))
for k in 'ab':
    word(f'w_sorori_{k}', 'そろーり', "Tiptoeing on ice, holding the breath: the four letters stand close together and upright, carefully balanced on one thin, slightly wavering ground line of the same yellow; the long-vowel mark 「ー」 is a long, thin, trembling horizontal stroke with a gentle ripple, stretched wide as if time slows down. Two tiny shiver marks above the first letter. Tense and quiet, but still as heavy and readable as the reference lettering. No exclamation mark.")
only = sys.argv[1:]
json.dump([j for j in J if not only or any(o in j['out'] for o in only)], open('art/jobs31.json', 'w'), ensure_ascii=False, indent=1)
