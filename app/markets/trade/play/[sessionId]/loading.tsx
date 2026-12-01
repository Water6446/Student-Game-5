import { DeskSkeleton } from "@/components/markets/DeskStates";

/** The same skeleton the page shows while its data arrives, so the two hand over without a flicker. */
export default function Loading() {
  return <DeskSkeleton label="Loading your game" layout="workspace" />;
}
