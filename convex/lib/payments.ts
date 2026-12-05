export interface CreateOrderInput {
  amountPaise: number
  currency: string
  receipt: string
  workspaceId: string
}

export interface CreateOrderResult {
  orderId: string
  publicKeyId: string
}

export interface VerifyClientSignatureInput {
  orderId: string
  paymentId: string
  signature: string
}

export interface PaymentProvider {
  readonly name: 'razorpay'
  createOrder: (input: CreateOrderInput) => Promise<CreateOrderResult>
  verifyClientSignature: (input: VerifyClientSignatureInput) => Promise<boolean>
  verifyWebhookSignature: (rawBody: string, signature: string) => Promise<boolean>
}

export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(message),
  )
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function razorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID
  const keySecret = process.env.RAZORPAY_KEY_SECRET
  if (!keyId || !keySecret) {
    throw new Error(
      'Payments are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the Convex deployment.',
    )
  }
  return { keyId, keySecret }
}

class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = 'razorpay' as const

  async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
    const { keyId, keySecret } = razorpayKeys()

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        notes: { workspaceId: input.workspaceId },
      }),
    })

    if (!response.ok) {
      const detail = await response.text()
      console.error('Razorpay order creation failed', response.status, detail)
      throw new Error('Could not start the payment. Please try again.')
    }

    const order = (await response.json()) as { id: string }
    return { orderId: order.id, publicKeyId: keyId }
  }

  async verifyClientSignature(
    input: VerifyClientSignatureInput,
  ): Promise<boolean> {
    const { keySecret } = razorpayKeys()
    const expected = await hmacSha256Hex(
      keySecret,
      `${input.orderId}|${input.paymentId}`,
    )
    return timingSafeEqual(expected, input.signature)
  }

  async verifyWebhookSignature(
    rawBody: string,
    signature: string,
  ): Promise<boolean> {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!webhookSecret || !signature) return false
    const expected = await hmacSha256Hex(webhookSecret, rawBody)
    return timingSafeEqual(expected, signature)
  }
}

export function getPaymentProvider(
  _provider: 'razorpay' = 'razorpay',
): PaymentProvider {
  return new RazorpayPaymentProvider()
}
