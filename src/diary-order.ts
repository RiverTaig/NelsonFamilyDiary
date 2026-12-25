export function orderPhotos<T extends { is_scan: boolean; created_at: string }>(
  photos: T[],
): T[] {
  return [...photos].sort(
    (a, b) =>
      Number(a.is_scan) - Number(b.is_scan) ||
      a.created_at.localeCompare(b.created_at),
  );
}
