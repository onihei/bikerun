"""主役の表情ちがい。体の形は、そのまま"""
import json
B = 'art/raw/rider_up_b.png'
A = 'art/raw/_style_a.png'
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images: flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, nothing behind the subject: fully transparent background. No text. ")
KEEP = "Reproduce the FIRST reference image EXACTLY: the same single cut-out in the same position, same size, same framing, same raised arm with the flat empty palm, same happi coat with the round crest and the same fluttering hem, same handlebar, same right fist on the grip, same white shorts, same twisted headband. Change ONLY his head: "
J = [
 *[dict(out=f'art/raw/rider_panic_{i}.png', size='1024x1536', quality='high', background='transparent', refs=[B, A], prompt=S + KEEP + "still tilted to the right on the same neck, but now he has turned his face to the LEFT and UPWARD to stare at his own raised hand, so from behind we see his face in left profile: round cheek, a wide open round white eye with a tiny pupil, a thick black eyebrow shooting up, clenched white teeth in a desperate comic grimace, and two or three big sweat drops drawn ON his cheek and temple. 1950s Japanese gag-manga expression.") for i in 'ab'],
 dict(out='art/raw/rider_phew.png', size='1024x1536', quality='high', background='transparent', refs=[B, A], prompt=S + KEEP + "still tilted to the right on the same neck, but now he has turned his face to the LEFT, so from behind we see his face in left profile: eyes closed in relief like a happy curve, a relaxed eyebrow, rosy cheek, a small round puckered mouth blowing out a long sigh of relief, one sweat drop on the temple. 1950s Japanese gag-manga expression. No breath cloud."),
]
json.dump(J, open('art/jobs12.json', 'w'), ensure_ascii=False, indent=1)
