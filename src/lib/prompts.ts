const PRESERVE_AND_SINGLE_FRAME =
  'Edit the first photo as one single continuous candid photograph, keeping every existing person’s face, features, expression, clothing, and the background completely unchanged.';

export const PROMPTS: readonly string[] = [
  `${PRESERVE_AND_SINGLE_FRAME} Add the man shown in the secondary reference images once into the open space right beside the people in the first photo, posing naturally with a casual hand on a shoulder and matching the ambient light and shadows. If there are no people in the first photo, place him naturally inside the empty space with realistic body proportions and true-to-scene scale.`,
  `${PRESERVE_AND_SINGLE_FRAME} Insert the man from the secondary reference images once into the available space next to the person or group in the first photo, leaning in warmly beside them as part of the moment with matching room lighting and perspective. If the first photo shows an empty room or space, place him standing or sitting comfortably in that space with realistic human proportions.`,
  `${PRESERVE_AND_SINGLE_FRAME} Composite the man from the secondary reference images once in the free space adjacent to the subjects in the first photo, posing contextually with a relaxed smile and an arm lightly around a shoulder, matching flash or indoor lighting and natural shadows. If the scene has no people, position him naturally within the surroundings with accurate human proportions.`,
  `${PRESERVE_AND_SINGLE_FRAME} Place the man from the secondary reference images once into the open area right next to the people in the first photo, interacting naturally beside them with a hand on a shoulder and matching color temperature and depth of field. If the first photo depicts an empty space, integrate him naturally into the environment with realistic body proportions and lighting.`,
  `${PRESERVE_AND_SINGLE_FRAME} Add the man from the secondary reference images once standing or sitting beside the people in the first photo in a friendly candid pose, matching the scene’s illumination, lighting falloff, and shadows. If no people appear in the first photo, place him naturally in the open space acting contextually with his surroundings and maintaining realistic body proportions.`,
];

export function getRandomPrompt(excludePrompt?: string): string {
  const candidates = excludePrompt
    ? PROMPTS.filter((p) => p !== excludePrompt)
    : PROMPTS;
  const pool = candidates.length > 0 ? candidates : PROMPTS;
  const index = Math.floor(Math.random() * pool.length);
  return pool[index];
}
