/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { afterEach, describe, expect, it } from 'vitest'
import type { ActionCtx } from './_generated/server'
import { api, internal } from './_generated/api'
import { hmacSha256Hex } from './lib/payments'
import { handleRazorpayWebhook } from './lib/razorpayWebhook'
import schema from './schema'

const modules = import.meta.glob('./**/*.ts')

describe('billing idempotency and credit ledger', () => {
  it('credits workspace exactly once when applyPayment is called multiple times', async () => {
    const t = convexTest(schema, modules)

    const { userId, wsId } = await t.run(async (ctx) => {
      const now = Date.now()
      const userId = await ctx.db.insert('users', {
        email: 'payer@example.com',
        createdAt: now,
        updatedAt: now,
      })
      const wsId = await ctx.db.insert('workspaces', {
        uuid: 'ws-pay',
        name: 'Pay WS',
        slug: 'ws-pay',
        ownerUserId: userId,
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('memberships', {
        uuid: 'm-pay',
        workspaceId: wsId,
        userId,
        role: 'owner',
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('creditAccounts', {
        uuid: 'ca-1',
        workspaceId: wsId,
        balance: 1,
        createdAt: now,
        updatedAt: now,
      })
      return { userId, wsId }
    })

    await t.mutation(internal.billing.recordOrder, {
      workspaceId: wsId,
      userId,
      razorpayOrderId: 'order_123',
      amount: 99900,
      currency: 'INR',
      credits: 10,
    })

    const first = await t.mutation(internal.billing.applyPayment, {
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_456',
    })
    expect(first).toBe(true)

    // Second call (e.g. webhook retry or client verify + webhook race) must be a no-op
    const second = await t.mutation(internal.billing.applyPayment, {
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_456',
    })
    expect(second).toBe(false)

    const account = await t.run(async (ctx) =>
      ctx.db
        .query('creditAccounts')
        .withIndex('by_workspace', (q) => q.eq('workspaceId', wsId))
        .unique(),
    )
    expect(account?.balance).toBe(11)

    const ledgerEntries = await t.run(async (ctx) =>
      ctx.db
        .query('creditLedger')
        .withIndex('by_workspace', (q) => q.eq('workspaceId', wsId))
        .collect(),
    )
    expect(ledgerEntries).toHaveLength(1)
    expect(ledgerEntries[0]?.delta).toBe(10)

    const asUser = t.withIdentity({ subject: `${userId}|sess-pay` })
    const status = await asUser.query(api.billing.status, { workspaceId: wsId })
    expect(status.canRunReport).toBe(true)
  })
})

describe('Razorpay server-to-server webhook', () => {
  const originalSecret = process.env.RAZORPAY_WEBHOOK_SECRET

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.RAZORPAY_WEBHOOK_SECRET
    } else {
      process.env.RAZORPAY_WEBHOOK_SECRET = originalSecret
    }
  })

  it('rejects invalid signatures with 401 and credits idempotently on valid payment.captured', async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_123'
    const t = convexTest(schema, modules)

    const { userId, wsId } = await t.run(async (ctx) => {
      const now = Date.now()
      const uid = await ctx.db.insert('users', {
        email: 'webhook@example.com',
        createdAt: now,
        updatedAt: now,
      })
      const wid = await ctx.db.insert('workspaces', {
        uuid: 'ws-wh',
        name: 'Webhook WS',
        slug: 'ws-wh',
        ownerUserId: uid,
        createdAt: now,
        updatedAt: now,
      })
      await ctx.db.insert('creditAccounts', {
        uuid: 'ca-wh',
        workspaceId: wid,
        balance: 0,
        createdAt: now,
        updatedAt: now,
      })
      return { userId: uid, wsId: wid }
    })

    await t.mutation(internal.billing.recordOrder, {
      workspaceId: wsId,
      userId,
      razorpayOrderId: 'order_wh_1',
      amount: 99900,
      currency: 'INR',
      credits: 10,
    })

    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_1',
            order_id: 'order_wh_1',
          },
        },
      },
    })

    const webhookCtx: Pick<ActionCtx, 'runMutation'> = {
      runMutation: ((fn: any, fnArgs: any) =>
        t.mutation(fn, fnArgs)) as ActionCtx['runMutation'],
    }

    const invalidRes = await handleRazorpayWebhook(
      webhookCtx,
      new Request('https://example.convex.site/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'X-Razorpay-Signature': 'bad-sig' },
        body: rawBody,
      }),
    )
    expect(invalidRes.status).toBe(401)

    const validSig = await hmacSha256Hex('whsec_test_123', rawBody)

    const firstRes = await handleRazorpayWebhook(
      webhookCtx,
      new Request('https://example.convex.site/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'X-Razorpay-Signature': validSig },
        body: rawBody,
      }),
    )
    expect(firstRes.status).toBe(200)
    expect(await firstRes.json()).toEqual({ ok: true, credited: true })

    // Duplicate webhook delivery must be idempotent
    const secondRes = await handleRazorpayWebhook(
      webhookCtx,
      new Request('https://example.convex.site/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'X-Razorpay-Signature': validSig },
        body: rawBody,
      }),
    )
    expect(secondRes.status).toBe(200)
    expect(await secondRes.json()).toEqual({ ok: true, credited: false })

    const account = await t.run(async (ctx) =>
      ctx.db
        .query('creditAccounts')
        .withIndex('by_workspace', (q) => q.eq('workspaceId', wsId))
        .unique(),
    )
    expect(account?.balance).toBe(10)
  })
})
