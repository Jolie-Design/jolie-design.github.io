"""Build the search-engine / link-preview pages of the site from index.html + catalog.json.

  /            Hebrew home          /fr/            French home
  /<section>/  Hebrew category      /fr/<section>/  French category

Each page is index.html with its own <html lang>, title, description, canonical + hreflang,
social preview (French preview image for French pages), JSON-LD, and the page content already
in the HTML (for crawlers and link previews that do not run JavaScript; the app replaces it).
Also writes sitemap.xml (with every photo). Run from the repository root; safe to run again.
"""
import html, json, os, re, datetime

SITE = 'https://joliedesign.co.il'
OG = {'he': ('og-5.jpg', 'Jolie Design · ג׳ולי עיצובים – מגש פירות מעוצב וזר פרחים'),
      'fr': ('og-fr.jpg', 'Jolie Design – plateau de fruits sculpté et bouquet de fleurs')}
LOCALE = {'he': 'he_IL', 'fr': 'fr_FR'}
HOME = {
    'he': {'title': 'ג׳ולי עיצובים · Jolie Design – מגשי פירות מעוצבים, גילוף בפירות, זרי כלה וסדנאות',
           'og': 'ג׳ולי עיצובים · Jolie Design',
           'ogdesc': 'מגשי פירות וירקות מעוצבים · גילוף אומנותי · זרי כלה ועיצוב בפרחים · סדנאות – עשר שנים של אומנות בעבודת יד'},
    'fr': {'title': 'Jolie Design – Plateaux de fruits sculptés, sculpture sur fruits, bouquets de mariée et ateliers',
           'og': 'Jolie Design · Art du fruit et de la fleur',
           'ogdesc': 'Plateaux de fruits et légumes sculptés · sculpture artistique · bouquets de mariée et créations florales · ateliers – dix ans de savoir-faire'},
}
SEC = {  # title + description of each category page
    'fruit': {
        'he': ('מגשי פירות וירקות מעוצבים בהזמנה אישית | ג׳ולי עיצובים',
               'מגשי פירות ומגשי ירקות מפוסלים בעבודת יד לכל אירוע – בר מצווה, חתונה, יום הולדת ואירוח. בכל גודל, בהזמנה אישית. ג׳ולי עיצובים · 054-807-1343'),
        'fr': ('Plateaux de fruits et légumes sculptés sur commande | Jolie Design',
               'Plateaux de fruits et de légumes sculptés à la main pour toutes vos fêtes : bar-mitsva, mariage, anniversaire, réception. Toutes les tailles, sur commande. 054-807-1343')},
    'carving': {
        'he': ('גילוף אומנותי באבטיח ובפירות – דיוקנאות, שמות ולוגו | ג׳ולי עיצובים',
               'גילוף אומנותי בעבודת יד: דיוקן, שם, לוגו או ציור מגולפים באבטיח ובפירות – יצירה אחת ויחידה לאירוע שלכם. ג׳ולי עיצובים · 054-807-1343'),
        'fr': ('Sculpture artistique sur pastèque et fruits – portraits, prénoms, logos | Jolie Design',
               'Portrait, prénom, logo ou dessin sculpté à la main dans une pastèque ou d\u2019autres fruits : une pièce unique pour votre événement. 054-807-1343')},
    'flowers': {
        'he': ('זרי כלה, זרים מעוצבים ועיצוב בפרחים | ג׳ולי עיצובים',
               'זרי כלה, זרים מעוצבים וקומפוזיציות פרחים בעיצוב אישי שלא תמצאו בחנויות הפרחים. ג׳ולי עיצובים · 054-807-1343'),
        'fr': ('Bouquets de mariée et créations florales sur mesure | Jolie Design',
               'Bouquets de mariée, bouquets de créateur et compositions florales sur mesure, que l\u2019on ne trouve pas chez les fleuristes. 054-807-1343')},
    'workshops': {
        'he': ('סדנאות פיסול בפירות ושזירת פרחים | ג׳ולי עיצובים',
               'סדנאות פיסול בפירות ובירקות וסדנאות שזירת פרחים לקבוצות ולאירועים – חוויה יצירתית ומשמחת. ג׳ולי עיצובים · 054-807-1343'),
        'fr': ('Ateliers de sculpture de fruits et d\u2019art floral | Jolie Design',
               'Ateliers de sculpture de fruits et légumes et d\u2019art floral, pour groupes et événements : une expérience créative et joyeuse. 054-807-1343')},
}
STATIC = {  # texts in index.html that are not in the catalog's ui strings
    'he': {'logoAlt': 'Jolie Design · ג׳ולי עיצובים – מגשי פירות מפוסלים, זרי כלה וסדנאות', 'switch': ('Français', 'fr'),
           'float': 'לפרטים והזמנות', 'ask': 'לשאול על העיצוב הזה', 'more': 'לפרטים'},
    'fr': {'logoAlt': 'Jolie Design – plateaux de fruits sculptés, bouquets de mariée et ateliers', 'switch': ('עברית', 'he'),
           'float': 'Infos et commandes', 'ask': 'Demander ce modèle', 'more': 'En savoir plus'},
}

E = lambda s: html.escape(str(s), quote=True)


def url(lang, sec=''):
    return SITE + ('/fr/' if lang == 'fr' else '/') + (sec + '/' if sec else '')


def local(lang, sec=''):
    return ('/fr/' if lang == 'fr' else '/') + (sec + '/' if sec else '')


def items(sec):  # one entry per published design, with the ids of all its photos
    by = {it['img']: it for it in sec['items']}
    def main_of(it):
        m = by.get(it.get('of'))
        return m if (m and m is not it and not m.get('of')) else None
    out = []
    for it in sec['items']:
        if main_of(it) or it.get('status'):
            continue
        out.append((it, [it['img']]))
    idx = {it['img']: v for it, v in out}
    for it in sec['items']:
        m = main_of(it)
        if m and m['img'] in idx and not it.get('status'):
            idx[m['img']].append(it['img'])
    return out


def name(it, lang):
    v = it.get(lang)
    return (v[0] if v and v[0] else (it.get('he') or [''])[0]) or ''


def visible(cat, lang):
    return [s for s in cat['sections'] if not s.get('draft') and (items(s) or (s.get('intro') or {}).get(lang))]


def img(src_id, alt, sizes, eager=False):
    s = '/images/' + src_id
    return (f'<img src="{s}-600.webp" srcset="{s}-600.webp 600w, {s}-1200.webp 1200w" sizes="{sizes}" width="600" height="600" '
            f'{"" if eager else "loading=\"lazy\" "}decoding="async" alt="{E(alt)}">')


def head_block(lang, sec, cat):
    other = 'fr' if lang == 'he' else 'he'
    if sec:
        title, desc = SEC.get(sec['id'], {}).get(lang) or (sec['title'][lang] + ' · Jolie Design', (sec.get('intro') or {}).get(lang, ''))
        ogt, ogd = sec['title'][lang] + (' · ג׳ולי עיצובים' if lang == 'he' else ' · Jolie Design'), desc
    else:
        title, desc = HOME[lang]['title'], cat['ui'][lang].get('metaDesc', '')
        ogt, ogd = HOME[lang]['og'], HOME[lang]['ogdesc']
    sid = sec['id'] if sec else ''
    ogimg, ogalt = OG[lang]
    titles = {l: dict([('', HOME[l]['title'])] + [(s['id'], (SEC.get(s['id'], {}).get(l) or (s['title'][l] + ' · Jolie Design',))[0])
                                                  for s in visible(cat, l)]) for l in ('he', 'fr')}
    return '\n'.join([
        f'<title>{E(title)}</title>',
        f'<meta name="description" content="{E(desc)}">',
        '<meta name="theme-color" content="#F2DFE3">',
        f'<link rel="canonical" href="{url(lang, sid)}">',
        f'<link rel="alternate" hreflang="he" href="{url("he", sid)}">',
        f'<link rel="alternate" hreflang="fr" href="{url("fr", sid)}">',
        f'<link rel="alternate" hreflang="x-default" href="{url("he", sid)}">',
        '<meta name="robots" content="index,follow,max-image-preview:large">',
        '<!-- WhatsApp / social preview -->',
        '<meta property="og:type" content="website">',
        f'<meta property="og:site_name" content="{"ג׳ולי עיצובים · Jolie Design" if lang == "he" else "Jolie Design"}">',
        f'<meta property="og:title" content="{E(ogt)}">',
        f'<meta property="og:description" content="{E(ogd)}">',
        f'<meta property="og:url" content="{url(lang, sid)}">',
        f'<meta property="og:image" content="{SITE}/{ogimg}">',
        f'<meta property="og:image:secure_url" content="{SITE}/{ogimg}">',
        '<meta property="og:image:type" content="image/jpeg">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{E(ogalt)}">',
        f'<meta property="og:locale" content="{LOCALE[lang]}">',
        f'<meta property="og:locale:alternate" content="{LOCALE[other]}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{E(ogt)}">',
        f'<meta name="twitter:description" content="{E(ogd)}">',
        f'<meta name="twitter:image" content="{SITE}/{ogimg}">',
        '<script type="application/json" id="jd-seo">' + json.dumps(titles, ensure_ascii=False).replace('</', '<\\/') + '</script>',
    ]) + '\n'


def ld_block(lang, sec, cat, base_ld):
    biz = dict(base_ld)
    biz['url'] = url(lang)
    if lang == 'fr':
        biz['name'] = 'Jolie Design'
        biz['description'] = cat['ui']['fr'].get('metaDesc', biz.get('description', ''))
    graph = [biz, {'@type': 'WebSite', '@id': SITE + '/#website', 'url': SITE + '/', 'name': 'Jolie Design · ג׳ולי עיצובים',
                   'inLanguage': ['he', 'fr'], 'publisher': {'@id': biz.get('@id')}}]
    if sec:
        title, desc = SEC.get(sec['id'], {}).get(lang) or (sec['title'][lang], '')
        graph.append({'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Jolie Design' if lang == 'fr' else 'ג׳ולי עיצובים', 'item': url(lang)},
            {'@type': 'ListItem', 'position': 2, 'name': sec['title'][lang], 'item': url(lang, sec['id'])}]})
        page = {'@type': 'CollectionPage', 'name': sec['title'][lang], 'headline': title, 'description': desc,
                'url': url(lang, sec['id']), 'inLanguage': lang, 'isPartOf': {'@id': SITE + '/#website'}, 'about': {'@id': biz.get('@id')}}
        imgs = [{'@type': 'ImageObject', 'contentUrl': f'{SITE}/images/{it["img"]}-1200.webp', 'name': name(it, lang) or sec['title'][lang]}
                for it, _ in items(sec)[:40]]
        if imgs:
            page['image'] = imgs
        graph.append(page)
    data = {'@context': 'https://schema.org', '@graph': graph}
    for g in graph:
        g.pop('@context', None)
    return '<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace('</', '<\\/') + '</script>'


def nav_links(lang, cat, tabs):
    out = []
    for s in visible(cat, lang):
        t = (s.get('navTitle') or s['title']) if tabs else s['title']
        out.append(f'<a href="{local(lang, s["id"])}" data-nav="1" data-sec="{s["id"]}">{E(t[lang])}</a>')
    if tabs and cat.get('about') and not cat['about'].get('draft') and cat['about'].get(lang):
        ui = cat['ui'][lang]
        out.append(f'<a href="{local(lang)}#about" data-nav="1" data-sec="about">{E(ui.get("aboutTab") or cat["about"][lang]["title"])}</a>')
    return ''.join(out)


def home_cards(lang, cat):
    ui, out = cat['ui'][lang], []
    for i, s in enumerate(visible(cat, lang)):
        its = items(s)
        cover = None
        if its:
            cover = its[0][0]
            for it, _ in its:
                if it['img'] == s.get('cover'):
                    cover = it
        href, n = local(lang, s['id']), len(its)
        body = ''
        if s.get('subs'):
            body += f'<span class="subl">{E(" · ".join(x.get(lang) or x["he"] for x in s["subs"]))}</span>'
        body += f'<h2>{E(s["title"][lang])}</h2>'
        if n:
            body += f'<span class="n">{E(ui["count"].replace("{n}", str(n)))}</span>'
        if (s.get('teaser') or {}).get(lang):
            body += f'<p class="teaser">{E(s["teaser"][lang])}</p>'
        card = f'<article class="cat {s["id"]}{" has-cover" if cover else ""}" id="c-{s["id"]}">'
        if cover:
            card += (f'<a class="cover" href="{href}" data-nav="1" aria-label="{E(s["title"][lang])}"><span class="ph">'
                     + img(cover['img'], name(cover, lang), '(min-width:760px) 380px, 88vw', eager=(i == 0)) + '</span></a>')
        card += f'<a class="cat-body" href="{href}" data-nav="1">{body}</a>'
        more = ui['seeAll'].replace('{n}', str(n)) if n else STATIC[lang]['more']
        card += f'<div class="cat-foot"><a class="more" href="{href}" data-nav="1"><span>{E(more)}</span></a></div></article>'
        out.append(card)
    return ''.join(out)


def about_block(lang, cat):
    a = cat.get('about') or {}
    if a.get('draft') or not a.get(lang):
        return None
    A, ui = a[lang], cat['ui'][lang]
    full = ''.join(f'<p>{E(p)}</p>' for p in A.get('full') or [])
    return (f'<h2>{E(A["title"])}</h2><p class="short">{E(A["short"])}</p>'
            + (f'<details><summary><span>{E(ui.get("readMore", ""))}</span></summary><div class="full">{full}</div></details>' if full else ''))


def cat_block(lang, sec, cat):
    ui = cat['ui'][lang]
    its = items(sec)
    out = [f'<section class="band {sec["id"]}"><div class="wrap">',
           f'<a class="back" href="{local(lang)}" data-nav="1"><span>{E(ui.get("back", ""))}</span></a>',
           f'<div class="sec-head"><h1>{E(sec["title"][lang])}</h1>']
    intro = (sec.get('intro') or {}).get(lang) or (sec.get('teaser') or {}).get(lang)
    if intro:
        out.append(f'<p class="sec-intro">{E(intro)}</p>')
    out.append('</div>')
    def grid(lst):
        return ('<div class="grid">' + ''.join(
            f'<figure class="item" data-img="{it["img"]}">' + img(it['img'], name(it, lang), '(min-width:980px) 360px, (min-width:620px) 46vw, 92vw') + '</figure>'
            for it, _ in lst) + '</div>')
    subs = [x for x in sec.get('subs') or [] if any(it.get('sub') == x['id'] for it, _ in its)]
    if not its:
        out.append(f'<p class="soon">{E(ui.get("soon", ""))}</p>')
    elif subs:
        for x in subs:
            lst = [(it, v) for it, v in its if it.get('sub') == x['id']]
            out.append(f'<h2 class="size-h sub-h">{E(x.get(lang) or x["he"])}</h2>' + grid(lst))
        rest = [(it, v) for it, v in its if not any(it.get('sub') == x['id'] for x in subs)]
        if rest:
            out.append(grid(rest))
    else:
        out.append(grid(its))
    out.append('</div></section>')
    return ''.join(out)


def put(s, tag, content):
    a, b = f'<!--{tag}-->', f'<!--/{tag}-->'
    i, j = s.index(a) + len(a), s.index(b)
    return s[:i] + content + s[j:]


def page(tpl, lang, sec, cat, base_ld):
    s = tpl
    s = re.sub(r'<html[^>]*>', f'<html lang="{lang}" dir="{"rtl" if lang == "he" else "ltr"}" data-lang="{lang}">', s, count=1)
    s = put(s, 'seo', '\n' + head_block(lang, sec, cat))
    s = put(s, 'seo-ld', ld_block(lang, sec, cat, base_ld))
    s = put(s, 'seo-tabs', nav_links(lang, cat, True))
    s = put(s, 'seo-herocats', nav_links(lang, cat, False))
    ui, st = cat['ui'][lang], STATIC[lang]
    # visible texts in the page's language
    s = re.sub(r'(<(\w+)\b[^>]*\bdata-t="(\w+)"[^>]*>)(.*?)(</\2>)', lambda m: m.group(1) + (E(ui[m.group(3)]) if ui.get(m.group(3)) else m.group(4)) + m.group(5), s)
    s = re.sub(r'(<img class="logo"[^>]*alt=")[^"]*(")', lambda m: m.group(1) + E(st['logoAlt']) + m.group(2), s, count=1)
    s = re.sub(r'(<button class="lang" id="langBtn" type="button" lang=")[^"]*(">)[^<]*(</button>)',
               lambda m: m.group(1) + st['switch'][1] + m.group(2) + st['switch'][0] + m.group(3), s, count=1)
    s = re.sub(r'(<span id="waFloatT">)[^<]*(</span>)', lambda m: m.group(1) + st['float'] + m.group(2), s, count=1)
    s = re.sub(r'(<span id="lbAskT">)[^<]*(</span>)', lambda m: m.group(1) + st['ask'] + m.group(2), s, count=1)
    s = re.sub(r'(<a class="brand" href=")[^"]*(")', lambda m: m.group(1) + local(lang) + m.group(2), s, count=1)
    s = re.sub(r'(<a class="about-link" href=")[^"]*(")', lambda m: m.group(1) + local(lang) + '#about' + m.group(2), s, count=1)
    ab = about_block(lang, cat)
    s = put(s, 'seo-about', ab or '')
    s = re.sub(r'<div class="about" id="about"( hidden)?>', '<div class="about" id="about"' + ('' if ab else ' hidden') + '>', s, count=1)
    if sec:
        s = put(s, 'seo-cats', '')
        s = put(s, 'seo-cat', cat_block(lang, sec, cat))
        s = re.sub(r'<div id="home"( hidden)?>', '<div id="home" hidden>', s, count=1)
        s = re.sub(r'<div id="catView"( hidden)?>', '<div id="catView">', s, count=1)
        s = re.sub(r'<body[^>]*>', '<body class="catview">', s, count=1)
    else:
        s = put(s, 'seo-cats', home_cards(lang, cat))
        s = put(s, 'seo-cat', '')
        s = re.sub(r'<div id="home"( hidden)?>', '<div id="home">', s, count=1)
        s = re.sub(r'<div id="catView"( hidden)?>', '<div id="catView" hidden>', s, count=1)
        s = re.sub(r'<body[^>]*>', '<body>', s, count=1)
    return s


def sitemap(cat):
    today = datetime.date.today().isoformat()
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" '
           'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
    pages = [None] + visible(cat, 'he')
    for sec in pages:
        sid = sec['id'] if sec else ''
        photos = []
        if sec:
            for it, views in items(sec):
                photos += views
        for lang in ('he', 'fr'):
            out.append('  <url>')
            out.append(f'    <loc>{url(lang, sid)}</loc>')
            out.append(f'    <lastmod>{today}</lastmod>')
            for l in ('he', 'fr'):
                out.append(f'    <xhtml:link rel="alternate" hreflang="{l}" href="{url(l, sid)}"/>')
            out.append(f'    <xhtml:link rel="alternate" hreflang="x-default" href="{url("he", sid)}"/>')
            for p in photos:
                out.append(f'    <image:image><image:loc>{SITE}/images/{p}-1200.webp</image:loc></image:image>')
            out.append('  </url>')
    out.append('</urlset>')
    return '\n'.join(out) + '\n'


def build(root='.'):
    p = lambda *a: os.path.join(root, *a)
    tpl = open(p('index.html'), encoding='utf-8').read()
    cat = json.load(open(p('catalog.json'), encoding='utf-8'))
    m = re.search(r'<!--seo-ld--><script type="application/ld\+json">(.*?)</script><!--/seo-ld-->', tpl, re.S)
    base = json.loads(m.group(1))
    if '@graph' in base:
        base = next(g for g in base['@graph'] if g.get('@type') == 'LocalBusiness')
    base = {k: v for k, v in base.items() if k != '@context'}
    if base.get('name') == 'Jolie Design':  # the Hebrew page is the reference
        base['name'] = 'Jolie Design · ג׳ולי עיצובים'
    written = []
    for lang in ('he', 'fr'):
        for sec in [None] + visible(cat, lang):
            rel = os.path.join(*(['fr'] if lang == 'fr' else []), *([sec['id']] if sec else []), 'index.html')
            os.makedirs(os.path.dirname(p(rel)) or '.', exist_ok=True)
            html_ = page(tpl, lang, sec, cat, base)
            old = open(p(rel), encoding='utf-8').read() if os.path.exists(p(rel)) else None
            if html_ != old:
                open(p(rel), 'w', encoding='utf-8').write(html_)
                written.append(rel)
            if lang == 'he' and not sec:
                tpl = html_  # the root page is also the template: keep using the refreshed copy
    sm = sitemap(cat)
    old = open(p('sitemap.xml'), encoding='utf-8').read() if os.path.exists(p('sitemap.xml')) else ''
    if re.sub(r'<lastmod>.*?</lastmod>', '', sm) != re.sub(r'<lastmod>.*?</lastmod>', '', old):
        open(p('sitemap.xml'), 'w', encoding='utf-8').write(sm)
        written.append('sitemap.xml')
    return written


if __name__ == '__main__':
    print('\n'.join(build()) or 'pages up to date')
