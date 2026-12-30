import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { NoteImage } from "@/components/NoteImage";
import { handoverTitle, noRemarks, remarkMeta, showsPressureTests, signerLabel, STALE_SIGNATURE, type Handover } from "@/lib/study/handover";
import { handoverThumbBlob } from "@/lib/study/handoverThumb";
import { docDate, docPhotoCount, docT, type DocText } from "@/lib/study/docLang";

/**
 * Zdjęcie na protokole jako miniatura (P6.4): zamiast pełnego pliku z magazynu dekodujemy małą kopię.
 * `undefined` = trwa przygotowanie (pusta ramka), `null` = miniatury nie ma, pokazujemy oryginał.
 */
function HandoverPhoto({ imageRef, alt }: { imageRef: string; alt: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    void handoverThumbBlob(imageRef).then((blob) => {
      if (cancelled) return;
      if (!blob) { setUrl(null); return; }
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [imageRef]);

  const cls = "aspect-[4/3] w-full rounded object-cover";
  if (url === undefined) return <div className={`${cls} bg-muted`} aria-hidden />;
  if (url === null) return <NoteImage imageRef={imageRef} loading="eager" alt={alt} className={cls} placeholderClassName="aspect-[4/3]" />;
  return <img src={url} alt={alt} className={cls} />;
}

/**
 * Kartka protokołu odbioru (tylko do wydruku / PDF): dane budowy, etapy z datami, próby szczelności,
 * uwagi, zdjęcia i dwa pola na podpisy. Kolory na papier ustawia `.report-paper` w `index.css`.
 */
export function HandoverPaper({ handover: h }: { handover: Handover }) {
  const t = (s: DocText) => docT(h.lang, s);
  const shortDate = (at: number) => docDate(h.lang, at);
  return (
    <article className="report-paper space-y-4 text-sm" lang={h.lang} aria-label={t("Protokół odbioru")}>
      <header className="border-b-2 border-foreground/80 pb-2">
        <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <MapPin className="size-3.5" aria-hidden />{h.site}
        </p>
        <h2 className="font-display text-xl leading-tight">{handoverTitle(h, "paper")}</h2>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-xs" data-testid="handover-meta">
          {h.address && <><dt className="text-muted-foreground">{t("Adres")}</dt><dd>{h.address}</dd></>}
          {h.investor && <><dt className="text-muted-foreground">{t("Inwestor")}</dt><dd>{h.investor}</dd></>}
          {h.period && <><dt className="text-muted-foreground">{t("Okres prac")}</dt><dd>{h.period}</dd></>}
          {h.scope && <><dt className="text-muted-foreground">{t("Zakres odbioru")}</dt><dd data-testid="handover-scope">{h.scope.join(", ")}</dd></>}
          <dt className="text-muted-foreground">{t("Data protokołu")}</dt><dd>{h.date}</dd>
        </dl>
      </header>

      {h.work && (
        <section className="break-inside-avoid-page" data-handover-work>
          <h3 className="mb-1 font-semibold">{t("Zakres prac z wyceny")}</h3>
          <ul className="list-disc space-y-0.5 pl-5">{h.work.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      )}

      {h.stages && h.stages.length > 0 && (
        <section className="break-inside-avoid-page" data-handover-stages>
          <h3 className="mb-1 font-semibold">{t("Zakres prac (etapy)")}</h3>
          <ul className="space-y-0.5">
            {h.stages.map((s) => (
              <li key={s.id} className="flex items-baseline gap-2">
                <span aria-hidden>{s.done !== undefined ? "☑" : "☐"}</span>
                <span className="flex-1">{s.name}</span>
                <span className="font-mono text-xs tabular-nums">{s.done !== undefined ? shortDate(s.done) : "—"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {h.rooms && h.pointsDone && (
        <section data-handover-points>
          <h3 className="mb-1 font-semibold">{t("Punkty")} ({h.pointsDone.done}/{h.pointsDone.total} {t("gotowe")})</h3>
          {h.rooms.map((r) => (
            <div key={r.name} className="break-inside-avoid-page pb-1.5">
              <p className="text-sm font-medium">{r.name}</p>
              <table className="w-full text-sm">
                <tbody>
                  {r.points.map((p, i) => (
                    <tr key={i} className="border-t border-border/60 align-top first:border-t-0">
                      <td className="py-0.5 pr-2">{p.label}{p.sides && <span className="pl-1 font-mono text-xs text-muted-foreground">{p.sides}</span>}</td>
                      <td className="py-0.5 pr-2 text-right font-mono tabular-nums">{p.height !== undefined ? `${p.height} cm` : "—"}</td>
                      <td className="py-0.5 text-xs">
                        {p.steps.length ? p.steps.map((s) => `${s.label} ${shortDate(s.at)}`).join(", ") : <span className="text-muted-foreground">{t("do zrobienia")}</span>}
                        {p.photos > 0 && <span className="text-muted-foreground"> · {docPhotoCount(h.lang, p.photos)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}

      {h.checklist && (
        <section className="break-inside-avoid-page" data-handover-checklist>
          <h3 className="mb-1 font-semibold">{t("Lista kontrolna przed odbiorem")}</h3>
          <ul className="space-y-0.5">
            {h.checklist.map((c) => (
              <li key={c.item} className="flex items-baseline gap-2">
                <span aria-hidden>{c.done ? "☑" : "☐"}</span>
                <span className="flex-1">{c.item}</span>
                <span className="sr-only">{t(c.done ? "sprawdzone" : "nie sprawdzone")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showsPressureTests(h) && (
        <section className="break-inside-avoid-page" data-handover-tests>
          <h3 className="mb-1 font-semibold">{t("Próby szczelności")}</h3>
          {h.tests.length === 0 ? (
            <p className="text-muted-foreground">{t("Brak protokołów prób w dzienniku.")}</p>
          ) : (
            <ul className="space-y-0.5">
              {h.tests.map((x, i) => <li key={i}><span className="font-mono text-xs tabular-nums">{shortDate(x.at)}</span> {x.line}</li>)}
            </ul>
          )}
        </section>
      )}

      <section className="break-inside-avoid-page" data-handover-remarks>
        <h3 className="mb-1 font-semibold">{t("Uwagi")}</h3>
        {h.remarks.length === 0 ? (
          <p>{noRemarks(h)}</p>
        ) : (
          <ul className="space-y-0.5">
            {h.remarks.map((r, i) => (
              <li key={i}>
                <span className="font-mono text-xs tabular-nums">{shortDate(r.at)}</span> {r.text}
                {(r.owner || r.due || r.photosAfter > 0) && (
                  <span className="block text-xs text-muted-foreground">
                    {remarkMeta(r, h.lang).join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {h.photos.length > 0 && (
        <section data-handover-photos>
          <h3 className="mb-1 font-semibold">{t("Dokumentacja zdjęciowa")}</h3>
          <div className="space-y-2">
            {h.photoGroups.map((g) => (
              <div key={g.stage ?? ""} className="break-inside-avoid-page" data-handover-photo-group={g.stage ?? ""}>
                {/* Podpis grupy tylko przy etapach — bez przypiętych zdjęć zostaje jedna siatka bez nagłówka. */}
                {(g.stage || h.photoGroups.length > 1) && <h4 className="mb-1 text-xs font-medium text-muted-foreground">{g.stage ?? t("Pozostałe")}</h4>}
                <div className="grid grid-cols-3 gap-2">
                  {g.photos.map((ref, i) => (
                    <figure key={ref} className="min-w-0">
                      <HandoverPhoto imageRef={ref} alt={g.stage ? `${t("Zdjęcie")}: ${g.stage}` : t("Zdjęcie z budowy")} />
                      <figcaption className="mt-0.5 font-mono text-2xs tabular-nums text-muted-foreground">{shortDate(g.dates[i])}</figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {h.morePhotos > 0 && <p className="mt-1 text-xs text-muted-foreground">{h.lang === "pl" ? "i " : "+ "}{h.morePhotos} {t("więcej — w paczce ZIP budowy.")}</p>}
        </section>
      )}

      <section className="grid grid-cols-2 items-end gap-8 pt-10 break-inside-avoid-page" aria-label={t("Podpisy")}>
        <div className="text-center text-xs">
          <div className="border-t border-foreground/70 pt-1">{t("Wykonawca")} — {t("data i podpis")}</div>
        </div>
        <div className="text-center text-xs" data-handover-signature={h.signature ? "signed" : "empty"}>
          {/* P2.4: podpis złożony palcem na telefonie stoi na linii jak podpis długopisem. */}
          {h.signature && (
            <NoteImage imageRef={h.signature.image} loading="eager" alt={`${t("Podpis")}: ${signerLabel(h.signature, h.lang)}`}
              className="mx-auto -mb-1 h-16 w-auto max-w-full object-contain" placeholderClassName="h-16" />
          )}
          <div className="border-t border-foreground/70 pt-1">
            {h.signature ? `${t("Inwestor")} — ${signerLabel(h.signature, h.lang)}, ${shortDate(h.signature.at)}${h.signatureStale ? ` (${t(STALE_SIGNATURE)})` : ""}` : `${t("Inwestor")} — ${t("data i podpis")}`}
          </div>
        </div>
      </section>
    </article>
  );
}
