import { Suspense } from "react";
import { lazyOptional } from "@/lib/lazyOptional";
import { useSkin } from "@/lib/skins";
import { useBackdrop } from "@/lib/backdrop";
import { useTheme } from "@/hooks/useTheme";

/**
 * Tło aplikacji: papier w kratkę jak w zeszycie (linie w `.paper-grid`, `index.css`).
 * Nieruchome i bez JS — jedna warstwa z gradientami tła, wygaszona maską ku dołowi.
 * Zastąpiło kolorowe poświaty („aurorę”), które nic nie mówiły o aplikacji.
 *
 * Własny ruch z elementów mają „Matryca” (płótno z deszczem), „Hydraulika” (bąbelki; woda płynie z CSS
 * w `styles/skins/hydraulika.css`) i „Wiśnia” (opadające płatki, `styles/skins/wisnia.css`) — wszystkie leniwie.
 * Pozostałe ruchome tła są w pseudo-elementach `.paper-grid`.
 */
const MatrixRain = lazyOptional(() => import("@/components/skins/MatrixRain"));
const BackdropParticles = lazyOptional(() => import("@/components/skins/BackdropParticles"));

export function PaperBackdrop() {
  const skin = useSkin();
  // Natężenie tła (plan motywów 1.3): w „gładkim” płótna i bąbelków nie ma wcale (zero pracy),
  // w „cichym” płótno rysuje jedną nieruchomą klatkę (`key` montuje je od nowa po zmianie).
  const backdrop = useBackdrop();
  // Jasna Matryca (plan motywów 4.1) to papier z drukarki, nie terminal: deszcz tylko w ciemnym schemacie.
  const { dark } = useTheme();
  const particles = backdrop === "plain" ? null : skin === "hydraulika" ? "bubbles" : skin === "wisnia" ? "petals" : null;
  return (
    <div
      aria-hidden
      className="paper-grid pointer-events-none fixed inset-0 -z-raised overflow-hidden bg-background"
      style={{ contain: "strict" }}
    >
      {/* Deszcz w obu schematach Matrycy (plan motywów 2.5): jasny ma ciemne znaki na papierze. */}
      {skin === "matrix" && backdrop !== "plain" && (
        <Suspense fallback={null}>
          <MatrixRain key={`${backdrop}-${dark ? "d" : "l"}`} still={backdrop === "quiet"} light={!dark} />
        </Suspense>
      )}
      {/* Warstwa sygnałów zapisu i zmiany widoku (fala Zorzy, skan Matrycy, pieczątka Zeszytu, linia wymiarowa
          Planu…). Pseudo-elementy `.paper-grid` są zajęte przez tła stylów, więc sygnały mają własny, pusty
          element we wszystkich stylach; CSS w styles/skins/signatures.css. */}
      <span className="sig-layer" />
      {particles && (
        <Suspense fallback={null}>
          <BackdropParticles kind={particles} />
        </Suspense>
      )}
      {backdrop === "quiet" && <span className="backdrop-veil" />}
    </div>
  );
}
