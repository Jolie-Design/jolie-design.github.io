"""Process photos uploaded from admin.html.

The admin page commits  originals/<id>.jpg  +  inbox/<id>.json  (the job). For every job this
script renders images/<id>-600.webp + images/<id>-1200.webp, adds/updates the item in
catalog.json with status "pending" (hidden on the public site until approved in the admin
page) and removes the job file. Run from the repository root.
"""
import glob, json, os, re, sys, time, traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pipeline import process  # noqa: E402

ID_RE = re.compile(r'^[a-z0-9-]{3,60}$')


def load_catalog():
    with open('catalog.json', encoding='utf-8') as fh:
        return json.load(fh)


def save_catalog(c):
    with open('catalog.json', 'w', encoding='utf-8') as fh:
        json.dump(c, fh, ensure_ascii=False, indent=2)
        fh.write('\n')


def clean_pair(v):
    v = v if isinstance(v, list) else []
    v = [str(x).strip()[:160] for x in v[:2]]
    while len(v) < 2:
        v.append('')
    return v


def main():
    jobs = sorted(glob.glob('inbox/*.json'))
    if not jobs:
        print('no jobs'); return
    os.makedirs('images', exist_ok=True)
    for path in jobs:
        try:
            job = json.load(open(path, encoding='utf-8'))
        except Exception:
            print('bad job file', path); os.remove(path); continue
        iid = str(job.get('id', ''))
        src = job.get('src') or f'originals/{iid}.jpg'
        if not ID_RE.match(iid) or not os.path.exists(src):
            print('skipping job', path, iid, src); os.remove(path); continue
        mode = 'photo' if job.get('mode') == 'photo' else 'cutout'
        t = time.time()
        try:
            qa = process(src, f'images/{iid}', mode)
            status, err = 'pending', None
        except Exception as e:  # keep going with the other photos
            traceback.print_exc()
            qa, status, err = {'mode': mode}, 'error', str(e)[:200]
        print(f'{iid}: {status} in {time.time() - t:.1f}s {qa}', flush=True)

        c = load_catalog()
        sec = next((s for s in c['sections'] if s['id'] == job.get('section')), None)
        if sec is None:
            sec = next(s for s in c['sections'] if s['id'] == 'fruit')
        item = None
        for s in c['sections']:
            for it in s['items']:
                if it.get('img') == iid:
                    item, sec = it, s
        if item is None:
            item = {'img': iid, 'he': clean_pair(job.get('he')), 'fr': clean_pair(job.get('fr'))}
            sec['items'].append(item)
        if job.get('sub'):
            item['sub'] = str(job['sub'])[:40]
        item['status'] = status
        item['mode'] = mode
        item['added'] = item.get('added') or time.strftime('%Y-%m-%d')
        if err:
            item['error'] = err
        else:
            item.pop('error', None)
        if job.get('cover') and status == 'pending':
            sec['pendingCover'] = iid
        save_catalog(c)
        os.remove(path)


if __name__ == '__main__':
    main()
