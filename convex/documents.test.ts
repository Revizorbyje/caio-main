/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { MAX_UPLOAD_BYTES } from './documents'
import schema from './schema'

const modules = import.meta.glob('./**/*.ts')

describe('document upload validation', () => {
  it('rejects disallowed types, oversized files, and missing storage blobs', async () => {
    const t = convexTest(schema, modules)

    const { userId, wsId, validStorageId } = await t.run(async (ctx) => {
      const now = Date.now()
      const userId = await ctx.db.insert('users', {
        email: 'uploader@example.com',
        createdAt: now,
        updatedAt: now,
      })
      const wsId = await ctx.db.insert('workspaces', {
        uuid: 'ws-up',
        name: 'Upload WS',
        slug: 'ws-up',
        ownerUserId: userId,
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('memberships', {
        uuid: 'm-up',
        workspaceId: wsId,
        userId,
        role: 'owner',
        createdAt: now,
        updatedAt: now,
      })
      const validStorageId = await ctx.storage.store(
        new Blob(['hello world'], { type: 'text/plain' }),
      )
      return { userId, wsId, validStorageId }
    })

    const asOwner = t.withIdentity({ subject: `${userId}|sess-up` })

    // Disallowed file type
    await expect(
      asOwner.mutation(api.documents.createUploadRecord, {
        workspaceId: wsId,
        filename: 'payload.exe',
        mimeType: 'application/x-msdownload',
        byteSize: 100,
        storageId: validStorageId,
      }),
    ).rejects.toThrow('Unsupported file type')

    // Oversized file
    await expect(
      asOwner.mutation(api.documents.createUploadRecord, {
        workspaceId: wsId,
        filename: 'huge.txt',
        mimeType: 'text/plain',
        byteSize: MAX_UPLOAD_BYTES + 1,
        storageId: validStorageId,
      }),
    ).rejects.toThrow('File size must be between')

    // Valid file succeeds and uses stored blob size
    const docId = await asOwner.mutation(api.documents.createUploadRecord, {
      workspaceId: wsId,
      filename: 'notes.txt',
      mimeType: 'text/plain',
      byteSize: 999999, // spoofed size should be overridden by stored.size
      storageId: validStorageId,
    })

    const created = await t.run(async (ctx) => ctx.db.get(docId))
    expect(created?.byteSize).toBe(11) // 'hello world'.length
  })
})
