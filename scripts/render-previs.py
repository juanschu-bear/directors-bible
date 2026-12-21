"""One local command from a Director's OS camera plan to a checked silent MP4."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile


def render(source, dest, scale):
    for tool in ('blender', 'ffmpeg', 'ffprobe'):
        if not shutil.which(tool):
            raise RuntimeError(f'{tool} is required')
    if dest.exists() or dest.suffix.lower() != '.mp4':
        raise ValueError('Choose a new MP4 output path')
    plan = json.loads(source.read_text(encoding='utf-8'))
    counts = [len(s['frames']) for s in plan['shots']]
    if plan['format'] not in ('9:16','16:9','1:1') or not counts or min(counts) < 1:
        raise ValueError('Invalid format or empty shot')
    count = sum(counts)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        root = Path(tmp)
        blend = root / 'stage.blend'
        movie = root / 'preview.mp4'
        script = Path(__file__).with_name('previs-blender.py').resolve()
        subprocess.run(['blender','-b','--factory-startup','--python-exit-code','1',
                        '-P',script,'--',source,blend,str(scale)], check=True)
        subprocess.run(['blender','-b','--disable-autoexec',blend,'-o',root/'f####','-F','PNG','-a'],check=True)
        if len(list(root.glob('f*.png'))) != count:
            raise RuntimeError('Incomplete Blender render')
        subprocess.run(['ffmpeg','-loglevel','error','-xerror','-framerate','24','-start_number','1',
                        '-i',root/'f%04d.png','-vf','nlmeans=s=8:p=5:r=9,hqdn3d=4:3:4:3',
                        '-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart',movie],check=True)
        info = subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0',
                                       '-show_streams','-of','json',movie])
        stream = json.loads(info)['streams'][0]
        w,h = map(int,plan['format'].split(':'))
        if (int(stream['nb_read_frames']) != count or stream['width']*h != stream['height']*w
                or stream['avg_frame_rate'] != '24/1' or stream['codec_name'] != 'h264'):
            raise RuntimeError('Output does not match the camera plan')
        dest.hardlink_to(movie)
        print(f'{dest} | {count} frames | {count/24:.2f} s | {plan["format"]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--scale',type=int,choices=[30,50,100],default=30)
    args = parser.parse_args()
    render(args.plan.resolve(),args.output.absolute(),args.scale)
