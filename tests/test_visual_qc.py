import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from visual_qc import SIZE, inspect_movie, inspect_shot, publish_checked


def shot(n, move='fixed'):
    return {'no': 1, 'rig': {'move': move}, 'frames': [{}]*n}


def check(levels, move='fixed'):
    stream = io.BytesIO(b''.join(bytes([v])*SIZE for v in levels))
    return inspect_shot(stream, shot(len(levels), move), 24)['findings']


class VisualQC(unittest.TestCase):
    def test_motion_intent(self):
        self.assertFalse(check([100]*30))
        self.assertEqual(check([100]*30, 'orbit')[0]['code'], 'still')
        self.assertFalse(check(list(range(80,110)), 'orbit'))

    def test_exposure(self):
        for v, code in [(0,'blank'),(255,'blank'),(25,'dark'),(240,'bright')]:
            self.assertEqual([f['code'] for f in check([v]*12)], [code])
        self.assertFalse(check([0]*5))

    def test_flash_time(self):
        f, = check([90]*12+[210]+[90]*8)
        self.assertEqual((f['code'],f['start']),('flash',1.5))

    def test_encoded_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp)/'source.mp4'
            dest = Path(tmp)/'preview.mp4'
            plan = {'fps':24,'shots':[shot(12),shot(12)]}
            def encode(levels):
                subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','gray',
                                '-s','64x64','-r','24','-i','-','-c:v','libx264','-pix_fmt','yuv420p',src],
                               input=b''.join(bytes([v])*SIZE for v in levels),check=True)
            encode([70]*12+[180]*12)
            self.assertEqual(inspect_movie(plan,src)['status'],'clear')
            with self.assertRaises(ValueError):
                inspect_movie(dict(plan,shots=[shot(23)]),src)
            with self.assertRaises(ValueError):
                inspect_movie(dict(plan,shots=[shot(25)]),src)
            encode([70]*12+[0]*12)
            with self.assertRaises(SystemExit):
                publish_checked(plan,src,dest)
            self.assertFalse(dest.exists())
            self.assertEqual(dest.with_suffix('.hold.mp4').read_bytes(),src.read_bytes())
            with self.assertRaises(FileExistsError):
                publish_checked(plan,src,dest)


if __name__ == '__main__':
    unittest.main()
