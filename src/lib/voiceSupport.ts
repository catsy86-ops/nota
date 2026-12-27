/** Czy przeglądarka umie nagrywać notatkę głosową — bez ładowania `voiceRecorder.ts`. */
export const canRecordVoice = () =>
  typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Rzucany z `onFile`, gdy nagranie się nie zapisało: rejestrator zostawia wtedy fragmenty do odzyskania. */
export const recordingRejected = () => new Error("nagranie nie zostało zapisane");

/** Rejestrator i odtwarzacz — osobna paczka, poza startową. */
export const loadVoiceParts = () => import("@/components/VoiceAttachmentParts");

/**
 * Pobiera paczkę nagrywania z wyprzedzeniem, gdy formularz z „Nagraj” jest otwarty (1.6): po utracie zasięgu
 * nagranie ma ruszyć także wtedy, gdy service worker nie zdążył jeszcze zapisać aplikacji offline.
 */
export function preloadVoiceParts(): void {
  if (canRecordVoice()) loadVoiceParts().catch(() => { /* bez sieci: spróbuje jeszcze raz przy „Nagraj” */ });
}
