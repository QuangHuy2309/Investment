// Which sections are shown. Storing the hidden ones keeps a section added later visible.
export function shownSections(enabled, hidden) {
  const shown = enabled.filter((id) => !hidden?.includes(id));
  return shown.length ? shown : enabled;
}
