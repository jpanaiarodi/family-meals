import { useEffect, useState } from 'react';
import { loadNutrition, macrosFor } from '../macros';
import {
  SECTIONS, UNITS, type CoreMeal, type IngredientLine,
  type Member, type NutritionRow, type PantryItem, type PersonalMeal, type Slot, type DinnerVersion
} from '../../shared/types';
import { api, ApiError } from '../api';

let storesOnce: Promise<{ id: number; name: string }[]> | null = null;
const loadStores = () => (storesOnce ??= api.household().then((h) => h.stores).catch(() => { storesOnce = null; return []; }));

/** Live numbers for the meal being edited: one serving, and how much of the day's target it covers. */
function MealMacros({ lines, member }: { lines: IngredientLine[]; member: Member }) {
  const [foods, setFoods] = useState<Map<number, NutritionRow> | null>(null);
  useEffect(() => { loadNutrition().then(setFoods); }, []);
  if (!member.track_numbers) return null;
  if (!foods) return <p className="small">Working out the numbers…</p>;
  if (!lines.length) return <div className="card mealmacros muted">Add ingredients to see protein, fiber and calories.</div>;
  const { macros: m, missing } = macrosFor(lines, foods);
  const pct = (v: number, t: number | null) => (t ? ` (${Math.round((v / t) * 100)}% of ${t}${t === member.target_kcal ? '' : ' g'})` : '');
  return (
    <div className="card mealmacros" aria-live="polite">
      <div className="label">One serving</div>
      <div className="mm">
        <span><strong>{m.protein} g</strong> protein<span className="small">{pct(m.protein, member.target_protein_g)}</span></span>
        <span><strong>{m.fiber} g</strong> fiber<span className="small">{pct(m.fiber, member.target_fiber_g)}</span></span>
        {member.show_calories && <span><strong>{m.kcal}</strong> kcal<span className="small">{pct(m.kcal, member.target_kcal)}</span></span>}
      </div>
      {missing.length > 0 && <p className="small">Not counted yet: {missing.join(', ')}. <a href="#nutrition">Fix in Nutrition data</a></p>}
    </div>
  );
}

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Could not save');

/** Ingredient rows with amounts; search existing foods or add a new one. */
export function IngredientRows({ value, onChange, foods, onFoodAdded, note, label = 'Ingredients' }: {
  value: IngredientLine[]; onChange: (v: IngredientLine[]) => void; foods: PantryItem[];
  onFoodAdded: (f: PantryItem) => void; note?: string; label?: string;
}) {
  const [q, setQ] = useState('');
  const [section, setSection] = useState<string>('Produce');
  const [stores, setStores] = useState<{ id: number; name: string }[]>([]);
  const [store, setStore] = useState<number | null>(null);
  useEffect(() => { loadStores().then((s) => { setStores(s); setStore((cur) => cur ?? s.find((x) => x.name === 'Giant')?.id ?? s[0]?.id ?? null); }); }, []);
  const [err, setErr] = useState('');
  const term = q.trim().toLowerCase();
  const matches = term ? foods.filter((f) => f.name.toLowerCase().includes(term) && !value.some((v) => v.ingredient_id === f.ingredient_id)).slice(0, 6) : [];
  const exact = foods.some((f) => f.name.toLowerCase() === term);
  const add = (id: number, name: string) => { onChange([...value, { ingredient_id: id, name, qty: 1, unit: 'each' }]); setQ(''); };
  const create = async () => {
    try { const r = await api.addIngredient(q.trim(), section, store); onFoodAdded({ ingredient_id: r.id, name: r.name, section, status: null, use_soon: false }); add(r.id, r.name); setErr(''); }
    catch (e) { setErr(errText(e)); }
  };
  const set = (i: number, patch: Partial<IngredientLine>) => onChange(value.map((v, n) => (n === i ? { ...v, ...patch } : v)));
  return (
    <div className="ingrows">
      <div className="label">{label}{note ? <span className="small"> · {note}</span> : null}</div>
      {value.map((v, i) => (
        <div key={v.ingredient_id} className="row ingrow">
          <span className="grow">{v.name ?? foods.find((f) => f.ingredient_id === v.ingredient_id)?.name}</span>
          <label className="sr" htmlFor={`q-${v.ingredient_id}`}>Amount</label>
          <input id={`q-${v.ingredient_id}`} type="number" inputMode="decimal" min={0} step="any" value={v.qty} onChange={(e) => set(i, { qty: Number(e.target.value) })} />
          <label className="sr" htmlFor={`u-${v.ingredient_id}`}>Unit</label>
          <select id={`u-${v.ingredient_id}`} value={v.unit} onChange={(e) => set(i, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          <button type="button" className="x" aria-label={`Remove ${v.name}`} onClick={() => onChange(value.filter((_, n) => n !== i))}>×</button>
        </div>
      ))}
      <label className="field">Add a food<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. oats" /></label>
      <div className="chips tight">
        {matches.map((m) => <button type="button" key={m.ingredient_id} className="chip pickchip" onClick={() => add(m.ingredient_id, m.name)}>{m.name}</button>)}
      </div>
      {term && !exact && (
        <div className="row newfood">
          <span className="small grow">Not on the list?</span>
          <label className="sr" htmlFor="newfood-section">Section</label>
          <select id="newfood-section" value={section} onChange={(e) => setSection(e.target.value)}>{SECTIONS.map((s) => <option key={s}>{s}</option>)}</select>
          {stores.length > 0 && <>
            <label className="sr" htmlFor="newfood-store">Store</label>
            <select id="newfood-store" value={store ?? ''} onChange={(e) => setStore(e.target.value ? Number(e.target.value) : null)}>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </>}
          <button type="button" className="pill" onClick={create}>Add “{q.trim()}”</button>
        </div>
      )}
      {err && <p className="error">{err}</p>}
    </div>
  );
}

/** A dinner category (Tacos, Soups): name, time and a few flags. What you cook goes in its versions. */
export function DinnerForm({ meal, onSaved, onCancel }: { meal?: CoreMeal; onSaved: (id: number) => void; onCancel: () => void }) {
  const [name, setName] = useState(meal?.name ?? '');
  const [minutes, setMinutes] = useState(meal?.minutes?.toString() ?? '');
  const [favorite, setFavorite] = useState(meal?.favorite ?? false);
  const [twice, setTwice] = useState(meal?.good_cook_twice ?? false);
  const [err, setErr] = useState('');
  const save = async () => {
    // Older categories keep their parts behind the scenes until each version is edited
    const body = { name, minutes: minutes ? Number(minutes) : null, favorite, good_cook_twice: twice, brick_ids: meal?.bricks.map((b) => b.id) ?? [], source_url: meal?.source_url ?? null };
    try { if (meal) { await api.editDinner(meal.id, body); onSaved(meal.id); } else onSaved((await api.addDinner(body)).id); } catch (e) { setErr(errText(e)); }
  };
  return (
    <div className="form">
      <label className="field">Name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Stir-fry" autoFocus={!meal} /></label>
      <label className="field mins">Usual time (min)<input type="number" inputMode="numeric" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />Favorite (can run long on weeknights)</label>
      <label className="check"><input type="checkbox" checked={twice} onChange={(e) => setTwice(e.target.checked)} />Good for a big batch (reheats well)</label>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row actions"><button type="button" className="pill on" onClick={save}>{meal ? 'Save changes' : 'Add category'}</button><button type="button" className="pill" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

export function PersonalForm({ meal, member, slot, foods, onFoodAdded, onSaved, onCancel }: {
  meal?: PersonalMeal; member: Member; slot: Slot; foods: PantryItem[]; onFoodAdded: (f: PantryItem) => void; onSaved: (id: number) => void; onCancel: () => void;
}) {
  const [s, setS] = useState<Slot>(meal?.slot ?? slot);
  const [name, setName] = useState(meal?.name ?? '');
  const [note, setNote] = useState(meal?.note ?? '');
  const [days, setDays] = useState(meal?.days ?? 'daily');
  const [usual, setUsual] = useState(meal?.usual ?? false);
  const [shop, setShop] = useState(meal?.shop ?? true);
  const [tags, setTags] = useState(meal?.tags.join(', ') ?? '');
  const [lines, setLines] = useState<IngredientLine[]>(meal?.ingredients ?? []);
  const [err, setErr] = useState('');
  const save = async () => {
    const body = { member_id: member.id, slot: s, name, note: note || null, days, usual, shop, tags: tags.split(',').map((t) => t.trim()).filter(Boolean), ingredients: lines };
    try { if (meal) { await api.editPersonal(meal.id, body); onSaved(meal.id); } else onSaved((await api.addPersonal(body)).id); } catch (e) { setErr(errText(e)); }
  };
  return (
    <div className="card form">
      <h2>{meal ? `Edit ${meal.name}` : `New meal for ${member.name}`}</h2>
      <div className="row">
        <label className="field">Meal<select value={s} onChange={(e) => setS(e.target.value as Slot)}><option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="snack">Snack</option></select></label>
        <label className="field">When<select value={days} onChange={(e) => setDays(e.target.value as typeof days)}><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekends">Weekends</option></select></label>
      </div>
      <label className="field">Name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cottage cheese bowl" /></label>
      <label className="field">Note<input value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="Optional: how they like it" /></label>
      <label className="field">Labels<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Optional, comma separated: Prep Sunday, High fiber" /></label>
      <label className="check"><input type="checkbox" checked={usual} onChange={(e) => setUsual(e.target.checked)} />Make this the usual (repeats on its own)</label>
      <label className="check"><input type="checkbox" checked={shop} onChange={(e) => setShop(e.target.checked)} />Put its ingredients on the shopping list</label>
      <IngredientRows value={lines} onChange={setLines} foods={foods} onFoodAdded={onFoodAdded} note="for one serving" />
      <MealMacros lines={lines} member={member} />
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row actions"><button type="button" className="pill on" onClick={save}>{meal ? 'Save changes' : 'Add meal'}</button><button type="button" className="pill" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

/** A version of a dinner category: Soups → Chili. Its ingredients, sides, recipe link and steps. */
export function VersionForm({ meal, version, foods, onFoodAdded, onSaved, onCancel }: {
  meal: CoreMeal; version?: DinnerVersion; foods: PantryItem[]; onFoodAdded: (f: PantryItem) => void; onSaved: () => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState(version?.title ?? '');
  const [link, setLink] = useState(version?.source_url ?? '');
  const [lines, setLines] = useState<IngredientLine[]>(version?.ingredients ?? []);
  const [sides, setSides] = useState<IngredientLine[]>(version?.sides ?? []);
  const [how, setHow] = useState(version?.how ?? '');
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    const body = { title, source_url: link.trim() || null, ingredients: lines, sides, how };
    try { if (version) await api.editVersion(version.id, body); else await api.addVersion(meal.id, body); onSaved(); } catch (e) { setErr(errText(e)); }
  };
  const remove = async () => { try { await api.deleteVersion(version!.id); onSaved(); } catch (e) { setErr(errText(e)); } };
  return (
    <div className="form versionform">
      <label className="field">Name<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={`e.g. ${meal.name.toLowerCase().includes('taco') ? 'Pineapple chicken tacos' : 'Chili'}`} autoFocus={!version} /></label>
      <label className="field">Recipe link (optional)<input type="url" inputMode="url" value={link} maxLength={500} onChange={(e) => setLink(e.target.value)} placeholder="Paste the web address of the recipe" /></label>
      <IngredientRows value={lines} onChange={setLines} foods={foods} onFoodAdded={onFoodAdded} note="for one family dinner; leftovers scale it up" />
      <div className="sidesbox">
        <IngredientRows value={sides} onChange={setSides} foods={foods} onFoodAdded={onFoodAdded} label="Recommended sides" note="optional, e.g. side salad, cornbread" />
      </div>
      <label className="field">How to make it (optional)
        <textarea rows={4} value={how} maxLength={4000} onChange={(e) => setHow(e.target.value)} placeholder={'One step per line, e.g.\nBrown the beef with onion\nAdd beans, tomatoes and spices; simmer 30 min'} />
      </label>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="row actions">
        <button type="button" className="pill on" onClick={save}>{version ? 'Save version' : 'Add version'}</button>
        <button type="button" className="pill" onClick={onCancel}>Cancel</button>
        <span className="spacer" />
        {version && (removing ? (
          <span className="confirm">Remove {version.title}?
            <button type="button" className="pill on" onClick={remove}>Yes, remove</button>
            <button type="button" className="pill" onClick={() => setRemoving(false)}>Keep it</button>
          </span>
        ) : <button type="button" className="pill" onClick={() => setRemoving(true)}>Remove</button>)}
      </div>
    </div>
  );
}
