// Data layer for the test build that runs inside Claude (artifact `db` storage).
// Same shape as the Cloudflare API, so screens don't know the difference.
import { GOALS, type Household, type Member, type MemberPatch, type PlanDay, type SessionUser, type WeekPlan } from '../shared/types';
import { ApiError } from './apiError';

type Snap = { exists: boolean; id: string; data(): any };
type Db = {
  doc(path: string): { get(): Promise<Snap>; update(v: object): Promise<void> };
  collection(path: string): { get(): Promise<{ docs: Snap[] }> };
};
declare global { interface Window { claude?: { use(name: string): Promise<any> } } }

const within = <T>(p: Promise<T>, ms = 10000) =>
  Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new ApiError(504, 'Storage is taking too long. Try reloading.')), ms))]);

let dbPromise: Promise<Db> | null = null;
function db(): Promise<Db> {
  dbPromise ??= (async () => {
    const d = window.claude ? await within(window.claude.use('db')) : null;
    if (!d) throw new ApiError(503, 'Saved data is only available when this page is opened on claude.ai while signed in.');
    return d as Db;
  })();
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
function weekDates(input?: string): string[] {
  const d = input && /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T00:00:00Z`) : new Date();
  const s = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - d.getUTCDay()));
  return Array.from({ length: 7 }, (_, i) => iso(new Date(s.getTime() + i * 86400000)));
}

export const claudeApi = {
  async me(): Promise<SessionUser> {
    const user = window.claude ? await within(window.claude.use('user')).catch(() => null) : null;
    const p = user ? await user.me().catch(() => null) : null;
    return { email: '', member_id: 0, name: p?.name || 'You', household_id: 1 };
  },

  async household(): Promise<Household> {
    const d = await db();
    const [hh, ms] = await within(Promise.all([d.doc('household/main').get(), d.collection('members').get()]));
    if (!hh.exists) throw new ApiError(404, 'No family data saved yet.');
    const members = ms.docs.map((s) => s.data() as Member).sort((a, b) => a.id - b.id);
    return { ...(hh.data() as Omit<Household, 'members'>), members };
  },

  async plan(week?: string): Promise<WeekPlan> {
    const d = await db();
    const dates = weekDates(week);
    const snaps = await within(Promise.all(dates.map((date) => d.doc(`plan/${date}`).get())));
    return {
      week_of: dates[0],
      days: snaps.map((s, i): PlanDay => s.exists
        ? { ...(s.data() as PlanDay), date: dates[i] }
        : { date: dates[i], kind: 'empty', title: null, core_meal: null, minutes: null, cook_twice: false, leftover_of_date: null, off: null, plates: [], id: null }),
    };
  },

  async patchMember(id: number, patch: MemberPatch): Promise<{ ok: true }> {
    if (patch.goals && !patch.goals.every((g) => (GOALS as readonly string[]).includes(g))) throw new ApiError(400, 'Unknown goal');
    for (const k of ['target_protein_g', 'target_fiber_g', 'target_kcal'] as const) {
      const v = patch[k];
      if (v !== undefined && v !== null && !(Number.isInteger(v) && v >= 0 && v <= 10000)) throw new ApiError(400, `${k} must be a whole number`);
    }
    const d = await db();
    await within(d.doc(`members/${id}`).update(patch));
    return { ok: true };
  },
};
