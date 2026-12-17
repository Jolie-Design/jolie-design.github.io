"""French link-preview image (og-fr.jpg): og-5.jpg with its Hebrew lines replaced by French ones."""
import os, urllib.request
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/frankruhllibre/FrankRuhlLibre%5Bwght%5D.ttf'


def ensure(root='.'):
    out, src = os.path.join(root, 'og-fr.jpg'), os.path.join(root, 'og-5.jpg')
    if os.path.exists(out) or not os.path.exists(src):
        return False
    font = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'FrankRuhlLibre.ttf')
    if not os.path.exists(font):
        urllib.request.urlretrieve(FONT_URL, font)
    a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
    y0, y1, x0, x1 = 332, 600, 625, 1199          # the Hebrew text block under the logo
    est = a.copy()
    for y in range(y0, y1):
        L, R = a[y, x0 - 6:x0].mean(0), a[y, x1 - 5:x1 + 1].mean(0)
        t = np.linspace(0, 1, x1 - x0)[:, None]
        est[y, x0:x1] = L * (1 - t) + R * t
    mask = np.zeros(a.shape[:2], np.uint8)
    mask[y0:y1, x0:x1] = (np.abs(a - est).max(-1)[y0:y1, x0:x1] > 10).astype(np.uint8) * 255
    mask = cv2.dilate(mask, np.ones((7, 7), np.uint8))
    res = cv2.inpaint(cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2BGR), mask, 9, cv2.INPAINT_TELEA).astype(np.float32)
    blur = cv2.GaussianBlur(res, (0, 0), 6)
    m = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 4)[..., None]
    im = Image.fromarray(cv2.cvtColor((res * (1 - m) + blur * m).clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2RGB))
    def f(size, weight):
        F = ImageFont.truetype(font, size); F.set_variation_by_axes([weight]); return F
    d, cx = ImageDraw.Draw(im), 880
    def line(y, text, font_, col):
        d.text((cx - d.textlength(text, font=font_) / 2, y), text, font=font_, fill=col)
    line(345, 'Art du fruit et de la fleur', f(44, 500), (29, 86, 58))
    d.line([(cx - 35, 412), (cx + 35, 412)], fill=(205, 120, 150), width=2)
    line(430, 'Plateaux de fruits et légumes sculptés', f(33, 600), (190, 40, 110))
    line(482, 'Créations florales · Ateliers', f(32, 500), (29, 86, 58))
    line(538, 'Dix ans de savoir-faire, faits main et avec amour', f(24, 400), (170, 60, 110))
    im.save(out, quality=88)
    return True


if __name__ == '__main__':
    print('og-fr.jpg', 'created' if ensure() else 'already there')
