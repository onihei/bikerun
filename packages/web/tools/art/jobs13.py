"""風とよろけの書き文字、電車の立て札、前に落とした所の立て札"""
import json
A, B = 'art/raw/_style_a.png', 'art/raw/_style_b.png'
W = ['art/raw/w_otto.png', 'art/raw/w_doka.png']
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images: flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, nothing behind the subject: fully transparent background. ")
J = []
def word(name, text, how):
    J.append(dict(out=f'art/raw/{name}.png', size='1536x1024', quality='high', background='transparent', refs=W, prompt=S +
        f"Hand-drawn 1950s Japanese manga sound-effect lettering in exactly the same lettering style as the reference images, reading exactly: 「{text}」 . One single line, very bold fat brush letters, all characters complete, correct and clearly legible, filling the width. {how} Only the lettering, nothing else."))
word('w_byuu', 'びゅうっ', "Letters are blown hard to one side by a strong gust: slanted strokes with torn trailing streaks at the ends of the strokes, pale cream-white fill with light teal halftone shading and a very thick deep navy outline.")
word('w_yonda', '読んだ!', "Letters are proud, calm and confident, mustard yellow fill with a very thick deep navy outline and a small sparkle star at the upper right.")
word('w_yoro', 'よろよろ', "Letters wobble drunkenly, each one tilted a different way and slightly squashed, vermilion red fill with a very thick deep navy outline, two small motion squiggles.")
J.append(dict(out='art/raw/sign_tram.png', size='1024x1536', quality='high', background='transparent', refs=[A, B], prompt=S +
    "One single tall roadside warning sign of a Japanese city street in 1958, seen straight from the front, complete from top to foot: a striped mustard-yellow and navy round wooden pole standing on a small square stone base; on it a big round enamel sign, mustard yellow with a thick navy rim, showing a simple bold navy front view of an old streetcar; just under it a horizontal white enamel plate with bold vermilion lettering reading exactly 「電車注意」, all four characters correct and clearly legible; on the very top a small red warning lamp in a wire cage, lit. Nothing else."))
J.append(dict(out='art/raw/stake.png', size='1024x1024', quality='high', background='transparent', refs=[A, B], prompt=S +
    "One single small old wooden notice stake (tatefuda) planted at the roadside, seen straight from the front: a square weathered plank with a little gabled roof on a short post, on the plank bold black brush lettering in two vertical columns, read right to left, reading exactly 「前はここで」「落とした」, every character correct and clearly legible; at its foot a little sad heap of broken blue-and-white soba bowls, a tangle of soba noodles and one upside-down black lacquer box, and a small black crow sitting on the roof looking down. Comic and a little pitiful. Nothing else."))
json.dump(J, open('art/jobs13.json', 'w'), ensure_ascii=False, indent=1)
