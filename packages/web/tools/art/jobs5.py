import json
REF = 'art/raw/_style_a.png'
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images: flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, no floor, nothing behind the subject: fully transparent background. ")
J = []
def add(out, size, prompt, refs, **k):
    J.append(dict(out=f'art/raw/{out}.png', size=size, quality='high', background='transparent', refs=[f'art/raw/{r}.png' for r in refs] + [REF], prompt=S + prompt, **k))
SAME = "The same group as in the FIRST reference image, same place, same clothes, same size, same positions and same silhouette width, bottom edge straight, one connected silhouette, but now everyone is overjoyed, holding soba bowls or soba trays and chopsticks, slurping long noodles, steam rising: "
add('client_b2', '1536x1024', SAME + "the bathhouse matron laughs with full cheeks, the old man with the towel on his head melts with bliss, the small boy raises his empty bowl.", ['client_b1'])
add('client_c2', '1536x1024', SAME + "the six sumo wrestlers have towers of empty bowls next to them and tears of joy, the stable master slurps the longest noodle with a tiny smile.", ['client_c1'])
add('client_d2', '1536x1024', SAME + "the newspaper people eat with one hand and throw papers in the air with the other, the editor hugs his bowl and cries with relief.", ['client_d1'])
add('client_e2', '1536x1024', SAME + "the abbot beams like a buddha with noodles hanging from his mouth, the little monks cheer with chopsticks up, the sleeping one is now awake and eating the fastest.", ['client_e1'])
UP = "The same five people as in the FIRST reference image, same clothes, same faces, same order and same size, but now each one is astonished: eyes wide, mouth open, looking UP high to the sky, "
add('umb_people2', '1536x1024', UP + "umbrellas tilted back or dropped open beside them, pointing upward with the free hand. Wide empty gaps between them, feet on the same line.", ['umb_people1'])
add('pil2', '1536x1024', UP + "arms thrown up or pointing upward, breath steaming. Wide empty gaps between them, feet on the same line.", ['pil1'])
json.dump(J, open('art/jobs5.json', 'w'), ensure_ascii=False, indent=1)

L = ("Hand-lettered comic sound effect, only lettering, no picture and no speech bubble: thick bouncing Showa-era 1950s Japanese manga lettering, vermilion red letters with a thick dark navy outline and a thin even cream paper border around the whole word as if cut out with scissors, light halftone shading inside the strokes, slightly uneven baseline. Fully transparent background. The word is written in exactly these characters, nothing else: ")
J = []
def word(out, w, note, size='1536x1024'):
    J.append(dict(out=f'art/raw/{out}.png', size=size, quality='high', background='transparent', refs=['art/raw/logo.png'], prompt=L + w + ' . ' + note, complexity='high'))
word('w_gashan', 'ガシャーン!!', "Letters are jagged and cracked like broken porcelain, exploding outward, very large, tilted.")
word('w_otto', 'おっとっと!', "Letters lean and wobble as if losing balance, mustard yellow instead of red.")
word('w_safe', 'セーフ!', "Letters are proud and round, teal green instead of red.")
word('w_doka', 'ドカッ!', "Letters burst from a hit, tilted.")
word('w_ring', 'ジリリリリン', "Letters vibrate with small shake lines, mustard yellow instead of red, written in a slight arc.")
word('w_maido', 'まいど!', "Letters are cheerful and bouncy.")
word('w_medetai', '百八枚!', "Letters are festive with gold (mustard yellow) fill and red outline, celebratory.")
json.dump(J, open('art/jobs6.json', 'w'), ensure_ascii=False, indent=1)
