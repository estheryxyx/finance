'use client';
import { useState } from 'react';
import Budget from '@/components/Budget';
import NetWorth from '@/components/NetWorth';
import Overview from '@/components/Overview';
import PlanView from '@/components/Plan';
import Settings from '@/components/Settings';
import Transactions from '@/components/Transactions';
import Trips from '@/components/Trips';
import Wise from '@/components/Wise';
import { thisMonth } from '@/lib/format';
import { AIProvider } from '@/lib/ai';
import { StoreProvider, useStore } from '@/lib/store';

const TABS = ['Overview', 'Transactions', 'Trips', 'Wise', 'Budget', 'Net worth', 'Plan', 'Settings'] as const;
type Tab = (typeof TABS)[number];

function App() {
  const [tab, setTab] = useState<Tab>('Overview');
  const [month, setMonth] = useState(thisMonth());
  const { state, update, sync, ready } = useStore();
  const demo = state.txns.some((t) => t.source === 'demo');
  const flagged = state.txns.filter((t) => t.flagged).length;
  const syncLabel = { local: 'Saved on this device', syncing: 'Syncing…', synced: 'Synced', error: 'Sync error' }[sync];

  return (
    <div className="shell">
      <header className="top">
        <h1 className="brand">Ledger<small>{ready ? syncLabel : 'Loading…'}</small></h1>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}{t === 'Transactions' && flagged > 0 ? <span className="tabcount">{flagged}</span> : null}</button>
          ))}
        </nav>
      </header>
      {demo && (
        <div className="banner info">
          <span>You’re looking at example transactions so the charts have something to show. Import your Chase statement to replace them.</span>
          <button className="btn small" onClick={() => update((s) => ({ ...s, txns: s.txns.filter((t) => t.source !== 'demo'), aiSummaries: {} }))}>Clear examples</button>
        </div>
      )}
      {ready && tab === 'Overview' && <Overview month={month} setMonth={setMonth} go={(t: Tab) => setTab(t)} />}
      {ready && tab === 'Transactions' && <Transactions month={month} setMonth={setMonth} />}
      {ready && tab === 'Trips' && <Trips />}
      {ready && tab === 'Wise' && <Wise />}
      {ready && tab === 'Budget' && <Budget />}
      {ready && tab === 'Net worth' && <NetWorth go={(t: Tab) => setTab(t)} />}
      {ready && tab === 'Plan' && <PlanView />}
      {ready && tab === 'Settings' && <Settings />}
    </div>
  );
}

export default function Page() {
  return <StoreProvider><AIProvider><App /></AIProvider></StoreProvider>;
}
