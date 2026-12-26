/**
 * Splits the printed backup key into its groups of four, dropping the hyphens.
 * The final group may be shorter. Empty groups are removed. A plain module, so
 * the screens of both looks can show the key the same way.
 */
export function keyGroups(keyText: string): string[] {
  return keyText.split("-").filter((group) => group.length > 0);
}
