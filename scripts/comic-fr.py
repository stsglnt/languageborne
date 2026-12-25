"""Letters the comic pages in French (public/comic/fr/): the drawings are the Polish ones, with a caption box over the old lettering.
The words are those of content/locales/fr/*/dialogues.yaml (prologue-1…4, flash-cows, flash-seat). Needs Pillow and a Mac's Comic Sans.
  python scripts/comic-fr.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent / 'public' / 'comic'
FONT = '/System/Library/Fonts/Supplemental/Comic Sans MS Bold.ttf'
CREAM, INK = (250, 239, 214), (18, 16, 14)

# file: (scale, box x0 y0 x1 y1 in the original's pixels, letter size, lines)
PAGES = {
    '1.jpg': (2, (0, 0, 460, 92), 17.5, ['La lettre est arrivée sans timbre et sans adresse.', "Comme si quelqu'un savait que j'allais la lire", 'quand même. « Venez. La ville oublie les mots. »', "Signé d'une seule lettre. L."]),
    '2.jpg': (2, (0, 409, 462, 460), 17, ["Je ne me souviens pas d'être monté dans le train.", 'Seulement du bruit des roues. Régulier. Comme un cœur.']),
    '3.jpg': (2, (0, 0, 303, 162), 14.6, ['Varsovie. Ici, il pleut toujours.', 'Une pluie qui ne lave rien.', 'Toutes les horloges de cette ville', 'montrent la même heure. 14 h 37.', 'Les gens en parlent tout bas.', "« Après ce qui s'est passé. »", "Personne ne dit ce qui s'est passé."]),
    '4.jpg': (2, (0, 0, 462, 76), 16.4, ['Je suis détective. Je cherche les mots que les gens', "perdent. Cette fois, c'est toute une ville qui les a perdus.", "Quelqu'un m'a appelé. Je devais savoir qui. Et pourquoi moi."]),
    'cows.jpg': (1, (0, 852, 944, 944), 34, ['– Papa, sept vaches !', '– Huit. Il y en a une qui dort.']),
    'seat.jpg': (1, (0, 835, 944, 944), 36, ['Un tunnel. Une lumière.', 'La place à côté de moi est vide.']),
}

for name, (k, (x0, y0, x1, y1), size, lines) in PAGES.items():
    im = Image.open(ROOT / name).convert('RGB')
    im = im.resize((im.width * k, im.height * k), Image.LANCZOS)
    x0, y0, x1, y1 = (v * k for v in (x0, y0, min(x1, im.width // k), min(y1, im.height // k)))
    d = ImageDraw.Draw(im)
    d.rectangle((x0, y0, x1, y1), fill=CREAM)
    # the box's own edge towards the drawing
    if y0 > 0: d.line((0, y0, im.width, y0), fill=INK, width=2 * k)
    else: d.line((0, y1, x1, y1), fill=INK, width=2 * k)
    if x1 < im.width - 4: d.line((x1, 0, x1, y1), fill=INK, width=2 * k)
    room = (x1 - x0) - 22 * k
    px = size * k
    while max(ImageFont.truetype(FONT, px).getlength(l) for l in lines) * 1.03 > room: px -= 0.5
    font = ImageFont.truetype(FONT, px)
    step = min((y1 - y0) / (len(lines) + 0.35), px * 1.32)
    top = y0 + ((y1 - y0) - step * len(lines)) / 2
    for i, l in enumerate(lines): d.text((x0 + 11 * k, top + step * (i + 0.5)), l, font=font, fill=INK, anchor='lm')
    (ROOT / 'fr').mkdir(exist_ok=True)
    im.save(ROOT / 'fr' / name, quality=86, optimize=True, progressive=True)
    print(name, im.size, round(px / k, 1))
