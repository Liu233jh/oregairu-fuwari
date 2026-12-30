#!/usr/bin/env python3
"""Offline release gate: check every rendered local href/src and stylesheet url().
No network calls, no external validity/availability claims, no user content.
Usage: python3 scripts/check-local-links.py [dist/client]
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
import re
import sys

root = Path(sys.argv[1] if len(sys.argv) > 1 else 'dist/client').resolve()
if not (root / 'index.html').is_file():
    sys.exit(f'No rendered site at {root}')
host = 'https://oregairu.top'
hosts = {'oregairu.top', 'www.oregairu.top', 'preview.oregairu.top', 'oregairu-fuwari.pages.dev'}
missing = set()
checked = set()

def check(raw, base, source):
    if not raw or raw.startswith(('#', 'mailto:', 'tel:', 'javascript:', 'data:', 'blob:')):
        return
    try:
        u = urlsplit(urljoin(host + base, raw))
    except ValueError:
        missing.add((source, raw, 'invalid URL'))
        return
    if u.scheme not in {'http', 'https'} or u.hostname not in hosts:
        return  # External providers are outside an offline build check.
    path = unquote(u.path)
    if path.startswith('/api/'):
        return  # Pages Functions, separately tested in-memory.
    key = (source, path)
    if key in checked:
        return
    checked.add(key)
    target = root / path.lstrip('/')
    if not target.resolve().is_relative_to(root):
        missing.add((source, raw, 'path outside root'))
    elif not (target.is_file() or (target / 'index.html').is_file() or (not target.suffix and target.with_suffix('.html').is_file())):
        missing.add((source, raw, 'not in rendered artifact'))

css_urls = re.compile(r'url\(\s*(?:"([^"]+)"|\x27([^\x27]+)\x27|([^)]*?))\s*\)', re.I)
def check_css(css, base, source):
    for m in css_urls.finditer(css):
        check(next((x for x in m.groups() if x is not None), '').strip(), base, source)

class Parser(HTMLParser):
    def __init__(self, base, source):
        super().__init__(convert_charrefs=True)
        self.base, self.source, self.style = base, source, False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.style = tag == 'style'
        if tag == 'link' and set((a.get('rel') or '').split()) & {'preconnect', 'dns-prefetch'}:
            return
        for attr in ('href', 'src', 'poster'):
            if a.get(attr):
                check(a[attr], self.base, self.source)
        if a.get('srcset') and not a['srcset'].lstrip().startswith('data:'):
            for item in a['srcset'].split(','):
                if item.strip():
                    check(item.strip().split()[0], self.base, self.source)
        if a.get('style'):
            check_css(a['style'], self.base, self.source)
    def handle_endtag(self, tag):
        if tag == 'style':
            self.style = False
    def handle_data(self, data):
        if self.style:
            check_css(data, self.base, self.source)

for html in sorted(root.rglob('*.html')):
    source = html.relative_to(root).as_posix()
    base = '/' + source.removesuffix('index.html')
    # 404 error pages have no stable route; their own relative URLs are still checked.
    p = Parser(base, source)
    p.feed(html.read_text(encoding='utf-8'))
for css in sorted(root.rglob('*.css')):
    source = css.relative_to(root).as_posix()
    check_css(css.read_text(encoding='utf-8'), '/' + source, source)

for source, raw, why in sorted(missing):
    print(f'{source}: {raw} ({why})', file=sys.stderr)
print(f'{len(checked)} rendered local references checked; {len(missing)} unresolved.')
sys.exit(bool(missing))
