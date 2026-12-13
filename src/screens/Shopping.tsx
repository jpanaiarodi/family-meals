import { useEffect, useState, type FormEvent } from 'react';
import type { Household, ShoppingItem, ShoppingList } from '../../shared/types';
import { api } from '../api';
import { Initials } from '../components/Initials';
import { Segmented } from '../components/Segmented';
import { fmtDate, openingWeek } from '../week';

type View = 'section' | 'recipe' | 'person';
const SECTIONS = ['Produce', 'Protein', 'Dairy & eggs', 'Pantry', 'Frozen', 'Other', 'Extras'];
type Group = { key: string; label: string; note: string; items: ShoppingItem[]; sub: (i: ShoppingItem) => string };

const amount = (i: ShoppingItem) => (i.qty == null ? '' : i.unit === 'each' ? `${i.qty}` : i.unit === 'serving' ? `${i.qty} serving${i.qty === 1 ? '' : 's'}` : `${i.qty} ${i.unit}`);

export default function Shopping({ household }: { household: Household }) {
  const week = openingWeek();
  const [list, setList] = useState<ShoppingList | null>(null);
  const [view, setView] = useState<View>('section');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => api.shopping(week).then(setList).catch(() => setError('Could not load the list'));
  useEffect(() => { load(); }, [week]);

  const rebuild = async () => {
    setBusy(true); setError('');
    try { setList(await api.buildShopping(week)); } catch { setError('Could not build the list'); }
    setBusy(false);
  };
  const toggle = async (item: ShoppingItem) => {
    const flip = (v: boolean) => setList((l) => l && { ...l, items: l.items.map((x) => (x.id === item.id ? { ...x, checked: v } : x)) });
    flip(!item.checked);
    try { await api.checkItem(item.id, !item.checked); } catch { flip(item.checked); setError('Could not save that'); }
  };
  const addExtra = async (e: FormEvent) => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    setDraft('');
    try { await api.addExtra(name, week); await load(); } catch { setDraft(name); setError('Could not add that'); }
  };
  const remove = async (item: ShoppingItem) => {
    try { await api.deleteItem(item.id); await load(); } catch { setError('Could not remove that'); }
  };

  const members = household.members;
  const items = list?.items ?? [];
  const groups: Group[] = [];
  if (view === 'section') {
    for (const s of SECTIONS) {
      const xs = items.filter((i) => i.section === s);
      if (xs.length) groups.push({ key: s, label: s, note: `${xs.length}`, items: xs, sub: (i) => [i.recipes.join(', '), i.store].filter(Boolean).join(' · ') });
    }
  } else if (view === 'recipe') {
    const names = [...new Set(items.flatMap((i) => i.recipes))];
    for (const r of names) {
      const xs = items.filter((i) => i.recipes.includes(r));
      groups.push({ key: r, label: r, note: `${xs.length}`, items: xs, sub: (i) => [i.section, i.store].filter(Boolean).join(' · ') });
    }
  } else {
    for (const m of members) {
      const xs = items.filter((i) => i.people.includes(m.id));
      if (xs.length) groups.push({ key: `m${m.id}`, label: m.name, note: `${xs.filter((i) => i.people.length > 1).length} shared`, items: xs, sub: (i) => i.recipes.join(', ') });
    }
    const rest = items.filter((i) => i.people.length === 0);
    if (rest.length) groups.push({ key: 'house', label: 'Household', note: `${rest.length}`, items: rest, sub: (i) => i.recipes.join(', ') });
  }

  const done = items.filter((i) => i.checked).length;
  return (
    <section className="narrow">
      <div className="eyebrow">Week of {fmtDate(week, { month: 'short', day: 'numeric' })} · dinners + everyone's meals</div>
      <div className="titlebar">
        <h1>Shopping list</h1>
        <button type="button" className="pill" onClick={rebuild} disabled={busy}>{busy ? 'Building…' : items.length ? 'Update from plan' : 'Build from plan'}</button>
      </div>
      {error && <p className="error">{error}</p>}
      {items.length > 0 && <p className="progress">{done} of {items.length} in the cart</p>}

      <Segmented label="Group the list" value={view} onChange={setView}
        options={[{ id: 'section', label: 'By section' }, { id: 'recipe', label: 'By recipe' }, { id: 'person', label: 'By person' }] as const} />

      <form className="addrow" onSubmit={addExtra}>
        <label className="sr" htmlFor="extra">Add an item</label>
        <input id="extra" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add an item, e.g. paper towels" maxLength={80} />
        <button type="submit">Add</button>
      </form>

      {!list ? <p className="muted">Loading…</p> : items.length === 0 ? (
        <div className="card dashed muted">No list yet for this week. Tap <strong>Build from plan</strong>.</div>
      ) : (
        <div className="list">
          {groups.map((g) => (
            <div key={g.key}>
              <div className="grouphead"><span>{g.label}</span><span>{g.note}</span></div>
              <ul className="card items">
                {g.items.map((i) => (
                  <li key={i.id} className={i.checked ? 'done' : ''}>
                    <label>
                      <input type="checkbox" checked={i.checked} onChange={() => toggle(i)} />
                      <span className="grow">
                        <span className="name">{i.name}{amount(i) && <span className="qty"> · {amount(i)}</span>}</span>
                        <span className="small">{g.sub(i)}</span>
                      </span>
                    </label>
                    {i.source === 'extra'
                      ? <button type="button" className="x" aria-label={`Remove ${i.name}`} onClick={() => remove(i)}>×</button>
                      : <Initials ids={i.people} members={members} />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
