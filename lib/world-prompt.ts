/**
 * The image prompt of a place or a prop in the world. These images are references every shot is built from,
 * so a place comes empty (figures are added per shot) and a prop comes alone on a quiet ground.
 */
export function worldPrompt(kind: 'location' | 'prop', name: string, what: string) {
  return kind === 'location'
    ? `Establishing reference image of a film location, "${name}": ${what} Wide shot that shows the whole place and its light. No people, no text, no captions, photorealistic, cinematic.`
    : `Reference image of a single film prop, "${name}": ${what} Only this one object, whole and sharp, three-quarter view. No people, no hands, no text. Neutral plain light grey studio background, soft even light, photorealistic.`
}
