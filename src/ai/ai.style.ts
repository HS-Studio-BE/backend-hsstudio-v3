import type { Lang } from '../blog/blog.types';

// Limits for what the editor can save: enough for a voice, small enough to
// send along with every request
export const MAX_NOTES_LENGTH = 3000;
export const MAX_EXAMPLES = 8;
export const MAX_EXAMPLE_LENGTH = 2000;

export interface WritingStyle {
  notes: string;
  examples: string[];
}

// Until a style is saved: the voice of the blog's own posts (the Pat B
// story), in both languages
export const DEFAULT_STYLES: Record<Lang, WritingStyle> = {
  nl: {
    notes: [
      'Schrijf als de fotograaf zelf, in de ik-vorm, in helder Nederlands zoals in Vlaanderen geschreven. Geen spreektaal.',
      'Korte, concrete zinnen. Wat er gebeurde, wat ik zag en hoe ik het fotografeerde.',
      'Sfeer tonen met details (licht, rook, het publiek, de overgangen), niet met superlatieven. Geen "magisch", "onvergetelijk" of "episch".',
      'Rustig en zelfzeker, af en toe een korte slotzin die blijft hangen.',
      'Gangbare Engelse termen uit de nightlife mogen (back-to-back, booth, line-up, breaks).',
      'Geen uitroeptekens, emoji of hashtags.',
    ].join('\n'),
    examples: [
      'De eerste uren bouwden langzaam op. Ik fotografeerde vooral van achteraan: de lichtbundels door de rook, de silhouetten die nog twijfelden. Rond middernacht kantelde het. De overgangen werden scherper, de breaks korter, en de dansvloer gaf zich gewonnen.',
      'Het laatste uur speelden ze back-to-back. Elke track was een antwoord op de vorige, en het publiek koos telkens kant. Wat overblijft na zo’n avond is niet de setlist, maar de energie in de foto’s. Daar doe ik het voor.',
    ],
  },
  en: {
    notes: [
      'Write as the photographer, in the first person, in clear English. No slang.',
      'Short, concrete sentences. What happened, what I saw and how I shot it.',
      'Show the atmosphere with details (light, haze, the crowd, the transitions), not superlatives. No "magical", "unforgettable" or "epic".',
      'Calm and confident, now and then a short closing line that stays with you.',
      'Common nightlife terms are fine (back-to-back, booth, line-up, breaks).',
      'No exclamation marks, emoji or hashtags.',
    ].join('\n'),
    examples: [
      'The first hours built slowly. I mostly shot from the back: the beams through the haze, the silhouettes still making up their minds. Around midnight it tipped. Transitions got sharper, breaks shorter, and the dance floor gave in.',
      'The last hour they went back-to-back. Every track answered the one before, and the crowd picked a side each time. What stays after a night like this isn’t the setlist but the energy in the photos. That’s what I do it for.',
    ],
  },
};

/** The style part of a prompt: imitate the voice, never the content. */
export function stylePrompt(lang: Lang, style: WritingStyle): string {
  const name = lang === 'nl' ? 'Dutch' : 'English';
  const examples = style.examples.map((example) => `- ${example}`).join('\n');
  return [
    `The owner's writing style in ${name}.`,
    style.notes.trim() ? `Style notes:\n${style.notes.trim()}` : '',
    examples
      ? `Examples of the owner's writing in ${name}. Match their tone, rhythm and word choice; never copy their names, places or events:\n${examples}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
