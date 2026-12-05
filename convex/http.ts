import { httpRouter } from 'convex/server'
import { httpAction } from './_generated/server'
import { auth } from './auth'
import { handleChatRequest } from './lib/chatHandler'
import { corsHeaders, isOriginAllowed } from './lib/cors'
import { handleRazorpayWebhook } from './lib/razorpayWebhook'

const http = httpRouter()

auth.addHttpRoutes(http)

http.route({
  path: '/api/chat',
  method: 'OPTIONS',
  handler: httpAction(async (_ctx, request) => {
    if (!isOriginAllowed(request.headers.get('Origin'))) {
      return new Response('Origin not allowed', { status: 403 })
    }
    return new Response(null, { status: 204, headers: corsHeaders(request) })
  }),
})

http.route({
  path: '/api/chat',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    return await handleChatRequest(ctx, request)
  }),
})

http.route({
  path: '/api/webhooks/razorpay',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    return await handleRazorpayWebhook(ctx, request)
  }),
})

export default http
