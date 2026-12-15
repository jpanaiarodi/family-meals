import { useEffect, useRef, useState } from 'react';
import { OFF_NIGHTS, KIND_LABEL, type BrickKind, type CoreMeal, type Household, type Member, type Slot, type TodayMeal, type TodayPerson, type WeekMeals, type HouseholdSettings, type OffKind, type PlanDay, type PrepList, type WeekPlan } from '../../shared/types';
import { api, ApiError } from '../api';
import { Icon } from '../icons';
import { Modal } from '../components/Modal';
import { PersonSwitch } from '../components/PersonSwitch';
import { SlotEditor, slotTitle } from '../components/SlotEditor';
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

const OFF_KINDS = Object.keys(OFF_NIGHTS) as OffKind[];
const KINDS: BrickKind[] = ['protein', 'flavor', 'veg', 'carb'];

/** Week settings: how many dinners, big-batch nights, weeknight time limit, what other nights are. */
function SettingsForm({ household, onSaved, onCancel }: { household: Household; onSaved: () => void; onCancel: () => void }) {
  const [s, setS] = useState<HouseholdSettings>({
    dinners_per_week: household.dinners_per_week, cook_twice: household.cook_twice,
    weeknight_max_min: household.weeknight_max_min, off_night: household.off_night,
  });
  const [err, setErr] = useState('');
  const set = <K extends keyof HouseholdSettings>(k: K, v: HouseholdSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const bigMax = Math.min(2, 7 - s.dinners_per_week);
  const leftovers = Math.min(s.cook_twice, bigMax);
  const off = 7 - s.dinners_per_week - leftovers;
  const save = async () => {
    try { await api.saveSettings({ ...s, cook_twice: leftovers }); onSaved(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save'); }
  };
  const Stepper = ({ label, value, min, max, onChange, hint }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; hint: string }) => (
    <div className="stepper">
      <div className="grow"><strong>{label}</strong><span className="small">{hint}</span></div>
      <button type="button" className="iconbtn" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" className="iconbtn" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
  return (
    <div className="settings">
      <Stepper label="Dinners I cook" value={s.dinners_per_week} min={1} max={7} onChange={(n) => set('dinners_per_week', n)} hint="Nights a week you actually cook" />
      <Stepper label="Big-batch nights" value={leftovers} min={0} max={bigMax} onChange={(n) => set('cook_twice', n)}
        hint={bigMax ? 'Cook double; it covers a leftover night (and lunches)' : 'No room for a leftover night when you cook every night'} />
      <div className="stepper">
        <div className="grow"><strong>Weeknight time limit</strong><span className="small">Favorites can still run long once a week</span></div>
        <select aria-label="Weeknight time limit" value={s.weeknight_max_min} onChange={(e) => set('weeknight_max_min', Number(e.target.value))}>
          {[20, 30, 40, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
        </select>
      </div>
      <div className="label">The other {off === 1 ? 'night is' : `${off} nights are`} usually</div>
      <div className="offpick">
        {OFF_KINDS.map((k) => (
          <button key={k} type="button" className={`pickbtn${s.off_night === k ? ' current' : ''}`} aria-pressed={s.off_night === k} onClick={() => set('off_night', k)}>
            <strong>{OFF_NIGHTS[k].emoji} {OFF_NIGHTS[k].label}</strong><span className="small">{OFF_NIGHTS[k].note}</span>
          </button>
        ))}
      </div>
      <p className="small weekline">Your week: {s.dinners_per_week} cooked · {leftovers} leftover · {off} {OFF_NIGHTS[s.off_night].label.toLowerCase()}</p>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row actions"><button type="button" className="pill on" onClick={save}>Save</button><button type="button" className="pill" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

const SLOTS: { slot: Slot | 'dinner'; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' }, { slot: 'lunch', label: 'Lunch' }, { slot: 'snack', label: 'Snack' }, { slot: 'dinner', label: 'Dinner' },
];

/** Width of an element, kept up to date (the week switches layout on its own width, not the window's). */
function useWidth<T extends HTMLElement>() {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  // A callback ref: starts watching whenever the element appears (the week renders after it loads)
  const ref = (el: T | null) => {
    ro.current?.disconnect();
    if (!el) return;
    ro.current = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.current.observe(el);
  };
  useEffect(() => () => ro.current?.disconnect(), []);
  return [ref, w] as const;
}

/** One square: a person's breakfast, lunch or snack that day. */
function MealCell({ items, onClick, label }: { items: TodayMeal[]; onClick: () => void; label: string }) {
  const tone = (m: TodayMeal) => (m.kind === 'skip' ? 'skip' : /^Leftovers/.test(m.name) ? 'left' : m.kind === 'swap' || m.kind === 'extra' ? 'changed' : '');
  return (
    <button type="button" className={`cell${items.length ? ' ' + tone(items[0]) : ' empty'}`} onClick={onClick} aria-label={label}>
      {items.length ? items.map((m, i) => <span key={i} className={`cellmeal ${tone(m)}`}>{m.kind === 'extra' ? `+ ${m.name}` : m.name}</span>) : <span className="cellmeal">+ Add</span>}
    </button>
  );
}

/** The dinner square: the whole family's dinner that night. */
function DinnerCell({ d, onClick }: { d: PlanDay; onClick: () => void }) {
  const off = d.kind === 'free' || d.kind === 'out' ? OFF_NIGHTS[d.off ?? 'fend'] : null;
  return (
    <button type="button" className={`cell dinner ${d.kind}`} onClick={onClick} aria-label={`Dinner ${fmt(d.date, { weekday: 'long' })}: ${d.title ?? off?.label ?? 'nothing planned'}`}>
      <span className="cellmeal">{off ? `${off.emoji} ${off.label}` : d.kind === 'leftover' ? `Leftovers: ${d.title}` : d.kind === 'empty' ? '+ Plan dinner' : d.title}</span>
      {d.cook_twice && <span className="celltag">Big batch</span>}
    </button>
  );
}

type Metric = { key: 'protein' | 'fiber' | 'kcal'; label: string; unit: string };
const METRICS: Metric[] = [{ key: 'protein', label: 'Protein', unit: ' g' }, { key: 'fiber', label: 'Fiber', unit: ' g' }, { key: 'kcal', label: 'Calories', unit: '' }];

/**
 * A day's protein, fiber and calories as bars against the person's targets
 * (or against the week's highest day when there's no target).
 * cols: three small upright bars (the desktop grid's bottom row reads like a chart); rows: horizontal bars (phone).
 */
function DayBars({ p, weekMax, layout }: { p: TodayPerson | undefined; weekMax: Record<Metric['key'], number>; layout: 'cols' | 'rows' }) {
  if (!p?.track_numbers) return null;
  const shown = METRICS.filter((m) => m.key !== 'kcal' || p.show_calories);
  const SCALE = 1.25; // bars go up to 125% of target; the target line sits at 80%
  return (
    <div className={`daybars ${layout}`} role="img"
      aria-label={shown.map((m) => `${m.label} ${Math.round(p.totals[m.key])}${p.targets[m.key] ? ` of ${p.targets[m.key]}` : ''}${m.unit}`).join(', ')}>
      {shown.map((m) => {
        const v = p.totals[m.key]; const t = p.targets[m.key];
        const frac = t ? Math.min(v / (t * SCALE), 1) : weekMax[m.key] ? v / weekMax[m.key] : 0;
        const tone = !t ? 'none' : m.key === 'kcal' ? (v > t * 1.1 ? 'over' : v >= t * 0.85 ? 'ok' : 'low') : v >= t * 0.9 ? 'ok' : 'low';
        const short = m.key === 'kcal' && v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`;
        return layout === 'cols' ? (
          <span key={m.key} className={`bar ${m.key} ${tone}`} title={`${m.label}: ${Math.round(v)}${t ? ` of ${t}` : ''}${m.unit}`}>
            <span className="track">{t ? <i className="target" /> : null}<b style={{ height: `${frac * 100}%` }} /></span>
            <span className="v">{short}</span>
            <span className="k">{m.key === 'kcal' ? 'kcal' : m.label[0]}</span>
          </span>
        ) : (
          <span key={m.key} className={`hbar ${m.key} ${tone}`}>
            <span className="k">{m.label}</span>
            <span className="track">{t ? <i className="target" /> : null}<b style={{ width: `${frac * 100}%` }} /></span>
            <span className="v">{Math.round(v).toLocaleString()}{t ? <span className="of">/{t.toLocaleString()}</span> : null}{m.unit}</span>
          </span>
        );
      })}
    </div>
  );
}

export default function Plan({ household, meId, onSettingsSaved }: { household: Household; meId: number; onSettingsSaved: () => void }) {

  const [week, setWeek] = useState<string>(openingWeek);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [prep, setPrep] = useState<PrepList | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // 'week' or a date being swapped
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<PlanDay | null>(null); // day whose "Choose a dinner" is open
  const [dinners, setDinners] = useState<CoreMeal[] | null>(null);
  const [version, setVersion] = useState<{ meal: number; bricks: Partial<Record<BrickKind, number>>; named?: number | null } | null>(null); // dinner being set up in the pop-up
  const [settings, setSettings] = useState<'edit' | 'saved' | null>(null);
  const [who, setWho] = useState<number>(household.members.some((m) => m.id === meId) ? meId : household.members[0]?.id);
  const [meals, setMeals] = useState<WeekMeals | null>(null);
  const [editing, setEditing] = useState<{ date: string; slot: Slot } | null>(null); // a breakfast/lunch/snack square being changed
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [sel, setSel] = useState<string>(localToday());
  const [prepOpen, setPrepOpen] = useState(false); // phone: the day whose meals show under the dinners

  const load = (w: string) =>
    Promise.all([api.plan(w), api.prep(w), api.week(w)])
      .then(([p, t, m]) => { setPlan(p); setPrep(t); setMeals(m); })
      .catch(() => setError('Could not load this week'));
  useEffect(() => { setError(null); setConfirming(false); load(week); }, [week]);
  // Phone: show today if it's in this week, else the week's first day
  useEffect(() => { if (plan && !plan.days.some((d) => d.date === sel)) setSel(plan.days.some((d) => d.date === localToday()) ? localToday() : plan.days[0].date); }, [plan?.week_of]);

  const run = async (key: string, job: () => Promise<unknown>) => {
    setBusy(key); setError(null); setConfirming(false);
    try { await job(); await load(plan?.week_of ?? week); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong'); }
    setBusy(null);
  };
  const planWeek = () => run('week', () => api.generatePlan(plan?.week_of ?? week));
  const openChoose = (d: PlanDay) => {
    setChoosing(d);
    if (!dinners) api.meals().then(setDinners).catch(() => setError('Could not load your dinners'));
  };
  useEffect(() => { document.querySelector('.modalbody')?.scrollTo(0, 0); }, [version?.meal]); // each pop-up page starts at the top
  const versionMeal = version && dinners ? dinners.find((m) => m.id === version.meal) ?? null : null;
  const choose = (d: PlanDay, c: { core_meal_id: number; bricks?: Partial<Record<BrickKind, number>>; version?: number } | { off: OffKind } | { leftovers: true } | { big_batch: boolean } | 'surprise') => {
    setChoosing(null); setVersion(null);
    run(d.date, () => (c === 'surprise' ? api.swapDay(d.date) : api.setDay(d.date, c)));
  };
  const tick = async (id: number, done: boolean) => {
    setPrep((p) => p && { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, done } : t)) });
    try { await api.checkPrep(id, done); } catch { setPrep((p) => p && { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, done: !done } : t)) }); }
  };

  const cooks = plan?.days.filter((d) => d.kind === 'cook').length ?? 0;
  const lefts = plan?.days.filter((d) => d.kind === 'leftover').length ?? 0;
  const planned = cooks > 0;
  const member = household.members.find((m) => m.id === who) as Member | undefined;
  const person = (i: number) => meals?.days[i]?.people.find((p) => p.member_id === who);
  const itemsFor = (i: number, slot: Slot) => person(i)?.meals.filter((m) => m.slot === slot) ?? [];
  const weekMax = Object.fromEntries(METRICS.map((m) => [m.key, Math.max(1, ...(meals?.days ?? []).map((d) => d.people.find((x) => x.member_id === who)?.totals[m.key] ?? 0))])) as Record<Metric['key'], number>;
  const reloadMeals = () => api.week(plan?.week_of ?? week).then(setMeals).catch(() => {});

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
            {planned && 7 - cooks - lefts > 0 && <span className="chip">{7 - cooks - lefts} night{7 - cooks - lefts > 1 ? 's' : ''} off</span>}
            <span className="spacer" />
            {prep && prep.tasks.length > 0 && (
              <button type="button" className={`iconbtn headbtn${prep.tasks.every((t) => t.done) ? '' : ' prepdue'}`} onClick={() => setPrepOpen(true)}
                title={`Sunday prep (${prep.tasks.filter((t) => t.done).length}/${prep.tasks.length} done)`} aria-label="Sunday prep">
                <Icon name="prep" size={18} />
                {!prep.tasks.every((t) => t.done) && <span className="badge">{prep.tasks.length - prep.tasks.filter((t) => t.done).length}</span>}
              </button>
            )}
            <button type="button" className="iconbtn headbtn" onClick={() => setSettings('edit')} title="Week settings" aria-label="Week settings"><Icon name="settings" size={18} /></button>
            {!planned ? (
              <button type="button" className="pill on" onClick={planWeek} disabled={!!busy}>{busy === 'week' ? 'Planning…' : 'Plan dinners'}</button>
            ) : (
              <button type="button" className="iconbtn headbtn" onClick={() => setConfirming(true)} disabled={!!busy}
                title="Re-plan dinners" aria-label="Re-plan dinners"><Icon name="reset" size={18} /></button>
            )}
          </div>
          {!planned && <div className="card dashed muted">No dinners planned yet. <strong>Plan dinners</strong> picks them from your rotation using your house rules, writes the Sunday prep list and updates the shopping list.</div>}

          <div className="weekhead">
            {width >= 900 && <PersonSwitch members={household.members} value={who} onChange={setWho} meId={meId} />}
            <span className="small">{width >= 900 ? "Tap any square to change it, or a day for everyone's meals." : "Tap a dinner or a meal to change it."}</span>
          </div>
          <div className="weekwrap" ref={wrapRef}>
            {width >= 900 ? (
              <div className="weekgrid" role="table" aria-label={`${member?.name}'s week`}>
                <div role="row" className="wg-row">
                  <span role="columnheader" />
                  {plan.days.map((d) => (
                    <span role="columnheader" key={d.date} className={`wg-day${d.date === localToday() ? ' today' : d.date < localToday() ? ' past' : ''}`}>
                      <a href={`#day-${d.date}`} title="Everyone's meals this day">{d.date === localToday() ? 'Today' : fmt(d.date, { weekday: 'short' })} <strong>{fmt(d.date, { day: 'numeric' })}</strong> <span className="chev" aria-hidden="true">›</span></a>
                    </span>
                  ))}
                </div>
                {SLOTS.map(({ slot, label }) => (
                  <div role="row" className={`wg-row${slot === 'dinner' ? ' dinnerrow' : ''}`} key={slot}>
                    <span role="rowheader" className="wg-label">{label}{slot === 'dinner' && <span className="small">Whole family</span>}</span>
                    {plan.days.map((d, i) => (
                      <span role="cell" key={d.date} className={d.date < localToday() ? 'past' : d.date === localToday() ? 'todaycol' : ''}>
                        {slot === 'dinner' ? <DinnerCell d={d} onClick={() => openChoose(d)} />
                          : <MealCell items={itemsFor(i, slot)} label={`${label} ${fmt(d.date, { weekday: 'long' })}`} onClick={() => setEditing({ date: d.date, slot })} />}
                      </span>
                    ))}
                  </div>
                ))}
                {person(0)?.track_numbers && (
                  <div role="row" className="wg-row totals">
                    <span role="rowheader" className="wg-label">{who === meId ? 'Your day' : `${member?.name}'s day`}</span>
                    {plan.days.map((d, i) => <span role="cell" key={d.date} className={d.date < localToday() ? 'past' : ''}><DayBars p={person(i)} weekMax={weekMax} layout="cols" /></span>)}
                  </div>
                )}
              </div>
            ) : (
              <div className="mweek">
                <h3 className="label">Dinners · whole family</h3>
                <ul className="dinnerlist">
                  {plan.days.map((d) => {
                    const off = d.kind === 'free' || d.kind === 'out' ? OFF_NIGHTS[d.off ?? 'fend'] : null;
                    return (
                      <li key={d.date}>
                        <button type="button" className={`dl-row ${d.kind}${d.date === localToday() ? ' today' : d.date < localToday() ? ' past' : ''}`} onClick={() => openChoose(d)}>
                          <span className="dl-day">{d.date === localToday() ? 'Today' : fmt(d.date, { weekday: 'short' })} <strong>{fmt(d.date, { day: 'numeric' })}</strong></span>
                          <span className="dl-name">{off ? `${off.emoji} ${off.label}` : d.kind === 'leftover' ? 'Leftovers' : d.kind === 'empty' ? '+ Plan dinner' : d.title}</span>
                          {d.cook_twice && <span className="celltag">Big batch</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="mealshead-m">
                  <h3 className="label">{who === meId ? 'Your meals' : `${member?.name}'s meals`}</h3>
                  <PersonSwitch members={household.members} value={who} onChange={setWho} meId={meId} />
                </div>
                <div className="daystrip" role="group" aria-label="Day">
                  {plan.days.map((d, i) => {
                    const dot = (slot: Slot | 'dinner') => {
                      if (slot === 'dinner') return d.kind === 'cook' ? 'cook' : d.kind === 'leftover' ? 'left' : d.kind === 'empty' ? 'empty' : 'off';
                      const it = itemsFor(i, slot)[0];
                      return !it ? 'empty' : it.kind === 'skip' ? 'empty' : /^Leftovers/.test(it.name) ? 'left' : it.kind === 'swap' ? 'changed' : 'planned';
                    };
                    return (
                      <button key={d.date} type="button" aria-pressed={d.date === sel} className={`ds-day${d.date === sel ? ' on' : ''}${d.date === localToday() ? ' today' : ''}`} onClick={() => setSel(d.date)}>
                        <span>{fmt(d.date, { weekday: 'narrow' })}</span>
                        <strong>{fmt(d.date, { day: 'numeric' })}</strong>
                        <span className="dots" aria-hidden="true">{SLOTS.map(({ slot }) => <i key={slot} className={dot(slot)} />)}</span>
                      </button>
                    );
                  })}
                </div>
                {(() => {
                  const i = Math.max(0, plan.days.findIndex((d) => d.date === sel));
                  const d = plan.days[i];
                  return (
                    <div className="mday">
                      <div className="mday-head">
                        <strong>{d.date === localToday() ? 'Today' : fmt(d.date, { weekday: 'long' })}</strong>
                        <a href={`#day-${d.date}`}>Everyone ›</a>
                      </div>
                      <DayBars p={person(i)} weekMax={weekMax} layout="rows" />
                      {SLOTS.filter((x) => x.slot !== 'dinner').map(({ slot, label }) => (
                        <div key={slot} className="dayrow">
                          <span className="slotname">{label}</span>
                          <MealCell items={itemsFor(i, slot as Slot)} label={`${label} ${fmt(d.date, { weekday: 'long' })}`} onClick={() => setEditing({ date: d.date, slot: slot as Slot })} />
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

        </>
      )}
      {choosing && (
        <Modal title={`${fmt(choosing.date, { weekday: 'long', month: 'short', day: 'numeric' })}: what's for dinner?`} onClose={() => { setChoosing(null); setVersion(null); }} wide>
          {versionMeal ? (
            <div className="versionpage">
              <button type="button" className="back linkbtn" onClick={() => setVersion(null)}>‹ All dinners</button>
              <h3>{versionMeal.name}</h3>
              <p className="small">{[versionMeal.minutes != null && `${versionMeal.minutes} min`, versionMeal.favorite && 'Favorite'].filter(Boolean).join(' · ')}</p>
              {versionMeal.versions.length > 0 && (
                <fieldset className="versionrow">
                  <legend>Your versions</legend>
                  <div className="chips">
                    {versionMeal.versions.length > 1 && (
                      <button type="button" className={`chip pickchip${version!.named === undefined ? ' chosen' : ''}`} aria-pressed={version!.named === undefined}
                        onClick={() => setVersion({ meal: versionMeal.id, bricks: {}, named: undefined })}>🎲 Surprise me</button>
                    )}
                    {versionMeal.versions.map((v) => (
                      <button key={v.id} type="button" className={`chip pickchip${version!.named === v.id ? ' chosen' : ''}`} aria-pressed={version!.named === v.id}
                        onClick={() => setVersion({ meal: versionMeal.id, bricks: {}, named: v.id })}>{v.title}</button>
                    ))}
                  </div>
                </fieldset>
              )}
              {!versionMeal.versions_only && versionMeal.bricks.some((b) => b.kind === 'protein') && (
                <>
                  {versionMeal.versions.length > 0 && <h4 className="label mixhead">Or mix your own</h4>}
              {KINDS.filter((k) => versionMeal.bricks.some((b) => b.kind === k)).map((k) => {
                const options = versionMeal.bricks.filter((b) => b.kind === k);
                return (
                  <fieldset key={k} className="versionrow">
                    <legend>{KIND_LABEL[k]}</legend>
                    <div className="chips">
                      {options.length > 1 && (
                        <button type="button" className={`chip pickchip${version!.named == null && version!.bricks[k] == null ? ' chosen' : ''}`} aria-pressed={version!.named == null && version!.bricks[k] == null}
                          onClick={() => setVersion({ meal: versionMeal.id, bricks: { ...version!.bricks, [k]: undefined }, named: null })}>🎲 Surprise me</button>
                      )}
                      {options.map((b) => {
                        const on = version!.named == null && (options.length === 1 || version!.bricks[k] === b.id);
                        return (
                          <button key={b.id} type="button" className={`chip pickchip${on ? ' chosen' : ''}`} aria-pressed={on} disabled={options.length === 1}
                            onClick={() => setVersion({ meal: versionMeal.id, bricks: { ...version!.bricks, [k]: b.id }, named: null })}>{b.name}</button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
                </>
              )}
              <p className="small muted"><a href="#meals">Add or edit versions in the Meal Bank ›</a></p>
              <div className="row actions sticky-actions">
                <button type="button" className="pill on" onClick={() => choose(choosing, version!.named != null ? { core_meal_id: versionMeal.id, version: version!.named } : { core_meal_id: versionMeal.id, bricks: version!.bricks })}>
                  Cook this {fmt(choosing.date, { weekday: 'long' })}
                </button>
                <button type="button" className="pill" onClick={() => setVersion(null)}>Back</button>
              </div>
            </div>
          ) : (
            <>
          {choosing.kind === 'cook' && (
            <div className="dinnertop">
              <a href={`#recipe-${choosing.date}`} className="pill on"><Icon name="recipe" size={16} /> Open the recipe</a>
              <button type="button" className="pill" onClick={() => choose(choosing, 'surprise')}><Icon name="swap" size={16} /> Surprise me</button>
              <label className="batchtoggle compact" title={choosing.cook_twice ? 'Turn off to cook just tonight; its leftover night becomes a night off' : 'Cook double for leftovers and lunches'}>
                <input type="checkbox" role="switch" checked={choosing.cook_twice} onChange={(e) => choose(choosing, { big_batch: e.target.checked })} />
                <span><strong>Big batch</strong> <span className="small">leftovers + lunches</span></span>
              </label>
            </div>
          )}
          <div className="dinnercols">
            <section>
              <h3 className="label">Not cooking</h3>
              <ul className="picklist">
                {(() => {
                  const src = plan?.days.filter((x) => x.kind === 'cook' && x.date < choosing.date).at(-1);
                  const now = choosing.kind === 'leftover';
                  return (
                    <li>
                      <button type="button" className={`pickrow${now ? ' current' : ''}`} disabled={!src || now} onClick={() => choose(choosing, { leftovers: true })}
                        title={src ? `${src.title} cooks double` : undefined}>
                        <span className="pr-name">♻️ Leftovers</span>
                        <span className="pr-sub">{now ? 'Now' : src ? `from ${fmt(src.date, { weekday: 'short' })}` : 'nothing earlier'}</span>
                      </button>
                    </li>
                  );
                })()}
                {OFF_KINDS.map((k) => {
                  const now = (choosing.kind === 'free' || choosing.kind === 'out') && (choosing.off ?? 'fend') === k;
                  return (
                    <li key={k}>
                      <button type="button" className={`pickrow${now ? ' current' : ''}`} disabled={now} onClick={() => choose(choosing, { off: k })} title={OFF_NIGHTS[k].note}>
                        <span className="pr-name">{OFF_NIGHTS[k].emoji} {OFF_NIGHTS[k].label}</span>
                        {now && <span className="pr-sub">Now</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section>
              <h3 className="label">Cook</h3>
              {!dinners ? <p className="muted">Loading…</p> : (
                <ul className="picklist">
                  {dinners.map((m) => {
                    const now = choosing.kind === 'cook' && choosing.core_meal === m.name;
                    return (
                      <li key={m.id}>
                        <button type="button" className={`pickrow${now ? ' current' : ''}`} onClick={() => setVersion({ meal: m.id, bricks: {}, named: m.versions.length ? undefined : null })}>
                          <span className="pr-name">{m.name}</span>
                          <span className="pr-sub">{now ? 'Now' : m.minutes != null ? `${m.minutes} min` : ''}</span>
                          <span className="chev" aria-hidden="true">›</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
            </>
          )}
        </Modal>
      )}
      {settings && (
        <Modal title="Week settings" onClose={() => setSettings(null)}>
          {settings === 'edit' ? (
            <SettingsForm household={household} onCancel={() => setSettings(null)} onSaved={() => { onSettingsSaved(); setSettings('saved'); }} />
          ) : (
            <div>
              <p>Saved. New weeks plan this way from now on.</p>
              <p className="small">This week's dinners haven't changed. Re-plan them to use the new settings? Dinners you picked by hand get replaced.</p>
              <div className="row actions">
                <button type="button" className="pill on" onClick={() => { setSettings(null); planWeek(); }}>Re-plan dinners</button>
                <button type="button" className="pill" onClick={() => setSettings(null)}>Keep this week</button>
              </div>
            </div>
          )}
        </Modal>
      )}
      {editing && member && meals && (
        <Modal title={slotTitle(member, editing.date, editing.slot)} onClose={() => setEditing(null)} wide>
          <SlotEditor household={household} member={member} date={editing.date} slot={editing.slot}
            current={itemsFor(plan!.days.findIndex((d) => d.date === editing.date), editing.slot)}
            onChanged={reloadMeals} onClose={() => setEditing(null)} />
        </Modal>
      )}
      {confirming && (
        <Modal title="Re-plan dinners?" onClose={() => setConfirming(false)}>
          <p className="small">This replaces this week's dinners, including ones you picked by hand, and updates the prep list and shopping list.</p>
          <div className="row">
            <button type="button" className="pill on" onClick={() => { setConfirming(false); planWeek(); }} disabled={!!busy}>Yes, re-plan</button>
            <button type="button" className="pill" onClick={() => setConfirming(false)}>Keep them</button>
          </div>
        </Modal>
      )}
      {prepOpen && prep && (
        <Modal title="Sunday prep" onClose={() => setPrepOpen(false)}>
          <p className="small">{prep.tasks.filter((t) => t.done).length} of {prep.tasks.length} done. This list follows the dinners and meals planned for the week.</p>
          <ul className="preplist">
            {prep.tasks.map((t) => (
              <li key={t.id} className={t.done ? 'done' : ''}>
                <label><input type="checkbox" checked={t.done} onChange={(e) => tick(t.id, e.target.checked)} />{t.task}</label>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}
