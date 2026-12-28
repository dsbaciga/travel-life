// Order matters: Edge and Opera also say "Chrome", and Chrome also says "Safari".
const BROWSERS: Array<[RegExp, string]> = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const SYSTEMS: Array<[RegExp, string]> = [
  [/Android/, 'Android'],
  [/iPhone|iPad/, 'iOS'],
  [/CrOS/, 'ChromeOS'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'Mac'],
  [/Linux/, 'Linux'],
];

const match = (table: Array<[RegExp, string]>, userAgent: string): string | undefined =>
  table.find(([pattern]) => pattern.test(userAgent))?.[1];

/**
 * A name a person would recognise for the browser they are using, such as
 * "Chrome on Windows", for lists of connected browsers.
 *
 * @param userAgent - Usually `navigator.userAgent`
 */
export function describeBrowser(userAgent: string): string {
  const browser = match(BROWSERS, userAgent) ?? 'Browser';
  const system = match(SYSTEMS, userAgent);
  return system ? `${browser} on ${system}` : browser;
}
