import { DeskSkeleton } from "@/components/markets/DeskStates";

/** The projector's own placeholder, matching the page's. */
export default function Loading() {
  return <DeskSkeleton label="Loading projector view" layout="present" />;
}
