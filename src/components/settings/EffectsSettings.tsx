import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EffectKey, setEffectEnabled, useEffectsSettings } from "@/lib/effectsSettings";
import { EFFECT_LABELS } from "@/lib/effectsMeta";
import { haptic } from "@/lib/haptics";
import { showAchievementStamp } from "@/lib/achievementStamp";
import { bubbles, celebrate, dayDoneReward, emojiShower, fireworks, hearts, rainbow, sparkle } from "@/lib/celebrate";
import { cn } from "@/lib/utils";
import { FoldedSection } from "./SettingsShared";
import { cardVariant } from "@/components/ui/card";

function previewEffect(key: EffectKey) {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  switch (key) {
    case "confetti": celebrate(cx, cy); break;
    case "sparkle": sparkle(cx, cy); break;
    case "emojiShower": emojiShower(); break;
    case "fireworks": fireworks(1200); break;
    case "hearts": hearts(cx, cy); break;
    case "bubbles": bubbles(cx, window.innerHeight - 40); break;
    case "rainbow": rainbow(); break;
    case "seasonalTheme":
    case "dailyQuote":
    case "cardTilt":
    case "themeFade": break;
    case "badgeStamp": showAchievementStamp({ id: "preview", emoji: "🏅", title: "Podgląd pieczątki" }); break;
    case "doneReward": dayDoneReward(); break;
    case "haptics": haptic("success"); break;
  }
}

/** Efekty i zabawa: przełączniki i podgląd. Przeniesione z Ogólne (faza 2b), żeby Ogólne było krótsze. */
export function EffectsSettings() {
  const settings = useEffectsSettings();
  // Przechył za kursorem nic nie robi na dotyku — tam go nie pokazujemy.
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const keys = (Object.keys(EFFECT_LABELS) as EffectKey[]).filter((key) => !(touch && key === "cardTilt"));
  return (
    <FoldedSection id="wyglad-efekty-tresc" title="Efekty i zabawa" state={`włączone ${keys.filter((k) => settings[k]).length} z ${keys.length}`} description="Małe mikrointerakcje i sezonowe kolory. Wszystko respektuje tryb ograniczonego ruchu.">
        {keys.map((key) => {
          const meta = EFFECT_LABELS[key];
          const enabled = settings[key];
          const id = `effect-${key}`;
          return (
            <div key={key} className={cn(cardVariant("inset"), "flex items-center justify-between gap-4 px-4 py-3")}>
              <div className="flex items-start gap-3 min-w-0">
                <span className="text-2xl leading-none shrink-0" aria-hidden>{meta.emoji}</span>
                <div className="min-w-0">
                  <Label htmlFor={id} className="text-sm font-semibold cursor-pointer">{meta.label}</Label>
                  <p className="ui-hint mt-0.5">{meta.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {key !== "seasonalTheme" && key !== "dailyQuote" && key !== "cardTilt" && key !== "themeFade" && (
                  <Button type="button" size="sm" variant="outline" disabled={!enabled} onClick={() => previewEffect(key)} className={cn("h-8 px-2.5 gap-1.5 coarse:h-11", key === "haptics" && "pointer-fine:hidden")}>
                    <Play className="size-3.5" /><span className="text-xs">Podgląd</span>
                  </Button>
                )}
                <Switch id={id} checked={enabled} onCheckedChange={(v) => setEffectEnabled(key, v)} />
              </div>
            </div>
          );
        })}
    </FoldedSection>
  );
}
