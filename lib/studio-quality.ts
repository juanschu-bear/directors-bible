export const movieSizes = ['draft','hd','fullHD'] as const
export type MovieSize = typeof movieSizes[number]

export function movieProfile(size:MovieSize, aspect:number) {
  const edge = {
    draft:aspect===1?432:768, hd:aspect===1?720:1280, fullHD:aspect===1?1080:1920,
  }[size]
  const width = 2*Math.round(Math.min(edge,edge*aspect)/2)
  const height = 2*Math.round(width/aspect/2)
  const bitrate = {draft:3_000_000,hd:7_000_000,fullHD:14_000_000}[size]
  return {edge,width,height,bitrate}
}
