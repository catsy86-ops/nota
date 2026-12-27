import { flushSync } from "react-dom";

/** Zdarzenie, którym Radix (`react-dismissable-layer`) ogłasza, że przybyła albo ubyła warstwa. */
const LAYERS_CHANGED = "dismissableLayer.update";

/**
 * Escape zaraz po otwarciu okna nad oknem zamykał to pod spodem: Radix przepina nasłuch klawiatury na wierzchnią
 * warstwę dopiero w następnym, odłożonym renderze, choć nowe okno już widać i ma fokus. Tu ten render idzie od razu, w tym
 * samym zadaniu przeglądarki, w którym pojawiła się warstwa. Dotyczy wszystkich warstw Radixa: okien, arkuszy i menu.
 * Wołać przed zamontowaniem aplikacji — ten nasłuch musi być przed nasłuchami warstw. Zwraca odpięcie (do testów).
 */
export function installOverlayLayerSync(): () => void {
  let queued = false;
  let own = false;
  const onChange = (e: Event) => {
    if (own) return;
    e.stopImmediatePropagation();
    if (queued) return;
    queued = true;
    // Zdarzenie przychodzi z efektu Reacta, a tam `flushSync` nie działa — mikrozadanie rusza zaraz po nim.
    queueMicrotask(() => {
      queued = false;
      own = true;
      try {
        flushSync(() => { document.dispatchEvent(new CustomEvent(LAYERS_CHANGED)); });
      } finally {
        own = false;
      }
    });
  };
  document.addEventListener(LAYERS_CHANGED, onChange);
  return () => document.removeEventListener(LAYERS_CHANGED, onChange);
}
