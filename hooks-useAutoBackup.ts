/**
 * hooks/useAutoBackup.ts
 * Automatic backup system — triggers on session start + data change thresholds
 * Stores backup metadata in IndexedDB, notifies user when backup is stale
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { db, queries } from "@/lib/db";
import { createExport, downloadFile } from "@/lib/crypto";

const BACKUP_INTERVAL_DAYS = 7;  // Warn after 7 days without backup
const AUTO_SAVE_DEBOUNCE_MS = 3000;

interface BackupState {
  lastBackupDate: string | null;
  daysSinceBackup: number;
  backupWarning: boolean;
  isAutoSaving: boolean;
  backupCount: number;
  triggerManualBackup: (passphrase?: string) => Promise<void>;
  dismissWarning: () => void;
}

export function useAutoBackup(): BackupState {
  const [lastBackupDate, setLastBackupDate] = useState<string | null>(null);
  const [backupWarning, setBackupWarning] = useState(false);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [backupCount, setBackupCount] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const loadMeta = async () => {
      try {
        const setting = await db.settings.where("key").equals("lastBackupDate").first();
        const countSetting = await db.settings.where("key").equals("backupCount").first();

        if (setting) {
          setLastBackupDate(setting.value);
          const days = Math.floor((Date.now() - new Date(setting.value).getTime()) / (1000 * 60 * 60 * 24));
          if (days >= BACKUP_INTERVAL_DAYS) setBackupWarning(true);
        } else {
          // First run — prompt backup
          setBackupWarning(true);
        }

        if (countSetting) setBackupCount(parseInt(countSetting.value) || 0);
      } catch (e) { console.warn("[Backup] Failed to load meta:", e); }
    };
    loadMeta();
  }, []);

  const triggerManualBackup = useCallback(async (passphrase?: string) => {
    setIsAutoSaving(true);
    try {
      const data = await queries.exportAll();
      const payload = await createExport(data, passphrase);
      const filename = `the-game-backup-${new Date().toISOString().slice(0, 10)}${passphrase ? "-encrypted" : ""}.json`;
      downloadFile(JSON.stringify(payload, null, 2), filename);

      const now = new Date().toISOString();
      const newCount = backupCount + 1;

      await Promise.all([
        db.settings.put({ key: "lastBackupDate", value: now, updatedAt: now }),
        db.settings.put({ key: "backupCount", value: String(newCount), updatedAt: now }),
        db.backupMeta.add({ backupDate: now, recordCount: data.dailyLogs.length, sizeBytes: JSON.stringify(data).length, type: passphrase ? "encrypted" : "manual" }),
      ]);

      setLastBackupDate(now);
      setBackupCount(newCount);
      setBackupWarning(false);
      setDismissed(false);
    } catch (e) {
      console.error("[Backup] Failed:", e);
      throw e;
    } finally {
      setIsAutoSaving(false);
    }
  }, [backupCount]);

  const daysSinceBackup = lastBackupDate
    ? Math.floor((Date.now() - new Date(lastBackupDate).getTime()) / (1000 * 60 * 60 * 24))
    : 999;

  return {
    lastBackupDate,
    daysSinceBackup,
    backupWarning: backupWarning && !dismissed,
    isAutoSaving,
    backupCount,
    triggerManualBackup,
    dismissWarning: () => setDismissed(true),
  };
}
