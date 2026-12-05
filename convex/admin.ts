import { ConvexError, v } from 'convex/values'
import { internalMutation, mutation, query } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import { getAuthUserId } from '@convex-dev/auth/server'
import { adjustCredits } from './lib/credits'

async function requirePlatformAdmin(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx)
  if (!userId) throw new ConvexError('NOT_AUTHENTICATED')
  const user = await ctx.db.get(userId)
  if (!user || user.platformRole !== 'admin') {
    throw new ConvexError('NOT_ADMIN')
  }
  return user
}

export const setPlatformRole = internalMutation({
  args: {
    userId: v.id('users'),
    platformRole: v.optional(v.literal('admin')),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, { platformRole: args.platformRole })
  },
})

// ── Users ──────────────────────────────────────────────────────────────────

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx)
    const users = await ctx.db.query('users').order('desc').take(500)
    const result = await Promise.all(
      users.map(async (u) => {
        const memberships = await ctx.db
          .query('memberships')
          .withIndex('by_user', (q) => q.eq('userId', u._id))
          .take(100)
        return { ...u, workspaceCount: memberships.length }
      }),
    )
    return result
  },
})

// ── Workspaces ─────────────────────────────────────────────────────────────

export const listWorkspaces = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx)
    const workspaces = await ctx.db.query('workspaces').order('desc').take(200)
    const result = await Promise.all(
      workspaces.map(async (ws) => {
        const owner = await ctx.db.get(ws.ownerUserId)
        const docCount = (
          await ctx.db
            .query('documents')
            .withIndex('by_workspace', (q) => q.eq('workspaceId', ws._id))
            .take(500)
        ).length
        const auditCount = (
          await ctx.db
            .query('audits')
            .withIndex('by_workspace', (q) => q.eq('workspaceId', ws._id))
            .take(500)
        ).length
        const creditAccount = await ctx.db
          .query('creditAccounts')
          .withIndex('by_workspace', (q) => q.eq('workspaceId', ws._id))
          .unique()
        return {
          ...ws,
          ownerEmail: owner?.email ?? '—',
          ownerName: owner?.name ?? '—',
          docCount,
          auditCount,
          credits: creditAccount?.balance ?? 1,
        }
      }),
    )
    return result
  },
})

// ── Payments & ledger ──────────────────────────────────────────────────────

export const listPayments = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx)
    const payments = await ctx.db.query('payments').order('desc').take(300)
    const result = await Promise.all(
      payments.map(async (p) => {
        const user = await ctx.db.get(p.userId)
        const ws = await ctx.db.get(p.workspaceId)
        return {
          ...p,
          userEmail: user?.email ?? '—',
          workspaceName: ws?.name ?? '—',
        }
      }),
    )
    return result
  },
})

// ── Grant credits ──────────────────────────────────────────────────────────

export const grantCredits = mutation({
  args: {
    workspaceId: v.id('workspaces'),
    credits: v.number(),
  },
  handler: async (ctx, args) => {
    const adminUser = await requirePlatformAdmin(ctx)
    await adjustCredits(ctx, {
      workspaceId: args.workspaceId,
      delta: args.credits,
      reason: 'purchase',
      userId: adminUser._id,
    })
    return { ok: true }
  },
})

// ── Invites ────────────────────────────────────────────────────────────────

export const listInvites = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx)
    const users = await ctx.db.query('users').order('desc').take(500)
    return users.map((u) => ({
      _id: u._id,
      email: u.email ?? '—',
      name: u.name ?? '—',
      createdAt: u.createdAt ?? 0,
    }))
  },
})

// ── Admin workspace top-up ─────────────────────────────────────────────────

export const topUpAdminWorkspace = mutation({
  args: { workspaceId: v.id('workspaces') },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx)
    const creditAccount = await ctx.db
      .query('creditAccounts')
      .withIndex('by_workspace', (q) => q.eq('workspaceId', args.workspaceId))
      .unique()
    const current = creditAccount?.balance ?? 1
    const delta = 9999 - current
    if (delta <= 0) return { ok: true, balance: current }
    await adjustCredits(ctx, {
      workspaceId: args.workspaceId,
      delta,
      reason: 'purchase',
    })
    return { ok: true, balance: 9999 }
  },
})
