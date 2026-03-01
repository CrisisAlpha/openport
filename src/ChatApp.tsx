import { useState, useRef, useEffect, useCallback } from 'react';
import { MessageSquare, X, Send, Check, Trash2, Paperclip } from 'lucide-react';
import { forceOpenNavbar, navigateByText, fillFormByLabel } from './utils/domAutomator';

interface Message {
  id: string;
  sender: 'user' | 'bot' | 'system';
  text: string;
  timestamp: string;
  actions?: Array<{ label: string; type: 'primary' | 'secondary' | 'danger'; intentData?: IntentData }>;
}

interface IntentData {
  actionType: string;
  navTarget?: string;
  params?: Record<string, string>;
}

interface PendingTask {
  actionType: string;
  params: Record<string, string>;
  navTarget: string;
}

const LLM_PROVIDERS = ['gemini', 'qwen', 'deepseek'] as const;
type LLMProviderName = (typeof LLM_PROVIDERS)[number];

function isProvider(name: string): name is LLMProviderName {
  return LLM_PROVIDERS.includes(name as LLMProviderName);
}

const WELCOME_MSG: Message = {
  id: 'welcome',
  sender: 'bot',
  text: '你好！我是 PCS 助理。\n請問需要什麼協助？\n\n例如: "Track container ABCD1234567"\n或: "幫我申報進口貨物，提單號碼 HKG999"\n或: 上傳 B/L、發票等文件，由 AI 擷取資料填入。\n\n免金鑰（後端）: /backend https://您的後端網址\n自有金鑰: /key [gemini|qwen|deepseek] YOUR_KEY\n切換模型: /provider gemini|qwen|deepseek',
  timestamp: new Date().toISOString(),
};

function saveMessages(msgs: Message[]) {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    const serializable = msgs.map(({ actions, ...rest }) => rest);
    chrome.storage.local.set({ pcsMessages: serializable });
  }
}

function savePendingTask(task: PendingTask) {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.local.set({ pcsPendingTask: task });
  }
}

function clearPendingTask() {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.local.remove(['pcsPendingTask']);
  }
}

export default function ChatApp() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [llmProvider, setLlmProvider] = useState<LLMProviderName>('gemini');
  const [backendUrl, setBackendUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load persisted messages, provider, backend, and check for pending tasks on mount
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage) {
      setLoaded(true);
      return;
    }
    chrome.storage.local.get(['pcsMessages', 'pcsPendingTask', 'pcsLLMProvider', 'pcsBackendUrl'], (result: any) => {
      if (result.pcsMessages?.length) {
        setMessages(result.pcsMessages);
      }
      if (result.pcsLLMProvider && isProvider(result.pcsLLMProvider)) {
        setLlmProvider(result.pcsLLMProvider);
      }
      if (result.pcsBackendUrl) setBackendUrl(String(result.pcsBackendUrl).trim());
      setLoaded(true);

      if (result.pcsPendingTask) {
        const task: PendingTask = result.pcsPendingTask;
        clearPendingTask();
        setTimeout(() => executePendingTask(task), 1500);
      }
    });
  }, []);

  // Save messages whenever they change (skip initial load)
  useEffect(() => {
    if (loaded) saveMessages(messages);
  }, [messages, loaded]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const addMsg = useCallback((msg: Message) => {
    setMessages(prev => [...prev, msg]);
  }, []);

  const executePendingTask = (task: PendingTask) => {
    addMsg({
      id: crypto.randomUUID(),
      sender: 'system',
      text: `頁面已載入。正在自動填入資料...`,
      timestamp: new Date().toISOString(),
    });

    setTimeout(() => {
      const filled: string[] = [];
      for (const [label, value] of Object.entries(task.params)) {
        if (fillFormByLabel(label, value)) filled.push(`${label}: ${value}`);
      }
      addMsg({
        id: crypto.randomUUID(),
        sender: 'bot',
        text: filled.length
          ? `已自動填入以下欄位:\n${filled.join('\n')}\n\n請檢查資料無誤後手動提交。`
          : '未能找到對應的表單欄位，請手動填寫。',
        timestamp: new Date().toISOString(),
      });
    }, 500);
  };

  const handleSend = () => {
    if (!input.trim()) return;
    const text = input.trim();
    setInput('');

    // /key [provider] KEY — save API key (optionally for a specific provider)
    if (text.startsWith('/key ')) {
      const rest = text.slice(5).trim();
      if (!rest || typeof chrome === 'undefined' || !chrome.storage) {
        addMsg({ id: crypto.randomUUID(), sender: 'system', text: '無法儲存金鑰 (請確認在 Chrome Extension 環境下運行)。', timestamp: new Date().toISOString() });
        return;
      }
      const parts = rest.split(/\s+/);
      const providerGiven = parts.length >= 2 && isProvider(parts[0]);
      const provider: LLMProviderName = providerGiven ? (parts[0] as LLMProviderName) : 'gemini';
      const key = providerGiven ? parts.slice(1).join(' ') : rest;
      if (!key) {
        addMsg({ id: crypto.randomUUID(), sender: 'system', text: '請輸入金鑰。例: /key qwen YOUR_KEY', timestamp: new Date().toISOString() });
        return;
      }
      const storage: Record<string, string> = {};
      if (provider === 'gemini') storage.geminiApiKey = key;
      else if (provider === 'qwen') storage.qwenApiKey = key;
      else storage.deepseekApiKey = key;
      storage.pcsLLMProvider = provider;
      chrome.storage.local.set(storage);
      setLlmProvider(provider);
      addMsg({ id: crypto.randomUUID(), sender: 'system', text: `${provider} API 金鑰已儲存，並已切換至 ${provider}。`, timestamp: new Date().toISOString() });
      return;
    }

    // /provider gemini|qwen|deepseek — switch LLM
    if (text.startsWith('/provider ')) {
      const name = text.slice(10).trim().toLowerCase();
      if (!isProvider(name) || typeof chrome === 'undefined' || !chrome.storage) {
        addMsg({ id: crypto.randomUUID(), sender: 'system', text: '請輸入: /provider gemini 或 qwen 或 deepseek', timestamp: new Date().toISOString() });
        return;
      }
      chrome.storage.local.set({ pcsLLMProvider: name });
      setLlmProvider(name);
      addMsg({ id: crypto.randomUUID(), sender: 'system', text: `已切換至 ${name}。`, timestamp: new Date().toISOString() });
      return;
    }

    // /backend [URL] — set organisation backend (no user API key)
    if (text.startsWith('/backend ')) {
      const url = text.slice(9).trim();
      if (typeof chrome === 'undefined' || !chrome.storage) {
        addMsg({ id: crypto.randomUUID(), sender: 'system', text: '無法儲存（請在擴展環境下運行）。', timestamp: new Date().toISOString() });
        return;
      }
      if (!url) {
        chrome.storage.local.remove(['pcsBackendUrl']);
        setBackendUrl('');
        addMsg({ id: crypto.randomUUID(), sender: 'system', text: '已清除後端網址。請改用 /key 設定自有金鑰。', timestamp: new Date().toISOString() });
        return;
      }
      chrome.storage.local.set({ pcsBackendUrl: url });
      setBackendUrl(url);
      addMsg({ id: crypto.randomUUID(), sender: 'system', text: `後端已設定: ${url}\n無需 API 金鑰即可使用。`, timestamp: new Date().toISOString() });
      return;
    }
    if (text === '/backend') {
      addMsg({
        id: crypto.randomUUID(),
        sender: 'system',
        text: backendUrl ? `目前後端: ${backendUrl}\n清除: /backend （空白）` : '尚未設定後端。請輸入: /backend https://您的後端網址',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // /clear command
    if (text === '/clear') {
      setMessages([WELCOME_MSG]);
      return;
    }

    addMsg({ id: crypto.randomUUID(), sender: 'user', text, timestamp: new Date().toISOString() });

    const recentHistory = messages
      .filter(m => m.sender === 'user' || m.sender === 'bot')
      .slice(-6)
      .map(m => ({ role: m.sender === 'user' ? 'user' : 'assistant', text: m.text }));

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      setLoading(true);
      chrome.runtime.sendMessage({ type: 'PARSE_INTENT', payload: { text, history: recentHistory } }, (response: any) => {
        setLoading(false);
        if (chrome.runtime.lastError || !response) {
          addMsg({ id: crypto.randomUUID(), sender: 'bot', text: '連接錯誤，請重試。', timestamp: new Date().toISOString() });
          return;
        }
        processIntentResponse(response);
      });
    } else {
      addMsg({ id: crypto.randomUUID(), sender: 'bot', text: '(非 Extension 環境，無法連接 Background Worker)', timestamp: new Date().toISOString() });
    }
  };

  const processIntentResponse = (intent: any) => {
    if (intent.error) {
      addMsg({ id: crypto.randomUUID(), sender: 'bot', text: intent.error, timestamp: new Date().toISOString() });
      return;
    }
    if (intent.requiresConfirmation && intent.planText) {
      addMsg({
        id: crypto.randomUUID(),
        sender: 'system',
        text: intent.planText,
        timestamp: new Date().toISOString(),
        actions: [
          { label: '是 / Yes', type: 'primary', intentData: { actionType: intent.actionType, navTarget: intent.navTarget, params: intent.params } },
          { label: '否 / No', type: 'secondary' },
        ],
      });
    } else {
      addMsg({ id: crypto.randomUUID(), sender: 'bot', text: intent.replyText, timestamp: new Date().toISOString() });
    }
  };

  const handleActionClick = (action: NonNullable<Message['actions']>[number]) => {
    if (action.type === 'secondary') {
      addMsg({ id: crypto.randomUUID(), sender: 'system', text: '操作已取消。', timestamp: new Date().toISOString() });
      return;
    }
    if (action.intentData) {
      handleActionConfirm(action.intentData);
    }
  };

  const suggestedActionToNavTarget: Record<string, string> = {
    declare: '中國報關單',
    track: '海運狀態',
    navigate: '',
  };

  const handleDocumentUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
        addMsg({ id: crypto.randomUUID(), sender: 'bot', text: '擴展環境下方可上傳文件。', timestamp: new Date().toISOString() });
        return;
      }
      if (!backendUrl) {
        addMsg({ id: crypto.randomUUID(), sender: 'bot', text: '請先設定後端: /backend https://您的後端網址', timestamp: new Date().toISOString() });
        return;
      }
      addMsg({ id: crypto.randomUUID(), sender: 'user', text: `[文件] ${file.name}`, timestamp: new Date().toISOString() });
      setLoading(true);
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).replace(/^data:[^;]+;base64,/, '');
        const mimeType = file.type || 'application/octet-stream';
        chrome.runtime.sendMessage(
          { type: 'EXTRACT_FROM_DOCUMENT', payload: { fileBase64: base64, mimeType, filename: file.name } },
          (response: any) => {
            setLoading(false);
            if (chrome.runtime.lastError) {
              addMsg({ id: crypto.randomUUID(), sender: 'bot', text: '連接錯誤，請重試。', timestamp: new Date().toISOString() });
              return;
            }
            if (response?.error) {
              addMsg({ id: crypto.randomUUID(), sender: 'bot', text: response.error, timestamp: new Date().toISOString() });
              return;
            }
            const params = response.params || {};
            const suggestedAction = response.suggestedAction || 'declare';
            const navTarget = response.navTarget ?? suggestedActionToNavTarget[suggestedAction] ?? '中國報關單';
            const planText =
              response.planText ||
              `從文件中擷取到：\n${Object.entries(params).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n將導航至「${navTarget}」並填入以上資料。確認？`;
            addMsg({
              id: crypto.randomUUID(),
              sender: 'system',
              text: planText,
              timestamp: new Date().toISOString(),
              actions: [
                { label: '是 / Yes', type: 'primary', intentData: { actionType: suggestedAction, navTarget, params } },
                { label: '否 / No', type: 'secondary' },
              ],
            });
          }
        );
      };
      reader.readAsDataURL(file);
    },
    [backendUrl, addMsg]
  );

  const handleActionConfirm = (data: IntentData) => {
    const navTarget = data.navTarget || '';
    const params = data.params || {};
    const hasParams = Object.keys(params).length > 0;

    addMsg({
      id: crypto.randomUUID(),
      sender: 'system',
      text: `已確認。正在導航至目標頁面...`,
      timestamp: new Date().toISOString(),
    });

    // If we have form data to fill, save it as a pending task so it survives the page reload
    if (hasParams && navTarget) {
      savePendingTask({ actionType: data.actionType, params, navTarget });
    }

    setTimeout(() => {
      forceOpenNavbar();
      setTimeout(() => {
        if (navTarget) {
          navigateByText(navTarget);
        }

        if (!hasParams) {
          addMsg({
            id: crypto.randomUUID(),
            sender: 'bot',
            text: '已導航至目標頁面。',
            timestamp: new Date().toISOString(),
          });
        }
      }, 800);
    }, 400);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-14 h-14 bg-pcs text-white rounded-full shadow-lg hover:bg-pcs-light transition-all z-[9999] flex flex-col items-center justify-center border-2 border-pcs-accent"
        aria-label="Open PCS Chat"
      >
        <MessageSquare size={24} className="text-pcs-accent" />
        <span className="text-[10px] font-semibold leading-tight mt-0.5">PCS</span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[9998] flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-[600px] h-[80vh] max-h-[700px] bg-white rounded-xl shadow-xl flex flex-col z-[9999] border border-pcs-dark overflow-hidden text-base">
        {/* Header */}
        <div className="bg-pcs-dark text-pcs-accent px-4 py-2.5 flex justify-between items-center">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <MessageSquare size={20} />
            PCS 助理
            <span className="text-sm font-normal opacity-90" title="切換: /provider gemini|qwen|deepseek">{backendUrl ? '後端' : `模型: ${llmProvider}`}</span>
          </h2>
          <div className="flex items-center gap-1 text-white">
            <button onClick={() => setMessages([WELCOME_MSG])} className="p-1.5 hover:bg-pcs rounded" title="Clear Chat">
              <Trash2 size={18} />
            </button>
            <button onClick={() => setIsOpen(false)} className="p-1.5 hover:bg-pcs rounded bg-red-600 text-white">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 bg-gray-100">
          {messages.map(msg => (
            <div key={msg.id} className={`flex flex-col max-w-[90%] ${msg.sender === 'user' ? 'self-end' : 'self-start'}`}>
              <div
                className={`p-3 rounded-lg shadow border text-sm ${
                  msg.sender === 'user'
                    ? 'bg-pcs text-white border-pcs rounded-br-none'
                    : msg.sender === 'system'
                      ? 'bg-pcs-light text-white border-pcs-light rounded-bl-none'
                      : 'bg-white text-pcs-dark border-pcs-dark rounded-bl-none'
                }`}
              >
                <div className="whitespace-pre-wrap leading-snug">{msg.text}</div>
                {msg.actions && (
                  <div className="mt-3 flex flex-col gap-2">
                    {msg.actions.map((act, i) => (
                      <button
                        key={i}
                        onClick={() => handleActionClick(act)}
                        className={`px-4 py-2 rounded-lg font-medium text-sm w-full flex justify-center items-center gap-2 transition-colors border ${
                          act.type === 'primary'
                            ? 'bg-[#00AA00] text-white hover:bg-[#008800] border-[#00AA00]'
                            : 'bg-white text-pcs-dark hover:bg-gray-200 border-pcs-dark'
                        }`}
                      >
                        {act.type === 'primary' && <Check size={16} />}
                        {act.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className={`text-xs text-gray-400 mt-1 ${msg.sender === 'user' ? 'text-right' : 'text-left'}`}>
                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex flex-col max-w-[90%] self-start">
              <div className="p-3 rounded-lg shadow border bg-white text-pcs-dark border-pcs-dark rounded-bl-none text-sm animate-pulse">
                思考中...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-3 bg-white border-t border-pcs-dark flex gap-2 items-end">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,application/pdf"
            className="hidden"
            onChange={handleDocumentUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2 border border-pcs-dark rounded-lg flex-shrink-0 hover:bg-gray-100 text-pcs-dark"
            title="上傳文件（B/L、發票等）由後端 OCR 擷取"
          >
            <Paperclip size={20} />
          </button>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="請輸入指令或上傳文件..."
            className="flex-1 resize-none border border-pcs-dark rounded-lg px-3 py-2 min-h-[40px] max-h-[120px] focus:outline-none focus:border-pcs text-sm bg-gray-50 text-pcs-dark"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            className="p-2 bg-pcs-dark text-pcs-accent rounded-lg flex-shrink-0 disabled:opacity-50 hover:bg-pcs transition-colors border border-pcs-dark"
          >
            <Send size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
