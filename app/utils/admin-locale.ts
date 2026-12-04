/** Cookie of the language chosen in the back office (see plugins/admin-locale.client.ts). */
export const ADMIN_LOCALE_COOKIE = 'mz-admin-locale'

/**
 * Languages of the back-office interface (the ones whose strings file carries the `admin` block).
 * The admin stays in these; languages added for the public site only (es, de) are not offered.
 */
export const ADMIN_UI_LOCALES: readonly string[] = ['fr', 'en', 'ar']
