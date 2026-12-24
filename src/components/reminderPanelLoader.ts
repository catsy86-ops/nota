type PanelModule = typeof import("./ReminderPickerPanel");

let ready: PanelModule["ReminderPickerPanel"] | null = null;

/** Treść okna terminu, jeśli paczka już jest — okno otwiera się wtedy od razu z treścią, bez pustej klatki. */
export const readyReminderPanel = () => ready;

/** Pobiera treść okna terminu (raz; import jest zapamiętywany). */
export const loadReminderPanel = (): Promise<PanelModule> =>
  import("./ReminderPickerPanel").then((m) => { ready = m.ReminderPickerPanel; return m; });
