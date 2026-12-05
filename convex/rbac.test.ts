/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import schema from './schema'

const modules = import.meta.glob('./**/*.ts')

describe('workspace RBAC and tenant isolation', () => {
  it('denies unauthenticated access to workspaces.listMine', async () => {
    const t = convexTest(schema, modules)
    await expect(t.query(api.workspaces.listMine, {})).rejects.toThrow(
      'Authentication required',
    )
  })

  it('isolates workspace documents and notes across tenants', async () => {
    const t = convexTest(schema, modules)

    const { userAId, userBId, wsAId, wsBId } = await t.run(async (ctx) => {
      const now = Date.now()
      const userAId = await ctx.db.insert('users', {
        email: 'a@example.com',
        name: 'User A',
        createdAt: now,
        updatedAt: now,
      })
      const userBId = await ctx.db.insert('users', {
        email: 'b@example.com',
        name: 'User B',
        createdAt: now,
        updatedAt: now,
      })

      const wsAId = await ctx.db.insert('workspaces', {
        uuid: 'ws-a',
        name: 'Workspace A',
        slug: 'ws-a',
        ownerUserId: userAId,
        createdAt: now,
        updatedAt: now,
      })
      const wsBId = await ctx.db.insert('workspaces', {
        uuid: 'ws-b',
        name: 'Workspace B',
        slug: 'ws-b',
        ownerUserId: userBId,
        createdAt: now,
        updatedAt: now,
      })

      await ctx.db.insert('memberships', {
        uuid: 'm-a',
        workspaceId: wsAId,
        userId: userAId,
        role: 'owner',
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('memberships', {
        uuid: 'm-b',
        workspaceId: wsBId,
        userId: userBId,
        role: 'owner',
        createdAt: now,
        updatedAt: now,
      })

      return { userAId, userBId, wsAId, wsBId }
    })

    const asA = t.withIdentity({ subject: `${userAId}|sess-a` })
    const asB = t.withIdentity({ subject: `${userBId}|sess-b` })

    const docsA = await asA.query(api.documents.list, { workspaceId: wsAId })
    expect(docsA).toEqual([])

    await expect(
      asA.query(api.documents.list, { workspaceId: wsBId }),
    ).rejects.toThrow('Workspace access denied')

    await expect(
      asB.mutation(api.notes.create, {
        workspaceId: wsAId,
        title: 'Cross-tenant note',
        content: 'Should fail',
      }),
    ).rejects.toThrow('Workspace access denied')
  })

  it('enforces member vs admin role boundaries', async () => {
    const t = convexTest(schema, modules)

    const { memberId, adminId, wsId } = await t.run(async (ctx) => {
      const now = Date.now()
      const memberId = await ctx.db.insert('users', {
        email: 'member@example.com',
        createdAt: now,
        updatedAt: now,
      })
      const adminId = await ctx.db.insert('users', {
        email: 'admin@example.com',
        createdAt: now,
        updatedAt: now,
      })
      const wsId = await ctx.db.insert('workspaces', {
        uuid: 'ws-1',
        name: 'Team WS',
        slug: 'team-ws',
        ownerUserId: adminId,
        createdAt: now,
        updatedAt: now,
      })

      await ctx.db.insert('memberships', {
        uuid: 'm-member',
        workspaceId: wsId,
        userId: memberId,
        role: 'member',
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('memberships', {
        uuid: 'm-admin',
        workspaceId: wsId,
        userId: adminId,
        role: 'admin',
        createdAt: now,
        updatedAt: now,
      })

      return { memberId, adminId, wsId }
    })

    const asMember = t.withIdentity({ subject: `${memberId}|sess-m` })
    const asAdmin = t.withIdentity({ subject: `${adminId}|sess-a` })

    // Member can read documents list
    expect(await asMember.query(api.documents.list, { workspaceId: wsId })).toEqual(
      [],
    )

    // Member cannot create notes or request upload URLs (requires admin)
    await expect(
      asMember.mutation(api.notes.create, {
        workspaceId: wsId,
        title: 'Unauthorized',
        content: 'Nope',
      }),
    ).rejects.toThrow('Insufficient workspace permissions')

    await expect(
      asMember.mutation(api.documents.generateUploadUrl, { workspaceId: wsId }),
    ).rejects.toThrow('Insufficient workspace permissions')

    // Admin can create notes
    const noteId = await asAdmin.mutation(api.notes.create, {
      workspaceId: wsId,
      title: 'Allowed',
      content: 'Admin content',
    })
    expect(noteId).toBeDefined()
  })
})
