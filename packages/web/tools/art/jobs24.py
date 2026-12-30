"""のぼりの種類を増やす。町ごとに 4〜5 種を、続けて同じ物が来ないように立てる"""
import json
R = ['art/raw/nobori.png']
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference image: flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, nothing behind the subject: fully transparent background. ")
ROW = "separate tall narrow nobori banners in one row with wide empty gaps between them, each seen straight from the front, each hanging from its own thin upright green bamboo pole with a short crossbar at the top exactly like the reference, all exactly the same height, complete from the top of the pole to the foot of the pole. Every character correct and clearly legible, bold brush lettering written vertically. From left to right: "
json.dump([
    dict(out='art/raw/nobori2.png', size='1536x1024', quality='high', background='transparent', refs=R, prompt=S + "Five " + ROW +
         "1) cloth with broad vertical vermilion and cream stripes, and on it a large cream disc in the upper half with the navy letters 「福引」 stacked vertically inside, a small pair of golden lucky bells below; "
         "2) cream cloth with navy letters 「うなぎ」, the first letter う painted as a wriggling navy eel with a tiny smiling face; "
         "3) mustard yellow cloth with vermilion letters 「みかん」 and under them two big round mandarin oranges with a green leaf; "
         "4) deep navy cloth with one single huge cream hiragana letter 「ゆ」 in the upper half, white steam curls below it and a band of white waves at the bottom; "
         "5) vermilion cloth with one single huge cream kanji 「餅」 in the upper half and below it a stacked white kagami-mochi rice cake with a small orange on top. Nothing else."),
    dict(out='art/raw/nobori3.png', size='1536x1024', quality='high', background='transparent', refs=R, prompt=S + "Four " + ROW +
         "1) cream cloth with a teal green border, teal letters 「お守り」 and below them a small vermilion brocade amulet pouch with a white cord; "
         "2) vermilion cloth, cream letters 「だるま市」 in the upper part and below them one round red daruma doll with a cream face on a mustard disc; "
         "3) teal green cloth, cream letters 「破魔矢」 and beside the letters nothing, below them one white-feathered arrow with a tiny golden bell; "
         "4) deep navy cloth, mustard yellow letters 「おでん」 and below them a skewer with a triangle, a circle and a rectangle of simmered food, steaming. Nothing else."),
], open('art/jobs24.json', 'w'), ensure_ascii=False, indent=1)
