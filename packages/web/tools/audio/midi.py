"""自作の譜面 (songs.py) を MIDI に書き出す。Suno に「この譜面を、本物の楽団で」と頼むための元。

使い方: python tools/audio/midi.py 出力先 [leg0 leg1 …]
"""
import struct
import sys
from pathlib import Path

import numpy as np

import songs

TPQ = 480
# 楽器の番号 (General MIDI、0 から)
PROG = {
    'clarinet': 71, 'trumpet': 56, 'trombone': 57, 'trombones': 57, 'tuba': 58, 'accordion': 21, 'accordion_m': 21, 'piccolo': 72, 'horns': 61, 'brass': 61,
    'brass_lo': 57, 'stabs': 61, 'sax': 65, 'guitar': 24, 'montuno': 0, 'vibes': 11, 'bass': 32, 'slap': 32, 'shamisen': 106, 'piano': 0, 'piano_hi': 0, 'flute': 73,
    'fue': 72, 'organ': 20, 'koto': 107, 'koto_gl': 107, 'mbox': 10, 'violins': 48, 'violins2': 48, 'violin': 40, 'violas': 48, 'cellos': 48, 'contrabass': 43,
    'strings': 48, 'trem': 44, 'mandolin': 25, 'bell': 14,
}
# 打楽器 (10 番の鍵)
DRUM = {
    'bd': 36, 'kick': 36, 'odaiko': 41, 'odaiko_lo': 41, 'cym': 49, 'kane': 56, 'hira': 43, 'snare': 38, 'shime': 40, 'shime16': 40, 'wood': 76, 'tamb': 54, 'claps': 39,
    'hat': 42, 'hat_foot': 44, 'ride': 51, 'tick': 42, 'clave': 75, 'maraca': 70, 'guiro': 73, 'cowbell': 56, 'cascara': 56, 'timb': 65, 'bongo': 60, 'bongo_o': 61,
    'conga': 63, 'conga_o': 63, 'conga_h': 62, 'conga_s': 62, 'quinto': 62, 'pon': 47, 'suzu': 83,
}


def vlq(n):
    out = [n & 127]
    while n := n >> 7:
        out.append(128 | (n & 127))
    return bytes(reversed(out))


def track(events, name=''):
    """events = [(刻み, 順, バイト列)]"""
    body = b'\x00\xff\x03' + vlq(len(name)) + name.encode('ascii')
    now = 0
    for t, _, b in sorted(events, key=lambda e: (e[0], e[1])):
        body += vlq(t - now) + b
        now = t
    body += b'\x00\xff\x2f\x00'
    return b'MTrk' + struct.pack('>I', len(body)) + body


def export(name, loops=2):
    s = songs.make(name)
    s._br = np.zeros_like(s._br)
    s.crank = None
    tick = lambda b, raw, sw: int(round(s.sec(b, raw, sw) / s.beat * TPQ))
    span = s.beats * TPQ
    us = int(round(60e6 / s.bpm))
    tracks = [track([(0, 0, b'\xff\x51\x03' + us.to_bytes(3, 'big')), (0, 0, b'\xff\x58\x04\x04\x02\x18\x08')], name)]
    drums, chan, skip = [], 0, []
    turns = range(loops if s.circ else 1)
    for p in s.parts:
        if not p.notes:
            continue
        if p.name in DRUM:
            k = DRUM[p.name]
            for r in turns:
                for n in p.notes:
                    t = max(0, tick(n.t, n.raw, p.swing)) + r * span
                    v = max(1, min(127, int(n.v * 118)))
                    drums += [(t, 1, bytes([0x99, k, v])), (t + 60, 0, bytes([0x89, k, 0]))]
            continue
        if p.name not in PROG:
            skip.append(p.name)
            continue
        ch = chan % 15
        ch += ch >= 9
        chan += 1
        ev = [(0, 0, bytes([0xC0 | ch, PROG[p.name]]))]
        for r in turns:
            for n in p.notes:
                a = max(0, tick(n.t, n.raw, p.swing)) + r * span
                b = max(a + 40, tick(n.t + n.d * 0.96, n.raw, p.swing) + r * span)
                v = max(1, min(127, int(n.v * 118)))
                ev += [(a, 1, bytes([0x90 | ch, int(n.p), v])), (b, 0, bytes([0x80 | ch, int(n.p), 0]))]
        tracks.append(track(ev, p.name))
    if drums:
        tracks.append(track(drums, 'percussion'))
    return b'MThd' + struct.pack('>IHHH', 6, 1, len(tracks), TPQ) + b''.join(tracks), skip


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for k in sys.argv[2:] or list(songs.SONGS):
        data, skip = export(k)
        (out / f'{k}.mid').write_bytes(data)
        print(k, len(data) // 1024, 'KB', '略した奏者:', skip)
