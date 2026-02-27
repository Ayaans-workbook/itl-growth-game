/**
 * lib/db.ts
 * Dexie.js (IndexedDB) schema — THE GAME sovereign database
 * Schema version: 1.0.0
 */

import Dexie, { type Table } from "dexie";

// ─── TYPES ────────────────────────────────────────────────────────────────────

export interface DailyLog {
  id?: number;
  date: string;                   // ISO YYYY-MM-DD
  deepWork: number;               // hours
  skillLearning: number;          // hours
  revenue: number;                // USD
  outreach: number;               // count
  workout: boolean;
  reading: number;                // pages
  networkActions: number;         // count
  strategicMoves: string;
  notes: string;
  disciplineScore: number;        // computed 0-100
  createdAt: string;
  updatedAt: string;
}

export interface Skill {
  id?: number;
  name: string;
  totalHours: number;
  revenueAttributed: number;
  selfRating: number;             // 1-10
  marketDemand: number;           // 1-10
  createdAt: string;
  updatedAt: string;
}

export interface SkillSession {
  id?: number;
  skillId: number;
  date: string;
  hours: number;
  notes: string;
  createdAt: string;
}

export interface FinancialRecord {
  id?: number;
  date: string;
  income: number;
  expenses: number;
  investments: number;
  savings: number;
  businessRevenue: number;
  netWorthSnapshot?: number;
  notes: string;
  createdAt: string;
}

export interface NetworkContact {
  id?: number;
  name: string;
  category: "strategic" | "operational" | "social";
  strength: number;               // 1-10
  lastInteraction?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface NetworkInteraction {
  id?: number;
  contactId?: number;
  date: string;
  type: "outreach" | "follow_up" | "value_given" | "opportunity";
  notes: string;
  createdAt: string;
}

export interface ConstitutionItem {
  id?: number;
  text: string;
  category: "non_negotiable" | "boundary" | "rule" | "ambition";
  orderIndex: number;
  createdAt: string;
}

export interface ConstitutionCheck {
  id?: number;
  itemId: number;
  date: string;
  adhered: boolean;
  notes?: string;
  createdAt: string;
}

export interface AppSettings {
  id?: number;
  key: string;
  value: string;
  updatedAt: string;
}

export interface BackupMeta {
  id?: number;
  backupDate: string;
  recordCount: number;
  sizeBytes: number;
  type: "auto" | "manual" | "encrypted";
}

// ─── DATABASE CLASS ───────────────────────────────────────────────────────────

export class TheGameDB extends Dexie {
  dailyLogs!: Table<DailyLog>;
  skills!: Table<Skill>;
  skillSessions!: Table<SkillSession>;
  financialRecords!: Table<FinancialRecord>;
  networkContacts!: Table<NetworkContact>;
  networkInteractions!: Table<NetworkInteraction>;
  constitutionItems!: Table<ConstitutionItem>;
  constitutionChecks!: Table<ConstitutionCheck>;
  settings!: Table<AppSettings>;
  backupMeta!: Table<BackupMeta>;

  constructor() {
    super("TheGameSovereign");

    this.version(1).stores({
      dailyLogs:             "++id, date, disciplineScore, createdAt",
      skills:                "++id, name, selfRating, createdAt",
      skillSessions:         "++id, skillId, date, createdAt",
      financialRecords:      "++id, date, createdAt",
      networkContacts:       "++id, name, category, strength, createdAt",
      networkInteractions:   "++id, contactId, date, type, createdAt",
      constitutionItems:     "++id, orderIndex, createdAt",
      constitutionChecks:    "++id, itemId, date, adhered, createdAt",
      settings:              "++id, &key, updatedAt",
      backupMeta:            "++id, backupDate, type",
    });

    // Version 2 example (migration support):
    // this.version(2).stores({ ... }).upgrade(tx => { ... });
  }
}

export const db = new TheGameDB();

// ─── DISCIPLINE SCORE ─────────────────────────────────────────────────────────

export function calculateDisciplineScore(log: Partial<DailyLog>): number {
  let score = 0;
  score += Math.min((log.deepWork ?? 0) / 4, 1) * 20;
  score += Math.min((log.skillLearning ?? 0) / 1, 1) * 15;
  score += Math.min((log.outreach ?? 0) / 5, 1) * 20;
  if (log.workout) score += 15;
  score += Math.min((log.reading ?? 0) / 20, 1) * 10;
  score += Math.min((log.networkActions ?? 0) / 3, 1) * 10;
  if ((log.revenue ?? 0) > 0) score += 10;
  return Math.round(Math.min(score, 100));
}

// ─── DB QUERIES ───────────────────────────────────────────────────────────────

export const queries = {
  // Daily logs
  async getTodayLog(): Promise<DailyLog | undefined> {
    const today = new Date().toISOString().slice(0, 10);
    return db.dailyLogs.where("date").equals(today).first();
  },
  async getLogRange(days: number): Promise<DailyLog[]> {
    const from = new Date();
    from.setDate(from.getDate() - days);
    return db.dailyLogs.where("date").above(from.toISOString().slice(0, 10)).sortBy("date");
  },
  async upsertDailyLog(log: Omit<DailyLog, "id">): Promise<number> {
    const existing = await db.dailyLogs.where("date").equals(log.date).first();
    if (existing?.id) return db.dailyLogs.update(existing.id, { ...log, updatedAt: new Date().toISOString() });
    return db.dailyLogs.add({ ...log, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }) as Promise<number>;
  },

  // Streak
  async calculateStreak(): Promise<number> {
    const logs = await db.dailyLogs.orderBy("date").reverse().toArray();
    if (!logs.length) return 0;
    let streak = 0;
    let checkDate = new Date();
    for (const log of logs) {
      const logDate = new Date(log.date);
      const diff = Math.floor((checkDate.getTime() - logDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diff <= 1) { streak++; checkDate = logDate; }
      else break;
    }
    return streak;
  },

  // Full export
  async exportAll() {
    const [dailyLogs, skills, skillSessions, financialRecords, networkContacts, networkInteractions, constitutionItems, constitutionChecks, settings] =
      await Promise.all([
        db.dailyLogs.toArray(),
        db.skills.toArray(),
        db.skillSessions.toArray(),
        db.financialRecords.toArray(),
        db.networkContacts.toArray(),
        db.networkInteractions.toArray(),
        db.constitutionItems.toArray(),
        db.constitutionChecks.toArray(),
        db.settings.toArray(),
      ]);
    return { dailyLogs, skills, skillSessions, financialRecords, networkContacts, networkInteractions, constitutionItems, constitutionChecks, settings, exportedAt: new Date().toISOString(), schemaVersion: "1.0.0" };
  },

  // Full import
  async importAll(data: Awaited<ReturnType<typeof queries.exportAll>>) {
    await db.transaction("rw", [db.dailyLogs, db.skills, db.skillSessions, db.financialRecords, db.networkContacts, db.networkInteractions, db.constitutionItems, db.constitutionChecks, db.settings], async () => {
      if (data.dailyLogs?.length) await db.dailyLogs.bulkPut(data.dailyLogs);
      if (data.skills?.length) await db.skills.bulkPut(data.skills);
      if (data.skillSessions?.length) await db.skillSessions.bulkPut(data.skillSessions);
      if (data.financialRecords?.length) await db.financialRecords.bulkPut(data.financialRecords);
      if (data.networkContacts?.length) await db.networkContacts.bulkPut(data.networkContacts);
      if (data.networkInteractions?.length) await db.networkInteractions.bulkPut(data.networkInteractions);
      if (data.constitutionItems?.length) await db.constitutionItems.bulkPut(data.constitutionItems);
      if (data.constitutionChecks?.length) await db.constitutionChecks.bulkPut(data.constitutionChecks);
    });
  },
};
