"""地面についた左足、犬と子どもの走る 2 コマめ、屋台からこぼれる小物"""
import json
REF = 'art/raw/_style_a.png'
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images (use the style sheet for style only, not for content): flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, no floor, nothing behind the subject: fully transparent background. No sunburst or rising-sun rays, no real brand logos. ")
LEG = S + ("ONE single paper cut-out: only the bare LEFT leg of the soba delivery man in the first two reference images, seen exactly from directly BEHIND, same skin colour, same halftone shading and same line weight as the legs in the reference. "
           "He has stopped his bicycle and has planted this leg on the street beside it to hold the bicycle upright. The leg is long and almost straight and slants: the top of the thigh is at the upper RIGHT of the picture, the foot is at the lower LEFT, about 17 degrees away from vertical, with a relaxed, very slightly bent knee. "
           "One complete piece without any joint: long bare upper thigh, hollow of the knee, calf muscle, ankle, round heel, and a straw sandal standing FLAT on the street, toes pointing away from us and turned a little outward to the left. The top of the thigh is simply cut off straight and horizontal. "
           "NO pedal, NO shorts, NO trousers, NO bicycle, NO ground, NO second leg. The leg fills the whole height of the picture. No text. ")
J = [
    *[dict(out=f'art/raw/leg_stand_{i}.png', size='1024x1536', quality='high', background='transparent',
           refs=['art/raw/rider_legs.png', 'art/raw/rider_ref.png', REF], prompt=LEG) for i in 'ab'],
    dict(out='art/raw/movers_run2.png', size='1536x1024', quality='high', background='transparent',
         refs=['art/raw/movers_dog.png', 'art/raw/movers_kid.png', REF], prompt=S +
         "A sheet of 2 separate characters side by side with a very wide empty gap between them so that nothing touches, each a separate paper cut-out with its own cream border. They are the very same dog and the very same boy as in the first two reference images, same clothes, same faces, same props, same direction (both run toward the LEFT), but each one is drawn in the NEXT frame of its running animation: "
         "1) LEFT half of the picture: the dog in the gathered phase of the gallop: back arched up, all four legs folded and tucked closely together under the belly, front paws reaching backward and hind paws reaching forward so that they almost cross, head a little lower, the string of red sausages in its mouth swinging back under the chest; "
         "2) RIGHT half of the picture: the boy in the passing phase of his run: body upright and a little higher, the front leg now straight down under his body with the shoe on the ground, the other knee lifted high in front, the free arm swung forward, one hand still holding the wooden stick that pushes the same steel hoop, the hoop standing on the ground directly in front of him. "
         "The boy is a little more than one and a half times as tall as the dog."),
    dict(out='art/raw/spill.png', size='1536x1024', quality='high', background='transparent',
         refs=['art/raw/st_daruma.png', REF] if __import__('os').path.exists('art/raw/st_daruma.png') else [REF], prompt=S +
         "A sheet of 10 small separate objects in TWO rows of five, with very wide empty gaps between all of them so that nothing touches, each a separate paper cut-out with its own thin cream border, all drawn at about the same size. "
         "UPPER ROW: 1) a round red Japanese daruma doll standing, front view, stern white face, blank white eyes; 2) the same daruma doll fallen over on its side; 3) the same daruma doll upside down, seen from below with its flat round bottom; 4) a bamboo skewer of oden: a grey konnyaku triangle, a round fish ball and a brown grilled chikuwa tube; 5) a thick round slice of simmered golden daikon radish. "
         "LOWER ROW: 6) half a boiled egg with an orange yolk; 7) a small white and blue porcelain sake cup, tipped over; 8) a small smiling white-faced okame papier-mache mask with black hair and red cheeks; 9) a large oval gold koban coin as a lucky charm, with simple stripes and no writing; 10) a small golden straw rice bale tied with rope. No text."),
]
json.dump(J, open('art/jobs18.json', 'w'), ensure_ascii=False, indent=1)
