import json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'motion'))
log = json.load(open('log.json'))
pages = {}
for e in log:
    if e['type'] == 'page':
        files = sorted(os.listdir(e['page']), key=lambda f: float(f[:-4]))
        pages[e['page']] = {'viewport': e['viewport'], 'frames': [[float(f[:-4]), f"{e['page']}/{f}"] for f in files]}
events = [e for e in log if e['type'] in ('move', 'click', 'tap', 'mark')]
open('timeline.js', 'w').write('window.TIMELINE = ' + json.dumps({'base': log[0]['t'], 'pages': pages, 'events': events}) + ';\n')
print({k: len(v['frames']) for k, v in pages.items()})
