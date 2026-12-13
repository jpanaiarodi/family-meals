import { useEffect, useState } from 'react';
import type { Household } from '../../shared/types';
import { parseMenu, type MenuEntry } from '../../shared/menu';
import { api, ApiError } from '../api';
import { fmtDate } from '../week';

export default function SchoolLunch({ household }: { household: Household }) {
  const kid = household.members.find((m) => m.kind === 'child');
  const [saved, setSaved] = useState<MenuEntry[] | null>(null);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<{ entries: MenuEntry[]; skipped: string[] } | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => kid && api.schoolLunch(kid.id).then(setSaved).catch(() => setMsg('Could not load the menu'));
  useEffect(() => { load(); }, []);
  if (!kid) return <section className="narrow"><a href="#family" className="back">‹ Family</a><p>No kids in the household.</p></section>;

  const read = () => { setPreview(parseMenu(text)); setMsg(''); };
  const save = async () => {
    if (!preview?.entries.length) return;
    try {
      const r = await api.saveSchoolLunch(kid.id, preview.entries);
      setMsg(`Saved ${r.saved} lunches. The planner will skip matching dinners.`); setText(''); setPreview(null); load();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : 'Could not save'); }
  };
  const edit = (i: number, item: string) => setPreview((p) => p && { ...p, entries: p.entries.map((e, n) => (n === i ? { ...e, item } : e)) });

  return (
    <section className="narrow">
      <a href="#family" className="back">‹ Family</a>
      <h1>{kid.name}'s school lunch</h1>
      <p className="small">Paste the month's menu (from the school website, an email or a PDF). One day per line, with the date first: "12/14 Cheeseburger" or "Mon Dec 14 – Pizza" both work. On days that match, the planner picks a different dinner.</p>
      <label className="sr" htmlFor="menu-text">Menu text</label>
      <textarea id="menu-text" className="menu-box" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'12/14 Cheeseburger\n12/15 Chicken nuggets\n12/16 Philly cheesesteak'} />
      <div className="row actions"><button type="button" className="pill on" onClick={read} disabled={!text.trim()}>Read the menu</button></div>

      {preview && (
        <div className="card">
          <h2>Found {preview.entries.length} {preview.entries.length === 1 ? 'day' : 'days'}</h2>
          <p className="small">Fix any dish names, then save.</p>
          <ul className="plain-list menu-list">
            {preview.entries.map((e, i) => (
              <li key={e.date}>
                <span className="when">{fmtDate(e.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                <label className="sr" htmlFor={`m-${e.date}`}>Lunch on {e.date}</label>
                <input id={`m-${e.date}`} value={e.item} maxLength={80} onChange={(x) => edit(i, x.target.value)} />
              </li>
            ))}
          </ul>
          {preview.skipped.length > 0 && <p className="small">Skipped (no date found): {preview.skipped.join(' · ')}</p>}
          <div className="row actions">
            <button type="button" className="pill on" onClick={save} disabled={!preview.entries.length}>Save {preview.entries.length} lunches</button>
            <button type="button" className="pill" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className="small" role="status">{msg}</p>}

      <h2 className="sectionhead">Coming up</h2>
      {!saved ? <p className="muted">Loading…</p> : saved.length === 0 ? <div className="card dashed muted">No school lunches saved yet.</div> : (
        <ul className="card items">
          {saved.map((e) => (
            <li key={e.date}>
              <span className="grow"><span className="name">{e.item}</span><span className="small">{fmtDate(e.date, { weekday: 'long', month: 'short', day: 'numeric' })}</span></span>
              <button type="button" className="x" aria-label={`Remove ${e.item} on ${e.date}`} onClick={() => api.deleteSchoolLunch(kid.id, e.date).then(load)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
