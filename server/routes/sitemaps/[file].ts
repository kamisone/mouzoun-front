/** Former per-type files (`/sitemaps/pages.xml`): the files are now per language, listed in the index. */
export default defineEventHandler(event => sendRedirect(event, '/sitemap.xml', 301))
