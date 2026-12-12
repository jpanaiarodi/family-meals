import { useEffect, useState } from 'react';
import type { Household, SessionUser } from '../shared/types';
import { api, ApiError } from './api';
import { Icon } from './icons';
import Plan from './screens/Plan';
import Family from './screens/Family';
import Meals from './screens/Meals';
import Shopping from './screens/Shopping';
import Placeholder from './screens/Placeholder';

const TABS = [
  { id: 'plan', label: 'Plan' },
  { id: 'today', label: 'Today' },
  { id: 'meals', label: 'Meals' },
  { id: 'shop', label: 'Shop' },
  { id: 'pantry', label: 'Pantry' },
  { id: 'family', label: 'Family' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const tabFromHash = (): Tab => {
  const h = location.hash.replace(/^#\/?/, '');
  return (TABS.find((t) => t.id === h)?.id ?? 'plan') as Tab;
};

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [me, setMe] = useState<SessionUser | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const reloadHousehold = () => api.household().then(setHousehold);

  useEffect(() => {
    Promise.all([api.me(), api.household()])
      .then(([m, h]) => { setMe(m); setHousehold(h); })
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not reach the server'));
  }, []);

  if (error) return <main className="center"><p className="error">{error}</p></main>;
  if (!me || !household) return <main className="center"><p className="muted">Loading…</p></main>;

  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brand">Family Meals</div>
        {TABS.map((t) => (
          <a key={t.id} href={`#${t.id}`} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.id} />
            <span>{t.label}</span>
          </a>
        ))}
        <div className="who">Signed in as {me.name}</div>
      </nav>
      <main className="content">
        {tab === 'plan' && <Plan household={household} />}
        {tab === 'family' && <Family household={household} onSaved={reloadHousehold} />}
        {tab === 'today' && <Placeholder title="Today" step="6" />}
        {tab === 'meals' && <Meals household={household} />}
        {tab === 'shop' && <Shopping household={household} />}
        {tab === 'pantry' && <Placeholder title="Pantry" step="5" />}
      </main>
    </div>
  );
}
