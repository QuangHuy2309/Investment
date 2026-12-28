// Which sections are shown. Storing the hidden ones keeps a section added later visible.
// US stocks need the user's own key, so they start hidden.
export const HIDDEN_BY_DEFAULT = ['us'];

export function shownSections(enabled, hidden = HIDDEN_BY_DEFAULT) {
  const shown = enabled.filter((id) => !hidden.includes(id));
  return shown.length ? shown : enabled;
}
