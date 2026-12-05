import { createFileRoute } from '@tanstack/react-router'
import { proxyChatRequest } from '@/lib/chat-gateway'

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        return await proxyChatRequest(request)
      },
    },
  },
})
