import { ChatItineraryClient } from "../components/ChatItineraryClient.tsx";
import { SNAPSHOT_MAX_DATE, SNAPSHOT_MIN_DATE } from "../lib/eval-schema.ts";

export default function HomePage() {
  return (
    <ChatItineraryClient
      snapshotMinDate={SNAPSHOT_MIN_DATE}
      snapshotMaxDate={SNAPSHOT_MAX_DATE}
    />
  );
}
