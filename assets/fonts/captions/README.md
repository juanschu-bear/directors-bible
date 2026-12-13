Fonts burned into the captions of a series.

Renamed and reduced copies (Latin, Latin-1, Latin Extended-A, punctuation) of 9 fonts under the SIL Open Font License 1.1:
- anton.ttf: Anton, family renamed to "DOS Headline"
- archivo.ttf: Archivo Black, family renamed to "DOS Board"
- dmsans.ttf: DM Sans fixed at weight 650, family renamed to "DOS Cinema"
- quote.ttf: DM Serif Display Italic, family renamed to "DOS Quote"
- type.ttf: Courier Prime Bold, family renamed to "DOS Type"
- block.otf: Inter Bold, family renamed to "DOS Block" (the white lines of a word block)
- number.otf: Inter Black, family renamed to "DOS Number" (the number of a word block)
- hero.otf: Inter Black Italic, family renamed to "DOS Hero" (the main word of a word block)
- run.ttf: Poppins Light Italic, family renamed to "DOS Run" (the running word)

The licenses are next to them. lib/series/fonts.generated.ts carries the same files as base64, so the render step needs no file access.
Regenerate it after changing a font: node scripts/caption-fonts.mjs
