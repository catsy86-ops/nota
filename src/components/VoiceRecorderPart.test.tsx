import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { VoiceRecorderPart } from "@/components/VoiceRecorderPart";
import * as voice from "@/lib/voiceSupport";

beforeEach(() => vi.restoreAllMocks());

it("nieudane pobranie zamyka nagrywanie, a następne „Nagraj” próbuje od nowa", async () => {
  const load = vi.spyOn(voice, "loadVoiceParts").mockRejectedValueOnce(new Error("offline"));
  load.mockResolvedValue({ VoiceRecorder: () => <p>nagrywa</p> } as unknown as Awaited<ReturnType<typeof voice.loadVoiceParts>>);
  const onClose = vi.fn();
  const first = render(<VoiceRecorderPart onFile={() => {}} onClose={onClose} />);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  first.unmount();
  render(<VoiceRecorderPart onFile={() => {}} onClose={onClose} />);
  expect(await screen.findByText("nagrywa")).toBeInTheDocument();
});
