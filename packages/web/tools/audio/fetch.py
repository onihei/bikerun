"""素材を取り寄せる。1 つの出どころにつき、専用のフォルダを 1 つ作る。

    python tools/audio/fetch.py            # 全部
    python tools/audio/fetch.py vsco2-ce   # 1 つだけ

出どころと許諾の一覧は docs/audio.md。落とした物の中からは、何も実行しない。
"""
import hashlib
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # python -I で動かしても、隣の道具が見えるように
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
DL = os.path.join(ROOT, 'art', 'audio', 'dl')

SF2 = 'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/'

# GitHub の木から取る物。版 (commit) を決め打ちにして、同じ物が手に入るようにする
GIT = {
    'vsco2-ce': dict(
        repo='sgossner/VSCO-2-CE',
        commit='52ceb8232052f43e60090dbdccc6eff7d0252ac2',
        take=[
            'LICENSE', 'Readme.txt', 'README.md',
            'Woodwinds/Clarinet/', 'Woodwinds/Flute/', 'Woodwinds/Piccolo/',
            'Brass/Trumpet/', 'Brass/Tuba/', 'Brass/Tenor Trombone/', 'Brass/OldTrombone/Fall/',
            'Strings/Violin Section/', 'Strings/Viola Section/', 'Strings/Cello Section/',
            'Strings/Solo Contrabass/Pizz/', 'Strings/Solo Contrabass/SusVib/', 'Strings/Solo Contrabass/Spic/',
            'Strings/Solo Violin/Arco Vib/',
            'Keys/Upright Nr1/',
            'Percussion/',
            'VSCO 1 Percussion/drums/', 'VSCO 1 Percussion/varWood/',
            'VSCO 1 Percussion/varMetal/various/', 'VSCO 1 Percussion/varMetal/Cymbals/',
            'Miscellania Raw/Misc 1/', 'Miscellania Raw/Misc 2/',
        ],
    ),
    'vcsl': dict(
        repo='sgossner/VCSL',
        commit='7f9e4b50cf48d03092cbcb8091c77bc67cd81409',
        take=[
            'LICENSE', 'README.md',
            'Aerophones/Reed Aerophones/Tenor Saxophone/',
            'Aerophones/Edge-blown Aerophones/Ball Whistle/',
            'Aerophones/Edge-blown Aerophones/Train Whistle, Toy/',
            'Aerophones/Free Aerophones/Siren/',
            'Chordophones/Zithers/Dan Tranh/',
            'Chordophones/Composite Chordophones/Strumstick/',
            'Idiophones/Struck Idiophones/Agogo Bells/', 'Idiophones/Struck Idiophones/Anvil/',
            'Idiophones/Struck Idiophones/Brake Drum/', 'Idiophones/Struck Idiophones/Claves/',
            'Idiophones/Struck Idiophones/Cowbells/', 'Idiophones/Struck Idiophones/Finger Cymbals/',
            'Idiophones/Struck Idiophones/Flexatone/', 'Idiophones/Struck Idiophones/Glockenspiel/',
            'Idiophones/Struck Idiophones/Gong 1/', 'Idiophones/Struck Idiophones/Gong 2/',
            'Idiophones/Struck Idiophones/Guiro/', 'Idiophones/Struck Idiophones/Hand Bells, Nepalese/',
            'Idiophones/Struck Idiophones/Hi-Hat Cymbal/', 'Idiophones/Struck Idiophones/Ratchet/',
            'Idiophones/Struck Idiophones/Shaker, Large/', 'Idiophones/Struck Idiophones/Shaker, Small/',
            'Idiophones/Struck Idiophones/Slapstick/', 'Idiophones/Struck Idiophones/Sleigh Bells/',
            'Idiophones/Struck Idiophones/Slit Drum/', 'Idiophones/Struck Idiophones/Suspended Cymbal 1/',
            'Idiophones/Struck Idiophones/Clash Cymbals 1/',
            'Idiophones/Struck Idiophones/Tambourine 1/', 'Idiophones/Struck Idiophones/Tambourine 2/',
            'Idiophones/Struck Idiophones/Triangles/', 'Idiophones/Struck Idiophones/Tubular Bells 1/',
            'Idiophones/Struck Idiophones/Vibraphone/', 'Idiophones/Struck Idiophones/Woodblock/',
            'Idiophones/Struck Idiophones/Xylophone/', 'Idiophones/Struck Idiophones/Cajon/',
            'Membranophones/Struck Membranophones/Bass Drum 1/', 'Membranophones/Struck Membranophones/Bass Drum 2/',
            'Membranophones/Struck Membranophones/Bongos/', 'Membranophones/Struck Membranophones/Conga/',
            'Membranophones/Struck Membranophones/Frame Drum/',
            'Membranophones/Struck Membranophones/Snare Drum, Modern 1/',
            'Membranophones/Struck Membranophones/Snare Drum, Modern 2/',
            'Membranophones/Struck Membranophones/Snare Drum, Rope Tension/',
            'Membranophones/Struck Membranophones/Tom 1/', 'Membranophones/Struck Membranophones/Tom 2/',
        ],
    ),
    'kenney-impact': dict(
        repo='Boyquotes/kenney-impact-sounds-for-godot',
        commit='999dd1684873f8b020a3aa5b26e713da21688924',
        take=['LICENSE', 'addons/'],
    ),
}

SKIP = ('.rar', '.zip', '.mp3')


def get(url, path, sha=None, tries=6):
    if os.path.exists(path):
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                data = r.read()
            if sha:
                h = hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()
                if h != sha:
                    raise OSError(f'sha 不一致 {url}')
            with open(path + '.part', 'wb') as f:
                f.write(data)
            os.rename(path + '.part', path)
            return True
        except Exception as e:  # つながらないときは、間をあけてもう一度
            err = e
            time.sleep(1.5 * (k + 1))
    raise err


def fetch_git(name):
    spec = GIT[name]
    here = os.path.join(DL, name)
    os.makedirs(here, exist_ok=True)
    pin = os.path.join(here, '_tree.json')
    if not os.path.exists(pin):
        api = f'https://api.github.com/repos/{spec["repo"]}'
        with urllib.request.urlopen(f'{api}/git/trees/{spec["commit"]}?recursive=1', timeout=60) as r:
            tree = json.load(r)['tree']
        with open(pin, 'w') as f:
            json.dump(dict(commit=spec['commit'], tree=tree), f)
    with open(pin) as f:
        d = json.load(f)
    if d['commit'] != spec['commit']:
        raise SystemExit(f'{name}: 版が違う。{here} を消してから、もう一度')
    jobs = []
    for t in d['tree']:
        p = t['path']
        if t['type'] != 'blob' or p.lower().endswith(SKIP):
            continue
        if any(p == w or (w.endswith('/') and p.startswith(w)) for w in spec['take']):
            url = f'https://raw.githubusercontent.com/{spec["repo"]}/{d["commit"]}/' + urllib.parse.quote(p)
            jobs.append((url, os.path.join(here, p), t['sha']))
    with ThreadPoolExecutor(12) as ex:
        n = sum(ex.map(lambda j: get(*j), jobs))
    print(name, d['commit'][:10], f'{len(jobs)} 本 (うち新しく {n} 本)', flush=True)


def fetch_sf2():
    for f in ('MuseScore_General_License.md', 'MuseScore_General_Readme.md', 'MuseScore_General_Changelog.md',
              'MuseScore_General_Sample_Sources.csv', 'VERSION', 'MuseScore_General.sf2'):
        get(SF2 + f, os.path.join(DL, 'musescore-general', f))
    print('musescore-general', flush=True)


def fetch_found():
    """Freesound の録音 (CC0 の印がある物だけ)。1 本ずつ、間をあけて取る"""
    import found
    name, n = 'benjamin-paine/freesound-laion-640k', 0
    for i in found.ALL:
        here = os.path.join(DL, 'freesound-cc0', str(i))
        if os.path.exists(os.path.join(here, 'audio.flac')):
            continue
        q = urllib.parse.urlencode(dict(dataset=name, config='default', split='train', offset=found.ROW[i], length=1))
        for k in range(8):
            try:
                with urllib.request.urlopen('https://datasets-server.huggingface.co/rows?' + q, timeout=60) as r:
                    x = json.load(r)['rows'][0]['row']
                break
            except Exception as e:  # 混んでいるときは、だんだん長く待つ
                err = e
                time.sleep(4 * 2 ** min(k, 4))
        else:
            raise err
        if x['freesound_id'] != i or x['license'] != 0:
            raise SystemExit(f'{i}: 番号か許諾が違う (取り込まない)')
        get(x['audio'][0]['src'], os.path.join(here, 'audio.flac'))
        with open(os.path.join(here, 'info.json'), 'w') as f:
            json.dump(dict(id=i, title=x['title'], user=x['username'], license='CC0-1.0', license_url='https://creativecommons.org/publicdomain/zero/1.0/',
                           page=f'https://freesound.org/people/{x["username"]}/sounds/{i}/', via='huggingface.co/datasets/' + name, row=found.ROW[i],
                           description=(x.get('description') or '')[:600]), f, ensure_ascii=False, indent=1)
        n += 1
        time.sleep(1)
    print('freesound-cc0', f'{len(found.ALL)} 本 (うち新しく {n} 本)', flush=True)


if __name__ == '__main__':
    want = sys.argv[1:] or ['musescore-general', *GIT, 'freesound-cc0']
    for w in want:
        {'musescore-general': fetch_sf2, 'freesound-cc0': fetch_found}.get(w, lambda: fetch_git(w))()
