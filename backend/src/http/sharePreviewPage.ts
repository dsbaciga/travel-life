/**
 * Minimal server-rendered HTML for link previews of a public trip share.
 *
 * Chat apps and social networks fetch a shared link without running JavaScript, so the SPA at
 * /share/:token shows them nothing. The web server sends those crawlers (by User-Agent) here
 * instead; people still get the SPA. The page carries Open Graph and Twitter tags only: the
 * title, the dates and a cover image that is streamed through the public photo route. It is
 * `noindex`, and every interpolated value is HTML-escaped.
 */

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export interface SharePreviewData {
  title: string;
  /** Date-only strings (YYYY-MM-DD) as stored on the trip. */
  startDate: string | null;
  endDate: string | null;
  /** Absolute URL of the public page. */
  pageUrl: string;
  /** Absolute URL of a public photo route, or null to leave the image out. */
  imageUrl: string | null;
}

const SITE_NAME = 'Travel Life';

/** Format a calendar date (UTC-midnight date column) without any timezone shift. */
const formatDay = (isoDate: string): string =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`)
  );

export const describeDates = (startDate: string | null, endDate: string | null): string => {
  if (startDate && endDate && startDate !== endDate) return `${formatDay(startDate)} to ${formatDay(endDate)}`;
  if (startDate || endDate) return formatDay((startDate ?? endDate) as string);
  return '';
};

const head = (inner: string): string =>
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n` +
  `<meta name="robots" content="noindex, nofollow">\n${inner}\n</head>`;

/** One identical body for an unknown, malformed or disabled token. */
export const renderSharePreviewNotFound = (): string =>
  `${head(`<title>${SITE_NAME}</title>`)}\n<body><p>This shared trip is not available.</p></body>\n</html>\n`;

export const renderSharePreview = (data: SharePreviewData): string => {
  const title = escapeHtml(data.title);
  const dates = describeDates(data.startDate, data.endDate);
  const description = escapeHtml(dates ? `${dates}. A trip shared on ${SITE_NAME}.` : `A trip shared on ${SITE_NAME}.`);
  const url = escapeHtml(data.pageUrl);
  const image = data.imageUrl ? escapeHtml(data.imageUrl) : null;

  const tags = [
    `<title>${title} | ${SITE_NAME}</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
  ];
  if (image) {
    tags.push(`<meta property="og:image" content="${image}">`, `<meta name="twitter:image" content="${image}">`);
  }

  return `${head(tags.join('\n'))}\n<body><p><a href="${url}">${title}</a></p></body>\n</html>\n`;
};
