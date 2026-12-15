import { useEffect, useState } from 'react';
import type { EditableStep, Household, Recipe as RecipeT, RecipeStep } from '../../shared/types';
import { api, ApiError } from '../api';
import { Timer } from '../components/Timer';
import { Icon } from '../icons';
import { fmtDate } from '../week';
import { useWide } from '../useWide';

/** Kitchen-friendly amounts: nearest ¼, shown as fractions (3.94 jar → 4 jar, 1.49 cup → 1½ cup). */
const FRAC: Record<number, string> = { 0: '', 1: '¼', 2: '½', 3: '¾' };
export function kitchen(qty: number): string {
  const q = Math.max(0.25, Math.round(qty * 4) / 4);
  const whole = Math.floor(q);
  const frac = FRAC[Math.round((q - whole) * 4)];
  return whole ? `${whole}${frac}` : frac;
}
const amount = (qty: number, unit: string) => (unit === 'each' ? kitchen(qty) : `${kitchen(qty)} ${unit}`);

function Callouts({ step, household }: { step: RecipeStep; household: Household }) {
  if (!step.callouts.length) return null;
  return (
    <ul className="callouts">
      {step.callouts.map((c, i) => {
        const m = household.members.find((x) => x.id === c.member_id);
        return <li key={i} style={{ borderColor: m?.color }}><span className="dot" style={{ background: m?.color }} aria-label={m?.name}>{m?.name[0]}</span>{c.text}</li>;
      })}
    </ul>
  );
}

function CookMode({ recipe, household, onClose }: { recipe: RecipeT; household: Household; onClose: () => void }) {
  const [i, setI] = useState(0);
  const step = recipe.steps[i];
  // Keep the screen on while cooking, where the browser allows it
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<typeof lock> } }).wakeLock?.request('screen')
      .then((l) => { lock = l; }).catch(() => {});
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(recipe.steps.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
      if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); lock?.release().catch(() => {}); };
  }, [recipe.steps.length, onClose]);

  return (
    <div className="cookmode" role="dialog" aria-modal="true" aria-label={`Cook mode: ${recipe.title}`}>
      <header>
        <span>Step {i + 1} of {recipe.steps.length}</span>
        <button type="button" className="pill" onClick={onClose}>Done cooking</button>
      </header>
      <div className="progressbar" aria-hidden="true"><span style={{ width: `${((i + 1) / recipe.steps.length) * 100}%` }} /></div>
      <main>
        <h1>{step.title}</h1>
        <p>{step.text}</p>
        {step.timer_min ? <Timer key={i} minutes={step.timer_min} big /> : null}
        <Callouts step={step} household={household} />
      </main>
      <footer>
        <button type="button" className="pill" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Back</button>
        {i < recipe.steps.length - 1
          ? <button type="button" className="pill on" onClick={() => setI(i + 1)}>Next ›</button>
          : <button type="button" className="pill on" onClick={onClose}>Finish</button>}
      </footer>
    </div>
  );
}

function Editor({ recipe, onSaved, onCancel }: { recipe: RecipeT; onSaved: () => void; onCancel: () => void }) {
  const [steps, setSteps] = useState<EditableStep[]>(recipe.steps.map(({ title, text, timer_min }) => ({ title, text, timer_min })));
  const [error, setError] = useState('');
  const set = (i: number, patch: Partial<EditableStep>) => setSteps((s) => s.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => setSteps((s) => {
    const j = i + by; if (j < 0 || j >= s.length) return s;
    const c = [...s]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });
  const save = async (value: EditableStep[] | null) => {
    try { await api.saveRecipe(recipe.remix_id, value); onSaved(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not save'); }
  };
  return (
    <div className="editor">
      <p className="small">Your version replaces the built steps for this dish every time it comes up. Plate notes for each person still get added at the end.</p>
      {steps.map((s, i) => (
        <fieldset key={i} className="card">
          <legend>Step {i + 1}</legend>
          <label>Title<input value={s.title} maxLength={80} onChange={(e) => set(i, { title: e.target.value })} /></label>
          <label>What to do<textarea rows={3} value={s.text} maxLength={1000} onChange={(e) => set(i, { text: e.target.value })} /></label>
          <div className="row">
            <label className="mins">Timer (min)<input type="number" inputMode="numeric" min={0} max={600} value={s.timer_min ?? ''}
              onChange={(e) => set(i, { timer_min: e.target.value ? Math.round(Number(e.target.value)) || null : null })} /></label>
            <span className="grow" />
            <button type="button" className="iconbtn" aria-label={`Move step ${i + 1} up`} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="iconbtn" aria-label={`Move step ${i + 1} down`} onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="iconbtn" aria-label={`Delete step ${i + 1}`} onClick={() => setSteps((x) => x.filter((_, n) => n !== i))}>×</button>
          </div>
        </fieldset>
      ))}
      <button type="button" className="pill" onClick={() => setSteps((s) => [...s, { title: '', text: '', timer_min: null }])}>+ Add a step</button>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row actions">
        <button type="button" className="pill on" onClick={() => save(steps)}>Save my version</button>
        <button type="button" className="pill" onClick={onCancel}>Cancel</button>
        {recipe.custom && <button type="button" className="pill" onClick={() => save(null)}>Use the built recipe</button>}
      </div>
    </div>
  );
}

/** The web recipe you cook from: this version's link, else the dinner's. */
function RecipeLink({ recipe, onChanged }: { recipe: RecipeT; onChanged: () => void }) {
  const link = recipe.source_url ?? recipe.meal_source_url;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const save = async (v: string) => {
    try { await api.linkRecipe(recipe.remix_id, v); setEditing(false); setErr(''); onChanged(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save the link'); }
  };
  if (editing) return (
    <form className="linkform" onSubmit={(e) => { e.preventDefault(); save(value); }}>
      <label className="sr" htmlFor="recipe-link">Recipe link</label>
      <input id="recipe-link" type="url" inputMode="url" value={value} maxLength={500} autoFocus onChange={(e) => setValue(e.target.value)} placeholder="Paste the recipe's web address" />
      <button type="submit" className="pill on">Save</button>
      {recipe.source_url && <button type="button" className="pill" onClick={() => save('')}>Remove</button>}
      <button type="button" className="pill" onClick={() => setEditing(false)}>Cancel</button>
      {err && <p className="error" role="alert">{err}</p>}
      <p className="small">Saved for this version ({recipe.title}). For every version, add it when you edit the dinner on Meals.</p>
    </form>
  );
  return (
    <p className="recipelink">
      {link ? <a href={link} target="_blank" rel="noopener noreferrer">🔗 Original recipe · {host(link)} ↗</a> : <span className="muted">No recipe link yet.</span>}
      {' '}<button type="button" className="linkbtn" onClick={() => { setValue(recipe.source_url ?? ''); setEditing(true); }}>{link ? 'Change' : '+ Add a link'}</button>
    </p>
  );
}

/** Every ingredient of one night's dinner (all plates together), so a wild number can be traced to its food. */
function NutritionMath({ recipe }: { recipe: RecipeT }) {
  const lines = recipe.nutrition_lines;
  const total = lines.reduce((t, l) => ({ kcal: t.kcal + (l.kcal ?? 0), protein: t.protein + (l.protein ?? 0) }), { kcal: 0, protein: 0 });
  const WHY: Record<string, string> = { 'no data': 'No USDA data yet', 'no weight': 'No weight for this unit', 'check this food': 'Numbers look wrong, not counted' };
  return (
    <div className="card math">
      <table>
        <thead><tr><th>Food (whole dinner)</th><th>Amount</th><th>kcal</th><th>Protein</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.ingredient_id + l.unit} className={l.problem ? 'off' : ''}>
              <td>{l.name}{l.problem && <span className="small">{WHY[l.problem]}</span>}</td>
              <td>{amount(l.qty, l.unit)}{l.grams != null && <span className="small">{l.grams} g</span>}</td>
              <td>{l.kcal ?? '–'}</td>
              <td>{l.protein != null ? `${l.protein} g` : '–'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td>Whole dinner (before big-batch extra)</td><td /><td>{total.kcal}</td><td>{total.protein} g</td></tr></tfoot>
      </table>
      <p className="small">Each plate gets a share by portion size. Fix a food's match or weights in <a href="#nutrition">Family → Nutrition data</a>.</p>
    </div>
  );
}

/** Everyone's plate tonight: their note (editable) and their share of the numbers. */
function Plates({ recipe, household, onChanged }: { recipe: RecipeT; household: Household; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [math, setMath] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [err, setErr] = useState('');
  if (!recipe.plates.length) return null;
  const start = () => { setNotes(Object.fromEntries(recipe.plates.map((p) => [p.member_id, p.note]))); setEditing(true); setErr(''); };
  const save = async () => {
    try {
      for (const p of recipe.plates) if ((notes[p.member_id] ?? '') !== p.note) await api.editPlate(recipe.date, p.member_id, notes[p.member_id] ?? '');
      setEditing(false); onChanged();
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save'); }
  };
  return (
    <section className="plateshead">
      <div className="row between"><h2>Everyone's plate</h2>
        {!editing && <button type="button" className="pill" onClick={start}><Icon name="edit" size={14} /> Edit</button>}</div>
      <ul className="card plates recipeplates">
        {recipe.plates.map((p) => {
          const m = household.members.find((x) => x.id === p.member_id);
          const kcal = m?.show_calories !== false;
          return (
            <li key={p.member_id}>
              <span className="dot" style={{ background: m?.color }} aria-hidden="true">{m?.name[0]}</span>
              <span className="grow">
                <strong>{m?.name}</strong>
                {editing ? (
                  <input aria-label={`${m?.name}'s plate`} value={notes[p.member_id] ?? ''} maxLength={200}
                    onChange={(e) => setNotes((n) => ({ ...n, [p.member_id]: e.target.value }))} />
                ) : p.note && <span>{p.note}</span>}
                {p.macros && !p.macros.kcal && !p.macros.protein && p.missing > 0 ? (
                  <span className="small">No numbers yet: <a href="#nutrition">look up nutrition</a></span>
                ) : p.macros && (
                  <span className="small macros">
                    {p.macros.protein} g protein · {p.macros.fiber} g fiber{kcal ? ` · ${p.macros.kcal} kcal` : ''}
                    {p.missing > 0 && ` (${p.missing} food${p.missing > 1 ? 's' : ''} not counted yet)`}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {editing && (
        <>
          <p className="small">Changes are for tonight only. Swapping or re-planning this night writes fresh notes from everyone's goals.</p>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="row actions"><button type="button" className="pill on" onClick={save}>Save</button><button type="button" className="pill" onClick={() => setEditing(false)}>Cancel</button></div>
        </>
      )}
      {!editing && <p className="small">One dinner, not a whole day: each person's share of a single night.{' '}
        <button type="button" className="linkbtn" aria-expanded={math} onClick={() => setMath(!math)}>{math ? 'Hide the math' : 'Show the math'}</button></p>}
      {math && <NutritionMath recipe={recipe} />}
    </section>
  );
}

export default function Recipe({ date, household }: { date: string; household: Household }) {
  const [recipe, setRecipe] = useState<RecipeT | null>(null);
  const [error, setError] = useState('');
  const [cooking, setCooking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');

  const load = () => api.recipe(date).then(setRecipe).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the recipe'));
  useEffect(() => { setRecipe(null); setError(''); load(); }, [date]);

  const rate = async (member_id: number, patch: { thumbs?: 1 | -1 | null; ate_it?: boolean }) => {
    if (!recipe) return;
    setRecipe({ ...recipe, ratings: [...recipe.ratings.filter((r) => r.member_id !== member_id),
      { member_id, thumbs: null, ate_it: false, ...recipe.ratings.find((r) => r.member_id === member_id), ...patch }] });
    try {
      const r = await api.rate({ remix_id: recipe.remix_id, date, member_id, ...patch });
      setNotice(r.retired ? 'Two thumbs down: this one is off the rotation.' : patch.ate_it ? 'Added to his safe foods!' : '');
    } catch { setNotice('Could not save that rating'); load(); }
  };

  const wide = useWide();
  return (
    <section className={wide ? 'widepage recipe' : 'narrow'}>
      <a href="#plan" className="back">‹ Plan</a>
      {error && <p className="error" role="alert">{error}</p>}
      {!recipe ? (!error && <p className="muted">Loading…</p>) : (
        <>
          <div className="eyebrow">{fmtDate(date, { weekday: 'long', month: 'short', day: 'numeric' })} · {recipe.core_meal}</div>
          <h1>{recipe.title}</h1>
          <div className="chips">
            {recipe.minutes != null && <span className="chip">{recipe.minutes} min</span>}
            {recipe.cook_twice && <span className="chip green">Big batch</span>}
            {recipe.custom && <span className="chip peach">Your version</span>}
          </div>

          <RecipeLink recipe={recipe} onChanged={load} />
          {recipe.batch_note && <p className="small">{recipe.batch_note}. Amounts are scaled to match.</p>}
          {editing ? (
            <Editor recipe={recipe} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />
          ) : (
            <>
              <div className="row actions">
                <button type="button" className="pill on" onClick={() => setCooking(true)}>Start cook mode</button>
                <button type="button" className="pill" onClick={() => setEditing(true)}>Edit steps</button>
              </div>
              <div className={wide ? 'recipecols' : 'recipestack'}>
                <aside>
                  <Plates recipe={recipe} household={household} onChanged={load} />
                </aside>
                <div>
                  <h2>Ingredients</h2>
                  <ul className="card ingredients">
                    {recipe.ingredients.filter((i) => !i.side).map((i) => (
                      <li key={i.name + i.unit}>
                        <span className="grow"><span>{i.name}</span>{i.note && <span className="small">{i.note}</span>}</span>
                        <strong>{amount(i.qty, i.unit)}</strong>
                      </li>
                    ))}
                    {recipe.ingredients.filter((i) => !i.side).length === 0 && <li className="muted">Your version doesn't list ingredients.</li>}
                  </ul>
                  {recipe.ingredients.some((i) => i.side) && <>
                    <h2>Sides</h2>
                    <ul className="card ingredients">
                      {recipe.ingredients.filter((i) => i.side).map((i) => (
                        <li key={i.name + i.unit}>
                          <span className="grow"><span>{i.name}</span>{i.note && <span className="small">{i.note}</span>}</span>
                          <strong>{amount(i.qty, i.unit)}</strong>
                        </li>
                      ))}
                    </ul>
                  </>}
                  <h2>Steps</h2>
                  <ol className="steps">
                    {recipe.steps.map((s, n) => (
                      <li key={n} className="card">
                        <span className="stepnum" aria-hidden="true">{n + 1}</span>
                        <div className="grow">
                          <div className="steptop"><strong>{s.title}</strong>{s.timer_min ? <Timer minutes={s.timer_min} /> : null}</div>
                          <p>{s.text}</p>
                          <Callouts step={s} household={household} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <section className="card rating">
                <h2>How was it?</h2>
                {household.members.map((m) => {
                  const r = recipe.ratings.find((x) => x.member_id === m.id);
                  return (
                    <div key={m.id} className="raterow">
                      <span className="dot big" style={{ background: m.color }} aria-hidden="true">{m.name[0]}</span>
                      <span className="grow">{m.name}</span>
                      {m.kind === 'child' ? (
                        <button type="button" className={`pill ${r?.ate_it ? 'on' : ''}`} aria-pressed={!!r?.ate_it} onClick={() => rate(m.id, { ate_it: !r?.ate_it })}>
                          {r?.ate_it ? `${m.name} ate it! ✓` : `${m.name} ate it!`}
                        </button>
                      ) : (
                        <>
                          <button type="button" className={`thumb ${r?.thumbs === 1 ? 'on' : ''}`} aria-pressed={r?.thumbs === 1} aria-label={`${m.name}: thumbs up`} onClick={() => rate(m.id, { thumbs: r?.thumbs === 1 ? null : 1 })}>👍</button>
                          <button type="button" className={`thumb ${r?.thumbs === -1 ? 'on' : ''}`} aria-pressed={r?.thumbs === -1} aria-label={`${m.name}: thumbs down`} onClick={() => rate(m.id, { thumbs: r?.thumbs === -1 ? null : -1 })}>👎</button>
                        </>
                      )}
                    </div>
                  );
                })}
                {notice && <p className="small" role="status">{notice}</p>}
              </section>
            </>
          )}
        </>
      )}
      {cooking && recipe && <CookMode recipe={recipe} household={household} onClose={() => setCooking(false)} />}
    </section>
  );
}
