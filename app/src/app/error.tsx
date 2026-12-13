"use client";

import { PageContainer } from "@/components/ui/page";
import { ErrorState } from "@/components/ui/states";

export default function RouteError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <PageContainer>
      <ErrorState title="This page failed to load" onRetry={retry} retryLabel="Reload this page">
        The rest of the workspace still works. Use the menu to open another page, or reload this one.
      </ErrorState>
    </PageContainer>
  );
}
