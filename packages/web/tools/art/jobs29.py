"""危機の書き文字を、町ごとに。色は「おっとっと!」と同じ山吹のまま、字の形だけで、その町の揺れ方を言う"""
import json
import sys
W = ['art/raw/w_otto.png', 'art/raw/w_yoro.png']
J = []
def word(name, text, how):
    J.append(dict(out=f'art/raw/{name}.png', size='1536x1024', quality='high', background='transparent', refs=W, prompt=
        "Hand-drawn Japanese comic sound-effect lettering in exactly the same style as the FIRST reference image (thick rounded brush-cut letters, mustard-yellow fill with coarse halftone shading, very thick deep navy outline, thin cream paper border around the whole word as if cut out with scissors, flat 1958 print colours). "
        f"The word is exactly: 「{text}」 — these characters only, every character complete, correct and clearly readable, in one line from left to right. {how} Mustard yellow fill only, no red, no green. Fully transparent background, nothing else."))
word('w_tototo', 'とととっ!', "Three quick stumbling steps: the three big 「と」 lean forward to the right one after another like a person tottering on tiptoe, each one a little higher than the last, then a small 「っ」 and a bold exclamation mark; two short wind streaks trail from the left end.")
word('w_uoo', 'うおおっ!', "A huge heave to one side: the letters grow dramatically from small at the left to enormous at the right, the last big 「お」 is stretched and leaning hard, then a small 「っ」 and a big exclamation mark. Loud, wide, heavy.")
word('w_tsuru', 'つるっ!', "A slip on a wet road: the long curve of 「つ」 sweeps like a skid mark, 「る」 tilts backwards with its foot sliding forward, a small 「っ」 and an exclamation mark lean back too; the lower edges are smooth and slippery with two small pointed water drops of the same yellow.")
word('w_yurari', 'ゆうらり', "A slow swing that comes back, like a pendulum: the four letters hang along a gentle U-shaped arc, the outer two higher and tilted outward, the inner two lower; two thin curved swing lines at the left end and two at the right end. Calm but ominous. No exclamation mark.")
only = sys.argv[1:]
json.dump([j for j in J if not only or any(o in j['out'] for o in only)], open('art/jobs29.json', 'w'), ensure_ascii=False, indent=1)
