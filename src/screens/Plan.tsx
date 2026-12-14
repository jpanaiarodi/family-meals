import { useEffect, useState } from 'react';
import { OFF_NIGHTS, type BrickKind, type CoreMeal, type Household, type HouseholdSettings, type OffKind, type PlanDay, type PrepList, type WeekPlan } from '../../shared/types';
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

const OFF_KINDS = Object.keys(OFF_NIGHTS) as OffKind[];
const KINDS: BrickKind[] = ['protein', 'flavor', 'veg', 'carb'];
const KIND_LABEL: Record<BrickKind, string> = { protein: 'Protein', flavor: 'Flavor', veg: 'Veg', carb: 'Carb' };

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

/** The top of a day card: a link to the recipe on cook nights, plain otherwise. */
function DayMain({ href, label, children }: { href?: string; label?: string; children: React.ReactNode }) {
  return href ? <a href={href} className="daymain link" aria-label={label}>{children}</a> : <div className="daymain">{children}</div>;
}

export default function Plan({ household, onSettingsSaved }: { household: Household; onSettingsSaved: () => void }) {
  const [week, setWeek] = useState<string>(openingWeek);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [prep, setPrep] = useState<PrepList | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // 'week' or a date being swapped
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<PlanDay | null>(null); // day whose "Choose a dinner" is open
  const [dinners, setDinners] = useState<CoreMeal[] | null>(null);
  const [version, setVersion] = useState<{ meal: number; bricks: Partial<Record<BrickKind, number>> } | null>(null); // dinner being set up in the pop-up
  const [settings, setSettings] = useState<'edit' | 'saved' | null>(null);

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
  useEffect(() => { document.querySelector('.modalbody')?.scrollTo(0, 0); }, [version?.meal]); // each pop-up page starts at the top
  const versionMeal = version && dinners ? dinners.find((m) => m.id === version.meal) ?? null : null;
  const choose = (d: PlanDay, c: { core_meal_id: number; bricks?: Partial<Record<BrickKind, number>> } | { off: OffKind } | { leftovers: true } | { big_batch: boolean } | 'surprise') => {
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
            <button type="button" className="pill" onClick={() => setSettings('edit')}><Icon name="settings" size={16} /> Week settings</button>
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

          <div className="weekwrap">
          <ol className="week">
            {plan.days.map((d) => (
              <li key={d.date} className={`daycard ${d.kind}${d.date === localToday() ? ' today' : d.date < localToday() ? ' past' : ''}`} aria-current={d.date === localToday() ? 'date' : undefined}>
                <DayMain href={d.kind === 'cook' ? `#recipe-${d.date}` : undefined} label={d.kind === 'cook' ? `Recipe: ${d.title}` : undefined}>
                <div className="date">
                  <span>{d.date === localToday() ? 'TODAY' : fmt(d.date, { weekday: 'short' }).toUpperCase()}</span>
                  <strong>{fmt(d.date, { day: 'numeric' })}</strong>
                </div>
                <div className="body">
                  <div className="title">
                    {d.kind === 'empty' ? <span className="muted">Nothing planned</span>
                      : d.kind === 'free' || d.kind === 'out' ? <span className="offname">{OFF_NIGHTS[d.off ?? 'fend'].emoji} {OFF_NIGHTS[d.off ?? 'fend'].label}</span>
                      : d.kind === 'leftover' ? `Leftovers: ${d.title}`
                      : d.title}
                  </div>
                  {d.kind === 'cook' && d.minutes != null && <div className="sub">{d.minutes} min · {d.core_meal}</div>}
                  {d.kind === 'leftover' && d.leftover_of_date && <div className="sub">From {fmt(d.leftover_of_date, { weekday: 'long' })}</div>}
                  {(d.kind === 'free' || d.kind === 'out') && <div className="sub">{OFF_NIGHTS[d.off ?? 'fend'].note}</div>}
                </div>
                </DayMain>
                <div className="dayside">
                  {d.cook_twice && <span className="chip green small">Big batch</span>}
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
          </div>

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
        <Modal title={`${fmt(choosing.date, { weekday: 'long', month: 'short', day: 'numeric' })}: what's for dinner?`} onClose={() => { setChoosing(null); setVersion(null); }} wide>
          {versionMeal ? (
            <div className="versionpage">
              <button type="button" className="back linkbtn" onClick={() => setVersion(null)}>‹ All dinners</button>
              <h3>{versionMeal.name}</h3>
              <p className="small">{[versionMeal.minutes != null && `${versionMeal.minutes} min`, versionMeal.favorite && 'Favorite'].filter(Boolean).join(' · ')}</p>
              {KINDS.filter((k) => versionMeal.bricks.some((b) => b.kind === k)).map((k) => {
                const options = versionMeal.bricks.filter((b) => b.kind === k);
                return (
                  <fieldset key={k} className="versionrow">
                    <legend>{KIND_LABEL[k]}</legend>
                    <div className="chips">
                      {options.length > 1 && (
                        <button type="button" className={`chip pickchip${version!.bricks[k] == null ? ' chosen' : ''}`} aria-pressed={version!.bricks[k] == null}
                          onClick={() => setVersion({ meal: versionMeal.id, bricks: { ...version!.bricks, [k]: undefined } })}>🎲 Surprise me</button>
                      )}
                      {options.map((b) => {
                        const on = options.length === 1 || version!.bricks[k] === b.id;
                        return (
                          <button key={b.id} type="button" className={`chip pickchip${on ? ' chosen' : ''}`} aria-pressed={on} disabled={options.length === 1}
                            onClick={() => setVersion({ meal: versionMeal.id, bricks: { ...version!.bricks, [k]: b.id } })}>{b.name}</button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
              <div className="row actions sticky-actions">
                <button type="button" className="pill on" onClick={() => choose(choosing, { core_meal_id: versionMeal.id, bricks: version!.bricks })}>
                  Cook this {fmt(choosing.date, { weekday: 'long' })}
                </button>
                <button type="button" className="pill" onClick={() => setVersion(null)}>Back</button>
              </div>
            </div>
          ) : (
            <>
          {choosing.kind === 'cook' && (
              <label className="batchtoggle">
                <input type="checkbox" role="switch" checked={choosing.cook_twice} onChange={(e) => choose(choosing, { big_batch: e.target.checked })} />
                <span className="grow"><strong>Big batch</strong>
                  <span className="small">{choosing.cook_twice
                    ? 'Cooks double for leftovers and lunches. Turn off to cook just tonight; its leftover night becomes a night off.'
                    : 'Cook double: covers lunches, and you can make a later night Leftovers.'}</span></span>
              </label>
            )}
            <div className="pickopts">
              {choosing.kind === 'cook' && <button type="button" className="pill" onClick={() => choose(choosing, 'surprise')}><Icon name="swap" size={16} /> Surprise me</button>}
            </div>
            <div className="label">Not cooking</div>
            <div className="offpick">
              {(() => {
                const src = plan?.days.filter((x) => x.kind === 'cook' && x.date < choosing.date).at(-1);
                return (
                  <button type="button" className={`pickbtn${choosing.kind === 'leftover' ? ' current' : ''}`} disabled={!src || choosing.kind === 'leftover'}
                    onClick={() => choose(choosing, { leftovers: true })}>
                    <strong>♻️ Leftovers</strong>
                    <span className="small">{choosing.kind === 'leftover' ? 'On the plan now' : src ? `From ${fmt(src.date, { weekday: 'long' })}: ${src.title} (cooks double)` : 'Nothing cooked earlier this week'}</span>
                  </button>
                );
              })()}
              {OFF_KINDS.map((k) => {
                const now = (choosing.kind === 'free' || choosing.kind === 'out') && (choosing.off ?? 'fend') === k;
                return (
                  <button key={k} type="button" className={`pickbtn${now ? ' current' : ''}`} disabled={now} onClick={() => choose(choosing, { off: k })}>
                    <strong>{OFF_NIGHTS[k].emoji} {OFF_NIGHTS[k].label}</strong><span className="small">{now ? 'On the plan now' : OFF_NIGHTS[k].note}</span>
                  </button>
                );
              })}
            </div>
            <div className="label">Cook</div>
            {!dinners ? <p className="muted">Loading…</p> : (
              <ul className="pickgrid">
                {dinners.map((m) => (
                  <li key={m.id}>
                    <button type="button" className={`pickbtn${choosing.kind === 'cook' && choosing.core_meal === m.name ? ' current' : ''}`}
                      onClick={() => setVersion({ meal: m.id, bricks: {} })}>
                      <strong>{m.name} <span className="chev" aria-hidden="true">›</span></strong>
                      <span className="small">{[m.minutes != null && `${m.minutes} min`, m.favorite && 'Favorite', choosing.kind === 'cook' && choosing.core_meal === m.name && 'On the plan now'].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="small">Tap a dinner to choose its version. Anything left on 🎲 Surprise me is picked by your usual rules.</p>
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
              <p className="small">This week's plan hasn't changed. Re-plan it to use the new settings? Anything you picked by hand gets replaced.</p>
              <div className="row actions">
                <button type="button" className="pill on" onClick={() => { setSettings(null); planWeek(); }}>Re-plan this week</button>
                <button type="button" className="pill" onClick={() => setSettings(null)}>Keep this week</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
