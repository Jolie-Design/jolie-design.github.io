"""Jolie Design image pipeline (runs in GitHub Actions for photos uploaded from admin.html).

cutout mode : BiRefNet soft matte (keeps petals, thin stems, glass) -> stray blobs dropped, pinholes
              filled -> edge colour decontamination -> soft fade where the subject touches the
              photo frame -> gentle tone -> centred on a square canvas with a baked soft shadow.
              (cutout_classic = the earlier ISNet + U2Net + GrabCut method, kept for reference.)
photo mode  : no background removal; centre-cropped square photo with rounded corners + shadow
              (fallback for busy backgrounds where a cutout would not look clean).
Outputs images/<id>-600.webp and images/<id>-1200.webp (transparent WebP).
"""
import io
import numpy as np, cv2
from PIL import Image, ImageOps, ImageFilter
from scipy import ndimage as ndi

S = 1200
_SESSIONS = {}


def _session(model):
    if model not in _SESSIONS:
        from rembg import new_session
        _SESSIONS[model] = new_session(model)
    return _SESSIONS[model]


def load_photo(path, max_side=2400):
    im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    im.thumbnail((max_side, max_side), Image.LANCZOS)
    return im


def model_mask(im, model):
    from rembg import remove
    m = remove(im, session=_session(model), only_mask=True)
    return np.asarray(m.convert('L').resize(im.size, Image.BILINEAR), np.float32) / 255.


def disk(r):
    r = max(1, int(round(r)))
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def largest(mask):
    lab, n = ndi.label(mask)
    if n == 0:
        return mask
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    big = sizes.max()
    keep = np.zeros(n + 1, bool)
    for i, s in enumerate(sizes, 1):
        if s == big:
            keep[i] = True
    main = keep[lab]
    near = ndi.binary_dilation(main, iterations=12)
    for i, s in enumerate(sizes, 1):
        if s != big and s > 0.01 * big and (near & (lab == i)).any():
            keep[i] = True
    return keep[lab]


MODEL = 'birefnet-general'


def cutout(im):
    """Return (rgba uint8 array, qa dict). BiRefNet's soft matte used almost as is."""
    W, H = im.size
    rgb = np.asarray(im)
    diag = np.hypot(W, H)
    a = model_mask(im, MODEL)
    hard = a > 0.5
    if hard.sum() < 0.01 * W * H:
        raise ValueError('subject not found')
    keep = largest(hard)                      # drop stray blobs away from the subject
    zone = cv2.dilate(keep.astype(np.uint8), disk(diag * 0.01)) > 0
    zone = cv2.GaussianBlur(zone.astype(np.float32), (0, 0), diag * 0.003)
    alpha = np.clip(a * zone, 0, 1).astype(np.float32)
    # fill tiny pinholes inside the subject, keep real gaps between petals and leaves
    holes = ndi.binary_fill_holes(alpha > 0.5) & ~(alpha > 0.5)
    lab, n = ndi.label(holes)
    if n:
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        alpha[np.isin(lab, 1 + np.where(sizes < 0.0004 * W * H)[0])] = 1.0

    from pymatting import estimate_foreground_ml
    fg = estimate_foreground_ml(rgb.astype(np.float64) / 255., alpha.astype(np.float64))
    band = (alpha > 0.01) & (alpha < 0.99)
    out = rgb.astype(np.float64) / 255.
    out[band] = fg[band]

    # soft fade where the subject runs off the photo frame (no hard straight cuts)
    hard = alpha > 0.5
    m = max(2, int(0.005 * min(W, H)))
    near = {'top': hard[:m].any(0).mean(), 'bottom': hard[-m:].any(0).mean(),
            'left': hard[:, :m].any(1).mean(), 'right': hard[:, -m:].any(1).mean()}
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

    rgba = np.dstack([np.clip(out * 255, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])
    qa = dict(area=round(float(hard.mean()), 3), model=MODEL,
              frame_contact={k: round(float(v), 3) for k, v in near.items() if v > 0.004})
    qa['cut_off'] = bool(sum(near.values()) > 0.35 or max(near.values()) > 0.25)
    return rgba, qa


def cutout_classic(im):
    """Return (rgba uint8 array, qa dict)."""
    W, H = im.size
    rgb = np.asarray(im)
    diag = np.hypot(W, H)
    fused = np.maximum(model_mask(im, 'isnet-general-use'), model_mask(im, 'u2net'))
    coarse = fused > 0.35
    coarse = cv2.morphologyEx(coarse.astype(np.uint8), cv2.MORPH_CLOSE, disk(diag * 0.006)) > 0
    coarse = ndi.binary_fill_holes(largest(coarse))
    if coarse.sum() < 0.01 * W * H:
        raise ValueError('subject not found')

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
    try:
        cv2.grabCut(cv2.cvtColor(small, cv2.COLOR_RGB2BGR), gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 8,
                    cv2.GC_INIT_WITH_MASK)
        g = np.isin(gc, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
    except cv2.error:
        g = cs
    g = cv2.morphologyEx(g, cv2.MORPH_OPEN, disk(d2 * 0.004))
    g = cv2.resize(g, (W, H), interpolation=cv2.INTER_LINEAR) > 0
    hull_full = cv2.resize(ring, (W, H), interpolation=cv2.INTER_NEAREST) > 0
    inner = cv2.erode((coarse & (fused > 0.8)).astype(np.uint8), disk(diag * 0.012)) > 0
    refined = (g | inner) & hull_full
    ratio = refined.sum() / max(coarse.sum(), 1)
    # guard: if GrabCut wandered far from the models, trust the models
    if ratio < 0.8 or ratio > 1.25:
        refined = coarse
    refined = ndi.binary_fill_holes(largest(refined))
    refined = cv2.morphologyEx(refined.astype(np.uint8), cv2.MORPH_OPEN, disk(diag * 0.0025)) > 0
    refined = ndi.binary_fill_holes(largest(refined))
    # smooth out bites GrabCut takes where subject and background have similar colours
    # (e.g. a dark-green watermelon against a dark wall): close the outline, but only
    # take back pixels the models also think belong to the subject
    closed = cv2.morphologyEx(refined.astype(np.uint8), cv2.MORPH_CLOSE, disk(diag * 0.02)) > 0
    refined = refined | (closed & (fused > 0.5))
    sm = cv2.GaussianBlur(refined.astype(np.float32), (0, 0), diag * 0.0012)
    hard = sm > 0.5
    alpha = cv2.GaussianBlur(hard.astype(np.float32), (0, 0), 1.0)
    alpha = np.clip((alpha - 0.15) / 0.85, 0, 1)

    from pymatting import estimate_foreground_ml
    fg = estimate_foreground_ml(rgb.astype(np.float64) / 255., alpha.astype(np.float64))
    band = cv2.dilate(((alpha > 0) & (alpha < 1)).astype(np.uint8), disk(3)) > 0
    out = rgb.astype(np.float64) / 255.
    out[band] = fg[band]

    # soft fade where the subject runs off the photo frame (no hard straight cuts).
    # The longer the contact, the longer and gentler the fade, so a cut-off edge melts away.
    m = max(2, int(0.005 * min(W, H)))
    near = {'top': hard[:m].any(0).mean(), 'bottom': hard[-m:].any(0).mean(),
            'left': hard[:, :m].any(1).mean(), 'right': hard[:, -m:].any(1).mean()}
    yy = np.arange(H)[:, None].astype(np.float32); xx = np.arange(W)[None, :].astype(np.float32)
    fade = np.ones((H, W), np.float32)
    def ramp(d, c):
        f = max(12.0, min(W, H) * (0.035 + 0.20 * min(c, 0.5)))   # 3.5% .. 13.5% of the short side
        t = np.clip(d / f, 0, 1)
        return t * t * (3 - 2 * t)                                  # smoothstep
    if near['top'] > 0.004: fade = np.minimum(fade, ramp(yy, near['top']))
    if near['bottom'] > 0.004: fade = np.minimum(fade, ramp(H - 1 - yy, near['bottom']))
    if near['left'] > 0.004: fade = np.minimum(fade, ramp(xx, near['left']))
    if near['right'] > 0.004: fade = np.minimum(fade, ramp(W - 1 - xx, near['right']))
    alpha = alpha * fade

    rgba = np.dstack([np.clip(out * 255, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])
    qa = dict(area=round(float(hard.mean()), 3), gc_ratio=round(float(ratio), 3),
              frame_contact={k: round(float(v), 3) for k, v in near.items() if v > 0.004})
    # the photo itself cuts the subject off: the cutout will show a faded edge, so suggest the photo version
    qa['cut_off'] = bool(sum(near.values()) > 0.35 or max(near.values()) > 0.25)
    return rgba, qa


def tone(x, a):
    """Gentle, bounded exposure normalisation on the subject only (no hue shifts)."""
    w = a > 0.5
    L = 0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2]
    med = float(np.median(L[w])) if w.any() else 0.55
    g = np.clip(np.log(0.55) / np.log(max(med, 1e-3)), 0.82, 1.2)
    x = x ** g
    x = np.clip(0.5 + (x - 0.5) * 1.06, 0, 1)
    lum = x.mean(-1, keepdims=True); sat = x.max(-1, keepdims=True) - x.min(-1, keepdims=True)
    return np.clip(lum + (x - lum) * (1 + 0.10 * (1 - sat)), 0, 1)


def _shadow_compose(Sub, A):
    sh_total = np.zeros_like(A)
    for sig, dy, op in ((S * 0.030, S * 0.026, 0.30), (S * 0.010, S * 0.009, 0.22), (S * 0.0035, S * 0.003, 0.16)):
        sh = np.zeros_like(A); d = int(dy); sh[d:] = A[:-d]
        sh = cv2.GaussianBlur(sh, (0, 0), sig) * op
        sh_total = 1 - (1 - sh_total) * (1 - sh)
    shc = np.array([70, 40, 45]) / 255.
    out_a = A + sh_total * (1 - A)
    out_rgb = (Sub * A[..., None] + shc * (sh_total * (1 - A))[..., None]) / np.maximum(out_a, 1e-6)[..., None]
    return Image.fromarray(np.dstack([(np.clip(out_rgb, 0, 1) * 255).astype(np.uint8),
                                      (np.clip(out_a, 0, 1) * 255).astype(np.uint8)]), 'RGBA')


def render_cutout(rgba):
    rgb = rgba[..., :3].astype(np.float32); a = rgba[..., 3].astype(np.float32) / 255.
    ys, xs = np.where(a > 0.02)
    rgb, a = rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1] / 255., a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    rgb = tone(rgb, a)
    bh, bw = a.shape
    area = float((a > 0.5).sum())
    m = 0.05 * S
    s = min((0.84 * S) / np.sqrt(area), (S - 2 * m) / bw, (S - 2 * m - 0.03 * S) / bh)
    nw, nh = int(round(bw * s)), int(round(bh * s))
    px, py = (S - nw) // 2, int(round(S * 0.48 - nh / 2))
    sub = Image.fromarray((rgb * 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS)
    if s > 1.4:
        sub = sub.filter(ImageFilter.UnsharpMask(2, 60, 2))
    sub = np.asarray(sub, np.float32) / 255.
    al = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS), np.float32) / 255.
    A = np.zeros((S, S), np.float32); A[py:py + nh, px:px + nw] = al
    Sub = np.zeros((S, S, 3), np.float32); Sub[py:py + nh, px:px + nw] = sub
    return _shadow_compose(Sub, A)


def render_photo(im):
    """Square, centre-cropped photo with rounded corners and the same soft shadow."""
    side = int(S * 0.86)
    ph = ImageOps.fit(im, (side, side), Image.LANCZOS, centering=(0.5, 0.45))
    x = tone(np.asarray(ph, np.float32) / 255., np.ones((side, side), np.float32))
    mask = Image.new('L', (side * 4, side * 4), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, side * 4 - 1, side * 4 - 1], radius=int(side * 4 * 0.06), fill=255)
    mask = np.asarray(mask.resize((side, side), Image.LANCZOS), np.float32) / 255.
    off = (S - side) // 2
    A = np.zeros((S, S), np.float32); A[off - 12:off - 12 + side, off:off + side] = mask
    Sub = np.zeros((S, S, 3), np.float32); Sub[off - 12:off - 12 + side, off:off + side] = x
    return _shadow_compose(Sub, A)


def export(img, dest_prefix):
    for w, cap in ((1200, 170), (600, 70)):
        t = img.resize((w, w), Image.LANCZOS); q = 82
        while True:
            b = io.BytesIO(); t.save(b, 'WEBP', quality=q, alpha_quality=90, method=6)
            if b.tell() < cap * 1024 or q <= 62:
                break
            q -= 4
        with open(f'{dest_prefix}-{w}.webp', 'wb') as fh:
            fh.write(b.getvalue())


def process(src, dest_prefix, mode='cutout', alt_prefix=None):
    """Render the photo in `mode` to dest_prefix. With alt_prefix, also render the other mode there
    (background removed <-> with the original background) so the admin page can compare both and
    switch instantly, without processing again."""
    im = load_photo(src)
    if mode == 'photo' and not alt_prefix:
        export(render_photo(im), dest_prefix)
        return {'mode': 'photo'}
    try:
        rgba, qa = cutout(im)
    except Exception:
        if mode != 'photo':
            raise
        if dest_prefix:  # no subject found: the photo version still works, just no cutout to compare
            export(render_photo(im), dest_prefix)
        return {'mode': 'photo'}
    cut_img, photo_img = render_cutout(rgba), render_photo(im)
    if dest_prefix:
        export(photo_img if mode == 'photo' else cut_img, dest_prefix)
    if alt_prefix:
        export(cut_img if mode == 'photo' else photo_img, alt_prefix)
    qa['mode'] = mode
    return qa
