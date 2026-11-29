# Jolie Design · ג׳ולי עיצובים — catalog

Live: https://jolie-design.github.io/

A static one-page catalog (Hebrew / French). No build step: edit and push.

## Edit texts or order
Everything is in `catalog.json`:
- `ui` — interface texts per language.
- `sections[].items[]` — one entry per platter: `img` (file name stem in `images/`) plus `he` / `fr` = [title, one-line description].
Reorder entries to reorder the page. Remove a section's items to hide it.

## Add a new photo
Each photo needs three files in `images/`: `<name>-1280.webp`, `<name>-640.webp`, `<name>-640.jpg` (4:5 cards).
They are produced by the scripts in `tools/` so every image has the same look:

```
pip install "rembg[cpu]" pymatting opencv-python-headless scipy pillow
python tools/make_masks.py isnet-general-use
python tools/make_masks.py u2net
python tools/process_images.py cutout <name>      # writes cutouts/<name>.png + QA json
python tools/process_images.py composite <name>   # writes cards/<name>.png (pink 4:5 card)
```
Pipeline: two segmentation models fused → hole fill / largest blob → GrabCut with a convex-hull prior →
contour smoothing → 1px anti-aliased edge → edge colour decontamination. Subjects that run off the photo
frame are placed flush against the card edge so no cut edge ever shows. Then gentle exposure
normalisation and a soft shadow. Always check the result zoomed in before publishing.

## WhatsApp preview
`og.jpg` (1200×630). WhatsApp caches previews: after changing it, bump `?v=` in the `og:image` tag.
