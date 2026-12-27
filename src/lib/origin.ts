/**
 * The address of the database without what comes after it: Supabase shows it
 * ending in /rest/v1/ in some of its pages, and copied like that nothing answers.
 */
export const originOf = (url: string) => new URL(url.trim()).origin;
