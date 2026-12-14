const RELATIONS = new Set(['owner', 'businessUnit', 'controls', 'trajectories', 'objectives', 'interactions', 'interactedBy', 'correlations', 'correlatedWith', 'aggregations'])

/**
 * The edit dialogs send back the whole record they were given, including nested
 * relations. Prisma rejects those on update, so keep only plain column values.
 */
export function scalarFields(data: Record<string, any>): any {
  const { id, createdAt, updatedAt, ...rest } = data ?? {}
  return Object.fromEntries(Object.entries(rest).filter(([k, v]) => !RELATIONS.has(k) && (v === null || typeof v !== 'object')))
}
