/** The id of a `SegmentedControl` tab (`variant="tabs"`), for a panel's `aria-labelledby`. */
export function segmentedTabId(idBase: string, value: string): string {
  return `${idBase}-tab-${value}`;
}

/** The id a panel needs for a `SegmentedControl` tab's `aria-controls` to point at it. */
export function segmentedPanelId(idBase: string, value: string): string {
  return `${idBase}-panel-${value}`;
}
