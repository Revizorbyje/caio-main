import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useAction, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { AlertTriangle, BarChart3, Loader2 } from 'lucide-react'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { PageHeader, PageScroll } from '@/components/app/app-shell'
import { AuditReportView } from '@/components/audit/audit-report'
import { PaywallDialog } from '@/components/audit/paywall-dialog'
import { Button } from '@/components/ui/button'

export const Route = createFileRoute('/app/$workspaceId/audit')({
  component: AuditPage,
})

function AuditPage() {
  const { workspaceId } = Route.useParams()
  const wsId = workspaceId as Id<'workspaces'>

  const audits = useQuery(api.audits.list, { workspaceId: wsId })
  const documents = useQuery(api.documents.list, { workspaceId: wsId })
  const notes = useQuery(api.notes.list, { workspaceId: wsId })
  const billing = useQuery(api.billing.status, { workspaceId: wsId })
  const runAudit = useAction(api.ai.runAudit)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPaywall, setShowPaywall] = useState(false)

  const audit = audits?.[0] ?? null
  const version = audit?.latestVersion ?? null
  const readyDocs = documents?.filter((d) => d.status === 'ready').length ?? 0
  const writtenDocs = notes?.length ?? 0
  const hasCorpus = readyDocs > 0 || writtenDocs > 0

  async function handleRun(skipCreditCheck = false) {
    if (!skipCreditCheck && billing && !billing.canRunReport) {
      setShowPaywall(true)
      return
    }
    setRunning(true)
    setError(null)
    try {
      await runAudit({ workspaceId: wsId, auditId: audit?._id })
    } catch (caught) {
      if (caught instanceof ConvexError && caught.data === 'NO_CREDITS') {
        setShowPaywall(true)
      } else {
        setError(caught instanceof Error ? caught.message : 'Audit failed')
      }
    } finally {
      setRunning(false)
    }
  }

  return (
    <>
      <PageHeader
        actions={
          <Button disabled={running || !hasCorpus} onClick={() => void handleRun()}>
            {running ? (
              <Loader2 className="mr-2 animate-spin" size={16} />
            ) : (
              <BarChart3 className="mr-2" size={16} />
            )}
            {running
              ? 'Analyzing…'
              : version
                ? 'Re-run audit'
                : 'Run audit'}
          </Button>
        }
        description="A scored, versioned analysis of your company grounded in your document corpus."
        title="Business Audit"
      />
      <PageScroll>
        <div className="mx-auto max-w-5xl space-y-6">
          {error ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
              {error.includes('OPENROUTER')
                ? 'The AI provider is not configured yet. Set OPENROUTER_API_KEY in the Convex deployment.'
                : error}
            </div>
          ) : null}

          {!hasCorpus ? (
            <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="shrink-0" size={16} />
              Upload or write at least one document before running an audit.
            </div>
          ) : null}

          {version?.status === 'outdated' ? (
            <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="shrink-0" size={16} />
              Documents changed since this audit was generated — the analysis
              below may be stale. Re-run to refresh.
            </div>
          ) : null}

          {!version ? (
            <div className="grid place-items-center rounded-2xl border border-dashed border-border p-16 text-center">
              <div className="max-w-md space-y-3">
                <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
                  <BarChart3 size={26} />
                </div>
                <h2 className="display-title text-xl font-bold">
                  No audit yet
                </h2>
                <p className="text-sm text-muted-foreground">
                  Run your first audit to get scored findings across revenue,
                  strategy, finances, operations, marketing, product, and risk.
                </p>
              </div>
            </div>
          ) : (
            <AuditReportView version={version} />
          )}
        </div>
      </PageScroll>

      {showPaywall ? (
        <PaywallDialog
          amountPaise={billing?.pack.amountPaise ?? 79900}
          credits={billing?.pack.credits ?? 10}
          onClose={() => setShowPaywall(false)}
          onPurchased={() => {
            setShowPaywall(false)
            void handleRun(true)
          }}
          workspaceId={wsId}
        />
      ) : null}
    </>
  )
}
