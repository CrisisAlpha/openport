# PCS Natural Language Overlay

A Chrome Extension that injects a natural language chat interface into Hong Kong's [Port Community System](https://sys.pcs.gov.hk). Users type requests in any language and the assistant navigates the site, fills forms, and explains every step -- with explicit confirmation before any action.

## Features

- **No API key required (incumbent-friendly)** -- Point the extension at an organisation backend with `/backend https://...`; the backend holds the LLM key and users need no sign-up.
- **LLM-Powered Intent Parsing** -- Use the backend, or bring your own key (Gemini / Qwen / DeepSeek) to understand requests in any language.
- **Document upload & OCR** -- Attach a B/L, invoice, or PDF; the backend can extract structured data (OCR + LLM) and prefill PCS forms after you confirm.
- **Automated Navigation** -- Opens the PCS sidebar, expands dropdown menus, and clicks the correct link.
- **Form Auto-filling** -- Uses parameters from chat or from extracted document data.
- **Persistent Chat** -- Conversation history survives page reloads via `chrome.storage.local`.
- **Safety Rails** -- Never auto-submits. Forms are blocked from submission until you explicitly confirm.

## Quick Start

```bash
npm install
npm run build
```

### Test locally without repackaging

- **UI only (hot reload):** Run `npm run dev:ui` and open **http://localhost:5173**. The chat UI runs in a normal tab with mocked Chrome APIs (messages get a mock reply). Edit `ChatApp.tsx` and see changes instantly; no extension reload.
- **Full extension:** Run `npm run dev` to build the extension in watch mode. Load the `dist` folder in Chrome once; after code changes, click the **Reload** button on the extension card (no need to “Load unpacked” again).

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select the `dist` folder.
3. Navigate to `https://sys.pcs.gov.hk` and refresh the page.
4. Click the large activation button in the center of the page.

## Organisation backend (no user API key)

For port community incumbents, an organisation (e.g. LSCM or your own server) can host a backend so users never need an API key.

1. In the chat, set the backend URL: `/backend https://your-backend.example.com`
2. The extension will send all intent requests to `POST {backend}/parse-intent` and document uploads to `POST {backend}/extract-from-document`.
3. Your backend uses its own LLM/OCR keys and returns the same JSON shapes the extension expects (see **Backend API** below).

The header shows **後端** when a backend is set. Clear with `/backend ` (space only) to switch back to “bring your own key”.

### Backend API

- **POST /parse-intent**  
  Body: `{ "text": string, "history": [{ "role": "user"|"assistant", "text": string }] }`  
  Response: same JSON as the LLM (e.g. `actionType`, `replyText`, `planText`, `requiresConfirmation`, `navTarget`, `params`).

- **POST /extract-from-document**  
  Body: `{ "file": "<base64>", "mimeType": string, "filename": string }`  
  Response: `{ "params": { "Bill of Lading": "...", ... }, "suggestedAction"?: "declare"|"track", "navTarget"?: "中國報關單"|..., "planText"?: string }`.  
  The extension uses `params` and optional `navTarget`/`planText` to show a confirmation plan and then navigate + fill forms.

## Setting Up Your API Key & Choosing an LLM (optional)

If no backend is set, you can use one of three providers with your own key. **Qwen** and **DeepSeek** work well from Hong Kong.

| Provider | Get key | Best for |
|----------|--------|----------|
| **gemini** | [Google AI Studio](https://aistudio.google.com/apikey) | Free tier; may be restricted in HK. |
| **qwen** | [Alibaba Model Studio](https://dashscope.console.aliyun.com/) (use Singapore/international region) | Strong Chinese/Cantonese; works from HK via Singapore endpoint. |
| **deepseek** | [DeepSeek Platform](https://platform.deepseek.com) | OpenAI-compatible API; good multilingual support. |

1. Get an API key from one of the links above.
2. In the chat window, set the key and provider, e.g.:
   - `/key qwen YOUR_DASHSCOPE_KEY` — save Qwen key and switch to Qwen
   - `/key deepseek YOUR_DEEPSEEK_KEY` — save DeepSeek key and switch to DeepSeek
   - `/key gemini YOUR_KEY` — save Gemini key (or `/key YOUR_KEY` for Gemini by default)
3. Switch provider without changing key: `/provider qwen` or `/provider deepseek` or `/provider gemini`.

The current model is shown in the chat header (e.g. **模型: qwen**). Keys are stored locally and only sent to the chosen provider’s API.

> **Security note:** API keys are stored unencrypted in `chrome.storage.local`. Do not use keys with billing enabled. Prefer free-tier keys.

## Usage Examples

- `Track container ABCD1234567`
- `幫我查詢提單 HKG999 的狀態`
- `I want to declare import goods, BL number is TEST123`
- **Upload a document** — Click the paperclip, choose an image or PDF (B/L, invoice); the backend extracts data and suggests a plan to fill PCS forms.
- `Show me alerts` / `有沒有延誤通知？`

## Commands

| Command | Description |
|---------|-------------|
| `/backend [URL]` | Set organisation backend (no API key). Omit URL to clear. Show current: `/backend`. |
| `/key [provider] YOUR_KEY` | Save API key when not using a backend; `gemini`, `qwen`, or `deepseek`. |
| `/provider gemini` / `qwen` / `deepseek` | Switch LLM without changing key. |
| `/clear` | Clear chat history. |

## Project Structure

```
src/
  ChatApp.tsx          -- React chat UI (injected into PCS page)
  content.tsx          -- Content script entry point
  background/index.ts  -- Service worker (Gemini API calls)
  utils/domAutomator.ts -- DOM navigation, form filling, safety rails
manifest.json          -- Chrome Extension manifest v3
```

## License

Open source. Contributions welcome.
