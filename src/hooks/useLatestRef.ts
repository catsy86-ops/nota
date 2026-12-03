import { useCallback, useInsertionEffect, useMemo, useRef } from "react";

/**
 * Ref z zawsze najnowszą wartością. Pozwala callbackom czytać aktualne dane
 * bez wpisywania ich w zależności `useCallback` — inaczej każda zmiana listy
 * notatek tworzyłaby nowy callback i przerysowywała wszystkie karty mimo `memo`.
 */
export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  // Zapis po renderze, nie w nim (reguła react-hooks/refs): efekt wstawienia rusza przed efektami layoutu
  // i zwykłymi, więc handlery i efekty zawsze widzą najnowszą wartość. Odczyt w renderze nie jest dozwolony.
  useInsertionEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Zwraca poprzedni obiekt, dopóki `key` się nie zmienił — dla wartości
 * liczonych od nowa przy każdej zmianie notatek, choć ich treść zmienia się rzadko.
 */
export function useStableByKey<T>(value: T, key: string): T {
  // Celowo tylko `key` w zależnościach: `value` jest nowym obiektem przy każdym renderze, a liczy się klucz treści.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => value, [key]);
}

/**
 * Funkcja o stałej tożsamości, która zawsze woła najnowszą wersję `fn` (bez przestarzałych domknięć).
 * Dla handlerów podawanych komponentom z `memo` — inaczej funkcja inline przerysowuje je przy każdym renderze rodzica.
 */
export function useStableFn<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useLatestRef(fn);
  return useCallback((...args: A) => ref.current(...args), [ref]);
}
