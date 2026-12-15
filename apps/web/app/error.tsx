"use client";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="space-y-3">
      <Alert tone="error" title="Bir şeyler ters gitti">
        {error.message}
      </Alert>
      <Button variant="outline" onClick={reset}>
        Tekrar dene
      </Button>
    </div>
  );
}
