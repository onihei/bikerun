"""題字「ぺろり庵」。前の題字 (いま出ました！) を見本にして、同じ版の字に見えるようにする。4 枚作って選ぶ"""
import json
REFS = ['art/raw/logo.png', 'art/raw/_style_a.png']
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the lettering style, colours, outline and paper border of the FIRST reference image: flat printed illustration, bold dark-navy ink outlines, vermilion red, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, nothing behind the subject: fully transparent background. No sunburst or rising-sun rays, no real brand logos. ")
P = ("A hand-lettered title logo, only lettering, no picture: the name of a soba shop, ぺろり庵, exactly these four characters and nothing else: ぺ ろ り 庵 . The first character is the hiragana ぺ with a small round handakuten circle at its upper right (not べ, not へ). The last character is the kanji 庵 (hermitage): the roof radical 广, inside it 大 over 电. Thick, bouncing, playful Showa-era signpainter brush gothic lettering in vermilion red. ")
TWO = "Two lines: first line ぺろり , second line 庵 much larger. The upper right corner is kept low so that a small cat can sit there. "
LINE = "Two staggered lines filling a wide 3:2 frame: ぺろり large on the first line, rising slightly to the right, and 庵 extra large, leaning forward as if running, at the lower right, tucked close under it. "
J = [dict(out=f'art/raw/logo_perorian_{i}.png', size='1536x1024', quality='high', background='transparent', refs=REFS, prompt=S + P + w, complexity='high')
     for i, w in enumerate([LINE, LINE, 'One single line, the four characters side by side, 庵 the largest, gently bouncing baseline, filling the width of the frame. ', 'One single line, the four characters side by side, 庵 the largest, gently bouncing baseline, filling the width of the frame. '])]
json.dump(J, open('art/jobs32.json', 'w'), ensure_ascii=False, indent=1)
