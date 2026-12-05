import type { ActionCtx } from '../_generated/server'
import { internal } from '../_generated/api'
import { getPaymentProvider } from './payments'

interface RazorpayWebhookPayload {
  event?: string
  payload?: {
    payment?: {
      entity?: {
        id?: string
        order_id?: string
        error_description?: string
      }
    }
  }
}

export async function handleRazorpayWebhook(
  ctx: Pick<ActionCtx, 'runMutation'>,
  request: Request,
): Promise<Response> {
  const signature = request.headers.get('X-Razorpay-Signature') ?? ''
  const rawBody = await request.text()

  const provider = getPaymentProvider('razorpay')
  const valid = await provider.verifyWebhookSignature(rawBody, signature)
  if (!valid) {
    return Response.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  let body: RazorpayWebhookPayload
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookPayload
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const entity = body.payload?.payment?.entity
  const orderId = entity?.order_id
  const paymentId = entity?.id

  if (
    (body.event === 'payment.captured' || body.event === 'order.paid') &&
    orderId &&
    paymentId
  ) {
    const credited: boolean = await ctx.runMutation(
      internal.billing.applyPayment,
      {
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
      },
    )
    return Response.json({ ok: true, credited }, { status: 200 })
  }

  if (body.event === 'payment.failed' && orderId) {
    await ctx.runMutation(internal.billing.markFailed, {
      razorpayOrderId: orderId,
      reason: entity.error_description ?? 'Payment failed',
    })
    return Response.json({ ok: true, failed: true }, { status: 200 })
  }

  return Response.json({ ok: true, ignored: true }, { status: 200 })
}
