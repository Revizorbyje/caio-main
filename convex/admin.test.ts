/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import schema from './schema'

const modules = import.meta.glob('./**/*.ts')

describe('platform admin RBAC', () => {
  it('denies unauthenticated and non-admin users', async () => {
    const t = convexTest(schema, modules)

    await expect(t.query(api.admin.listUsers, {})).rejects.toThrow(
      'NOT_AUTHENTICATED',
    )

    const regularUserId = await t.run(async (ctx) => {
      return await ctx.db.insert('users', {
        email: 'user@example.com',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    })

    const asRegular = t.withIdentity({ subject: `${regularUserId}|sess-1` })
    await expect(asRegular.query(api.admin.listUsers, {})).rejects.toThrow(
      'NOT_ADMIN',
    )
    await expect(
      asRegular.query(api.admin.listWorkspaces, {}),
    ).rejects.toThrow('NOT_ADMIN')
  })

  it('allows database-assigned platformRole admin to manage users and credits', async () => {
    const t = convexTest(schema, modules)

    const { adminUserId, wsId } = await t.run(async (ctx) => {
      const now = Date.now()
      const adminUserId = await ctx.db.insert('users', {
        email: 'ops@example.com',
        createdAt: now,
        updatedAt: now,
      })
      const wsId = await ctx.db.insert('workspaces', {
        uuid: 'ws-admin-test',
        name: 'Client WS',
        slug: 'client-ws',
        ownerUserId: adminUserId,
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('creditAccounts', {
        uuid: 'ca-admin-test',
        workspaceId: wsId,
        balance: 1,
        createdAt: now,
        updatedAt: now,
      })
      return { adminUserId, wsId }
    })

    await t.mutation(internal.admin.setPlatformRole, {
      userId: adminUserId,
      platformRole: 'admin',
    })

    const asAdmin = t.withIdentity({ subject: `${adminUserId}|sess-admin` })
    const users = await asAdmin.query(api.admin.listUsers, {})
    expect(users).toHaveLength(1)
    expect(users[0]?.platformRole).toBe('admin')

    const grantResult = await asAdmin.mutation(api.admin.grantCredits, {
      workspaceId: wsId,
      credits: 5,
    })
    expect(grantResult.ok).toBe(true)

    const workspaces = await asAdmin.query(api.admin.listWorkspaces, {})
    expect(workspaces[0]?.credits).toBe(6)
  })
})
