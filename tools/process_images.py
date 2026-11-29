"""Jolie Design catalog image pipeline.

Stage 1 (cutout): fused ISNet+U2Net mask -> hole fill / largest component ->
GrabCut boundary refinement (guarded) -> contour smoothing -> anti-aliased alpha
-> edge colour decontamination. Saves RGBA cutout + a QA record.

Usage: python3 -I pipeline.py cutout <name> [<name>...]
"""
import sys, os, json
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi

IN = os.environ.get('JD_IN', 'input')
MASKS = os.environ.get('JD_MASKS', 'masks')
OUT = os.environ.get('JD_OUT', 'cutouts')
os.makedirs(OUT, exist_ok=True)


def load_mask(model, name, size):
    m = Image.open(f'{MASKS}/{model}/{name}.png').convert('L').resize(size, Image.BILINEAR)
    return np.asarray(m, np.float32) / 255.


def largest(mask):
    lab, n = ndi.label(mask)
    if n == 0:
        return mask
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    big = sizes.max()
    for i, s in enumerate(sizes, 1):
        # keep main blob + any sizeable satellite very close to it (e.g. a pepper beside a tray)
        if s == big:
            keep[i] = True
    main = keep[lab]
    near = ndi.binary_dilation(main, iterations=12)
    for i, s in enumerate(sizes, 1):
        if s != big and s > 0.01 * big and (near & (lab == i)).any():
            keep[i] = True
    return keep[lab]


def disk(r):
    r = max(1, int(round(r)))
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def cutout(name):
    img = Image.open(f'{IN}/{name}.jpg').convert('RGB')
    W, H = img.size
    rgb = np.asarray(img)
    diag = np.hypot(W, H)

    fused = np.maximum(load_mask('isnet-general-use', name, img.size),
                       load_mask('u2net', name, img.size))
    coarse = fused > 0.35
    coarse = cv2.morphologyEx(coarse.astype(np.uint8), cv2.MORPH_CLOSE, disk(diag * 0.006)) > 0
    coarse = ndi.binary_fill_holes(largest(coarse))

    # --- GrabCut refinement with a convex-hull prior (working res ~1100px).
    # Platters are near-convex: anything inside the hull of the model mask is "probably
    # platter" and colour decides; model-confident core is sure-FG; far outside is sure-BG.
    s = 1100 / max(W, H)
    w2, h2 = int(W * s), int(H * s)
    small = cv2.resize(rgb, (w2, h2), interpolation=cv2.INTER_AREA)
    cs = cv2.resize(coarse.astype(np.uint8), (w2, h2), interpolation=cv2.INTER_NEAREST)
    d2 = np.hypot(w2, h2)
    cnts, _ = cv2.findContours(cs, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    hull = np.zeros_like(cs)
    cv2.fillPoly(hull, [cv2.convexHull(np.vstack(cnts))], 1)
    conf = cv2.resize((fused > 0.8).astype(np.uint8), (w2, h2), interpolation=cv2.INTER_NEAREST) & cs
    sure_fg = cv2.erode(conf, disk(d2 * 0.012))
    ring = cv2.dilate(hull, disk(d2 * 0.02))
    gc = np.full((h2, w2), cv2.GC_BGD, np.uint8)
    gc[ring > 0] = cv2.GC_PR_BGD
    gc[hull > 0] = cv2.GC_PR_FGD
    gc[sure_fg > 0] = cv2.GC_FGD
    bgd, fgd = np.zeros((1, 65)), np.zeros((1, 65))
    try:
        cv2.grabCut(cv2.cvtColor(small, cv2.COLOR_RGB2BGR), gc, None, bgd, fgd, 8, cv2.GC_INIT_WITH_MASK)
        g = np.isin(gc, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
    except cv2.error:
        g = cs
    g = cv2.morphologyEx(g, cv2.MORPH_OPEN, disk(d2 * 0.004))
    g = cv2.resize(g, (W, H), interpolation=cv2.INTER_LINEAR) > 0
    hull_full = cv2.resize(ring, (W, H), interpolation=cv2.INTER_NEAREST) > 0
    inner = cv2.erode((coarse & (fused > 0.8)).astype(np.uint8), disk(diag * 0.012)) > 0
    refined = (g | inner) & hull_full
    ratio = refined.sum() / max(coarse.sum(), 1)
    refined = ndi.binary_fill_holes(largest(refined))
    # remove thin spurs / slivers (tray rims, shadows) then smooth contour
    refined = cv2.morphologyEx(refined.astype(np.uint8), cv2.MORPH_OPEN, disk(diag * 0.003)) > 0
    refined = ndi.binary_fill_holes(largest(refined))
    sm = cv2.GaussianBlur(refined.astype(np.float32), (0, 0), diag * 0.0012)
    hard = sm > 0.5
    # anti-aliased alpha: ~1.2px soft edge, eroded half a px to avoid background halo
    alpha = cv2.GaussianBlur(hard.astype(np.float32), (0, 0), 1.0)
    alpha = np.clip((alpha - 0.15) / 0.85, 0, 1)

    # --- edge colour decontamination (pull background tint out of edge pixels)
    from pymatting import estimate_foreground_ml
    fg = estimate_foreground_ml(rgb.astype(np.float64) / 255., alpha.astype(np.float64))
    band = (alpha > 0) & (alpha < 1)
    band = cv2.dilate(band.astype(np.uint8), disk(3)) > 0
    out = rgb.astype(np.float64) / 255.
    out[band] = fg[band]
    rgba = np.dstack([np.clip(out * 255, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])

    # --- frame-cut detection: fraction of each image side covered by the subject
    edge = {'top': hard[0].mean(), 'bottom': hard[-1].mean(),
            'left': hard[:, 0].mean(), 'right': hard[:, -1].mean()}
    # also near-edge (within 0.5%): subject touching the frame
    m = max(2, int(0.005 * min(W, H)))
    near = {'top': hard[:m].any(0).mean(), 'bottom': hard[-m:].any(0).mean(),
            'left': hard[:, :m].any(1).mean(), 'right': hard[:, -m:].any(1).mean()}
    ys, xs = np.where(hard)
    rec = dict(name=name, size=[W, H], area=float(hard.mean()), gc_ratio=float(ratio),
               bbox=[int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
               edge={k: round(float(v), 3) for k, v in edge.items()},
               near={k: round(float(v), 3) for k, v in near.items()},
               frame_cut=bool(max(near.values()) > 0.03))
    Image.fromarray(rgba, 'RGBA').save(f'{OUT}/{name}.png')
    json.dump(rec, open(f'{OUT}/{name}.json', 'w'))
    print(json.dumps(rec), flush=True)


if __name__ == '__main__' and sys.argv[1] == 'cutout':
    for n in sys.argv[2:]:
        cutout(n)


# ---------------------------------------------------------------- Stage 2: composite
CW, CH = 1280, 1600          # 4:5 card
CUT_T = 0.012                # side coverage above this = subject runs off the frame there
BG = {'pink': (251, 227, 236), 'mint': (232, 243, 216), 'cream': (243, 241, 234)}


def tone(rgb, a):
    """Gentle, bounded exposure normalisation on the subject only (no hue shifts)."""
    x = rgb.astype(np.float32) / 255.
    w = a > 0.5
    L = (0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2])
    med = float(np.median(L[w]))
    target = 0.56
    g = np.clip(np.log(target) / np.log(max(med, 1e-3)), 0.8, 1.25)   # gamma
    x = x ** g
    # mild S-curve for snap, identical for every image
    x = np.clip(0.5 + (x - 0.5) * 1.05, 0, 1)
    # mild vibrance: boost low-saturation pixels more than saturated ones
    mx, mn = x.max(-1, keepdims=True), x.min(-1, keepdims=True)
    sat = (mx - mn)
    lum = x.mean(-1, keepdims=True)
    x = np.clip(lum + (x - lum) * (1 + 0.12 * (1 - sat)), 0, 1)
    return (x * 255).astype(np.uint8), med, g


def composite(name, bg='pink', cut_override=None):
    rgba = np.asarray(Image.open(f'{OUT}/{name}.png'))
    rec = json.load(open(f'{OUT}/{name}.json'))
    rgb, a = rgba[..., :3], rgba[..., 3].astype(np.float32) / 255.
    H, W = a.shape
    cut = {k for k, v in rec['near'].items() if v > CUT_T} if cut_override is None else set(cut_override)
    ys, xs = np.where(a > 0.02)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    # a cut side must stay at the true image border
    if 'left' in cut: x0 = 0
    if 'right' in cut: x1 = W
    if 'top' in cut: y0 = 0
    if 'bottom' in cut: y1 = H
    rgb, a = rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]
    bh, bw = a.shape
    rgb, med, g = tone(rgb, a)
    m = int(0.075 * CW)       # clean-side margin
    mb = int(0.095 * CW)      # a bit more at the bottom for the shadow
    availW = CW - (0 if 'left' in cut else m) - (0 if 'right' in cut else m)
    availH = CH - (0 if 'top' in cut else m) - (0 if 'bottom' in cut else mb)
    s = min(availW / bw, availH / bh)
    conflict = []
    if {'left', 'right'} <= cut and bw * s < CW - 1: conflict.append('LR')
    if {'top', 'bottom'} <= cut and bh * s < CH - 1: conflict.append('TB')
    nw, nh = int(round(bw * s)), int(round(bh * s))
    # horizontal placement
    if 'left' in cut: px = 0
    elif 'right' in cut: px = CW - nw
    else: px = m + (availW - nw) // 2
    if 'top' in cut: py = 0
    elif 'bottom' in cut: py = CH - nh
    else: py = m + (availH - nh) // 2
    up = s > 1
    rs = Image.LANCZOS
    sub = Image.fromarray(rgb).resize((nw, nh), rs)
    if up and s > 1.4:
        from PIL import ImageFilter
        sub = sub.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    al = Image.fromarray((a * 255).astype(np.uint8)).resize((nw, nh), rs)
    A = np.zeros((CH, CW), np.float32)
    A[py:py + nh, px:px + nw] = np.asarray(al, np.float32) / 255.
    S = np.zeros((CH, CW, 3), np.float32)
    S[py:py + nh, px:px + nw] = np.asarray(sub, np.float32) / 255.
    canvas = np.ones((CH, CW, 3), np.float32) * (np.array(BG[bg]) / 255.)
    # shadows: wide soft + tight contact, warm dark green-brown
    sc = np.array([40, 52, 38]) / 255.
    def shadow(sigma, dy, op):
        sh = np.roll(A, int(dy), axis=0)
        if dy > 0: sh[:int(dy)] = 0
        sh = cv2.GaussianBlur(sh, (0, 0), sigma) * op
        return sh[..., None]
    for sig, dy, op in ((CW * 0.022, CW * 0.016, 0.30), (CW * 0.005, CW * 0.004, 0.22)):
        sh = shadow(sig, dy, op)
        canvas = canvas * (1 - sh) + sc * sh
    out = canvas * (1 - A[..., None]) + S * A[..., None]
    out = (np.clip(out, 0, 1) * 255).astype(np.uint8)
    os.makedirs('cards', exist_ok=True)
    Image.fromarray(out).save(f'cards/{name}.png')
    info = dict(name=name, cut=sorted(cut), scale=round(s, 2), conflict=conflict,
                median_L=round(med, 3), gamma=round(float(g), 2), upscaled=bool(up))
    print(json.dumps(info), flush=True)
    return info


if __name__ == '__main__' and sys.argv[1] == 'composite':
    for n in sys.argv[2:]:
        composite(n)
