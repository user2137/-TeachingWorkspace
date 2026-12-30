import React, { useState, useRef, useEffect } from 'react';
import { apiRequest } from '../lib/api';
import { Send, Trash2, Loader2 } from 'lucide-react';

interface AiAssistantPanelProps {
  language: string;
  code: string;
  errorText?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({ language, code, errorText }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const send = async () => {
    const prompt = input.trim();
    if (!prompt || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: prompt }]);
    setLoading(true);
    try {
      const { response } = await apiRequest<{ response: string }>('/code/ai-chat', {
        method: 'POST',
        body: JSON.stringify({ prompt, code, language, errorText }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: response }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Error: ${err instanceof Error ? err.message : 'Request failed.'}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clear = () => setMessages([]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">AI Assistant</span>
        <button onClick={clear} className="text-slate-400 hover:text-slate-600" title="Clear conversation">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 text-sm">
        {messages.length === 0 && (
          <p className="text-xs text-slate-400">Ask anything about your code. Try: "Explain this code" or "Find bugs".</p>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`rounded-md px-3 py-2 whitespace-pre-wrap ${
              m.role === 'user'
                ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-900 dark:text-blue-100 ml-4'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 mr-4'
            }`}
          >
            {m.content}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="text-xs">Thinking...</span>
          </div>
        )}
      </div>
      <div className="border-t border-slate-200 dark:border-slate-800 p-2 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          placeholder="Ask about your code..."
          className="flex-1 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 outline-none"
        />
        <button
          onClick={send}
          disabled={loading || !input.trim()}
          className="rounded-md bg-blue-600 text-white px-3 py-1.5 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
