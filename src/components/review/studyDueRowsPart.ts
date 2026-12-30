import { lazyPart } from "@/lib/lazyOptional";

// Także w Terminach, więc tam nie czeka na resztę kart.
export const StudyDueRows = lazyPart(() => import("@/components/review/StudyDueRows"));
