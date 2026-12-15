import { useEffect, useState } from 'react';
import type { BrickFull, BrickKind, CoreMeal, Household, PantryItem, PersonalMeal, Slot } from '../../shared/types';
import { api, ApiError } from '../api';
import { DinnerForm, PersonalForm, VersionForm } from '../components/Editors';
import { Modal } from '../components/Modal';
import { Icon } from '../icons';
import { PersonSwitch } from '../components/PersonSwitch';
import { loadNutrition, macrosFor } from '../macros';
import type { NutritionRow } from '../../shared/types';
import type { EditableStep } from '../../shared/types';

type Idea = { id: number; title: string; why: string; steps: EditableStep[] };

/** Ask Claude for a fresh remix of one dinner, then keep it or toss it. */
function SuggestRemix({ meal, onChanged }: { meal: CoreMeal; onChanged: () => void }) {
  const [idea, setIdea] = useState<Idea | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ask = async () => {
    setBusy(true); setMsg('');
    try { setIdea(await api.suggestRemix(meal.id)); onChanged(); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'Could not get an idea'); }
    setBusy(false);
  };
  const keep = async () => { if (!idea) return; await api.keepRemix(idea.id); setMsg(`Kept: the next plan tries "${idea.title}" first.`); setIdea(null); onChanged(); };
  const toss = async () => { if (!idea) return; await api.tossRemix(idea.id); setIdea(null); onChanged(); };
  return (
    <div className="ai">
      {!idea && <button type="button" className="pill" onClick={ask} disabled={busy}>{busy ? 'Thinking…' : '✨ Suggest a remix'}</button>}
      {idea && (
        <div className="card ideacard">
          <strong>{idea.title}</strong>
          {idea.why && <span className="small">{idea.why}</span>}
          <ol className="plain">{idea.steps.map((s, i) => <li key={i}><strong>{s.title}.</strong> {s.text}{s.timer_min ? ` (${s.timer_min} min)` : ''}</li>)}</ol>
          <span className="small">Nutrition comes from the swaps' USDA data, not the AI.</span>
          <div className="row actions">
            <button type="button" className="pill on" onClick={keep}>Keep it</button>
            <button type="button" className="pill" onClick={toss}>Toss it</button>
            <button type="button" className="pill" onClick={async () => { await toss(); ask(); }}>Another idea</button>
          </div>
        </div>
      )}
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
  );
}
import { fmtDate, openingWeek } from '../week';

const KINDS: { kind: BrickKind; label: string }[] = [
  { kind: 'protein', label: 'Protein' }, { kind: 'veg', label: 'Veg' },
  { kind: 'flavor', label: 'Flavor' }, { kind: 'carb', label: 'Starch' },
];

/** Shared data the editors need: every swap and every food. */
function useEditorData() {
  const [bricks, setBricks] = useState<BrickFull[]>([]);
  const [foods, setFoods] = useState<PantryItem[]>([]);
  const loadBricks = () => api.bricks().then(setBricks).catch(() => {});
  useEffect(() => { loadBricks(); api.pantry().then(setFoods).catch(() => {}); }, []);
  const addFood = (f: PantryItem) => setFoods((fs) => [...fs, f]);
  return { bricks, foods, loadBricks, addFood };
}

function Dinners() {
  const [meals, setMeals] = useState<CoreMeal[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | 'new' | null>(null);    // which dinner's pop-up is open
  const [editing, setEditing] = useState(false);                     // showing the form inside it
  const [removing, setRemoving] = useState<number | null>(null);
  const [vEdit, setVEdit] = useState<number | 'new' | null>(null);  // a version being added or edited
  const close = () => { setOpen(null); setEditing(false); setRemoving(null); setVEdit(null); };
  const ed = useEditorData();
  const load = () => api.meals().then(setMeals).catch(() => setError('Could not load meals'));
  useEffect(() => { load(); }, []);
  const remove = async (id: number) => {
    try { await api.removeDinner(id); close(); load(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not remove'); }
  };
  const form = (meal?: CoreMeal) => (
    <DinnerForm meal={meal} bricks={ed.bricks} foods={ed.foods} onFoodAdded={ed.addFood} onBricksChanged={ed.loadBricks}
      onCancel={() => (meal ? setEditing(false) : close())} onSaved={() => { if (meal) setEditing(false); else close(); load(); ed.loadBricks(); }} />
  );
  if (error) return <p className="error">{error}</p>;
  if (!meals) return <p className="muted">Loading…</p>;
  const current = typeof open === 'number' ? meals.find((m) => m.id === open) : undefined;
  return (
    <>
      <div className="row actions">
        <p className="small grow">Same meals, new remixes. Swap any brick to make it new.</p>
        <button type="button" className="pill on" onClick={() => { setOpen('new'); setEditing(true); }}>+ New dinner</button>
      </div>
      <div className="list cols">
        {meals.map((m) => (
          <button key={m.id} type="button" className="card meal mealbtn" onClick={() => setOpen(m.id)}>
            <span className="num">{m.slot_no}</span>
            <span className="grow">
              <strong>{m.name}</strong>
              <span className="small">{[m.minutes ? `${m.minutes} min` : '', m.versions.length ? `${m.versions.length} version${m.versions.length > 1 ? 's' : ''}` : '',
                m.remixes.length ? `${m.remixes.length} remix${m.remixes.length > 1 ? 'es' : ''}` : ''].filter(Boolean).join(' · ')}</span>
            </span>
            {m.favorite && <span className="chip peach small">Favorite</span>}
            {m.good_cook_twice && <span className="chip green small">Big batch</span>}
          </button>
        ))}
      </div>
      {open === 'new' && <Modal title="New dinner" onClose={close} wide>{form()}</Modal>}
      {current && (
        <Modal title={editing ? `Edit ${current.name}` : vEdit === 'new' ? `New version of ${current.name}` : vEdit != null ? `Edit ${current.versions.find((v) => v.id === vEdit)?.title ?? 'version'}` : current.name} onClose={close} wide>
          {vEdit != null ? (
            <VersionForm meal={current} version={vEdit === 'new' ? undefined : current.versions.find((v) => v.id === vEdit)} foods={ed.foods} onFoodAdded={ed.addFood}
              onCancel={() => setVEdit(null)} onSaved={() => { setVEdit(null); load(); }} />
          ) : editing ? form(current) : (
            <div className="bricks">
              <p className="small">{[current.minutes && `${current.minutes} min`, current.favorite && 'Favorite', current.good_cook_twice && 'Good for a big batch'].filter(Boolean).join(' · ')}</p>
              {current.source_url && <p className="recipelink"><a href={current.source_url} target="_blank" rel="noopener noreferrer">🔗 Recipe link ↗</a></p>}
              <section className="versions">
                <div className="row versionshead">
                  <div className="label grow">Versions</div>
                  {current.versions.length > 0 && current.bricks.some((b) => b.kind === 'protein') && (
                    <label className="batchtoggle compact" title="Off: the planner also mixes swaps on its own">
                      <input type="checkbox" role="switch" checked={current.versions_only}
                        onChange={async (e) => { try { await api.versionsOnly(current.id, e.target.checked); load(); } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not save'); } }} />
                      <span><strong>Only plan these</strong></span>
                    </label>
                  )}
                </div>
                {current.versions.length ? (
                  <ul className="versionlist">
                    {current.versions.map((v) => (
                      <li key={v.id}>
                        <button type="button" className="pickrow" onClick={() => setVEdit(v.id)}>
                          <span className="pr-name">{v.title}</span>
                          <span className="pr-sub">{[v.ingredients.length ? `${v.ingredients.length} ingredient${v.ingredients.length > 1 ? 's' : ''}` : '', v.source_url ? '🔗' : '',
                            v.last_made ? `made ${fmtDate(v.last_made, { month: 'short', day: 'numeric' })}` : ''].filter(Boolean).join(' · ')}</span>
                          <span className="chev" aria-hidden="true"><Icon name="edit" size={14} /></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="small muted">Name the different ways you make it (Soups → Chili, Chicken noodle, Lentil), each with its own ingredients and recipe link.</p>}
                <button type="button" className="pill" onClick={() => setVEdit('new')}>+ Add a version</button>
              </section>
              {KINDS.map(({ kind, label }) => {
                const bs = current.bricks.filter((b) => b.kind === kind);
                return bs.length ? (
                  <div key={kind}>
                    <div className="label">{label}</div>
                    <div className="chips tight">{bs.map((b) => <span key={b.id} className="chip">{b.name}</span>)}</div>
                  </div>
                ) : null;
              })}
              {current.remixes.some((r) => r.status !== 'draft') && (
                <>
                  <div className="label">Remixes you've made</div>
                  <ul className="plain">{current.remixes.filter((r) => r.status !== 'draft').map((r) => <li key={r.id}>{r.title}{r.source === 'ai' ? ' ✨' : ''}{r.last_made ? ` · ${fmtDate(r.last_made, { month: 'short', day: 'numeric' })}` : r.source === 'ai' ? ' · up next' : ''}</li>)}</ul>
                </>
              )}
              <SuggestRemix meal={current} onChanged={load} />
              <div className="row actions">
                <button type="button" className="pill on" onClick={() => setEditing(true)}>Edit</button>
                {removing === current.id ? (
                  <span className="confirm">Take it out of the rotation?
                    <button type="button" className="pill on" onClick={() => remove(current.id)}>Yes, remove</button>
                    <button type="button" className="pill" onClick={() => setRemoving(null)}>Keep it</button>
                  </span>
                ) : <button type="button" className="pill" onClick={() => setRemoving(current.id)}>Remove</button>}
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

const SLOTS: { slot: Slot; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' }, { slot: 'lunch', label: 'Lunch' }, { slot: 'snack', label: 'Snack' },
];
const DAYS = { daily: 'Every day', weekdays: 'Weekdays', weekends: 'Weekends' } as const;

function MyMeals({ household, meId }: { household: Household; meId: number }) {
  const week = openingWeek();
  const [who, setWho] = useState(String(household.members.some((m) => m.id === meId) ? meId : household.members[0]?.id ?? ''));
  const [meals, setMeals] = useState<PersonalMeal[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ id?: number; slot: Slot } | null>(null);
  const ed = useEditorData();
  const [nutr, setNutr] = useState<Map<number, NutritionRow> | null>(null);
  useEffect(() => { loadNutrition().then(setNutr); }, []);
  const numbers = (m: PersonalMeal) => {
    if (!nutr || !member?.track_numbers || !m.ingredients.length) return null;
    const { macros: x, missing } = macrosFor(m.ingredients, nutr);
    if (!x.kcal && !x.protein && missing.length) return <span className="small">Numbers not counted yet</span>;
    return <span className="small macros">{x.protein} g protein · {x.fiber} g fiber{member.show_calories ? ` · ${x.kcal} kcal` : ''}{missing.length ? ' · partly counted' : ''}</span>;
  };
  const load = () => api.personal(week).then((p) => setMeals(p.meals)).catch(() => setError('Could not load meals'));
  useEffect(() => { load(); }, [week]);
  useEffect(() => { setEditing(null); }, [who]);

  const toggle = async (m: PersonalMeal) => {
    setMeals((ms) => ms?.map((x) => (x.id === m.id ? { ...x, picked: !m.picked } : x)) ?? null);
    try { await api.pick(m.id, week, !m.picked); }
    catch { setMeals((ms) => ms?.map((x) => (x.id === m.id ? { ...x, picked: m.picked } : x)) ?? null); setError('Could not save that change'); }
  };
  const archive = async (m: PersonalMeal) => { try { await api.removePersonal(m.id); setEditing(null); load(); } catch { setError('Could not remove'); } };

  const member = household.members.find((m) => String(m.id) === who);
  const mine = meals?.filter((m) => String(m.member_id) === who) ?? [];
  const form = (slot: Slot, meal?: PersonalMeal) => member && (
    <PersonalForm meal={meal} member={member} slot={slot} foods={ed.foods} onFoodAdded={ed.addFood}
      onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
  );
  return (
    <>
      <div className="mealshead">
        <h2 className="mealsection">Breakfast, lunch and snacks</h2>
        <PersonSwitch members={household.members} value={Number(who)} onChange={(id) => setWho(String(id))} meId={meId} />
      </div>
      {member && (
        <p className="small">
          {[member.goals.join(' · '), ...member.avoids.map((a) => (a.swap_note ? `no ${a.tag} (${a.swap_note})` : `no ${a.tag}`))].filter(Boolean).join(' · ')}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {!meals ? <p className="muted">Loading…</p> : (
        <div className="list cols cols3">
          {SLOTS.map(({ slot, label }) => {
            const inSlot = mine.filter((m) => m.slot === slot);
            const usual = inSlot.find((m) => m.usual);
            const ideas = inSlot.filter((m) => !m.usual);
            return (
              <section key={slot} className="card slot">
                <header><h2>{label}</h2>{usual && <span className="small">{DAYS[usual.days]}</span>}</header>
                {usual && ((
                  <div className="usual">
                    <div className="grow"><strong>{usual.name}</strong>{usual.note && <span className="small">{usual.note}</span>}{numbers(usual)}</div>
                    <span className="chip green small">Usual</span>
                    <button type="button" className="pill" onClick={() => setEditing({ id: usual.id, slot })}>Edit</button>
                  </div>
                ))}
                {ideas.length > 0 && <div className="label">Try this week</div>}
                {ideas.map((m) => (
                  <div key={m.id} className="idea">
                    <div className="grow">
                      <strong>{m.name}</strong>
                      {numbers(m)}
                      <span className="chips tight">{m.tags.map((t) => <span key={t} className="chip small">{t}</span>)}</span>
                    </div>
                    <button type="button" className="pill" onClick={() => setEditing({ id: m.id, slot })} aria-label={`Edit ${m.name}`}>Edit</button>
                    <button type="button" className={`pill ${m.picked ? 'on' : ''}`} aria-pressed={m.picked} onClick={() => toggle(m)}>
                      {m.picked ? 'Added ✓' : '+ Add'}
                    </button>
                  </div>
                ))}
                <button type="button" className="addextra" onClick={() => setEditing({ slot })}>+ New {label.toLowerCase()} for {member?.name}</button>
                {inSlot.length > 0 && !inSlot.some((m) => m.shop) && <p className="small">Ideas only: nothing goes on the shopping list.</p>}
              </section>
            );
          })}
          <p className="small">Each idea you add covers two days and goes on the shopping list for the week of {fmtDate(week, { month: 'short', day: 'numeric' })}.</p>
        </div>
      )}
      {editing && member && (() => {
        const meal = editing.id ? mine.find((m) => m.id === editing.id) : undefined;
        const label = SLOTS.find((x) => x.slot === editing.slot)?.label.toLowerCase();
        return (
          <Modal title={meal ? `Edit ${meal.name}` : `New ${label} for ${member.name}`} onClose={() => setEditing(null)} wide>
            {form(editing.slot, meal)}
            {meal && !meal.usual && <button type="button" className="pill danger" onClick={() => archive(meal)}>Remove this meal</button>}
          </Modal>
        );
      })()}
    </>
  );
}

export default function Meals({ household, meId }: { household: Household; meId: number }) {
  return (
    <section className="narrow widen">
      <div className="eyebrow">Everything you rotate through</div>
      <h1>Meal Bank</h1>
      <MyMeals household={household} meId={meId} />
      <h2 className="mealsection">Dinners <span className="small">whole family</span></h2>
      <Dinners />
    </section>
  );
}
