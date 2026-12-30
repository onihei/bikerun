"""歩く人 (うしろ姿・前) と、坂を転がる樽。 → art/jobs19.json"""
import json

CUT = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images (use the style sheet for style only, not for content): flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, no floor, nothing behind the subject: fully transparent background. No sunburst or rising-sun rays, no real brand logos. ")
BACK = 'art/raw/_style_a.png'
STEP = (' TWO ROWS. The top row and the bottom row show the very same {n} people in the same order, same clothes, same size, each directly below itself. '
        'The bottom row is the NEXT frame of the walking animation: only the legs, the feet and the swinging arm change. In the TOP row the LEFT foot is lifted and swings, '
        'in the BOTTOM row the RIGHT foot is lifted and swings. Clearly walking, never standing with both feet together. Every person is a separate paper cut-out with its own cream border, '
        'with a wide empty gap to all others, nothing touches, all heads at the same height within a row, whole body visible from hat to shoes. ')
SHRINE = ('1) a young woman in a red kimono with pine and crane pattern and a white fur stole, black hair in a bun with flower hairpins, small bag; '
          '2) a student in a black school uniform with cap and long mustard-yellow scarf; '
          '3) a stout man in a black haori coat and striped grey-yellow hakama, holding a white lucky arrow with a small bell; '
          '4) a girl in a green duffle coat, red knitted hat with pompon, yellow checked skirt; '
          '5) a man in a brown overcoat and brown hat. ')
RAIN = ('1) an office man in a beige trench coat with a black umbrella and a brown briefcase; '
        '2) a lady in a red coat with a mustard-yellow umbrella and a white handbag; '
        '3) a schoolboy in a yellow raincoat with a black umbrella, black school backpack and black rubber boots; '
        '4) a geisha in a dark green flowered kimono with a purple oiled-paper umbrella and wooden clogs. ')

JOBS = [
    dict(out='art/raw/pil_back.png', refs=['art/raw/pil1.png', 'art/raw/pil3.png', BACK],
         prompt=CUT + 'A sheet of 5 people who walk AWAY from us along a snowy shrine road at New Year midnight, seen exactly from directly BEHIND (we see their backs and the backs of their heads, no faces at all). '
         'They are the people of the first two reference images, same clothes and colours, now seen from behind: ' + SHRINE + STEP.format(n=5) + 'No text.'),
    dict(out='art/raw/pil_front.png', refs=['art/raw/pil1.png', 'art/raw/pil3.png', BACK],
         prompt=CUT + 'A sheet of 5 people who walk TOWARD us along a snowy shrine road at New Year midnight, seen exactly from the FRONT, cheerful, white breath in the cold air. '
         'They are the people of the first two reference images, same faces, same clothes and colours: ' + SHRINE + STEP.format(n=5) + 'No text.'),
    dict(out='art/raw/umb_back.png', refs=['art/raw/umb_people1.png', BACK],
         prompt=CUT + 'A sheet of 4 people who walk AWAY from us in the rain at night, seen exactly from directly BEHIND (backs only, no faces), each holding an open umbrella upright over the head, the umbrella hides the upper half of the head. '
         'They are people of the first reference image, same clothes and colours, now seen from behind: ' + RAIN + STEP.format(n=4) + 'No text.'),
    dict(out='art/raw/umb_front.png', refs=['art/raw/umb_people1.png', BACK],
         prompt=CUT + 'A sheet of 4 people who walk TOWARD us in the rain at night, seen exactly from the FRONT, each holding an open umbrella upright over the head. '
         'They are people of the first reference image, same faces, same clothes and colours: ' + RAIN + STEP.format(n=4) + 'No text.'),
    dict(out='art/raw/barrel_roll.png', refs=['art/raw/movers_barrel.png', BACK],
         prompt=CUT + 'A sheet of 3 drawings of the SAME straw-wrapped sake barrel as in the first reference image, side by side with wide empty gaps, each a separate paper cut-out with its own cream border. '
         'The barrel lies on its side with its long axis exactly horizontal, left to right, and rolls straight away from us, so we look exactly at its curved straw side: a wide rounded rectangle, wider than tall, '
         'slightly bulging in the middle, two thick twisted ropes running around it as vertical bands near the left and right end, the flat round ends are not visible. '
         'The 3 drawings are 3 frames of the rolling: 1) the red crescent and the large black brush character 酒 are in the centre of the side; 2) the same picture has rolled upward, so only the lower half of the character 酒 is visible at the top edge and a green pine pattern band appears at the bottom; '
         '3) the back of the barrel: plain straw matting with the knots of the ropes and a green pine pattern band across the centre, no character. All 3 have exactly the same outline and the same size.'),
]
for j in JOBS: j.update(size='1536x1024', quality='high', background='transparent')
json.dump(JOBS, open('art/jobs19.json', 'w'), ensure_ascii=False, indent=1)
