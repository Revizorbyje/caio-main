import { describe, expect, it, vi } from 'vitest'
import {
  proxyChatRequest,
  resolveConvexChatEndpoint,
} from './chat-gateway'

describe('chat BFF gateway', () => {
  it('resolves Convex site endpoint from env', () => {
    expect(
      resolveConvexChatEndpoint({
        VITE_CONVEX_SITE_URL: 'https://demo.convex.site/',
      }),
    ).toBe('https://demo.convex.site/api/chat')

    expect(
      resolveConvexChatEndpoint({
        VITE_CONVEX_URL: 'https://demo.convex.cloud',
      }),
    ).toBe('https://demo.convex.site/api/chat')
  })

  it('rejects requests without Bearer Authorization', async () => {
    const req = new Request('http://localhost/api/chat', {
      method: 'POST',
      body: JSON.stringify({}),
    })
    const res = await proxyChatRequest(req, vi.fn(), {
      VITE_CONVEX_SITE_URL: 'https://demo.convex.site',
    })
    expect(res.status).toBe(401)
  })

  it('rejects malformed JSON or invalid schema payloads with 400', async () => {
    const badJsonReq = new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok_123' },
      body: '{not-json',
    })
    const badJsonRes = await proxyChatRequest(badJsonReq, vi.fn(), {
      VITE_CONVEX_SITE_URL: 'https://demo.convex.site',
    })
    expect(badJsonRes.status).toBe(400)

    const emptyMsgsReq = new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok_123' },
      body: JSON.stringify({
        workspaceId: 'ws_1',
        conversationId: 'conv_1',
        messages: [],
      }),
    })
    const emptyMsgsRes = await proxyChatRequest(emptyMsgsReq, vi.fn(), {
      VITE_CONVEX_SITE_URL: 'https://demo.convex.site',
    })
    expect(emptyMsgsRes.status).toBe(400)
  })

  it('forwards valid authenticated requests to Convex and streams response', async () => {
    const mockFetch = vi.fn(
      async () => new Response('stream-chunk', { status: 200 }),
    )
    const req = new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok_123' },
      body: JSON.stringify({
        workspaceId: 'ws_1',
        conversationId: 'conv_1',
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'Hi' }] }],
      }),
    })

    const res = await proxyChatRequest(req, mockFetch, {
      VITE_CONVEX_SITE_URL: 'https://demo.convex.site',
    })

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('stream-chunk')
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch).toHaveBeenCalledWith(
      'https://demo.convex.site/api/chat',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok_123',
        },
      }),
    )
  })
})
