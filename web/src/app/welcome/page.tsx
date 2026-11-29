import { Suspense } from "react";
import { WelcomeClient } from "./WelcomeClient";

// The year of birth is checked against today's date, so the client view streams in behind Suspense.
export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <WelcomeClient />
    </Suspense>
  );
}
