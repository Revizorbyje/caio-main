export function parseAllowedOrigins(
  allowedOriginsEnv = process.env.ALLOWED_ORIGINS,
  siteUrlEnv = process.env.SITE_URL,
): Set<string> {
  const origins = new Set<string>()

  if (allowedOriginsEnv) {
    for (const raw of allowedOriginsEnv.split(',')) {
      const trimmed = raw.trim().replace(/\/$/, '')
      if (trimmed && trimmed !== '*') {
        origins.add(trimmed)
      }
    }
  }

  if (siteUrlEnv) {
    const trimmed = siteUrlEnv.trim().replace(/\/$/, '')
    if (trimmed && trimmed !== '*') {
      origins.add(trimmed)
    }
  }

  return origins
}

export function isOriginAllowed(
  origin: string | null,
  allowedOrigins: Set<string> = parseAllowedOrigins(),
): boolean {
  if (!origin) return true // Same-origin or server-to-server requests without Origin header
  const normalized = origin.trim().replace(/\/$/, '')
  return allowedOrigins.has(normalized)
}

export function corsHeaders(
  request: Request,
  allowedOrigins: Set<string> = parseAllowedOrigins(),
): Record<string, string> {
  const origin = request.headers.get('Origin')
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }

  if (origin) {
    const normalized = origin.trim().replace(/\/$/, '')
    if (allowedOrigins.has(normalized)) {
      headers['Access-Control-Allow-Origin'] = normalized
    }
  }

  return headers
}
