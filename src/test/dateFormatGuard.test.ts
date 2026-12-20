import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fala 2.3: daty i godziny formatuje `src/lib/dateFormat.ts` (jeden `Intl.DateTimeFormat` na format), nie `toLocale*String`
// w widokach. Poniżej pliki z wywołaniami sprzed 2.3 — liczba w pliku może tylko maleć; nowy format dopisz do `dateFormat.ts`.
const KNOWN: Record<string, number> = {
  "src/components/AboutPanel.tsx": 1,
  "src/components/plans/MarksPanel.tsx": 1,
  "src/components/plans/PlansList.tsx": 1,
  "src/components/review/WeeklyReviewCard.tsx": 1,
  "src/components/settings/BackupSettings.tsx": 3,
  "src/components/settings/DailySnapshotRestore.tsx": 2,
  "src/components/settings/ErrorLogPanel.tsx": 1,
  "src/components/settings/FingerprintCheck.tsx": 1,
  "src/components/settings/SecurityLogPanel.tsx": 1,
  "src/components/settings/StudyUsageStats.tsx": 2,
  "src/components/settings/VaultSettings.tsx": 1,
  "src/components/skins/DaySignature.tsx": 4,
  "src/components/study/EndDaySheet.tsx": 1,
  "src/components/study/EntryVersions.tsx": 1,
  "src/components/study/MileageDialog.tsx": 1,
  "src/components/study/PhotoQueueDialog.tsx": 1,
  "src/components/study/PointHistoryDialog.tsx": 2,
  "src/components/study/ReportPaper.tsx": 1,
  "src/components/study/SiteOrderPanel.tsx": 1,
  "src/components/study/SiteServicePanel.tsx": 1,
  "src/components/study/StudyBoard.tsx": 2,
  "src/components/study/StudyStats.tsx": 1,
  "src/components/study/TestProtocolDialog.tsx": 1,
  "src/components/study/VanDialog.tsx": 1,
  "src/components/study/useSiteCardActions.ts": 3,
  "src/components/vault/VaultDialogs.tsx": 1,
  "src/lib/noteProps.ts": 1,
  "src/lib/reminderActions.ts": 1,
  "src/lib/study/documentFingerprint.ts": 1,
  "src/lib/study/jobs.ts": 1,
  "src/lib/study/journalView.ts": 2,
  "src/lib/study/order.ts": 2,
  "src/lib/study/report.ts": 1,
  "src/lib/study/testProtocolPdf.ts": 1,
  "src/lib/templateVars.ts": 1,
};

const RE = /toLocale(?:Date|Time)String\(|toLocaleString\("pl-PL", \{[^}]*\b(?:day|month|hour|weekday|dateStyle|timeStyle)\b/g;
const ROOT = process.cwd();
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("Fala 2.3 — formaty dat tylko przez dateFormat.ts", () => {
  it("żaden plik nie ma więcej wywołań toLocale*String dla dat niż w KNOWN", () => {
    const over: string[] = [];
    for (const path of files(resolve(ROOT, "src"))) {
      const rel = relative(ROOT, path).split("\\").join("/");
      if (rel === "src/lib/dateFormat.ts") continue;
      const n = readFileSync(path, "utf8").match(RE)?.length ?? 0;
      if (n > (KNOWN[rel] ?? 0)) over.push(`${rel}: ${n} (dozwolone ${KNOWN[rel] ?? 0})`);
    }
    expect(over).toEqual([]);
  });
});
