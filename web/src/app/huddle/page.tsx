import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { HuddleClient } from "./HuddleClient";

// The card's expiry is checked against the clock, so the client view streams in behind Suspense.
export default function Page() {
  return (
    <Suspense fallback={<PageLoading title="Plan huddle" />}>
      <HuddleClient />
    </Suspense>
  );
}
