// Reads the question fields from the static markup of the Questions screen.

/** The text of every question field, in row order, escaped as in the markup. */
export function questionValues(html: string): string[] {
  return [...html.matchAll(/<textarea[^>]*name="question-\d"[^>]*>([^<]*)<\/textarea>/g)].map(
    ([, text = ""]) => text,
  );
}
