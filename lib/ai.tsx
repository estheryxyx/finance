'use client';
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { chatPrompt, extractJSON, type AIAction } from './prompts';
import { useStore } from './store';

/**
 * Two ways to run the AI features:
 *  - 'chat' (default): copy a prompt, paste it into a Claude chat (your subscription), paste the reply back. No API credits needed.
 *  - 'api': call the Anthropic API from the server (needs ANTHROPIC_API_KEY with credits).
 */
interface Pending { action: AIAction; payload: any; resolve: (v: any) => void; reject: (e: Error) => void; reason?: string }
const Ctx = createContext<{ run: <T>(action: AIAction, payload: any) => Promise<T> } | null>(null);

const LABEL: Record<AIAction, string> = { categorise: 'Categorise transactions', parse: 'Read pasted statement', summary: 'Monthly review' };

export function AIProvider({ children }: { children: React.ReactNode }) {
  const { state } = useStore();
  const [pending, setPending] = useState<Pending | null>(null);
  const modeRef = useRef(state.aiMode ?? 'chat');
  modeRef.current = state.aiMode ?? 'chat';

  const viaChat = useCallback(<T,>(action: AIAction, payload: any, reason?: string) =>
    new Promise<T>((resolve, reject) => setPending({ action, payload, resolve, reject, reason })), []);

  const run = useCallback(async <T,>(action: AIAction, payload: any): Promise<T> => {
    if (modeRef.current === 'chat') return viaChat<T>(action, payload);
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, payload }) });
    const body = await r.json().catch(() => ({}));
    if (r.ok) return body.result as T;
    const msg: string = body.error || 'AI request failed';
    // No key or no credits → fall back to the chat route instead of failing
    if (/credit|NO_KEY|api key|billing|authentication/i.test(msg)) return viaChat<T>(action, payload, 'The API isn’t available (no key or no credits), so use a Claude chat instead.');
    throw new Error(msg);
  }, [viaChat]);

  return (
    <Ctx.Provider value={{ run }}>
      {children}
      {pending && <ChatBridge p={pending} close={() => setPending(null)} />}
    </Ctx.Provider>
  );
}

export function useAI() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AIProvider missing');
  return c.run;
}

function ChatBridge({ p, close }: { p: Pending; close: () => void }) {
  const [copied, setCopied] = useState(false);
  const [reply, setReply] = useState('');
  const [err, setErr] = useState('');
  const prompt = chatPrompt(p.action, p.payload);
  const wantsJSON = p.action !== 'summary';

  const copy = async () => {
    try { await navigator.clipboard.writeText(prompt); setCopied(true); }
    catch { setErr('Couldn’t copy automatically — select the text in the box below and copy it.'); }
  };
  const use = () => {
    try {
      const v = wantsJSON ? extractJSON(reply) : reply.trim();
      if (!wantsJSON && !v) throw new Error('Paste Claude’s reply first.');
      p.resolve(v);
      close();
    } catch (e: any) {
      setErr(wantsJSON ? `That doesn’t look like the JSON list Claude should send back (${e.message}). Paste the whole reply, or ask Claude to “reply with the JSON only”.` : e.message);
    }
  };
  const cancel = () => { p.reject(new Error('Cancelled.')); close(); };

  return (
    <div className="modal-bg" onClick={cancel}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <h2>{LABEL[p.action]} — via Claude chat <button className="btn small ghost" onClick={cancel}>✕</button></h2>
        {p.reason && <div className="banner" style={{ marginBottom: 10 }}>{p.reason}</div>}
        <ol className="steps">
          <li>
            <div className="row"><button className="btn primary" onClick={copy}>{copied ? '✓ Copied' : 'Copy prompt'}</button>
              <a className="btn" href="https://claude.ai/new" target="_blank" rel="noreferrer">Open Claude ↗</a>
              <span className="faint">{(prompt.length / 1000).toFixed(1)}k characters · includes your data for this task only</span></div>
            <details style={{ marginTop: 6 }}><summary>Show prompt</summary><textarea readOnly value={prompt} style={{ minHeight: 120 }} onFocus={(e) => e.currentTarget.select()} /></details>
          </li>
          <li>Paste it into a new Claude chat and send.</li>
          <li>
            Copy Claude’s whole reply and paste it here:
            <textarea value={reply} onChange={(e) => { setReply(e.target.value); setErr(''); }} placeholder={wantsJSON ? '[{"id": "…", "category": "…"}, …]' : 'Claude’s review…'} style={{ marginTop: 6 }} />
          </li>
        </ol>
        {err && <p className="err">{err}</p>}
        <div className="row spread">
          <span className="faint">Tip: Settings → AI lets you switch to the API later if you add credits.</span>
          <span className="row"><button className="btn" onClick={cancel}>Cancel</button><button className="btn primary" onClick={use} disabled={!reply.trim()}>Use this reply</button></span>
        </div>
      </div>
    </div>
  );
}
