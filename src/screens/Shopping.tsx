import { useEffect, useState, type FormEvent } from 'react';
import type { Household, ShoppingItem, ShoppingList } from '../../shared/types';
import { api } from '../api';
import { Initials } from '../components/Initials';
import { Segmented } from '../components/Segmented';
import { fmtDate, openingWeek } from '../week';

type View = 'section' | 'store' | 'recipe' | 'person';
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
  const changeStore = async (item: ShoppingItem, store_id: number | null) => {
    try { await api.setItemStore(item.id, store_id); await load(); } catch { setError('Could not change the store'); }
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
      if (xs.length) groups.push({ key: s, label: s, note: `${xs.length}`, items: xs, sub: (i) => i.recipes.join(', ') });
    }
  } else if (view === 'store') {
    const order = new Map(SECTIONS.map((s, n) => [s, n]));
    const bySection = (a: ShoppingItem, b: ShoppingItem) => (order.get(a.section) ?? 99) - (order.get(b.section) ?? 99) || a.name.localeCompare(b.name);
    for (const st of household.stores) {
      const xs = items.filter((i) => i.store_id === st.id).sort(bySection);
      if (xs.length) groups.push({ key: `s${st.id}`, label: st.name, note: `${xs.filter((i) => !i.checked).length} left`, items: xs, sub: (i) => i.section });
    }
    const none = items.filter((i) => !household.stores.some((s) => s.id === i.store_id)).sort(bySection);
    if (none.length) groups.push({ key: 'nostore', label: 'No store yet', note: `${none.length}`, items: none, sub: (i) => i.section });
  } else if (view === 'recipe') {
    const names = [...new Set(items.flatMap((i) => i.recipes))];
    for (const r of names) {
      const xs = items.filter((i) => i.recipes.includes(r));
      groups.push({ key: r, label: r, note: `${xs.length}`, items: xs, sub: (i) => i.section });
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
    <section className="narrow widen">
      <div className="eyebrow">Week of {fmtDate(week, { month: 'short', day: 'numeric' })} · dinners + everyone's meals</div>
      <div className="titlebar">
        <h1>Shopping list</h1>
        <button type="button" className="pill" onClick={rebuild} disabled={busy}>{busy ? 'Building…' : items.length ? 'Update from plan' : 'Build from plan'}</button>
      </div>
      {error && <p className="error">{error}</p>}
      {items.length > 0 && <p className="progress">{done} of {items.length} in the cart</p>}

      <Segmented label="Group the list" value={view} onChange={setView}
        options={[{ id: 'section', label: 'Section' }, { id: 'store', label: 'Store' }, { id: 'recipe', label: 'Recipe' }, { id: 'person', label: 'Person' }] as const} />

      <form className="addrow" onSubmit={addExtra}>
        <label className="sr" htmlFor="extra">Add an item</label>
        <input id="extra" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add an item, e.g. paper towels" maxLength={80} />
        <button type="submit">Add</button>
      </form>

      {!list ? <p className="muted">Loading…</p> : items.length === 0 ? (
        <div className="card dashed muted">No list yet for this week. Tap <strong>Build from plan</strong>.</div>
      ) : (
        <div className="list masonry">
          {groups.map((g) => (
            <div key={g.key}>
              <div className="grouphead"><span>{g.label}</span><span>{g.note}</span></div>
              <ul className={`card items${view === 'store' ? ' showstore' : ''}`}>
                {g.items.map((i) => (
                  <li key={i.id} className={i.checked ? 'done' : ''}>
                    <label>
                      <input type="checkbox" checked={i.checked} onChange={() => toggle(i)} />
                      <span className="grow">
                        <span className="name">{i.name}{amount(i) && <span className="qty">{amount(i)}</span>}</span>
                        <span className="small">{g.sub(i)}</span>
                      </span>
                    </label>
                    <label className="sr" htmlFor={`store-${i.id}`}>Store for {i.name}</label>
                    <select id={`store-${i.id}`} className="storepick" value={i.store_id ?? ''}
                      onChange={(e) => changeStore(i, e.target.value ? Number(e.target.value) : null)}>
                      <option value="">No store</option>
                      {household.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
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
