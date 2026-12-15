"use client";

import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function WorkspaceSwitcher({
  current,
  options,
  basePath = "/app/workspace",
}: {
  current: string;
  options: { id: string; name: string }[];
  /** Page to open for the chosen workspace. */
  basePath?: string;
}) {
  const router = useRouter();
  return (
    <Select value={current} onValueChange={(v) => router.push(`${basePath}?w=${v}`)}>
      <SelectTrigger className="h-8 w-48 text-xs" aria-label="Workspace">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
