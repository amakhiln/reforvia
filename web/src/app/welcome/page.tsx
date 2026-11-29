import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { WelcomeClient } from "./WelcomeClient";

// The year of birth is checked against today's date, so the client view streams in behind Suspense.
export default function Page() {
  return (
    <Suspense fallback={<PageLoading title="Welcome" />}>
      <WelcomeClient />
    </Suspense>
  );
}
