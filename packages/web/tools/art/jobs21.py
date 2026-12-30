"""除夜の鐘。鐘の音で、杉の枝から落ちる雪と、書き文字"""
import json
REF = 'art/raw/_style_a.png'
W = ['art/raw/w_otto.png', 'art/raw/w_doka.png']
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images: flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around each silhouette as if cut out with scissors. No drop shadow, no ground, no floor, nothing behind the subject: fully transparent background. No motion lines, no stars, no text. ")
J = []
for i in 'ab':
    J.append(dict(out=f'art/raw/bough_{i}.png', size='1536x1024', quality='high', background='transparent', refs=['art/raw/sugi.png', REF], prompt=S +
        "The first reference image shows snow-covered Japanese cedar trees. Draw a sheet of TWO separate long cedar branches, one in the upper half and one in the lower half of the picture, with a wide empty gap between them so that nothing touches. Both are the very same branch, drawn at the same scale and in the same place: a long, thick, slightly drooping cedar branch that enters from the LEFT edge, where its cut wooden end is visible, and reaches almost across the whole width to the right, with bunches of dark teal-green cedar needles hanging from it, same colours and line weight as the trees in the reference. "
        "1) UPPER: the branch is bent down under one huge, thick, rounded, heavy cushion of fresh white snow with pale-blue halftone shading, which bulges far over the front and is just about to slide off; "
        "2) LOWER: the same branch right after the snow has slid off: it has sprung upward in a lively curve, it is bare and green with only a few small crumbs of snow left, a few loose needles. "))
    J.append(dict(out=f'art/raw/avalanche_{i}.png', size='1536x1024', quality='high', background='transparent', refs=['art/raw/sugi.png', 'art/raw/snowman.png', REF], prompt=S +
        "A sheet of 3 separate things side by side in one row with very wide empty gaps between them so that nothing touches, all made of the same thick fresh white snow with pale-blue halftone shading and bold navy outlines as in the reference images: "
        "1) LEFT: a huge heavy lump of snow in the middle of falling straight down through the air, taller than wide, its lower edge a bulging rounded heavy front, its upper edge torn into ragged trailing chunks and crumbs, two torn cedar twigs falling with it; "
        "2) MIDDLE: the same snow just after it has landed: a broad, heaped, knee-high mound of lumpy snow, about twice as wide as tall, flat at the bottom, with two green cedar twigs sticking out of it at funny angles; "
        "3) RIGHT: the same mound after a bicycle has ploughed through it: split in the middle, chunks of snow thrown to both sides, a deep notch in the centre, twigs lying across it, low and wide. "))
def word(name, text, how):
    J.append(dict(out=f'art/raw/{name}.png', size='1536x1024', quality='high', background='transparent', refs=W, prompt=
        f"Hand-drawn Japanese comic sound-effect lettering in exactly the same style as the reference images (thick rounded brush-cut letters, halftone shading, very thick deep navy outline, thin cream paper border around the whole word, flat 1958 print colours). The word is exactly: 「{text}」 — these characters only, correct and clearly readable, in one line from left to right. {how} Fully transparent background, nothing else."))
word('w_goon', 'ゴォーン', "Letters are heavy, solemn and resonant like the toll of a huge bronze temple bell: broad massive strokes, deep teal-green bronze fill with pale verdigris halftone highlights, the long vowel stroke is stretched wide and gently wavy, the letters grow a little larger toward the right. No exclamation mark.")
word('w_dosa', 'ドサッ!', "Letters are fat, soft and heavy like a great load of snow thudding down: plump squashed strokes bulging at the bottom, white fill with pale-blue halftone shading, small caps of snow sitting on top of the letters.")
json.dump(J, open('art/jobs21.json', 'w'), ensure_ascii=False, indent=1)
