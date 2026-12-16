"""Experiment (not used by the live pipeline): BiRefNet cutout test: soft matte straight from BiRefNet, light cleanup, same rendering as the live pipeline."""
import os, sys, time, numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
MODEL = 'birefnet-general'
import pipeline as P


def cutout_bir(im):
    W, H = im.size
    rgb = np.asarray(im)
    diag = np.hypot(W, H)
    a = P.model_mask(im, MODEL)            # soft 0..1 matte
    global LAST_A
    LAST_A = a
    hard = a > 0.5
    keep = P.largest(hard)                               # drop stray blobs away from the subject
    zone = cv2.dilate(keep.astype(np.uint8), P.disk(diag * 0.01)) > 0
    zone = cv2.GaussianBlur(zone.astype(np.float32), (0, 0), diag * 0.003)
    alpha = np.clip(a * zone, 0, 1).astype(np.float32)
    # fill tiny pinholes inside the subject without touching real gaps between petals
    holes = ndi.binary_fill_holes(alpha > 0.5) & ~(alpha > 0.5)
    lab, n = ndi.label(holes)
    if n:
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        small = np.isin(lab, 1 + np.where(sizes < 0.0004 * W * H)[0])
        alpha[small] = 1.0
    from pymatting import estimate_foreground_ml
    fg = estimate_foreground_ml(rgb.astype(np.float64) / 255., alpha.astype(np.float64))
    band = (alpha > 0.01) & (alpha < 0.99)
    out = rgb.astype(np.float64) / 255.
    out[band] = fg[band]
    # same soft fade at the photo frame as the live pipeline
    hardm = alpha > 0.5
    m = max(2, int(0.005 * min(W, H)))
    near = {'top': hardm[:m].any(0).mean(), 'bottom': hardm[-m:].any(0).mean(),
            'left': hardm[:, :m].any(1).mean(), 'right': hardm[:, -m:].any(1).mean()}
    yy = np.arange(H)[:, None].astype(np.float32); xx = np.arange(W)[None, :].astype(np.float32)
    fade = np.ones((H, W), np.float32)
    def ramp(d, c):
        f = max(12.0, min(W, H) * (0.035 + 0.20 * min(c, 0.5)))
        t = np.clip(d / f, 0, 1)
        return t * t * (3 - 2 * t)
    if near['top'] > 0.004: fade = np.minimum(fade, ramp(yy, near['top']))
    if near['bottom'] > 0.004: fade = np.minimum(fade, ramp(H - 1 - yy, near['bottom']))
    if near['left'] > 0.004: fade = np.minimum(fade, ramp(xx, near['left']))
    if near['right'] > 0.004: fade = np.minimum(fade, ramp(W - 1 - xx, near['right']))
    alpha = alpha * fade
    return np.dstack([np.clip(out * 255, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])


if __name__ == '__main__':
    # usage: bir_test.py <rembg model> <photo id>  ->  images/test/<id>-bir.webp (1200px)
    MODEL, iid = sys.argv[1], sys.argv[2]
    t = time.time()
    im = P.load_photo(f'originals/{iid}.jpg')
    img = P.render_cutout(cutout_bir(im))
    os.makedirs('images/test', exist_ok=True)
    Image.fromarray((LAST_A * 255).astype(np.uint8)).save(f'images/test/{iid}-mask.png')  # raw matte, for tuning the rendering offline
    img.save(f'images/test/{iid}-bir.webp', 'WEBP', quality=86, alpha_quality=90, method=6)
    print(iid, MODEL, round(time.time() - t, 1), 's', flush=True)
