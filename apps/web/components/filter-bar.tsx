"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { cn, dayLabel, shiftDay, todayIso } from "@/lib/utils";

export interface FilterDef {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

/** URL arama parametrelerini düzenleyen filtre çubuğu. Sayfalar sunucu tarafında bu parametrelerle veri çeker. */
export function FilterBar({
  filters,
  withDay = true,
  withSearch = false,
  defaultDay,
}: {
  filters: FilterDef[];
  withDay?: boolean;
  withSearch?: boolean;
  defaultDay?: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const day = sp.get("day") ?? defaultDay ?? todayIso();

  function set(key: string, value: string | null) {
    const p = new URLSearchParams(sp.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    start(() => router.push(`${path}?${p.toString()}`, { scroll: false }));
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-60")}>
      {withDay && (
        <div className="flex items-center gap-1 rounded-md border p-0.5">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => set("day", shiftDay(day, -1))} aria-label="Önceki gün">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[9rem] px-1 text-center text-sm">{dayLabel(day)}</span>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => set("day", shiftDay(day, 1))} aria-label="Sonraki gün">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
      {filters.map((f) => (
        <Select
          key={f.key}
          aria-label={f.label}
          className="h-9 w-auto max-w-[14rem]"
          value={sp.get(f.key) ?? ""}
          onChange={(e) => set(f.key, e.target.value || null)}
        >
          <option value="">{f.label}: tümü</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ))}
      {withSearch && (
        <Input
          type="search"
          placeholder="Takım ya da lig ara…"
          className="h-9 w-full sm:w-56"
          defaultValue={sp.get("q") ?? ""}
          onKeyDown={(e) => {
            if (e.key === "Enter") set("q", (e.target as HTMLInputElement).value.trim() || null);
          }}
        />
      )}
    </div>
  );
}
