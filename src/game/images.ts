import versions from '../data/images.generated.json';

const VERSIONS: Record<string, string> = versions;
const base = import.meta.env.BASE_URL;

/**
 * URL for a file in public/images, e.g. imageUrl('modifiers/plus1.webp').
 * Carries a content hash (?v=…), so the server can let browsers cache it for good
 * and a changed image always gets a new URL.
 */
export function imageUrl(path: string): string {
  const v = VERSIONS[path];
  return `${base}images/${path}${v ? `?v=${v}` : ''}`;
}
