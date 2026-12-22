"""Feed a local, trusted StudioLink product template a data-only camera plan."""
import argparse
import json
import math
from pathlib import Path
import subprocess
import tempfile
from visual_qc import publish_checked


def track(plan):
    if (plan['version'], plan['fps'], plan['format']) != (1, 24, '9:16'):
        raise ValueError('Expected v1, 24 fps and 9:16')
    rows = []
    opened = False
    for shot in plan['shots']:
        frames = shot['frames']
        action = shot.get('productAction')
        if not frames or action not in (None, 'openCap', 'closeCap'):
            raise ValueError('Invalid shot or product action')
        light = {'day': 0, 'gold': 1, 'night': 2}[shot['rig'].get('light', 'day')]
        for i, frame in enumerate(frames):
            values = [frame[key] for key in ('x', 'y', 'z', 'aimX', 'aimY', 'lens')]
            if not all(type(v) in (float, int) and math.isfinite(v) and abs(v)<=1000 for v in values):
                raise ValueError('Invalid camera data')
            x, y, z, ax, ay, lens = values
            if z < .9 or y < .1 or lens < 1:
                raise ValueError('Camera outside product stage limits')
            t = i/max(1, len(frames)-1)
            u = min(1, max(0, (t-.07)/.74))
            ease = u*u*(3-2*u)
            cap = {'openCap':ease, 'closeCap':1-ease, None:float(opened)}[action]
            rows.append(' '.join(map(str, [*values, light, cap])))
        if action:
            opened = action == 'openCap'
    if not rows or len(rows)>86400:
        raise ValueError('Expected 1 to 86400 frames')
    return rows


def render(source, dest, template):
    if dest.exists() or dest.suffix.lower() != '.mp4':
        raise ValueError('Choose a new MP4 path')
    plan = json.loads(source.read_text(encoding='utf-8'))
    rows = track(plan)
    width = {'draft':432, 'hd':720, 'fullHD':1080}[plan.get('previewSize','hd')]
    height = width*16//9
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        camera = Path(tmp)/'track.txt'
        camera.write_text('\n'.join(rows)+'\n')
        output = Path(tmp)/'test.mp4'
        with camera.open('rb') as data, subprocess.Popen(
            [template/'spot',str(width),'0',str(len(rows)),'1','--studio'],
            cwd=template,stdin=data,stdout=subprocess.PIPE) as renderer:
            try:
                subprocess.run(['ffmpeg','-loglevel','error','-xerror','-f','rawvideo','-pix_fmt','rgb24',
                    '-s',f'{width}x{height}','-r','24','-i','-','-vf','scale=out_color_matrix=bt709,format=yuv420p',
                    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264',
                    '-preset','fast','-crf','15','-movflags','+faststart',output],stdin=renderer.stdout,check=True)
            finally:
                renderer.stdout.close()
            if renderer.wait():
                raise RuntimeError('Product template failed or lacks --studio support')
        meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams',
                  'v:0','-show_streams','-of','json',output]))['streams'][0]
        if (int(meta['nb_read_frames']),meta['width'],meta['height'],meta['avg_frame_rate']) != (len(rows),width,height,'24/1'):
            raise RuntimeError('Export verification failed')
        publish_checked(plan, output, dest)
        print(dest, len(rows), 'frames')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan',type=Path)
    parser.add_argument('movie',type=Path)
    parser.add_argument('--template', type=Path, default=Path(__file__).resolve().parent,
                        help='Directory containing your trusted, compiled StudioLink spot executable')
    args = parser.parse_args()
    render(args.plan,args.movie.absolute(),args.template.resolve())
