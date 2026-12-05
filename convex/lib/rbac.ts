import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { requireUser } from './auth'

type DbCtx = QueryCtx | MutationCtx
type Role = Doc<'memberships'>['role']

const roleRank: Record<Role, number> = {
  member: 1,
  admin: 2,
  owner: 3,
}

export async function requireMembership(
  ctx: DbCtx,
  workspaceId: Id<'workspaces'>,
  userId: Id<'users'>,
) {
  const membership = await ctx.db
    .query('memberships')
    .withIndex('by_workspace_user', (q) =>
      q.eq('workspaceId', workspaceId).eq('userId', userId),
    )
    .unique()

  if (!membership) {
    throw new Error('Workspace access denied')
  }

  return membership
}

export async function requireRole(
  ctx: DbCtx,
  workspaceId: Id<'workspaces'>,
  userId: Id<'users'>,
  minimumRole: Role,
) {
  const membership = await requireMembership(ctx, workspaceId, userId)

  if (roleRank[membership.role] < roleRank[minimumRole]) {
    throw new Error('Insufficient workspace permissions')
  }

  return membership
}

/** Authenticates the current user and verifies minimum workspace role in one call. */
export async function requireWorkspaceRole(
  ctx: DbCtx,
  workspaceId: Id<'workspaces'>,
  minimumRole: Role,
) {
  const user = await requireUser(ctx)
  const membership = await requireRole(ctx, workspaceId, user._id, minimumRole)
  return { user, membership }
}
