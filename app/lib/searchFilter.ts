// Builds the "any of these columns contains this text" filter for a search box.
//
// The text goes inside quotes: a comma or a bracket in what someone types
// ("Austin, TX") otherwise breaks the whole search and shows no results.

export function containsAny(columns: string[], text: string): string {
  // % and _ mean "anything" in a database search, so they are taken literally.
  const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, '\\$&')}"`;
  return columns.map((c) => `${c}.ilike.${quoted}`).join(',');
}
