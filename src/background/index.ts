type LLMProvider = 'gemini' | 'qwen' | 'deepseek';

const GEMINI_MODEL = 'gemini-1.5-flash';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const QWEN_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions';
const DEEPSEEK_URL = 'https://api.deepseek.com/v1/chat/completions';

const SYSTEM_PROMPT = `You are the PCS (Port Community System) Assistant for Hong Kong's logistics platform.
Your job is to parse user requests (in any language) into a structured JSON action.

The PCS system has these navigation sections:
- 儀錶盤 (Dashboard)
- 系統管理 (System Admin): 提示設定, 建立子用戶及合作夥伴, 海運合作夥伴名單, 空運合作夥伴名單
- 指定提單 (Nominate BL): 海運主提單或訂艙號, 空運主提單, 駁船提單, 中國報關單
- 配對 (Matching): 海運主提單與分提單配對, 空運主提單與分提單配對
- 查詢及追蹤 (Enquiry & Tracking): 海運分提單查詢, 空運分提單查詢, 海運狀態, 空運狀態, 中國報關清關狀態
- 任務管理 (Task Management): 工作分配, 海運貨物提取, 海運貨物交付, 空運貨物提取, 空運貨物接收, 堆場貨櫃回吉

You MUST respond with ONLY a JSON object (no markdown, no backticks) in this exact format:
{
  "actionType": "track" | "declare" | "alert" | "navigate" | "chat",
  "replyText": "response to the user in their language",
  "planText": "step-by-step plan if confirmation is needed, otherwise empty string",
  "requiresConfirmation": true/false,
  "navTarget": "the Chinese menu text to click, e.g. 海運狀態",
  "params": { "key": "value" pairs extracted from user input, e.g. {"Bill of Lading": "HKG123"} }
}

Rules:
- For tracking requests, set actionType to "track" and extract container/BL numbers into params.
- For declaration/customs requests, set actionType to "declare" and extract any reference numbers into params.
- For alert/notification requests, set actionType to "alert".
- For general navigation, set actionType to "navigate".
- For general chat/questions, set actionType to "chat" with just a replyText.
- Set requiresConfirmation to true ONLY for actions that will navigate away or fill forms.
- Always reply in the same language the user used.`;

interface HistoryEntry { role: string; text: string; }

async function callGemini(apiKey: string, userText: string, history: HistoryEntry[] = []): Promise<any> {
  const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [
    { role: 'user', parts: [{ text: SYSTEM_PROMPT }] },
    { role: 'model', parts: [{ text: 'Understood. I will respond with JSON only.' }] },
  ];

  for (const entry of history) {
    contents.push({
      role: entry.role === 'user' ? 'user' : 'model',
      parts: [{ text: entry.text }],
    });
  }

  contents.push({ role: 'user', parts: [{ text: userText }] });

  const res = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents,
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 512,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

  // Strip any markdown fences the model might wrap around JSON
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/gi, '').trim();
  return JSON.parse(cleaned);
}

function buildOpenAIMessages(userText: string, history: HistoryEntry[]): Array<{ role: string; content: string }> {
  const messages: Array<{ role: string; content: string }> = [
    { role: 'system', content: SYSTEM_PROMPT + '\n\nReply with ONLY the JSON object, no markdown or backticks.' },
  ];
  for (const entry of history) {
    messages.push({
      role: entry.role === 'user' ? 'user' : 'assistant',
      content: entry.text,
    });
  }
  messages.push({ role: 'user', content: userText });
  return messages;
}

function parseJsonFromRaw(raw: string): any {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/gi, '').trim();
  return JSON.parse(cleaned);
}

async function callQwen(apiKey: string, userText: string, history: HistoryEntry[] = []): Promise<any> {
  const res = await fetch(QWEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'qwen-plus',
      messages: buildOpenAIMessages(userText, history),
      temperature: 0.1,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Qwen API error ${res.status}: ${err}`);
  }
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  return parseJsonFromRaw(raw);
}

async function callDeepSeek(apiKey: string, userText: string, history: HistoryEntry[] = []): Promise<any> {
  const res = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: buildOpenAIMessages(userText, history),
      temperature: 0.1,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`DeepSeek API error ${res.status}: ${err}`);
  }
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  return parseJsonFromRaw(raw);
}

chrome.runtime.onInstalled.addListener(() => {
  console.log('PCS Extension Installed.');
});

/** Call organisation backend for intent parsing (no user API key). Same response shape as direct LLM. */
async function callBackendParseIntent(backendUrl: string, userText: string, history: HistoryEntry[]): Promise<any> {
  const base = backendUrl.replace(/\/$/, '');
  const res = await fetch(`${base}/parse-intent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: userText, history }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Backend error ${res.status}: ${err}`);
  }
  return res.json();
}

/** Send document to backend for OCR/extraction. Returns { params, suggestedAction?, planText? }. */
async function callBackendExtractDocument(backendUrl: string, fileBase64: string, mimeType: string, filename: string): Promise<{ params: Record<string, string>; suggestedAction?: string; planText?: string }> {
  const base = backendUrl.replace(/\/$/, '');
  const res = await fetch(`${base}/extract-from-document`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file: fileBase64, mimeType, filename }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Backend error ${res.status}: ${err}`);
  }
  return res.json();
}

chrome.runtime.onMessage.addListener((message: any, _sender: chrome.runtime.MessageSender, sendResponse: (response?: any) => void) => {
  if (message.type === 'PARSE_INTENT') {
    const userText = message.payload?.text || '';
    const history: HistoryEntry[] = message.payload?.history || [];

    chrome.storage.local.get(
      ['pcsBackendUrl', 'pcsLLMProvider', 'geminiApiKey', 'qwenApiKey', 'deepseekApiKey'],
      async (result: any) => {
        const backendUrl: string = (result.pcsBackendUrl || '').trim();

        if (backendUrl) {
          try {
            const parsed = await callBackendParseIntent(backendUrl, userText, history);
            sendResponse(parsed);
          } catch (e: any) {
            console.error('Backend parse-intent failed:', e);
            sendResponse({
              actionType: 'chat',
              replyText: `後端錯誤: ${e.message}\n\n請確認 /backend 網址是否正確，或改用自有 API 金鑰。`,
              requiresConfirmation: false,
            });
          }
          return;
        }

        const provider: LLMProvider = result.pcsLLMProvider || 'gemini';
        const apiKey =
          provider === 'qwen'
            ? result.qwenApiKey
            : provider === 'deepseek'
              ? result.deepseekApiKey
              : result.geminiApiKey;

        if (!apiKey) {
          const keyHint =
            provider === 'qwen'
              ? '/key qwen YOUR_DASHSCOPE_KEY（阿里雲 Model Studio 新加坡）'
              : provider === 'deepseek'
                ? '/key deepseek YOUR_DEEPSEEK_KEY（https://platform.deepseek.com）'
                : '/key gemini YOUR_KEY（https://aistudio.google.com/apikey）';
          sendResponse({
            actionType: 'chat',
            replyText: `尚未設定 API。請擇一：\n(1) 後端（免金鑰）: /backend https://您的後端網址\n(2) 自有金鑰: ${keyHint}\n\n切換模型: /provider gemini|qwen|deepseek`,
            requiresConfirmation: false,
          });
          return;
        }

        try {
          const parsed =
            provider === 'qwen'
              ? await callQwen(apiKey, userText, history)
              : provider === 'deepseek'
                ? await callDeepSeek(apiKey, userText, history)
                : await callGemini(apiKey, userText, history);
          sendResponse(parsed);
        } catch (e: any) {
          console.error(`${provider} call failed:`, e);
          sendResponse({
            actionType: 'chat',
            replyText: `LLM 錯誤 (${provider}): ${e.message}\n\n請確認 API 金鑰是否正確，或切換模型: /provider gemini|qwen|deepseek`,
            requiresConfirmation: false,
          });
        }
      }
    );

    return true; // keep channel open for async
  }

  if (message.type === 'EXTRACT_FROM_DOCUMENT') {
    const { fileBase64, mimeType, filename } = message.payload || {};

    chrome.storage.local.get(['pcsBackendUrl'], async (result: any) => {
      const backendUrl: string = (result.pcsBackendUrl || '').trim();
      if (!backendUrl) {
        sendResponse({ error: '請先設定後端網址: /backend https://您的後端網址' });
        return;
      }
      if (!fileBase64 || !mimeType) {
        sendResponse({ error: '缺少檔案資料。' });
        return;
      }
      try {
        const data = await callBackendExtractDocument(backendUrl, fileBase64, mimeType, filename || 'document');
        sendResponse(data);
      } catch (e: any) {
        console.error('Backend extract-from-document failed:', e);
        sendResponse({ error: e.message || '文件解析失敗' });
      }
    });
    return true;
  }
});
