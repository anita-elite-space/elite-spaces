import { z } from 'zod';

/** "baner road" -> "Baner Road"; "MG Road" stays "MG Road" (only first letters are raised). Spaces squeezed. */
export function tidyPlaceName(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s(-])(\p{Ll})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** City or area name typed by an owner or admin: letters, digits, spaces and . , ' ( ) - / & only. */
export const placeName = (max: number) =>
  z
    .string()
    .trim()
    .min(2, 'Enter at least 2 letters')
    .max(max)
    .regex(/^[\p{L}\p{M}0-9 .,'()\-/&]+$/u, 'Use letters, numbers and spaces only')
    .transform(tidyPlaceName);
