import { useEffect, useState, type FormEvent } from 'react';
import type { PantryItem, PantryStatus } from '../../shared/types';
import { api } from '../api';
import { Segmented } from '../components/Segmented';

const NEXT: Record<string, PantryStatus | null> = { none: 'have', have: 'low', low: 'out', out: null };
const LABEL: Record<string, string> = { none: '+ Track', have: 'Have', low: 'Low', out: 'Out' };
const SECTIONS = ['Produce', 'Protein', 'Dairy & eggs', 'Pantry', 'Frozen', 'Other'];

export default function Pantry() {
  const [items, setItems] = useState<PantryItem[] | null>(null);
  const [view, setView] = useState<'mine' | 'all'>('mine');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [bulk, setBulk] = useState('');
  const [bulkMsg, setBulkMsg] = useState('');
  const addBulk = async (e: FormEvent) => {
    e.preventDefault();
    const names = bulk.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    if (!names.length) return;
    try {
      const r = await api.pantryBulk(names);
      setItems(await api.pantry()); setBulk(''); setView('mine');
      setBulkMsg([r.matched.length && `Marked ${r.matched.length} as have`, r.added.length && `added ${r.added.length} new: ${r.added.join(', ')} (under Other)`].filter(Boolean).join('; ') + '.');
    } catch { setError('Could not add those'); }
  };

  useEffect(() => { api.pantry().then(setItems).catch(() => setError('Could not load the pantry')); }, []);
  useEffect(() => { if (items && !items.some((i) => i.status)) setView('all'); }, [items === null]);

  const save = async (item: PantryItem, status: PantryStatus | null, use_soon: boolean) => {
    const before = items;
    setItems((xs) => xs && xs.map((x) => (x.ingredient_id === item.ingredient_id ? { ...x, status, use_soon: status && status !== 'out' ? use_soon : false } : x)));
    try { await api.setPantry(item.ingredient_id, status, use_soon); }
    catch { setItems(before); setError('Could not save that'); }
  };

  const q = query.trim().toLowerCase();
  const shown = (items ?? []).filter((i) => (view === 'all' || i.status) && (!q || i.name.toLowerCase().includes(q)));
  const soon = (items ?? []).filter((i) => i.use_soon);
  const counts = { low: (items ?? []).filter((i) => i.status === 'low').length, out: (items ?? []).filter((i) => i.status === 'out').length };

  return (
    <section className="narrow widen">
      <div className="eyebrow">Tap the status: have → low → out</div>
      <h1>Pantry</h1>
      {soon.length > 0 && (
        <div className="card soon">
          <strong>Use soon: {soon.map((i) => i.name.toLowerCase()).join(', ')}</strong>
          <span className="small">The next plan works these in.</span>
        </div>
      )}
      {(counts.low > 0 || counts.out > 0) && <p className="small">{counts.low} low and {counts.out} out: they go on the shopping list next time you build it.</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <form className="addrow bulkadd" onSubmit={addBulk}>
        <label className="sr" htmlFor="pantry-bulk">Add several items</label>
        <input id="pantry-bulk" value={bulk} onChange={(e) => { setBulk(e.target.value); setBulkMsg(''); }} placeholder="Add what you have: eggs, rice, olive oil…" />
        <button type="submit" className="pill on" disabled={!bulk.trim()}>Add</button>
      </form>
      {bulkMsg && <p className="small notice" role="status">{bulkMsg}</p>}
      <Segmented label="Show" value={view} onChange={setView}
        options={[{ id: 'mine', label: 'My pantry' }, { id: 'all', label: 'All items' }] as const} />
      <div className="addrow">
        <label className="sr" htmlFor="pantry-search">Search</label>
        <input id="pantry-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. eggs" />
      </div>

      {!items ? <p className="muted">Loading…</p> : shown.length === 0 ? (
        <div className="card dashed muted">
          {view === 'mine' ? <>Nothing tracked yet. Switch to <strong>All items</strong> and tap <strong>+ Track</strong> on what you keep at home.</> : 'No matches.'}
        </div>
      ) : (
        <div className="list masonry">
          {SECTIONS.map((s) => {
            const xs = shown.filter((i) => i.section === s);
            if (!xs.length) return null;
            return (
              <div key={s}>
                <div className="grouphead"><span>{s}</span><span>{xs.length}</span></div>
                <ul className="card items pantry">
                  {xs.map((i) => {
                    const st = i.status ?? 'none';
                    return (
                      <li key={i.ingredient_id}>
                        <span className="grow name">{i.name}</span>
                        {i.status && i.status !== 'out' && (
                          <button type="button" className={`soonbtn ${i.use_soon ? 'on' : ''}`} aria-pressed={i.use_soon}
                            onClick={() => save(i, i.status, !i.use_soon)}>Use soon</button>
                        )}
                        <button type="button" className={`status ${st}`} onClick={() => save(i, NEXT[st], i.use_soon)}
                          aria-label={`${i.name}: ${i.status ? LABEL[st] : 'not tracked'}. Tap to change.`}>{LABEL[st]}</button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
