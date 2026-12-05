import {
  BookOpenText,
  CheckCircle2,
  Lightbulb,
  PhoneCall,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  CONSULTING_NAME,
  CONSULTING_PHONE,
  CONSULTING_WHATSAPP_URL,
} from '@/lib/consulting'
import { cn } from '@/lib/utils'
import { ScoreGauge, barTone, scoreTone } from './score-gauge'

export interface AuditVersionView {
  version: number
  status: string
  overallScore: number
  createdAt: number
  consultingNeed?: string
  sectionScores: Array<{
    section: string
    score: number
    rationale: string
  }>
  strengths: Array<string>
  weaknesses: Array<string>
  recommendations: Array<string>
  citations: Array<{
    documentTitle: string
    excerpt: string
  }>
}

export function AuditReportView({ version }: { version: AuditVersionView }) {
  return (
    <>
      {/* Score header */}
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <Card className="rounded-2xl">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Overall</CardTitle>
            <Badge variant={version.status === 'current' ? 'default' : 'outline'}>
              v{version.version} · {version.status}
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-2">
              <span
                className={cn(
                  'display-title text-6xl font-bold',
                  scoreTone(version.overallScore),
                )}
              >
                {Math.round(version.overallScore)}
              </span>
              <span className="pb-2 text-sm text-muted-foreground">/ 100</span>
            </div>
            <ScoreGauge score={version.overallScore} />
            <p className="mt-3 text-xs text-muted-foreground">
              Generated {new Date(version.createdAt).toLocaleString()}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle>Section scores</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {version.sectionScores.map((section) => (
              <div key={section.section}>
                <div className="mb-1 flex items-baseline justify-between gap-4">
                  <span className="text-sm font-medium">{section.section}</span>
                  <span
                    className={cn(
                      'text-sm font-bold',
                      scoreTone(section.score),
                    )}
                  >
                    {Math.round(section.score)}
                  </span>
                </div>
                <div className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn('h-full rounded-full', barTone(section.score))}
                    style={{ width: `${section.score}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {section.rationale}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Findings */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="rounded-2xl">
          <CardHeader className="flex flex-row items-center gap-2">
            <CheckCircle2 className="text-emerald-500" size={16} />
            <CardTitle className="text-base">Strengths</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm">
              {version.strengths.map((item, index) => (
                <li className="flex gap-2" key={index}>
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-500" />
                  {item}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="flex flex-row items-center gap-2">
            <XCircle className="text-destructive" size={16} />
            <CardTitle className="text-base">Weaknesses</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm">
              {version.weaknesses.map((item, index) => (
                <li className="flex gap-2" key={index}>
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-destructive" />
                  {item}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="flex flex-row items-center gap-2">
            <Lightbulb className="text-amber-500" size={16} />
            <CardTitle className="text-base">Recommendations</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm">
              {version.recommendations.map((item, index) => (
                <li className="flex gap-2" key={index}>
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-amber-500" />
                  {item}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Consulting */}
      <Card className="rounded-2xl border-primary/30 bg-primary/5">
        <CardHeader className="flex flex-row items-center gap-2">
          <PhoneCall className="text-primary" size={16} />
          <CardTitle className="text-base">
            Where expert consulting would help
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-2xl text-sm text-muted-foreground">
            {version.consultingNeed ??
              'A focused session with a consultant can turn the weakest findings above into a concrete action plan for the next quarter.'}
          </p>
          <a
            className="no-underline"
            href={CONSULTING_WHATSAPP_URL}
            rel="noreferrer"
            target="_blank"
          >
            <Button>
              <PhoneCall className="mr-2" size={15} />
              Talk to {CONSULTING_NAME} · {CONSULTING_PHONE}
            </Button>
          </a>
        </CardContent>
      </Card>

      {version.citations.length > 0 ? (
        <Card className="rounded-2xl">
          <CardHeader className="flex flex-row items-center gap-2">
            <BookOpenText className="text-primary" size={16} />
            <CardTitle className="text-base">Sources</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 sm:grid-cols-2">
              {version.citations.map((citation, index) => (
                <li
                  className="rounded-xl border border-border bg-background/50 p-3"
                  key={index}
                >
                  <p className="mb-1 text-xs font-semibold">
                    {citation.documentTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    “{citation.excerpt}”
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  )
}
