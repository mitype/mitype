// Which part of the Wave feed comes next. Kept free of imports so it can be
// tested alone.

/** Videos read from the database at a time. All that pass the filters are shown. */
export const WAVE_BATCH = 20;
/** How many batches one request may read while everything gets filtered out. */
export const WAVE_MAX_BATCHES = 5;

/**
 * Reads batches, newest first, until one has something to show.
 *
 * The next request continues after the last video that was READ, not after the
 * last one shown, so no video is ever skipped and none comes twice. nextCursor
 * is null only when there really are no more videos.
 */
export async function readWaveWindow<T extends { created_at: string }>(
  read: (before: string | null, limit: number) => Promise<T[]>,
  keep: (row: T) => boolean,
  start: string | null,
): Promise<{ rows: T[]; nextCursor: string | null }> {
  let cursor = start;
  for (let i = 0; i < WAVE_MAX_BATCHES; i++) {
    const batch = await read(cursor, WAVE_BATCH);
    const more = batch.length === WAVE_BATCH;
    cursor = more ? batch[batch.length - 1].created_at : null;
    const rows = batch.filter(keep);
    if (rows.length > 0 || !more) return { rows, nextCursor: cursor };
  }
  return { rows: [], nextCursor: cursor };
}
