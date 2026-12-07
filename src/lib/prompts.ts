const STRICT_GLOBAL_RULES =
  'CRITICAL RULES: Output ONE single continuous uncropped photograph preserving the exact framing, background, and lighting of the first image. NEVER alter, morph, or replace the faces, eyes, expressions, hair, or bodies of any people already present in the first image. Add ONLY ONE single instance of the man from the secondary reference images (never duplicate him). NEVER create a collage, split-screen, diptych, triptych, grid, border, or rectangular multi-panel composition.';

export const PROMPTS: readonly string[] = [
  `${STRICT_GLOBAL_RULES} Seamlessly place the man from the secondary reference images into the open empty space right next to the existing people in the first image, interacting warmly by casually resting one hand on a person's shoulder and posing naturally toward the camera; if there are no people in the first image, place him standing or sitting naturally inside the empty space interacting with the environment with realistic human body proportions and true-to-scene scale. Match ambient light, shadows, color temperature, and depth of field.`,
  `${STRICT_GLOBAL_RULES} Naturally integrate the man from the secondary reference images in the available space beside the person or group in the first image, leaning in casually with a relaxed smile and an arm around or hand near a shoulder as part of the candid moment; if the first image shows an empty room or space with no people, place him posing naturally within the space with realistic body proportions and believable perspective relative to furniture and surroundings. Match room lighting, shadows, and grain.`,
  `${STRICT_GLOBAL_RULES} Add the man from the secondary reference images standing or sitting in the free space right beside the people in the first image, posing contextually with a friendly natural gesture such as a hand on a shoulder or leaning in together; if the scene in the first image is empty, position him naturally within the environment (leaning on a surface, sitting, or standing comfortably) with accurate, unaltered human proportions. Match exposure, flash or indoor lighting, and realistic shadows.`,
  `${STRICT_GLOBAL_RULES} Composite the man from the secondary reference images into the open area next to the subjects in the first image, interacting naturally in pose and body language (resting a hand lightly on a shoulder or posing close beside them); if no people appear in the first image, integrate him naturally into the empty setting so he interacts contextually with the space around him, preserving completely realistic body proportions. Match color cast, ambient illumination, and lens blur.`,
  `${STRICT_GLOBAL_RULES} Place the man from the secondary reference images directly into the empty space adjacent to the people in the first image, caught mid-pose interacting casually with a hand on a shoulder and looking naturally toward the camera; if the first image depicts an empty space without people, insert him naturally into that space acting contextually with the surroundings with realistic human proportions and scale. Ensure seamless lighting, shadows, and photographic realism.`,
];

export function getRandomPrompt(excludePrompt?: string): string {
  const candidates = excludePrompt
    ? PROMPTS.filter((p) => p !== excludePrompt)
    : PROMPTS;
  const pool = candidates.length > 0 ? candidates : PROMPTS;
  const index = Math.floor(Math.random() * pool.length);
  return pool[index];
}
