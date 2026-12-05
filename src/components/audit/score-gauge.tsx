import { cn } from '@/lib/utils'

export function scoreTone(score: number) {
  if (score >= 75) return 'text-emerald-600 dark:text-emerald-400'
  if (score >= 50) return 'text-amber-600 dark:text-amber-400'
  return 'text-destructive'
}

export function barTone(score: number) {
  if (score >= 75) return 'bg-emerald-500'
  if (score >= 50) return 'bg-amber-500'
  return 'bg-destructive'
}

function gaugeTone(score: number) {
  if (score >= 75) return 'stroke-emerald-500'
  if (score >= 50) return 'stroke-amber-500'
  return 'stroke-destructive'
}

// Semicircle meter for the overall score. Single value + reserved status
// hues; the number above it stays in text ink.
export function ScoreGauge({ score }: { score: number }) {
  const value = Math.max(0, Math.min(100, score))
  return (
    <svg
      aria-label={`Overall score ${Math.round(value)} out of 100`}
      className="mt-4 w-full max-w-[210px]"
      role="img"
      viewBox="0 0 200 112"
    >
      <path
        className="stroke-muted"
        d="M 16 104 A 84 84 0 0 1 184 104"
        fill="none"
        pathLength={100}
        strokeLinecap="round"
        strokeWidth={12}
      />
      <path
        className={cn('transition-all duration-700', gaugeTone(value))}
        d="M 16 104 A 84 84 0 0 1 184 104"
        fill="none"
        pathLength={100}
        strokeDasharray={`${Math.max(value, 0.5)} 100`}
        strokeLinecap="round"
        strokeWidth={12}
      />
      <text
        className="fill-muted-foreground"
        fontSize={10}
        textAnchor="middle"
        x={16}
        y={111.5}
      >
        0
      </text>
      <text
        className="fill-muted-foreground"
        fontSize={10}
        textAnchor="middle"
        x={184}
        y={111.5}
      >
        100
      </text>
    </svg>
  )
}
