import type { DocLang } from "./docLang";
import { docWordsIn } from "./docWordsIn";
import type { Job } from "./jobs";

/** Teksty wyceny wpisane ręcznie, które w dokumencie obcojęzycznym zostaną po polsku. */
export function jobUntranslated(job: Job, lang: DocLang): string[] {
  const left = new Set<string>();
  const d = docWordsIn(lang, left);
  if (job.scope) d.own(job.scope);
  for (const i of job.items) { d.item(i.name); d.unit(i.unit); }
  if (job.doc?.notes) d.own(job.doc.notes);
  return [...left];
}
