"use client";

import { useState } from "react";
import Link from "next/link";
import { LogIn, LogOut } from "lucide-react";
import { DEMO_AUTH_NOTICE } from "@/core/sachet";
import { sendJson } from "@/lib/sachet-client";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Label, TextInput } from "@/components/ui/controls";
import { PanelSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { DemoNote } from "@/components/sachet/demo";
import { SessionBar, useSession } from "@/components/sachet/governance/session";

/** Demo sign-in: pick a fictional account. The server decides what that account may do. */
export function SignIn() {
  const session = useSession();
  const [userId, setUserId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const s = session.data;

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return setMsg({ ok: false, text: "Choose a demo account first." });
    setBusy(true);
    const r = await sendJson<{ actor: { displayName: string } }>("/api/sachet/session", "POST", { userId, ...(code ? { accessCode: code } : {}) });
    setBusy(false);
    setCode("");
    setMsg(r.ok ? { ok: true, text: `Signed in as ${r.data!.actor.displayName}.` } : { ok: false, text: r.error ?? "Sign-in failed." });
    session.retry();
  }

  async function signOut() {
    setBusy(true);
    await sendJson("/api/sachet/session", "DELETE");
    setBusy(false);
    setMsg({ ok: true, text: "Signed out. You now see the public view." });
    session.retry();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel id="sign-in" title="Choose a demo account" description={DEMO_AUTH_NOTICE}>
        <SessionBar session={session} className="mb-4" />
        {session.status === "error" ? (
          <ErrorState title="Accounts could not load" onRetry={session.retry}>
            {session.error}
          </ErrorState>
        ) : !s ? (
          <PanelSkeleton lines={5} />
        ) : s.accessCode === "disabled" ? (
          <ErrorState title="Demo sign-in is switched off on this server">
            DEMO_ACCESS_CODE is not set, so nobody can sign in (the server fails closed). The public pages still work.
          </ErrorState>
        ) : (
          <form onSubmit={signIn} className="flex flex-col gap-4">
            <fieldset>
              <legend className="mb-2 text-small font-medium text-ink-2">Demo accounts (fictional, one role each)</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {s.accounts.map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-start gap-2 rounded-control border border-line bg-surface p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                    <input type="radio" name="account" value={a.id} checked={userId === a.id} onChange={() => setUserId(a.id)} className="mt-1 accent-[var(--color-accent)]" />
                    <span className="min-w-0">
                      <span className="block text-body font-medium text-ink">{a.displayName}</span>
                      <span className="block font-mono text-micro text-ink-3">
                        {a.roleLabel}
                        {a.tierMax ? ` · approves up to ${a.tierMax}` : ""}
                        {a.scopes.length ? ` · ${a.scopes.join(", ")}` : ""}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {s.accessCode === "required" ? (
              <div className="max-w-sm">
                <Label htmlFor="access-code">Demo access code</Label>
                <TextInput id="access-code" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} required />
              </div>
            ) : (
              <p className="text-small text-ink-3">Local development: no access code is configured, so none is needed. A deployed site requires one.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" disabled={busy}>
                <LogIn className="size-4" aria-hidden="true" />
                Sign in
              </Button>
              {s.actor && (
                <Button onClick={signOut} disabled={busy}>
                  <LogOut className="size-4" aria-hidden="true" />
                  Sign out
                </Button>
              )}
            </div>
            {msg && (
              <p role="status" className={msg.ok ? "text-small text-ink" : "text-small text-danger"}>
                {msg.text}
              </p>
            )}
          </form>
        )}
      </Panel>
      <Panel id="sign-in-help" title="What each role can do" headingLevel="h2">
        <ul className="flex flex-col gap-2 text-small text-ink-2">
          <li><span className="font-medium text-ink">Reporter</span>: submits reports; sees only their own.</li>
          <li><span className="font-medium text-ink">Verifier</span>: verifies, rejects or marks duplicates in their area, never their own reports.</li>
          <li><span className="font-medium text-ink">Alert author</span>: drafts alerts in their area from verified evidence.</li>
          <li><span className="font-medium text-ink">Alert approver</span>: approves alerts up to their tier, never their own, then runs the simulated delivery.</li>
          <li><span className="font-medium text-ink">System operator</span>: sees feed health and the audit trail; cannot approve.</li>
          <li><span className="font-medium text-ink">Administrator</span>: manages the safety library; cannot approve or bypass the audit or demo-only rules.</li>
        </ul>
        <DemoNote className="mt-3">Every account and record here is fictional. No message is ever sent.</DemoNote>
        <p className="mt-3 text-small">
          <Link href="/alerts" className="text-accent underline-offset-2 hover:underline">Alert centre</Link> ·{" "}
          <Link href="/incidents" className="text-accent underline-offset-2 hover:underline">Incident review</Link> ·{" "}
          <Link href="/report" className="text-accent underline-offset-2 hover:underline">Report a hazard</Link>
        </p>
      </Panel>
    </div>
  );
}
