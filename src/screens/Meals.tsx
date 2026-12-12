import { useEffect, useState } from 'react';
import type { BrickKind, CoreMeal, Household, PersonalMeal, Slot } from '../../shared/types';
import { api } from '../api';
import { Segmented } from '../components/Segmented';
import { fmtDate, openingWeek } from '../week';

const KINDS: { kind: BrickKind; label: string }[] = [
  { kind: 'protein', label: 'Protein' }, { kind: 'veg', label: 'Veg' },
  { kind: 'flavor', label: 'Flavor' }, { kind: 'carb', label: 'Carb' },
];

function Dinners() {
  const [meals, setMeals] = useState<CoreMeal[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.meals().then(setMeals).catch(() => setError('Could not load meals')); }, []);
  if (error) return <p className="error">{error}</p>;
  if (!meals) return <p className="muted">Loading…</p>;
  return (
    <>
      <p className="small">Same meals, new remixes. Swap any brick to make it new.</p>
      <div className="list">
        {meals.map((m) => (
          <details key={m.id} className="card meal">
            <summary>
              <span className="num">{m.slot_no}</span>
              <span className="grow">
                <strong>{m.name}</strong>
                <span className="small">{m.minutes ? `${m.minutes} min` : ''}{m.remixes.length ? ` · ${m.remixes.length} remix${m.remixes.length > 1 ? 'es' : ''}` : ''}</span>
              </span>
              {m.favorite && <span className="chip peach small">Favorite</span>}
              {m.good_cook_twice && <span className="chip green small">Cook 2×</span>}
            </summary>
            <div className="bricks">
              {KINDS.map(({ kind, label }) => {
                const bs = m.bricks.filter((b) => b.kind === kind);
                return bs.length ? (
                  <div key={kind}>
                    <div className="label">{label}</div>
                    <div className="chips tight">{bs.map((b) => <span key={b.id} className="chip">{b.name}</span>)}</div>
                  </div>
                ) : null;
              })}
              {m.remixes.length > 0 && (
                <>
                  <div className="label">Remixes you've made</div>
                  <ul className="plain">{m.remixes.map((r) => <li key={r.id}>{r.title}{r.last_made ? ` · ${fmtDate(r.last_made, { month: 'short', day: 'numeric' })}` : ''}</li>)}</ul>
                </>
              )}
            </div>
          </details>
        ))}
        <div className="card dashed muted">Slot 10 is open: add a new favorite when you find one.</div>
      </div>
    </>
  );
}

const SLOTS: { slot: Slot; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' }, { slot: 'lunch', label: 'Lunch' }, { slot: 'snack', label: 'Snack' },
];
const DAYS = { daily: 'Every day', weekdays: 'Weekdays', weekends: 'Weekends' } as const;

function MyMeals({ household }: { household: Household }) {
  const week = openingWeek();
  const [who, setWho] = useState(String(household.members[0]?.id ?? ''));
  const [meals, setMeals] = useState<PersonalMeal[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.personal(week).then((p) => setMeals(p.meals)).catch(() => setError('Could not load meals')); }, [week]);

  const toggle = async (m: PersonalMeal) => {
    setMeals((ms) => ms?.map((x) => (x.id === m.id ? { ...x, picked: !m.picked } : x)) ?? null);
    try { await api.pick(m.id, week, !m.picked); }
    catch { setMeals((ms) => ms?.map((x) => (x.id === m.id ? { ...x, picked: m.picked } : x)) ?? null); setError('Could not save that change'); }
  };

  const member = household.members.find((m) => String(m.id) === who);
  const mine = meals?.filter((m) => String(m.member_id) === who) ?? [];
  return (
    <>
      <Segmented label="Family member" value={who} onChange={setWho}
        options={household.members.map((m) => ({ id: String(m.id), label: m.name }))} />
      {member && (
        <p className="small">
          {[member.goals.join(' · '), ...member.avoids.map((a) => (a.swap_note ? `no ${a.tag} (${a.swap_note})` : `no ${a.tag}`))].filter(Boolean).join(' · ')}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {!meals ? <p className="muted">Loading…</p> : (
        <div className="list">
          {SLOTS.map(({ slot, label }) => {
            const inSlot = mine.filter((m) => m.slot === slot);
            const usual = inSlot.find((m) => m.usual);
            const ideas = inSlot.filter((m) => !m.usual);
            if (!inSlot.length) return null;
            return (
              <section key={slot} className="card slot">
                <header><h2>{label}</h2>{usual && <span className="small">{DAYS[usual.days]}</span>}</header>
                {usual && (
                  <div className="usual">
                    <div className="grow"><strong>{usual.name}</strong>{usual.note && <span className="small">{usual.note}</span>}</div>
                    <span className="chip green small">Usual</span>
                  </div>
                )}
                {ideas.length > 0 && <div className="label">Try this week</div>}
                {ideas.map((m) => (
                  <div key={m.id} className="idea">
                    <div className="grow">
                      <strong>{m.name}</strong>
                      <span className="chips tight">{m.tags.map((t) => <span key={t} className="chip small">{t}</span>)}</span>
                    </div>
                    <button type="button" className={`pill ${m.picked ? 'on' : ''}`} aria-pressed={m.picked} onClick={() => toggle(m)}>
                      {m.picked ? 'Added ✓' : '+ Add'}
                    </button>
                  </div>
                ))}
                {!inSlot.some((m) => m.shop) && <p className="small">Ideas only: nothing goes on the shopping list.</p>}
              </section>
            );
          })}
          <p className="small">Each idea you add covers two days and goes on the shopping list for the week of {fmtDate(week, { month: 'short', day: 'numeric' })}. Rebuild the list on the Shop tab to see it.</p>
        </div>
      )}
    </>
  );
}

export default function Meals({ household }: { household: Household }) {
  const [tab, setTab] = useState<'dinners' | 'mine'>('dinners');
  return (
    <section className="narrow">
      <div className="eyebrow">Your rotation</div>
      <h1>Meals</h1>
      <Segmented label="Meal type" value={tab} onChange={setTab}
        options={[{ id: 'dinners', label: 'Dinners' }, { id: 'mine', label: 'My meals' }] as const} />
      {tab === 'dinners' ? <Dinners /> : <MyMeals household={household} />}
    </section>
  );
}
