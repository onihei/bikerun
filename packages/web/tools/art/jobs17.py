"""ぶつかられて驚く、酔っぱらい・犬・子ども。紙が裏返ったときに見せる"""
import json
REF = 'art/raw/_style_a.png'
S = ("Drawing style: a printed page of a 1958 Japanese boys' magazine cut-out paper-model supplement, exactly the drawing style of the reference images (use the style sheet for style only, not for content): flat printed illustration, bold dark-navy ink outlines, limited spot inks (vermilion red, mustard yellow, teal green, deep navy) on cream paper, coarse halftone dots for shading, slight colour misregistration, and a thin even cream paper border around the silhouette as if cut out with scissors. No drop shadow, no ground, no floor, nothing behind the subject: fully transparent background. No sunburst or rising-sun rays, no real brand logos. ")
J = [
    dict(out='art/raw/movers_up.png', size='1536x1024', quality='high', background='transparent',
         refs=['art/raw/drunk.png', 'art/raw/movers_kid.png', 'art/raw/movers_dog.png', REF], prompt=S +
         "A sheet of 3 separate characters in one row with wide empty gaps between them so that nothing touches, each a separate paper cut-out with its own cream border, all three standing on the same line. They are the very same characters as in the first three reference images, same clothes and same faces, but now each one is astonished and jumping out of the way: "
         "1) the tipsy office worker with the necktie tied round his head, both arms thrown straight up, one leg lifted, eyes wide, mouth a big O, his small wrapped sushi box flying above his hand; "
         "2) the running boy, leaping sideways with both arms up and knees bent, cap flying off his head, eyes wide, mouth open; "
         "3) the dog, jumping up on its hind legs in surprise, ears back, eyes wide, fur on end, tail puffed. "
         "The man is the tallest, the boy about three quarters of his height, the dog about half of his height."),
]
json.dump(J, open('art/jobs17.json', 'w'), ensure_ascii=False, indent=1)
