"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function UpdatePasswordForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setIsLoading(false);
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <form onSubmit={handleUpdate} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="password">New password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-[13px] text-destructive"
          >
            {error}
          </p>
        )}
      <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
        {isLoading ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
