import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // W1.5: odstępy semantyczne z `src/index.css` (idą za gęstością interfejsu).
      spacing: { page: "var(--space-page)", card: "var(--space-card)", stack: "var(--space-stack)", row: "var(--space-row)", "icon-nav": "1.125rem" },
      // W7.1: stałe elementów zamiast wpisywanych wysokości. sheet — arkusz dolny i okno na telefonie (zostaje pasek nad nim),
      // dialog — wyśrodkowane okno z przewijaną treścią, media — obraz w podglądzie (dowód, dokument budowy).
      // Q3.2: arkusz i okno kończą się nad klawiaturą ekranową (`--kb-inset` z `lib/keyboardInset.ts`; Android: 0).
      maxHeight: { sheet: "calc(92dvh - var(--kb-inset, 0px))", dialog: "calc(85dvh - var(--kb-inset, 0px))", media: "80dvh" },
      // Faza 8 planu wyglądu: długość linii pola zapisu na szerokim ekranie (~70 znaków).
      maxWidth: { line: "72ch" },
      // Skala warstw (plan UI/UX 1.3): nazwane zamiast wpisywanych `z-10…z-70`. Kolejność jak dotąd.
      // W1.4: skala warstw, od dołu. raised — element uniesiony w treści (przeciągana karta, przypięty pasek
      // w karcie); sticky — nagłówki przyklejone przy przewijaniu; dropdown — menu i podpowiedzi przy polu;
      // overlay — tło i pasek dolny nad treścią; modal — dialog i arkusz; toast — komunikaty nad wszystkim,
      // także nad otwartym dialogiem (60 wolne na przyszłą warstwę między nimi). Surowe `z-NN` blokuje
      // strażnik `rawZIndex` w `designTokens.test.ts`.
      zIndex: {
        raised: "10",
        sticky: "20",
        dropdown: "30",
        overlay: "40",
        modal: "50",
        toast: "70",
      },
      fontFamily: {
        display: ['Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Plus Jakarta Sans Fallback', 'sans-serif'],
        logo: ['Unbounded Variable', 'Plus Jakarta Sans Variable', 'sans-serif'],
        // Jeden krój interfejsu — Inter był drugim, prawie takim samym.
        body: ['Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Plus Jakarta Sans Fallback', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'ui-monospace', 'monospace'],
      },
      colors: {
        note: {
          DEFAULT: "var(--note-default)",
          coral: "var(--note-coral)",
          peach: "var(--note-peach)",
          sand: "var(--note-sand)",
          mint: "var(--note-mint)",
          sage: "var(--note-sage)",
          sky: "var(--note-sky)",
          lavender: "var(--note-lavender)",
          rose: "var(--note-rose)",
        },
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
          // Tekst na papierze: ten sam kolor motywu, przyciemniony do ~5,5:1 (w ciemnym motywie bez zmian).
          ink: "color-mix(in srgb, var(--primary) var(--ink-mix, 62%), black)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
          // Tekst i ikony na tle — tło przycisku zostaje, bo biały tekst na nim ma 4.8:1.
          ink: "var(--destructive-ink)",
        },
        // W1.1: trzeci poziom tekstu (`text-faint`) — zamiast `text-muted-foreground/NN` i `opacity-NN` na tekście.
        faint: "var(--faint)",
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        success: {
          DEFAULT: "var(--success)",
          foreground: "var(--success-foreground)",
          // Tekst i ikony na jasnym tle — jak `primary-ink` (sam kolor ma za mały kontrast).
          ink: "color-mix(in srgb, var(--success-ink-base, var(--success)) var(--ink-mix, 62%), black)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          foreground: "var(--warning-foreground)",
          // Tekst i ikony na jasnym tle — jak `primary-ink` (sam kolor ma za mały kontrast).
          ink: "color-mix(in srgb, var(--warning-ink-base, var(--warning)) var(--warning-ink-mix, var(--ink-mix, 62%)), black)",
        },
        sidebar: {
          DEFAULT: "var(--sidebar-background)",
          foreground: "var(--sidebar-foreground)",
          primary: "var(--sidebar-primary)",
          "primary-foreground": "var(--sidebar-primary-foreground)",
          accent: "var(--sidebar-accent)",
          "accent-foreground": "var(--sidebar-accent-foreground)",
          border: "var(--sidebar-border)",
          ring: "var(--sidebar-ring)",
        },
      },
      fontSize: {
        // Najmniejszy stopień w skali — tylko badge i liczniki. Niżej nie schodzimy. 11 px, na telefonie 12 px
        // (`--text-2xs` w `text-size.css`): przy domyślnych 112,5 % na dotyku daje 13,5 px (plan wyglądu, Faza 2).
        "2xs": ["var(--text-2xs, 0.6875rem)", { lineHeight: "1rem" }],
        // Tekst interfejsu z `--text-ui` (W2.1, WZ-1): 14 px, na telefonie 15 px (`text-size.css`).
        sm: ["var(--text-ui, 0.875rem)", { lineHeight: "var(--text-ui-lh, 1.25rem)" }],
      },
      boxShadow: {
        "elevation-1": "var(--elevation-1)",
        "elevation-2": "var(--elevation-2)",
        "elevation-3": "var(--elevation-3)",
        "elevation-up": "var(--elevation-up)",
        "glow-primary": "var(--glow-primary)",
        // Domyślne stopnie Tailwinda (też w komponentach shadcn) mapujemy na
        // trzy poziomy uniesienia — jeden system cieni w całej aplikacji.
        sm: "var(--elevation-1)",
        md: "var(--elevation-2)",
        lg: "var(--elevation-3)",
        xl: "var(--elevation-3)",
        "2xl": "var(--elevation-3)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        // Trzy promienie systemu (index.css `--r-*`): przyciski i ikony, pola, karty i kafle.
        control: "var(--r-control)",
        field: "var(--r-field)",
        card: "var(--r-card)",
      },
      // Tokeny ruchu z index.css — `duration-fast`, `ease-out-soft` itd.
      transitionDuration: {
        press: "var(--dur-press)",
        fast: "var(--dur-fast)",
        base: "var(--dur-base)",
        slow: "var(--dur-slow)",
      },
      transitionTimingFunction: {
        "out-soft": "var(--ease-out)",
        "in-soft": "var(--ease-in)",
        std: "var(--ease-std)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          "0%": { transform: "scale(0.95)", opacity: "0" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        "slide-in-left": {
          "0%": { transform: "translateX(-100%)", opacity: "0" },
          "100%": { transform: "translateX(0)", opacity: "1" },
        },
        // Kreska zaznaczenia „długopisem”: odsłania się od lewej (clip-path).
        "check-draw": {
          from: { clipPath: "inset(0 100% 0 0)" },
          to: { clipPath: "inset(0 0 0 0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        // Udawana karetka w kratce `InputOTP`.
        "caret-blink": {
          "0%, 70%, 100%": { opacity: "1" },
          "20%, 50%": { opacity: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in var(--dur-base) var(--ease-out)",
        "scale-in": "scale-in var(--dur-base) var(--ease-out)",
        "slide-in-left": "slide-in-left 0.3s ease-out",
        "check-draw": "check-draw var(--dur-base) var(--ease-out)",
        shimmer: "shimmer 2s infinite linear",
        float: "float 3s ease-in-out infinite",
        "caret-blink": "caret-blink 1.25s ease-out infinite",
      },
    },
  },
  plugins: [
    // `coarse:` — palec zamiast kursora (cele dotykowe min. 44 px).
    (({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("coarse", "@media (pointer: coarse)")),
    // `desk:` — układ z paskiem bocznym. Jak `md:`, ale telefon w poziomie (niski ekran dotykowy)
    // zostaje przy dolnej nawigacji i wysuwanym panelu (src/hooks/use-mobile.tsx — to samo zapytanie).
    (({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("desk", "@media (min-width: 768px) and (min-height: 501px), (min-width: 768px) and (pointer: fine)")),
    // `phone:` — dokładne przeciwieństwo `desk:`: wąski ekran albo niski ekran dotykowy (telefon w poziomie).
    // Formularze są tu arkuszem od dołu (ui/responsive-dialog.tsx).
    (({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("phone", "@media (max-width: 767px), (max-height: 500px) and (pointer: coarse)")),
    // `short:` — telefon w poziomie (niski ekran dotykowy): mało wysokości, więc chowamy podpowiedzi
    // i trzymamy paletę w jednym rzędzie, żeby siatka miesiąca była bliżej góry.
    (({ addVariant }: { addVariant: (name: string, def: string) => void }) => addVariant("short", "@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse)")),
  ],
} satisfies Config;
