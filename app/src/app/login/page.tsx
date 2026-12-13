import type { Metadata } from "next";
import { findNavItem } from "@/config/navigation";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { SignIn } from "./sign-in";

const page = findNavItem("/login");
export const metadata: Metadata = { title: page.label };

export default function LoginPage() {
  return (
    <PageContainer>
      <PageHeader item={page} />
      <SignIn />
    </PageContainer>
  );
}
