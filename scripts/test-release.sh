#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node --check server/src/index.js
node --check server/src/mail.js
node --check server/src/db.js
node --check server/src/purelymail.js
node --check server/public/app.js
python3 - <<'PY'
from html.parser import HTMLParser
from pathlib import Path
class Parser(HTMLParser):
    def __init__(self): super().__init__(); self.ids=set()
    def handle_starttag(self, tag, attrs):
        d=dict(attrs)
        if 'id' in d: self.ids.add(d['id'])
p=Parser(); p.feed(Path('server/public/index.html').read_text())
required={'messages','messageView','search','newFolderBtn','prevPage','nextPage','pageInfo','composeBtn'}
missing=required-p.ids
if missing: raise SystemExit(f'Missing required UI elements: {sorted(missing)}')
js=Path('server/public/app.js').read_text()
for feature in ['loadRemoteImages','forwardBtn','templateBtn','richBody','/mail/messages?','/mail/folders']:
    if feature not in js: raise SystemExit(f'Missing expected frontend feature: {feature}')
server=Path('server/src/index.js').read_text()
for route in ['/api/mail/messages','/api/mail/folders','/api/mail/templates','/api/mail/message/:uid']:
    if route not in server: raise SystemExit(f'Missing expected API route: {route}')
print('Release smoke checks passed.')
PY
