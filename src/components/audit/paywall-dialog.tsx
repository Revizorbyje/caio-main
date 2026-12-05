import { useState } from 'react'
import { useAction } from 'convex/react'
import { Loader2, X } from 'lucide-react'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { loadRazorpay, openRazorpayCheckout } from '@/lib/razorpay'

export function PaywallDialog({
  workspaceId,
  amountPaise,
  credits,
  onClose,
  onPurchased,
}: {
  workspaceId: Id<'workspaces'>
  amountPaise: number
  credits: number
  onClose: () => void
  onPurchased: () => void
}) {
  const createOrder = useAction(api.billing.createOrder)
  const verifyPayment = useAction(api.billing.verifyPayment)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rupees = Math.round(amountPaise / 100)

  async function handleBuy() {
    setPaying(true)
    setError(null)
    try {
      await loadRazorpay()
      const order = await createOrder({ workspaceId })
      const checkout = openRazorpayCheckout({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'CAIO',
        description: `${order.credits} business reports`,
        handler: (response) => {
          void verifyPayment({
            workspaceId,
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          })
            .then(() => onPurchased())
            .catch(() => {
              setError(
                'We could not verify the payment. If you were charged, contact support — nothing was lost.',
              )
              setPaying(false)
            })
        },
        modal: { ondismiss: () => setPaying(false) },
      })
      checkout.on('payment.failed', (response) => {
        setError(
          response.error.description ?? 'Payment failed. Please try again.',
        )
        setPaying(false)
      })
      checkout.open()
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Could not start payment',
      )
      setPaying(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="display-title text-lg font-bold">
              Get more reports
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              You've used your included reports. Top up to keep auditing.
            </p>
          </div>
          <button
            aria-label="Close"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </div>

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex items-end gap-1.5">
            <span className="display-title text-4xl font-bold">₹{rupees}</span>
            <span className="pb-1 text-sm text-muted-foreground">
              / {credits} reports
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            One-time purchase · UPI, cards, and netbanking via Razorpay
          </p>
        </div>

        {error ? (
          <p className="mt-3 text-xs text-destructive">{error}</p>
        ) : null}

        <div className="mt-4 flex gap-2">
          <Button
            className="flex-1"
            disabled={paying}
            onClick={() => void handleBuy()}
          >
            {paying ? (
              <Loader2 className="mr-2 animate-spin" size={15} />
            ) : null}
            {paying ? 'Processing…' : `Pay ₹${rupees}`}
          </Button>
          <Button onClick={onClose} variant="secondary">
            Not now
          </Button>
        </div>
      </div>
    </div>
  )
}
