"""Process photos uploaded from admin.html.

The admin page commits  originals/<id>.jpg  +  inbox/<id>.json  (the job). For every job this
script renders images/<id>-600.webp + images/<id>-1200.webp, adds/updates the item in
catalog.json with status "pending" (hidden on the public site until approved in the admin
page) and removes the job file. Run from the repository root.

On GitHub Actions each finished photo is committed and pushed right away, so the admin page
shows photos one by one during a big batch instead of all at the end.
"""
import glob, json, os, re, subprocess, sys, time, traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pipeline import process  # noqa: E402

ID_RE = re.compile(r'^[a-z0-9-]{3,60}$')


PUSH_EACH = os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('JD_PUSH_EACH', '1') == '1'


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True)


def push_now(iid, extra=()):
    """Commit + push this photo's result; failures are left for the workflow's final commit step."""
    git('config', 'user.name', 'jolie-design-bot')
    git('config', 'user.email', 'jolie-design-bot@users.noreply.github.com')
    git('add', '-A', 'images', 'catalog.json', 'inbox', *extra)
    if git('diff', '--cached', '--quiet').returncode == 0:
        return
    git('commit', '-m', f'Process photo {iid}')
    for _ in range(5):
        r = git('pull', '--rebase', '-X', 'theirs', 'origin', 'main')
        if r.returncode == 0 and git('push', 'origin', 'HEAD:main').returncode == 0:
            print(f'{iid}: pushed', flush=True)
            return
        git('rebase', '--abort')
        time.sleep(4)
    git('reset', '--soft', 'HEAD~1')  # keep the changes staged for the workflow's final commit step
    print(f'{iid}: push failed, will retry at the end', flush=True)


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


def sync_with_main():
    """Actions checks out the commit that triggered the run. When runs queue up behind each other
    that commit is stale: its inbox still holds jobs an earlier run already finished, so the photo
    would be processed twice and the push would fail. Start from the latest main instead."""
    if os.environ.get('GITHUB_ACTIONS') != 'true':
        return
    if git('fetch', 'origin', 'main').returncode == 0:
        git('checkout', '-B', 'main', 'origin/main')
        print('synced to', git('rev-parse', '--short', 'HEAD').stdout.strip(), flush=True)


def main():
    sync_with_main()
    if not glob.glob('inbox/*.json'):
        print('no jobs'); return
    os.makedirs('images', exist_ok=True)
    seen = set()
    t0 = time.time()
    while True:  # re-scan: photos uploaded while we work (pulled in by push_now) are picked up too
        todo = [p for p in sorted(glob.glob('inbox/*.json')) if p not in seen]
        if not todo:
            break
        if time.time() - t0 > 22 * 60:  # stay well inside the 30-minute job limit; the next queued run continues
            print('time budget reached,', len(todo), 'jobs left for the next run', flush=True)
            break
        path = todo[0]
        seen.add(path)
        try:
            job = json.load(open(path, encoding='utf-8'))
        except Exception:
            print('bad job file', path); os.remove(path); continue
        if job.get('experiment') == 'birefnet':  # test only: BiRefNet cutouts to images/test/, catalog untouched
            here = os.path.dirname(os.path.abspath(__file__))
            for x in job.get('ids', []):
                if not ID_RE.match(str(x)) or not os.path.exists(f'originals/{x}.jpg'):
                    continue
                for model in ('birefnet-general', 'birefnet-general-lite'):  # lite if the big one runs out of memory
                    if subprocess.run([sys.executable, os.path.join(here, 'bir_test.py'), model, str(x)]).returncode == 0:
                        break
                if PUSH_EACH:
                    push_now(f'test {x}')
            os.remove(path)
            if PUSH_EACH:
                push_now('birefnet test')
            continue
        iid = str(job.get('id', ''))
        src = job.get('src') or f'originals/{iid}.jpg'
        if not ID_RE.match(iid) or not os.path.exists(src):
            print('skipping job', path, iid, src); os.remove(path); continue
        mode = 'photo' if job.get('mode') == 'photo' else 'cutout'
        t = time.time()
        if job.get('rerender'):  # new background removal for an existing photo: both versions, keep its status and chosen mode
            cur = next((it for s in load_catalog()['sections'] for it in s['items'] if it.get('img') == iid), None)
            if cur is None:
                print('skipping rerender, not in catalog', iid); os.remove(path); continue
            mode = 'photo' if cur.get('mode') == 'photo' else 'cutout'
            try:
                process(src, f'images/{iid}', mode, alt_prefix=f'images/{iid}.alt')
                print(f'{iid}: re-rendered ({mode}) in {time.time() - t:.1f}s', flush=True)
            except Exception:
                traceback.print_exc()
            os.remove(path)
            if PUSH_EACH:
                push_now(iid)
            continue
        if job.get('alt_only'):  # only add the other background version for the admin's comparison; the site photo stays as is
            try:
                process(src, None, mode, alt_prefix=f'images/{iid}.alt')
                print(f'{iid}: alt ready in {time.time() - t:.1f}s', flush=True)
            except Exception:
                traceback.print_exc()
            os.remove(path)
            if PUSH_EACH:
                push_now(iid)
            continue
        try:
            qa = process(src, f'images/{iid}', mode, alt_prefix=f'images/{iid}.alt')  # .alt = the other background mode
            status, err = 'pending', None
        except Exception as e:  # keep going with the other photos
            traceback.print_exc()
            qa, status, err = {'mode': mode}, 'error', str(e)[:200]
        print(f'{iid}: {status} in {time.time() - t:.1f}s {qa}', flush=True)

        if PUSH_EACH:  # pick up approvals/edits made in the admin page while this photo was processing
            git('pull', '--rebase', '--autostash', 'origin', 'main')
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
        if job.get('size'):
            item['size'] = str(job['size'])[:20]
        if job.get('of') and ID_RE.match(str(job['of'])) and job['of'] != iid:
            item['of'] = str(job['of'])  # another photo of an existing design (shown together on the site)
        item['status'] = status
        item['mode'] = mode
        if qa.get('cut_off') and mode != 'photo':
            item['cut'] = 1      # the photo itself cuts the subject off -> admin suggests the photo version
        else:
            item.pop('cut', None)
        item['added'] = item.get('added') or time.strftime('%Y-%m-%d')
        if err:
            item['error'] = err
        else:
            item.pop('error', None)
        if job.get('cover') and status == 'pending':
            sec['pendingCover'] = iid
        save_catalog(c)
        if os.path.exists(path):
            os.remove(path)
        if PUSH_EACH:
            push_now(iid)
    refresh_pages()


def refresh_pages():
    """Rebuild the search-engine pages (/, /fr/, /<category>/, sitemap.xml) from the updated catalog."""
    try:
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'seo'))
        import build_pages
        if PUSH_EACH:
            git('pull', '--rebase', '--autostash', 'origin', 'main')
        import og_fr
        written = (['og-fr.jpg'] if og_fr.ensure('.') else []) + build_pages.build('.')
        print('pages:', ', '.join(written) or 'up to date', flush=True)
        if written and PUSH_EACH:
            push_now('site pages', extra=written)
    except Exception:
        traceback.print_exc()


if __name__ == '__main__':
    main()
