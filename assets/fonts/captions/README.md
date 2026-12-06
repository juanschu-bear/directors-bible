Fonts burned into the captions of a series.

Renamed and reduced copies (Latin, Latin-1, Latin Extended-A, punctuation) of 5 fonts under the SIL Open Font License 1.1:
- anton.ttf: Anton, family renamed to "DOS Headline"
- archivo.ttf: Archivo Black, family renamed to "DOS Board"
- dmsans.ttf: DM Sans fixed at weight 650, family renamed to "DOS Cinema"
- quote.ttf: DM Serif Display Italic, family renamed to "DOS Quote"
- type.ttf: Courier Prime Bold, family renamed to "DOS Type"

The licenses are next to them. lib/series/fonts.generated.ts carries the same files as base64, so the render step needs no file access.
Regenerate it after changing a font: node scripts/caption-fonts.mjs
