// Общий формат профиля. Electron, Capacitor и браузер проверяют одинаковые данные.
import { z } from 'zod';

export const SCHEMA_VERSION = 1;
const n = z.number().int().nonnegative();
const str = z.string();
const bool = z.boolean();
const strings = z.array(str);
const key = str.refine(k => !['__proto__', 'constructor', 'prototype'].includes(k));
const counts = z.record(key, n);
const settings = z.strictObject({
  name: str, pin: str.regex(/^\d{4,6}$/), pinChanged: bool,
  rewardThreshold: n.min(10), rewardTexts: z.record(key, str), dailyGoal: n, dailyLimitMin: n,
  breakEveryMin: n, theme: z.enum(['system','light','dark']), fontScale: z.number().positive().max(3),
  sound: bool, vibration: bool, accessory: str,
}).partial();
const topic = z.strictObject({
  bestPercent: z.number().min(0).max(100), attempts: n, done: bool, passBonusGiven: bool,
  chestOpened: bool.optional(), stars: n.max(3).optional(), reviewed: str.optional(), stage: n.optional(),
});
const day = z.strictObject({
  sec: n, tasks: n, correct: n, goalDone: bool, unlocked: bool, bySubject: counts, words: n, topics: n,
  quests: strings, questChest: bool, topicIds: strings, warmup: bool, fixed: n, secondTry: n,
  guesses: n, abandoned: n, harder: n,
}).partial();
const mistake = z.strictObject({
  subject: str, topicId: str, question: str, date: str, taskId: str.optional(),
  entry: z.strictObject({ generator: str, difficulty: z.enum(['basic', 'advanced', 'bonus']) }).optional(),
});
const reward = z.strictObject({ id: str, points: n, text: str, status: z.enum(['pending','given']), date: str });
const profile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION), contentRev: n.max(2), points: n,
  settings, rewards: z.array(reward), rewardBase: z.strictObject({ points: n, count: n }),
  topicResults: z.record(key, topic), daily: z.record(key, day),
  subjectStats: z.record(key, z.strictObject({ tasks: n, correct: n })),
  mistakes: z.array(mistake), leitner: z.record(key, z.strictObject({ box: n.min(1).max(5), due: str })),
  celebrated: strings, badges: strings, opened: strings, albumCards: strings, stickers: strings, chestAccessories: strings,
  records: z.strictObject({ matchBest: z.number().nonnegative().optional() }),
  plan: z.strictObject({ date: str, topics: strings }), certificates: z.record(key, str),
  fixedMistakes: n, levelSeen: n, lastTopic: z.strictObject({ subjectId: str, topicId: str }).nullable(),
  sync: z.strictObject({ deviceId: str, familyId: str.optional(), stamps: counts, baseline: z.record(key, z.number().int()),
    removed: strings, lastSync: str.optional() }),
}).partial().required({ points: true });

export function validProgress(value: unknown): boolean {
  const parsed = profile.safeParse(value);
  if (!parsed.success) return false;
  const d = parsed.data;
  // Старые версии дополняются при миграции. Новые снимки не должны терять разделы.
  if (d.schemaVersion !== undefined && (!d.settings || !d.rewards || !d.topicResults || !d.daily || !d.mistakes)) return false;
  const base = d.rewardBase;
  const pending = (base?.count ?? 0) + Math.floor(Math.max(0, d.points - (base?.points ?? 0)) /
    (d.settings?.rewardThreshold ?? 100)) - (d.rewards?.length ?? 0);
  return pending <= 10000;
}

export function validText(text: string | null): text is string {
  if (text === null) return false;
  let data;
  try { data = JSON.parse(text); } catch { return false; }
  return validProgress(data);
}

// Более новый основной профиль нельзя замещать старыми копиями.
export function rejectFuture(text: string | null) {
  if (!text) return;
  let d;
  try { d = JSON.parse(text); } catch { return; }
  if (d?.schemaVersion > SCHEMA_VERSION || d?.contentRev > 2) throw Error('Newer profile');
}

// Старый PIN нужен только при первом переносе. Новые копии не содержат даже его метаданных.
export function publicSettings<T extends object>(settings: T): T {
  const copy = { ...settings } as T & { pin?: string; pinChanged?: boolean };
  delete copy.pin;
  delete copy.pinChanged;
  return copy;
}
export function backupText(text: string): string {
  const data = JSON.parse(text);
  if (data.settings) data.settings = publicSettings(data.settings);
  return JSON.stringify(data);
}
