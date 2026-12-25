import { useTheme } from "@/hooks/useTheme";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { dark } = useTheme();

  return (
    <Sonner
      theme={dark ? "dark" : "light"}
      className="toaster group"
      // Kolory przez zmienne Sonnera (jak w shadcn): jego style są poza warstwami CSS,
      // więc w Tailwind 4 wygrywają z każdą klasą bez `!`.
      style={{
        "--normal-bg": "var(--background)",
        "--normal-text": "var(--foreground)",
        "--normal-border": "var(--border)",
        // Sonner stawia `border-radius: var(--border-radius)` na każdym toście: podpinamy jego zmienną do tokenu stylu.
        // „×” w środku dymku, w prawym górnym rogu: domyślnie wisi poza krawędzią i na telefonie wychodził za ekran.
        "--toast-close-button-start": "unset",
        "--toast-close-button-end": "0.5rem",
        "--toast-close-button-transform": "translateY(0.5rem)",
        "--border-radius": "var(--toast-radius, var(--r-field))",
        // Sonner narzuca krój systemowy; `inherit` bierze krój z `body`, także wybrany w Ustawieniach.
        fontFamily: "inherit",
      } as React.CSSProperties}
      // Przycisk „×” na każdym toście: błąd z długim opisem (9 s) da się zamknąć dotykiem od razu,
      // bez czekania na licznik albo przeciągania.
      closeButton
      toastOptions={{
        classNames: {
          // Kształt, cień i krawędź z tokenów stylu (plan motywów 2.3): `--toast-*` mają wartości domyślne.
          // `flex-wrap` + `content` z podstawą 12rem: długie przyciski („Odłóż wszystkie o godzinę”) schodzą pod tekst,
          // zamiast rozpychać dymek poza ekran telefonu (390 px, przegląd 2026-12-07).
          // Miejsce na „×” tylko w zwykłych dymkach: własne (przypomnienie o terminie) tego przycisku nie mają.
          // `text-sm!`: Sonner daje treści 13 px w pikselach, które nie rosną z „Rozmiarem tekstu”; tytuł i opis dziedziczą.
          toast: "group toast data-[styled=true]:text-sm! flex-wrap! gap-y-2! data-[styled=true]:pr-10! [box-shadow:var(--toast-shadow,var(--elevation-3))]! [border-color:var(--toast-border,var(--border))]!",
          content: "min-w-0! flex-[1_1_12rem]!",
          description: "text-muted-foreground!",
          // `!`: domyślne style Sonnera (czarny przycisk) są poza warstwami CSS. Na dotyku cel 44 px jak reszta aplikacji.
          // `text-xs!`: Sonner daje przyciskom 12 px w pikselach, które nie rosną z „Rozmiarem tekstu”.
          actionButton: "bg-primary! text-primary-foreground! text-xs! font-medium! rounded-control! pressable coarse:min-h-11!",
          cancelButton: "bg-muted! text-muted-foreground! text-xs! coarse:min-h-11!",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
