import { useAchievementToasts } from "@/hooks/useAchievementToasts";

/** Odznaki i pieczątki bez widoku. Osobna paczka ładowana zaraz po starcie: liczenie odznak nie opóźnia pierwszego ekranu. */
export default function AchievementToasts(props: Parameters<typeof useAchievementToasts>[0]) {
  useAchievementToasts(props);
  return null;
}
