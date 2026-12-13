'use client';
import { useState } from 'react';

export default function Login() {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: code }) });
    if (r.ok) window.location.href = '/';
    else setErr('That passcode didn’t work.');
  };
  return (
    <main className="login">
      <form onSubmit={submit} className="card">
        <h1>Ledger</h1>
        <p className="muted">Enter your passcode.</p>
        <input type="password" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn primary">Unlock</button>
        {err && <p className="err">{err}</p>}
      </form>
    </main>
  );
}
