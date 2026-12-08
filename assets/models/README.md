# Models

`rvm_mobilenetv3_fp32.onnx`: Robust Video Matting (MobileNetV3, fp32), the official ONNX export from
https://github.com/PeterL1n/RobustVideoMatting/releases/tag/v1.0.0, unchanged. It cuts the speaker out frame by frame for
"Wörter hinter dem Kopf". License: GPL-3.0 (see the project's repository). sha256 `88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828`,
checked before every use (`lib/orders/behind-script.ts`).
