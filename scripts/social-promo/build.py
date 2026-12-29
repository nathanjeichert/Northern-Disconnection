"""Social promo: a ~42 s fan cut of the press-kit video, vertical (9:16) and square (1:1).

  python build.py timeline <work>            write timeline.json for cards.mjs
  python build.py audio <work>               build audio.wav
  python build.py still <work> <fmt> T,T,..  preview frames at timeline seconds
  python build.py video <work> <fmt>         render social-<fmt>.mp4

<work>/src holds the sources from the band Drive: master.mp4 ("Promo - 1080p master"), v11.mp4 and
v01.mp4 (G-Fest 2026 song videos 11 and 01, 01 only for matching the grade) and s00.mp3 (the MC's intro).
Needs numpy, scipy, soundfile, opencv-python-headless, ffmpeg.
"""
import json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

FPS, SR = 30, 48000
SIZE = {'vertical': (1080, 1920), 'square': (1080, 1080)}

# Musical anchors, in timeline seconds <- promo-master seconds.
VERSE, VERSE_SRC = 4.2, 43.394     # "Wheel Ruts": downbeat before the vocal line
JAM = VERSE + (62.655 - VERSE_SRC) # leaves on the C chord, before the next line
JAM_SRC = 86.286                   # "Through This Struggle": top of the riff
HIT_SRC = 99.615                   # the band's real last hit
HIT = JAM + HIT_SRC - JAM_SRC
END = HIT + 5.75
verse = lambda p: p - VERSE_SRC + VERSE
jam = lambda p: p - JAM_SRC + JAM

# Cuts sit on beats. Each shot: end time, then per format a list of panels
# (dest rect, source, in-point, (cx, cy, height) at start, same at end), in fractions of the source frame.
V, S = SIZE['vertical'], SIZE['square']
FULL = {'vertical': (0, 0, *V), 'square': (0, 0, *S)}
def full(src, t, v, s, v2=None, s2=None):
    return {'vertical': [(FULL['vertical'], src, t, v, v2 or v)], 'square': [(FULL['square'], src, t, s, s2 or s)]}
SHOTS = [
    (VERSE, full('v11', 346.6, (.50, .5, 1), (.50, .5, 1), (.52, .5, .94), (.52, .5, .94))),
    (verse(46.761), full('master', 32.067, (.46, .5, 1), (.50, .5, 1), (.53, .5, 1), (.55, .5, 1))),
    (verse(50.894), full('master', 46.761, (.455, .5, 1), (.46, .5, 1), (.455, .47, .94), (.46, .47, .94))),
    (verse(53.425), {'vertical': [((0, 0, 1080, 850), 'master', 14.95, (.735, .56, .74), (.735, .58, .70))],
                     'square': [((520, 0, 560, 1080), 'master', 14.95, (.70, .5, 1), (.71, .52, .96))]}),
    (verse(55.527), {'vertical': [((0, 0, 1080, 850), 'master', 51.4, (.54, .43, .80), (.54, .42, .76))],
                     'square': [((520, 0, 560, 1080), 'master', 51.4, (.57, .5, 1), (.57, .48, .96))]}),
    (verse(60.995), full('master', 55.527, (.455, .5, 1), (.46, .5, 1), (.455, .45, .90), (.46, .45, .90))),
    (JAM, full('master', 61.10, (.575, .5, 1), (.67, .5, 1), (.525, .5, 1), (.62, .5, 1))),
    (jam(87.981), full('master', 85.90, (.60, .5, 1), (.60, .5, 1), (.62, .52, .96), (.62, .52, .96))),
    (jam(91.023), {f: [((0, 0, 1080, h), 'master', 80.354, *k), ((0, h + 16, 1080, h), 'master', 88.0, *d)]
                   for f, h, k, d in (('vertical', 952, [(.30, .55, .9), (.32, .56, .86)], [(.47, .52, .9), (.47, .52, .86)]),
                                      ('square', 532, [(.5, .57, .86), (.5, .57, .82)], [(.48, .50, .86), (.48, .50, .82)]))}),
    (jam(92.591), full('master', 91.05, (.43, .5, 1), (.46, .5, 1), (.45, .52, .96), (.47, .52, .96))),
    (jam(94.495), full('v11', 357.10, (.25, .5, 1), (.36, .5, 1), (.27, .48, .95), (.37, .48, .95))),
    (jam(96.050), full('v11', 359.00, (.75, .5, 1), (.68, .5, 1), (.75, .48, .95), (.68, .48, .95))),
    (jam(97.200), full('master', 95.66, (.72, .5, 1), (.66, .5, 1), (.72, .52, .96), (.66, .52, .96))),
    (HIT, full('master', 97.167, (.842, .5, 1), (.85, .58, .72), (.842, .5, .95), (.85, .58, .68))),
    (END, full('v11', 397.0, (.50, .5, 1), (.50, .5, 1), (.50, .5, .97), (.50, .5, .97))),
]
SONGS_AT, SONGS_TO = verse(50.894), verse(55.527)
LOWER_AT, LOWER_TO = VERSE + .45, verse(46.761) + 1.0
r3 = lambda x: round(x * FPS) / FPS
CARDS = [
    dict(id='title', at=0, dur=r3(VERSE), settle=99),
    dict(id='lower', at=r3(LOWER_AT), dur=r3(LOWER_TO - LOWER_AT), settle=.55, leave=.25),
    dict(id='songs', at=r3(SONGS_AT), dur=r3(SONGS_TO) - r3(SONGS_AT), settle=1.65),
    dict(id='end', at=r3(HIT), dur=r3(END) - r3(HIT), settle=3.7),
]


def audio(work):
    import soundfile as sf
    from scipy.signal import fftconvolve
    def load(f, ss, t):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(ss), '-t', str(t), '-i', f'{work}/src/{f}', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    n = int(END * SR); out = np.zeros((n, 2)); N = lambda s: int(round(s * SR))
    def put(x, at):
        i = N(at); x = x[:max(0, n - i)]; out[i:i + len(x)] += x
    def fade(x, a, b):
        x = x.copy(); a, b = N(a), N(b)
        if a: x[:a] *= np.sin(np.linspace(0, np.pi / 2, a))[:, None]
        if b: x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))[:, None]
        return x
    # MC: "Ladies and gentlemen, I welcome Northern Disconnection", gaps tightened so the name lands before the downbeat
    for ss, dur, at in ((20.28, 1.42, 0), (27.22, .80, 1.52), (28.22, 1.95, 2.32)):
        put(fade(load('s00.mp3', ss, dur), .01, .02), at)
    # verse, rising under the MC
    pre = VERSE - 2.75
    x = load('master.mp4', VERSE_SRC - pre, pre + JAM - VERSE); g = np.interp(np.arange(len(x)) / SR, [0, .5, pre - .35, pre], [0, .38, .5, 1])
    x = fade(x * g[:, None], 0, .05); put(x, VERSE - pre)
    # short room tail so the vocal line doesn't end on a hard edit
    rng = np.random.default_rng(3); ir = rng.standard_normal((N(1.1), 2)) * np.exp(-np.arange(N(1.1)) / SR / .22)[:, None]
    ir = fftconvolve(ir, np.ones((24, 1)) / 24, mode='same', axes=0); ir /= np.sqrt((ir ** 2).sum(0))
    tail = fftconvolve(x[-N(.45):], ir, axes=0)[N(.45):] * .5; put(tail, JAM)
    # jam to the last hit, ring it out, then "Thank you guys, take it easy"
    put(fade(load('master.mp4', JAM_SRC - .012, HIT_SRC - JAM_SRC + 2.6), .010, .7), JAM - .012)
    put(fade(load('master.mp4', 105.45, 3.6), .6, .55), HIT + 2.0)
    out[-N(.7):] *= np.cos(np.linspace(0, np.pi / 2, N(.7)))[:, None]
    sf.write(f'{work}/mix.wav', out, SR, subtype='FLOAT')
    # two-pass loudness to the -14 LUFS the social apps play at, peaks held under -1 dBTP
    f = 'loudnorm=I=-14:TP=-1:LRA=11'
    m = subprocess.run(['ffmpeg', '-hide_banner', '-i', f'{work}/mix.wav', '-af', f + ':print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = json.loads(m[m.rindex('{'):])
    gain = -14 - float(m['input_i'])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{work}/mix.wav', '-af', f'volume={gain:.2f}dB,aresample=192000,alimiter=limit=0.84:attack=3:release=60:level=0,aresample={SR}', '-c:a', 'pcm_s24le', f'{work}/audio.wav'], check=True)
    print('mix', m['input_i'], 'LUFS, gain %.1f dB' % gain, 'length %.2f' % END)


def grade_luts(work):
    """The raw song videos are flatter than the promo. Match them per channel to the same camera, same moment, in the master."""
    f = f'{work}/luts.npz'
    if os.path.exists(f): return dict(np.load(f))
    def frames(src, ss, t):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(ss), '-t', str(t), '-i', f'{work}/src/{src}.mp4', '-vf', 'fps=4,scale=480:270', '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
        return np.frombuffer(raw, np.uint8).reshape(-1, 3)
    def match(raw, ref):
        l = []
        for c in range(3):
            q = np.linspace(0, 1, 65); a, b = np.quantile(raw[:, c], q), np.quantile(ref[:, c], q)
            a = np.maximum.accumulate(a + np.arange(65) * 1e-3); y = np.interp(np.arange(256), np.r_[0, a, 255], np.r_[0, b, 255])
            l.append(np.convolve(np.pad(y, 6, 'edge'), np.ones(13) / 13, 'valid'))
        return np.clip(np.stack(l, 1), 0, 255)
    luts = {'stage': match(frames('v11', 381.7, 1.8), frames('master', 93.3, 1.8)),
            'pair': match(frames('v01', 57.5, 3), frames('master', 27.615, 3))}
    np.savez(f, **luts); return luts


# Hard cuts in the promo that a shot runs right up to: hold the last clean frame rather than cross one.
MASTER_CUTS = (91.0, 99.6)


class Reader:
    def __init__(s, work, src, t, n):
        if src == 'master':
            n = min([n] + [round((c - t) * FPS) - 1 for c in MASTER_CUTS if t < c - .1])
        s.p = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', f'{t:.4f}', '-i', f'{work}/src/{src}.mp4', '-vf', f'fps={FPS}', '-frames:v', str(n + 1), '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        s.last = None
    def next(s):
        b = s.p.stdout.read(1920 * 1080 * 3)
        if len(b) == 1920 * 1080 * 3: s.last = np.frombuffer(b, np.uint8).reshape(1080, 1920, 3)
        return s.last
    def close(s): s.p.stdout.close(); s.p.kill(); s.p.wait()


def panel(img, rect, a, b, e, lut):
    import cv2
    _, _, w, h = rect
    cx, cy, k = (a[i] + (b[i] - a[i]) * e for i in range(3))
    ch = k * 1080; cw = ch * w / h
    if cw > 1920: cw = 1920; ch = cw * h / w
    x = min(max(cx * 1920 - cw / 2, 0), 1920 - cw); y = min(max(cy * 1080 - ch / 2, 0), 1080 - ch)
    sc = w / cw
    M = np.float32([[sc, 0, -x * sc + (sc - 1) / 2], [0, sc, -y * sc + (sc - 1) / 2]])
    o = cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC if sc > 1 else cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
    if lut is not None: o = cv2.LUT(o, lut)
    if sc > 1.05:  # crisp up what the enlargement softened
        o = cv2.addWeighted(o, 1.45, cv2.GaussianBlur(o, (0, 0), 1.5 * sc), -.45, 0)
    return o


def lut_for(luts, src, t):
    if src != 'v11': return None
    l = luts['pair' if 356.3 < t < 363.4 else 'stage']
    return np.clip(l, 0, 255).astype(np.uint8).reshape(256, 1, 3)


def compose(work, fmt, i0, i1, sink):
    import cv2
    cv2.setNumThreads(1)
    w, h = SIZE[fmt]; luts = grade_luts(work); start = 0; cache = {}
    noise = np.random.default_rng(1).normal(0, 1, (h + 64, w + 64)).astype(np.float32)
    for end_t, layouts in SHOTS:
        a, b = start, round(end_t * FPS); start = b
        lo, hi = max(a, i0), min(b, i1)
        if lo >= hi: continue
        P = layouts[fmt]; rd = [Reader(work, p[1], p[2] + (lo - a) / FPS, hi - lo) for p in P]
        for i in range(lo, hi):
            e = (i - a) / max(1, b - a - 1); T = i / FPS
            fr = np.full((h, w, 3), (51, 40, 139), np.uint8)  # rust shows between stacked panels
            if len(P) == 2: y = P[1][0][1]; fr[y - 16:y - 10] = (72, 186, 235)
            for (rect, src, t, k0, k1), r in zip(P, rd):
                x, y, pw, ph = rect; fr[y:y + ph, x:x + pw] = panel(r.next(), rect, k0, k1, e, lut_for(luts, src, t))
            if end_t == END:  # live picture melts away under the end card
                s = min(1, (T - HIT) / .8) * 26
                if s > .5: fr = cv2.GaussianBlur(fr, (0, 0), s) if s < 6 else cv2.resize(cv2.GaussianBlur(cv2.resize(fr, (w // 4, h // 4), interpolation=cv2.INTER_AREA), (0, 0), s / 4), (w, h))
            for c in CARDS:
                j = i - round(c['at'] * FPS); n = round(c['dur'] * FPS)
                if not 0 <= j < n: continue
                d = f"{work}/cards/{fmt}/{c['id']}"
                while not os.path.exists(f'{d}/{j:04d}.png'): j -= 1
                if (d, j) not in cache: cache.clear(); cache[d, j] = cv2.imread(f'{d}/{j:04d}.png', cv2.IMREAD_UNCHANGED)
                g = cache[d, j].astype(np.float32); al = g[:, :, 3:] / 255 if g.shape[2] == 4 else np.float32(1)
                ox, oy = (i * 37) % 64, (i * 23) % 64
                grain = noise[oy:oy + h, ox:ox + w, None] * 2.6
                fr = np.clip(fr * (1 - al) + (g[:, :, :3] + grain) * al + .5, 0, 255).astype(np.uint8)
            if T > END - .45: fr = (fr * max(0, (END - T) / .45)).astype(np.uint8)
            sink(i, fr)
        for r in rd: r.close()


def chunk(a):
    work, fmt, i0, i1, f = a; w, h = SIZE[fmt]
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', str(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
                          '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '8', '-threads', '1', '-bf', '0', f], stdin=subprocess.PIPE)
    compose(work, fmt, i0, i1, lambda i, fr: p.stdin.write(fr.tobytes()))
    p.stdin.close(); assert p.wait() == 0
    return f


def video(work, fmt, workers=4):
    n = round(END * FPS); k = 8; edge = [round(n * i / k) for i in range(k + 1)]; grade_luts(work)
    jobs = [(work, fmt, edge[i], edge[i + 1], f'{work}/part-{fmt}-{i}.mkv') for i in range(k)]
    with ProcessPoolExecutor(int(workers)) as ex: parts = list(ex.map(chunk, jobs))
    lst = f'{work}/parts-{fmt}.txt'; open(lst, 'w').write(''.join(f"file '{os.path.abspath(p)}'\n" for p in parts))
    out = f'{work}/northern-disconnection-social-{fmt}.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-i', f'{work}/audio.wav', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M',
                    '-g', '60', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-t', f'{n / FPS:.3f}', '-movflags', '+faststart', out], check=True)
    for p in parts: os.remove(p)
    print(out, os.path.getsize(out) // 1000, 'kB')


def still(a):
    import cv2
    work, fmt, t = a; i = round(t * FPS)
    compose(work, fmt, i, i + 1, lambda i, fr: cv2.imwrite(f'{work}/preview/{fmt}-{t:05.2f}.jpg', fr))


if __name__ == '__main__':
    cmd, work = sys.argv[1:3]
    if cmd == 'timeline': json.dump(dict(fps=FPS, cards=CARDS), open(f'{work}/timeline.json', 'w'), indent=1); print([(c['id'], round(c['at'], 2), round(c['dur'], 2)) for c in CARDS], 'END %.2f' % END, 'shots', [round(s[0], 2) for s in SHOTS])
    elif cmd == 'audio': audio(work)
    elif cmd == 'video': video(work, *sys.argv[3:])
    elif cmd == 'still':
        os.makedirs(f'{work}/preview', exist_ok=True); grade_luts(work)
        with ProcessPoolExecutor(4) as ex: list(ex.map(still, [(work, sys.argv[3], float(t)) for t in sys.argv[4].split(',')]))
