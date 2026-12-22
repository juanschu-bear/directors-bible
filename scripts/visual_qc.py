"""Shot-aware checks on the decoded local preview, with no external services."""
import argparse
from collections import deque
import json
from pathlib import Path
import subprocess
import tempfile

FPS = 24
SIDE = 64
SIZE = SIDE ** 2

HINT = {
    'blank': 'Fast vollständig schwarz oder weiß. Blende, Licht und Bildquelle prüfen.',
    'dark': 'Bildmitte sehr dunkel. Motiv und Aufhelllicht prüfen.',
    'bright': 'Bildmitte sehr hell. Zeichnung in den Lichtern prüfen.',
    'still': 'Kaum Bildänderung trotz geplanter Fahrt. Kamerapfad und Motivabstand prüfen.',
    'flash': 'Einzelner Helligkeitssprung. Licht und Übergang prüfen.',
}


def inspect_shot(stream, shot, offset):
    count = len(shot['frames'])
    if not count:
        raise ValueError('Empty shot')
    move = shot.get('rig', {}).get('move')
    moving = move in ('push', 'pull', 'left', 'right', 'orbit', 'pan', 'zoom')
    findings = []
    starts = {}
    lag = deque(maxlen=6)
    means = deque(maxlen=3)
    center_total = 0
    peak = 0

    def track(key, active, end, minimum, lookback=0):
        if active:
            starts.setdefault(key, end - lookback)
        elif key in starts:
            start = starts.pop(key)
            if end - start >= minimum:
                findings.append(dict(code=key, start=round((offset+start)/FPS, 3),
                                     end=round((offset+end)/FPS, 3), hint=HINT[key]))

    for i in range(count):
        frame = stream.read(SIZE)
        if len(frame) != SIZE:
            raise ValueError('Fewer frames than planned')
        mean = sum(frame)/SIZE
        means.append(mean)
        center = b''.join(frame[y*SIDE+16:y*SIDE+48] for y in range(16, 48))
        center_total += sum(center)/len(center)
        # A tiny highlight or a single compression artifact must not hide a blackout.
        blank = ((mean < 9 and sum(v > 12 for v in frame) < SIZE*.005) or
                 (mean > 246 and sum(v < 243 for v in frame) < SIZE*.005))
        track('blank', blank, i, 6)
        track('dark', not blank and sum(v > 38 for v in center) < len(center)*.1, i, 12)
        track('bright', not blank and sum(v < 232 for v in center) < len(center)*.1, i, 12)
        if len(means) == 3:
            a, b, c = means
            if abs(a-c) < 10 and abs(b-a) > 48:
                track('flash', True, i-1, 1)
                track('flash', False, i, 1)
        if moving and len(lag) == lag.maxlen:
            delta = sum(abs(a-b) for a,b in zip(frame,lag[0]))/SIZE
            peak = max(peak, delta)
            track('still', delta < .85, i, min(24, max(12, count)), len(lag))
        lag.append(frame)
    for key, minimum in [('blank',6), ('dark',12), ('bright',12), ('still',min(24,max(12,count)))]:
        track(key, False, count, minimum)
    return dict(shot=shot.get('no'), move=move, frames=count,
                centerLuma=round(center_total/count, 2),
                peakQuarterSecondChange=round(peak, 2) if moving and count > 6 else None,
                findings=sorted(findings, key=lambda x:x['start']))


def inspect_movie(plan, movie):
    if plan['fps'] != FPS or not plan['shots']:
        raise ValueError('Expected a non-empty 24 fps plan')
    shots = []
    offset = 0
    cmd = ['ffmpeg','-nostdin','-v','error','-xerror','-i',movie,'-map','0:v:0',
           '-vf','scale=64:64:flags=area,format=gray','-vsync','0','-f','rawvideo','-']
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        try:
            for shot in plan['shots']:
                shots.append(inspect_shot(proc.stdout, shot, offset))
                offset += len(shot['frames'])
            if proc.stdout.read(1):
                raise ValueError('More frames than planned')
        finally:
            proc.stdout.close()
        if proc.wait():
            raise RuntimeError('Preview decode failed')
    codes = {f['code'] for s in shots for f in s['findings']}
    status = 'hold' if 'blank' in codes else 'review' if codes else 'clear'
    return dict(status=status, fps=FPS, frames=offset, shots=shots)


def publish_checked(plan, movie, dest):
    report = inspect_movie(plan, movie)
    sidecar = dest.with_suffix('.qc.json')
    hold = report['status'] == 'hold'
    target = dest.with_suffix('.hold.mp4') if hold else dest
    report['file'] = target.name
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        staged = Path(tmp)/'report.json'
        staged.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
        sidecar.hardlink_to(staged)
        try:
            target.hardlink_to(movie)
        except OSError:
            sidecar.unlink()
            raise
    print('Visual QC', report['status'], sidecar)
    for shot in report['shots']:
        for f in shot['findings']:
            print(shot['shot'], f['start'], 's', f['hint'])
    if hold:
        raise SystemExit(f'Visual QC hold: {target}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan', type=Path)
    parser.add_argument('movie', type=Path)
    args = parser.parse_args()
    print(json.dumps(inspect_movie(json.loads(args.plan.read_text()), args.movie.resolve()),
                     ensure_ascii=False, indent=2))
