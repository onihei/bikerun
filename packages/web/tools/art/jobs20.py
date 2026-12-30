"""ぶつけた物の、壊れた姿と、飛び散るかけら"""
import json
from PIL import Image
REF = 'art/raw/_style_a.png'
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images: flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around each silhouette as if cut out with scissors. No drop shadow, no ground, no floor, nothing behind the subject: fully transparent background. No motion lines, no stars, no smoke, no real brand logos. ")
SAME = ("The first reference image shows the intact objects. Draw the VERY SAME objects again, in the same order from left to right, same colours, same materials, same lettering, same line weight and same scale, each seen from the same frontal viewpoint slightly from above, but now each one has just been HIT by a runaway bicycle and lies wrecked and at rest on the street. Funny slapstick comic damage, instantly readable at thumbnail size: the silhouette must be clearly different from the intact object: low, wide and crooked. Wide empty gaps between the objects so that nothing touches. ")
# 門松は、坂の町の小物の絵から、1 つだけ切り出して見本にする
im = Image.open('art/raw/hillprops.png').convert('RGBA')
W = im.size[0]
im.crop((int(W * 0.8), 0, W, im.size[1])).save('art/raw/_kadomatsu.png')
J = []
def two(name, size, refs, prompt):
    for i in 'ab':
        J.append(dict(out=f'art/raw/{name}_{i}.png', size=size, quality='high', background='transparent', refs=[*refs, REF], prompt=S + prompt))
two('bust_a', '1536x1024', ['art/raw/obst_a.png'], SAME +
    "Five wrecked objects in one row, each one a single connected cut-out: "
    "1) the stack of mandarin orange crates has collapsed: the bottom crate lies cracked with one plank snapped, the middle crate has tipped over onto its side with its open top toward us and the smallest crate lies upside down on the other side; many mandarin oranges have poured out in a heap in front; "
    "2) the concrete rubbish bin lies on its side, its wooden lid swung open, a fish skeleton, a crumpled newspaper and an empty tin can spilling out of it; the same black cat stands on top of the fallen bin, back arched high, tail straight up and bushy, fur on end, eyes round with shock; "
    "3) the two straw-wrapped sake barrels: one lies on its side with its round wooden end toward us, split open, clear sake gushing out into a small puddle, the other leans crookedly against it, straw matting torn and ropes loose; "
    "4) the wooden A-frame sign board lies flat on its long side on the ground, the lettering turned sideways, one leg snapped off and sticking up, the board cracked in a zigzag through the middle; "
    "5) the pile of wooden tubs has tumbled down: three tubs lie on their sides in all directions, one is upside down, and one has burst apart so that its staves are spread out like the petals of a flower with the loose teal hoop lying on top. ")
two('bust_b', '1536x1024', ['art/raw/obst_b.png'], SAME.replace('low, wide and crooked', 'crooked and leaning') +
    "Three objects in one row, each one a single connected cut-out: "
    "1) the wooden rice cart is tilted steeply to one side because one wheel has come off and lies flat on the ground beside it; the rice bales have rolled off, only two are still on the cart, three lie in a jumble on the ground and one has burst with white rice pouring out; "
    "2) the geta stall leans over crookedly, its red and white striped awning hangs down torn at one corner, the lantern swings out sideways, the shelves have slipped to a steep slant and wooden geta sandals tumble down in a heap in front of the counter; an elderly shopkeeper with round glasses and a headband pops up behind the counter, both hands on his cheeks, mouth wide open in dismay; "
    "3) the same small red and cream taxi seen from the front, its front bumper hangs down at one end, one headlight is cracked, the bonnet has popped open a little, the TAXI lamp on the roof is crooked; the driver, a man with a peaked cap and a moustache, leans far out of the side window on the RIGHT side of the picture, shaking his fist and shouting furiously. ")
two('bust_c', '1536x1024', ['art/raw/_kadomatsu.png', 'art/raw/snowman.png'],
    "The first reference image shows an intact Japanese New Year kadomatsu decoration (bamboo, pine and straw), the second reference image shows an intact snowman. Draw a sheet of 2 separate objects side by side with a very wide empty gap between them so that nothing touches: the VERY SAME two objects, same colours, same line weight, but each has just been HIT by a runaway bicycle and lies wrecked and at rest on the street. Funny slapstick comic damage, instantly readable at thumbnail size, clearly different silhouette, low and wide: "
    "1) LEFT: the kadomatsu has toppled over and lies on its side pointing to the left, the three slant-cut bamboo stalks have come loose and fan out over the ground, the straw rope wrapping has burst open, pine sprigs and red berries scattered; "
    "2) RIGHT: the snowman has fallen apart: the lower snowball is cracked in half and crumbled into lumps of snow, the head has rolled off and lies tilted on its side on the ground next to it, the face now dizzy with two spiral eyes and a wavy open mouth, the mandarin nose has dropped off, the yellow bucket hat lies upside down beside it, the red muffler trails over the snow lumps, one stick arm sticks up out of the heap, the other is broken. ")
two('bust_st', '1536x1024', ['art/raw/stalls.png'], SAME.replace('low, wide and crooked', 'crooked and leaning') +
    "Four festival food stalls in one row, all four still standing on their counters, each one a single connected cut-out with the same height as in the reference: every stall leans, its small snowy tiled roof has slipped down askew to one side with the snow sliding off, one lantern dangles on its cord, and behind each counter the stall keeper has popped up with a comically shocked face: "
    "1) oden stall: the big pot has tipped forward and pours out broth, skewers, eggs and daikon; an old man with a twisted headband throws up his hands; "
    "2) daruma stall: the shelves have collapsed and all the red daruma dolls have tumbled down in a heap over the counter, some upside down; a round man with a moustache holds his head; "
    "3) amazake stall: the brown jar lies on its side pouring out white amazake over the counter, cups stacked crookedly and falling; an old lady with a white apron screams; "
    "4) kumade stall: the decorated bamboo rakes have fallen crosswise over the counter, gold coins and masks dropping; a man in a happi coat covers his eyes with one hand. ")
J.append(dict(out='art/raw/spill2.png', size='1536x1024', quality='high', background='transparent', refs=['art/raw/spill.png', REF], prompt=S +
    "A sheet of 12 small separate objects in THREE rows of four, with very wide empty gaps between all of them so that nothing touches, each a separate paper cut-out with its own thin cream border, all drawn at about the same size. "
    "UPPER ROW: 1) a fish skeleton with head and tail; 2) a crumpled ball of newspaper with unreadable grey lines; 3) an empty open tin can lying on its side; 4) a splinter of a broken light-brown wooden plank with a bent nail. "
    "MIDDLE ROW: 5) one curved stave of a wooden tub; 6) a teal metal barrel hoop, a simple ring seen at a slant; 7) a splash of clear sake, three fat pale-blue drops joined together; 8) a loose tuft of golden straw rope. "
    "LOWER ROW: 9) an irregular lump of white snow with pale-blue halftone shading; 10) a smaller lump of white snow; 11) a green pine sprig with long needles; 12) a short piece of green bamboo cut at a slant. No text. "))
json.dump(J, open('art/jobs20.json', 'w'), ensure_ascii=False, indent=1)
print(len(J))

# 運転席は右ハンドル。前から見ると、絵の左側。はじめの絵は、助手席から乗り出していた
im = Image.open('art/raw/obst_b2.png').convert('RGBA')
im.crop((1000, 250, 1536, 900)).save('art/raw/_taxi.png')
T = [dict(out=f'art/raw/bust_taxi_{i}.png', size='1024x1024', quality='high', background='transparent', refs=['art/raw/_taxi.png', 'art/raw/bust_b.png', REF], prompt=S +
     "ONE single paper cut-out. The first reference image shows an intact small red and cream 1958 Japanese taxi seen from the front. Draw the VERY SAME taxi again from the front, same colours, same line weight, same plain round badge with a red dot on the nose, same number plate, but it has just been hit by a runaway bicycle, funny slapstick comic damage: the front bumper hangs down at one end, one headlight is cracked, the bonnet has popped open a little, the TAXI lamp on the roof sits crooked. "
     "The steering wheel and the driver's seat are on the LEFT side of the picture. The driver, a man with a peaked cap and a moustache in a dark uniform jacket and red tie (the same man as in the second reference image), leans far out of the side window on the LEFT side of the picture, his head and shoulders outside the car to the left of the windscreen, facing LEFT and toward us, shaking his raised fist and shouting furiously. Nobody on the right side of the car. The car fills most of the picture. ") for i in 'ab']
json.dump(T, open('art/jobs20b.json', 'w'), ensure_ascii=False, indent=1)
