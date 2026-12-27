/** An element's z-index from its inline style or Tailwind class (jsdom loads no Tailwind CSS). */
export function zIndexOf(el: HTMLElement): number {
  if (el.style.zIndex) return Number(el.style.zIndex);
  const match = /(?:^|\s)z-\[?(\d+)\]?(?=\s|$)/.exec(el.className);
  if (!match) throw new Error(`No z-index on <${el.tagName.toLowerCase()} class="${el.className}">`);
  return Number(match[1]);
}
