/** Returns a copy in the order set by the admin. */
export function sortByOrder<T extends { readonly order: number }>(
  list: readonly T[],
): T[] {
  return [...list].sort((a, b) => a.order - b.order);
}
