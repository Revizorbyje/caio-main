import type { Id } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'

/** Marks all current audit versions in a workspace as outdated after corpus changes. */
export async function invalidateCurrentAudits(
  ctx: MutationCtx,
  workspaceId: Id<'workspaces'>,
) {
  const currentAudits = await ctx.db
    .query('auditVersions')
    .withIndex('by_workspace_status', (q) =>
      q.eq('workspaceId', workspaceId).eq('status', 'current'),
    )
    .take(100)

  await Promise.all(
    currentAudits.map((audit) =>
      ctx.db.patch(audit._id, { status: 'outdated' }),
    ),
  )
}
