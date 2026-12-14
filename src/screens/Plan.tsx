import { useEffect, useState } from 'react';
import type { CoreMeal, Household, PlanDay, PrepList, WeekPlan } from '../../shared/types';
import { api, ApiError } from '../api';
import { Icon } from '../icons';
import { Modal } from '../components/Modal';
import { fmtDate, openingWeek, shiftWeek, localToday } from '../week';

const fmt = fmtDate;

/** "This week", "Next week", "Last week", or the dates for anything further out. */
function weekName(weekOf?: string) {
  if (!weekOf) return 'This week';
  const today = localToday();
  const diff = (w: string) => Math.round((Date.parse(w) - Date.parse(weekOf)) / 864e5);
  const into = diff(today); // days from that Sunday to today
  if (into >= 0 && into <= 6) return 'This week';
  if (into >= -7 && into < 0) return 'Next week';
  if (into >= 7 && into <= 13) return 'Last week';
  return `${fmtDate(weekOf, { month: 'short', day: 'numeric' })} – ${fmtDate(shiftWeek(weekOf, 6), { month: 'short', day: 'numeric' })}`;
}

export default function Plan({ household }: { household: Household }) {
  const [week, setWeek] = useState<string>(openingWeek);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [prep, setPrep] = useState<PrepList | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // 'week' or a date being swapped
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<PlanDay | null>(null); // day whose "Choose a dinner" is open
  const [dinners, setDinners] = useState<CoreMeal[] | null>(null);

  const load = (w: string) =>
    Promise.all([api.plan(w), api.prep(w)])
      .then(([p, t]) => { setPlan(p); setPrep(t); })
      .catch(() => setError('Could not load this week'));
  useEffect(() => { setError(null); setConfirming(false); load(week); }, [week]);

  const run = async (key: string, job: () => Promise<unknown>) => {
    setBusy(key); setError(null); setConfirming(false);
    try { await job(); await load(plan?.week_of ?? week); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong'); }
    setBusy(null);
  };
  const planWeek = () => run('week', () => api.generatePlan(plan?.week_of ?? week));
  const swap = (d: PlanDay) => run(d.date, () => api.swapDay(d.date));
  const openChoose = (d: PlanDay) => {
    setChoosing(d);
    if (!dinners) api.meals().then(setDinners).catch(() => setError('Could not load your dinners'));
  };
  const choose = (d: PlanDay, c: { core_meal_id: number } | { free: true } | 'surprise') => {
    setChoosing(null);
    run(d.date, () => (c === 'surprise' ? api.swapDay(d.date) : api.setDay(d.date, c)));
  };
  const tick = async (id: number, done: boolean) => {
    setPrep((p) => p && { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, done } : t)) });
    try { await api.checkPrep(id, done); } catch { setPrep((p) => p && { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, done: !done } : t)) }); }
  };

  const member = (id: number) => household.members.find((m) => m.id === id);
  const cooks = plan?.days.filter((d) => d.kind === 'cook').length ?? 0;
  const lefts = plan?.days.filter((d) => d.kind === 'leftover').length ?? 0;
  const planned = cooks > 0;

  return (
    <section>
      <div className="weekbar">
        <button className="iconbtn" aria-label="Previous week" onClick={() => plan && setWeek(shiftWeek(plan.week_of, -7))}><Icon name="left" /></button>
        <div>
          <div className="eyebrow">{plan ? `Week of ${fmt(plan.week_of, { month: 'short', day: 'numeric' })}` : ' '}</div>
          <h1>{weekName(plan?.week_of)}</h1>
        </div>
        <button className="iconbtn" aria-label="Next week" onClick={() => plan && setWeek(shiftWeek(plan.week_of, 7))}><Icon name="right" /></button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {plan && (
        <>
          <div className="chips planbar">
            {planned && <span className="chip green">{cooks} cook nights</span>}
            {planned && lefts > 0 && <span className="chip orange">{lefts} leftover nights</span>}
            <span className="spacer" />
            {!planned ? (
              <button type="button" className="pill on" onClick={planWeek} disabled={!!busy}>{busy === 'week' ? 'Planning…' : 'Plan my week'}</button>
            ) : confirming ? (
              <span className="confirm">
                Replace this week?
                <button type="button" className="pill on" onClick={planWeek} disabled={!!busy}>Yes, re-plan</button>
                <button type="button" className="pill" onClick={() => setConfirming(false)}>Keep it</button>
              </span>
            ) : (
              <button type="button" className="pill" onClick={() => setConfirming(true)} disabled={!!busy}>{busy === 'week' ? 'Planning…' : 'Re-plan week'}</button>
            )}
          </div>
          {!planned && <div className="card dashed muted">Nothing planned yet. <strong>Plan my week</strong> picks dinners from your core 10 using your house rules, writes the Sunday prep list and updates the shopping list.</div>}

          <ol className="week">
            {plan.days.map((d) => (
              <li key={d.date} className={`daycard ${d.kind}${d.date === localToday() ? ' today' : d.date < localToday() ? ' past' : ''}`} aria-current={d.date === localToday() ? 'date' : undefined}>
                <div className="date">
                  <span>{d.date === localToday() ? 'TODAY' : fmt(d.date, { weekday: 'short' }).toUpperCase()}</span>
                  <strong>{fmt(d.date, { day: 'numeric' })}</strong>
                </div>
                <div className="body">
                  <div className="title">
                    {d.kind === 'empty' ? <span className="muted">Nothing planned</span>
                      : d.kind === 'free' || d.kind === 'out' ? <span className="muted">Free night</span>
                      : d.kind === 'leftover' ? `Leftovers: ${d.title}`
                      : <a href={`#recipe-${d.date}`} className="dishlink">{d.title}</a>}
                  </div>
                  {d.kind === 'cook' && d.minutes != null && <div className="sub">{d.minutes} min · {d.core_meal}</div>}
                  {d.kind === 'leftover' && d.leftover_of_date && <div className="sub">From {fmt(d.leftover_of_date, { weekday: 'long' })}</div>}
                  {d.plates.length > 0 && (
                    <ul className="plates">
                      {d.plates.map((p) => {
                        const m = member(p.member_id);
                        return <li key={p.member_id}><span className="dot" style={{ background: m?.color }} aria-label={m?.name}>{m?.name[0]}</span>{p.note?.split('; fallback:')[0]}</li>;
                      })}
                    </ul>
                  )}
                </div>
                <div className="dayside">
                  {d.cook_twice && <span className="chip green small">Cook 2×</span>}
                  {d.kind === 'leftover' && <span className="chip orange small">Leftovers</span>}
                  <div className="dayactions">
                    {d.kind === 'cook' && <>
                      <a href={`#recipe-${d.date}`} className="recipebtn" title="Recipe" aria-label={`Recipe: ${d.title}`}><Icon name="recipe" size={16} /><span className="lbl">Recipe</span></a>
                      <button type="button" className="swap" onClick={() => swap(d)} disabled={!!busy}
                        title="Swap for a different dinner" aria-label={`Swap ${fmt(d.date, { weekday: 'long' })}'s dinner`}>
                        {busy === d.date ? '…' : <Icon name="swap" size={16} />}
                      </button>
                    </>}
                    <button type="button" className="swap" onClick={() => openChoose(d)} disabled={!!busy}
                      title="Choose the dinner" aria-label={`Choose ${fmt(d.date, { weekday: 'long' })}'s dinner`}>
                      {busy === d.date && d.kind !== 'cook' ? '…' : <Icon name="edit" size={16} />}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>

          {prep && prep.tasks.length > 0 && (
            <section className="card prep">
              <header><h2>Sunday prep</h2><span className="small">{prep.tasks.filter((t) => t.done).length} of {prep.tasks.length} done</span></header>
              <ul>
                {prep.tasks.map((t) => (
                  <li key={t.id} className={t.done ? 'done' : ''}>
                    <label><input type="checkbox" checked={t.done} onChange={(e) => tick(t.id, e.target.checked)} />{t.task}</label>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {choosing && (
        <Modal title={`${fmt(choosing.date, { weekday: 'long', month: 'short', day: 'numeric' })}: pick dinner`} onClose={() => setChoosing(null)} wide>
          <div className="pickopts">
            {choosing.kind === 'cook' && <button type="button" className="pill" onClick={() => choose(choosing, 'surprise')}><Icon name="swap" size={16} /> Surprise me</button>}
            {choosing.kind !== 'free' && choosing.kind !== 'out' && <button type="button" className="pill" onClick={() => choose(choosing, { free: true })}>Free night (eating out)</button>}
          </div>
          {!dinners ? <p className="muted">Loading…</p> : (
            <ul className="pickgrid">
              {dinners.map((m) => (
                <li key={m.id}>
                  <button type="button" className={`pickbtn${choosing.kind === 'cook' && choosing.core_meal === m.name ? ' current' : ''}`}
                    onClick={() => choose(choosing, { core_meal_id: m.id })}>
                    <strong>{m.name}</strong>
                    <span className="small">{[m.minutes != null && `${m.minutes} min`, m.favorite && 'Favorite', choosing.kind === 'cook' && choosing.core_meal === m.name && 'On the plan now'].filter(Boolean).join(' · ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="small">The app picks the swaps (protein, veg, flavor) by your usual rules.</p>
        </Modal>
      )}
    </section>
  );
}
