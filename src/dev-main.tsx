/**
 * Standalone dev entry: run the chat UI in a normal browser tab with mocked Chrome APIs.
 * Use: npm run dev → open http://localhost:5173
 * No extension reload needed; HMR works for UI changes.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import ChatApp from './ChatApp'
import './index.css'

// Mock Chrome extension APIs so ChatApp works outside the extension
const storage: Record<string, unknown> = {}
const mockChrome = {
  storage: {
    local: {
      get: (keys: string | string[] | null, cb: (r: Record<string, unknown>) => void) => {
        const k = keys == null ? Object.keys(storage) : Array.isArray(keys) ? keys : [keys]
        const result: Record<string, unknown> = {}
        k.forEach(key => { if (storage[key] !== undefined) result[key] = storage[key] })
        cb(result)
      },
      set: (obj: Record<string, unknown>, cb?: () => void) => {
        Object.assign(storage, obj)
        cb?.()
      },
      remove: (keys: string | string[], cb?: () => void) => {
        const k = Array.isArray(keys) ? keys : [keys]
        k.forEach(key => delete storage[key])
        cb?.()
      },
    },
  },
  runtime: {
    sendMessage: (msg: { type: string; payload?: { text?: string } }, cb: (r?: unknown) => void) => {
      if (msg.type === 'PARSE_INTENT') {
        // Simulate LLM response so the UI shows a reply
        const text = msg.payload?.text ?? ''
        setTimeout(() => cb({
          actionType: 'chat',
          replyText: `[Dev mock] 已收到: "${text}"。在擴展環境中會呼叫真實 LLM。`,
          requiresConfirmation: false,
        }), 400)
      } else if (cb) cb()
    },
    lastError: null,
  },
}
;(window as unknown as { chrome: typeof mockChrome }).chrome = mockChrome

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <React.StrictMode>
      <ChatApp />
    </React.StrictMode>
  )
}
