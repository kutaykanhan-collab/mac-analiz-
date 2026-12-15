import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="space-y-3 py-12 text-center">
      <p className="text-4xl font-bold">404</p>
      <p className="text-muted-foreground">Aradığın sayfa ya da maç bulunamadı.</p>
      <Button asChild variant="outline">
        <Link href="/">Ana sayfa</Link>
      </Button>
    </div>
  );
}
