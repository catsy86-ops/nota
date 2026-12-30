import { Button } from "@/components/ui/button";

/** „+3” pod terminami całodniowymi: rozwija resztę paska i zwija ją z powrotem. */
export function AllDayMore({ hidden, open, onToggle, className }: { hidden: number; open: boolean; onToggle: () => void; className?: string }) {
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onToggle} aria-expanded={open} className={className}
      aria-label={open ? "Zwiń terminy całodniowe" : `+${hidden}, pokaż pozostałe terminy całodniowe`}>
      {open ? "Zwiń" : `+${hidden}`}
    </Button>
  );
}
