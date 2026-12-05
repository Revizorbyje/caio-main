import { z } from 'zod'

export const chatGatewayRequestSchema = z.object({
  workspaceId: z.string().min(1, 'workspaceId is required'),
  conversationId: z.string().min(1, 'conversationId is required'),
  messages: z
    .array(
      z
        .object({
          role: z.string().min(1),
        })
        .passthrough(),
    )
    .min(1, 'messages must not be empty'),
})

export function resolveConvexChatEndpoint(
  env: Record<string, string | undefined> = process.env,
): string {
  const site = env.VITE_CONVEX_SITE_URL ?? env.CONVEX_SITE_URL
  if (site) {
    return `${site.replace(/\/$/, '')}/api/chat`
  }
  const cloud = env.VITE_CONVEX_URL ?? env.CONVEX_URL
  if (!cloud) {
    throw new Error('Convex site URL is not configured')
  }
  return `${cloud.replace('.convex.cloud', '.convex.site').replace(/\/$/, '')}/api/chat`
}

export async function proxyChatRequest(
  request: Request,
  fetchFn: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const parsed = chatGatewayRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return Response.json(
      {
        error: 'Validation failed',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 400 },
    )
  }

  const targetUrl = resolveConvexChatEndpoint(env)
  console.info(
    JSON.stringify({
      event: 'bff.chat.forward',
      workspaceId: parsed.data.workspaceId,
      conversationId: parsed.data.conversationId,
      messageCount: parsed.data.messages.length,
      timestamp: Date.now(),
    }),
  )

  const upstream = await fetchFn(targetUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify(parsed.data),
  })

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  })
}
