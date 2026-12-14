import { useEffect, useState } from 'react';
import type { Household, SessionUser } from '../shared/types';
import { api, ApiError } from './api';
import { localToday } from './week';
import { Icon } from './icons';
import Plan from './screens/Plan';
import Family from './screens/Family';
import Meals from './screens/Meals';
import Shopping from './screens/Shopping';
import Recipe from './screens/Recipe';
import Pantry from './screens/Pantry';
import Today from './screens/Today';
import Nutrition from './screens/Nutrition';
import SchoolLunch from './screens/SchoolLunch';

const TABS = [
  { id: 'plan', label: 'Week' },
  { id: 'meals', label: 'Meal Bank' },
  { id: 'shop', label: 'Shop' },
  { id: 'pantry', label: 'Pantry' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'family', label: 'Family' },
] as const;
type Tab = (typeof TABS)[number]['id'];

// #plan, #shop… or #recipe-2026-12-20 for one night's recipe (shown under the Plan tab)
const recipeFromHash = () => location.hash.match(/^#\/?recipe-(\d{4}-\d{2}-\d{2})$/)?.[1] ?? null;
// #day-2026-12-20: everyone's meals that day, side by side (#today = today)
const dayFromHash = () => location.hash.match(/^#\/?day-(\d{4}-\d{2}-\d{2})$/)?.[1] ?? (/^#\/?today$/.test(location.hash) ? localToday() : null);
const tabFromHash = (): Tab => {
  if (recipeFromHash() || dayFromHash()) return 'plan';
  if (/^#\/?school-lunch$/.test(location.hash)) return 'family';
  const h = location.hash.replace(/^#\/?/, '');
  return (TABS.find((t) => t.id === h)?.id ?? 'plan') as Tab;
};

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [hash, setHash] = useState(location.hash); // screens inside a tab (#nutrition) need a re-render too
  const [recipeDate, setRecipeDate] = useState<string | null>(recipeFromHash);
  const [dayDate, setDayDate] = useState<string | null>(dayFromHash);
  const [me, setMe] = useState<SessionUser | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => { setTab(tabFromHash()); setRecipeDate(recipeFromHash()); setDayDate(dayFromHash()); setHash(location.hash); scrollTo(0, 0); };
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
        {tab === 'plan' && (recipeDate ? <Recipe date={recipeDate} household={household} />
          : dayDate ? <Today household={household} meId={me.member_id} date={dayDate} />
          : <Plan household={household} meId={me.member_id} onSettingsSaved={reloadHousehold} />)}
        {tab === 'nutrition' && <Nutrition />}
        {tab === 'family' && (hash.includes('school-lunch') ? <SchoolLunch household={household} /> : <Family household={household} onSaved={reloadHousehold} />)}
        {tab === 'meals' && <Meals household={household} meId={me.member_id} />}
        {tab === 'shop' && <Shopping household={household} />}
        {tab === 'pantry' && <Pantry />}
      </main>
    </div>
  );
}
