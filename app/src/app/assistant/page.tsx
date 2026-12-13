import type { Metadata } from "next";
import { MessageSquareText } from "lucide-react";
import { findNavItem } from "@/config/navigation";
import { KindBadge } from "@/components/ui/kind-badge";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/states";

const page = findNavItem("/assistant");
export const metadata: Metadata = { title: page.label };

const STEPS = [
  "Your question goes to our server, never straight to an AI provider.",
  "The model may only call read-only tools that return data records from this app.",
  "Every answer cites the record IDs it used, and is checked against them.",
  "If no record answers the question, it says the data is unavailable.",
  "Answers are labelled AI interpretation and stored with their evidence.",
];

const QUESTIONS = [
  "What does the forecast mean for planting this week?",
  "How does this month's rainfall compare with the 1991–2020 baseline?",
  "Is the nearest air-quality station close enough to trust for my street?",
];

export default function AssistantPage() {
  return (
    <PageContainer>
      <PageHeader item={page} actions={<KindBadge kind="ai_interpretation" />} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section aria-labelledby="chat-title" className="flex min-h-[26rem] flex-col rounded-panel border border-line bg-surface lg:col-span-8">
          <h2 id="chat-title" className="border-b border-line px-4 py-3 text-h3 font-semibold">
            Conversation
          </h2>
          <div className="flex-1 p-4">
            <EmptyState title="The assistant is not connected yet" icon={MessageSquareText}>
              It is built in Phase 4, after the data adapters, so it has real records to cite. These are the kinds of
              questions it is designed for:
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {QUESTIONS.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </EmptyState>
          </div>
          <form className="border-t border-line p-3" aria-describedby="composer-note">
            <label htmlFor="composer" className="sr-only">
              Your question
            </label>
            <div className="flex gap-2">
              <input
                id="composer"
                disabled
                placeholder="Ask about the data for your place"
                className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface-2 px-2.5 text-body placeholder:text-ink-3 disabled:cursor-not-allowed"
              />
              <button type="submit" disabled className="h-9 rounded-control bg-accent px-3.5 font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-50">
                Ask
              </button>
            </div>
            <p id="composer-note" className="mt-1.5 text-micro text-ink-3">
              Disabled until Phase 4: no AI provider is connected and no API key is configured.
            </p>
          </form>
        </section>
        <Panel id="grounding" title="How answers will be grounded" className="lg:col-span-4">
          <ol className="space-y-3">
            {STEPS.map((s, i) => (
              <li key={s} className="grid grid-cols-[1.5rem_1fr] gap-2 text-small text-ink-2">
                <span className="font-mono text-micro leading-5 text-ink-3">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <p className="mt-4 border-t border-line pt-3 text-small text-ink-3">
            Providers: Gemini by default, Claude second, behind one interface (decision 009).
          </p>
        </Panel>
      </div>
    </PageContainer>
  );
}
