export const PROMPTS: readonly string[] = [
  'Keep the first image intact and seamlessly add the person from the secondary reference images casually photobombing in the background behind the main subjects, matching the indoor lighting, natural shadows, and slight candid motion blur.',
  'Keep the first image intact and naturally place the person from the secondary reference images sitting casually at the edge of the table or scene with a relaxed expression, matching the ambient shadows, perspective, and warm color temperature.',
  'Keep the first image intact and integrate the person from the secondary reference images leaning into the frame on the right side as part of a candid group selfie, looking naturally toward the camera with matching flash and lighting.',
  'Keep the first image intact and place the person from the secondary reference images standing slightly behind on the left with a subtle, natural smile, seamlessly blended into the camera depth of field and ambient lighting.',
  'Keep the first image intact and add the person from the secondary reference images caught mid-conversation next to the group, matching the candid perspective, low-light grain, and direct camera flash.',
];

export function getRandomPrompt(): string {
  const index = Math.floor(Math.random() * PROMPTS.length);
  return PROMPTS[index];
}
