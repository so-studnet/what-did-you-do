import type { Metadata } from "next";
import { SetManager } from "@/components/set-manager";
import { TemplateManager } from "@/components/template-manager";

export const metadata: Metadata = { title: "テンプレート・セット | What did you do" };

export default function TemplatesPage() {
  return (
    <>
      <h1 className="text-xl font-bold">テンプレート・セット</h1>
      <SetManager />
      <TemplateManager />
    </>
  );
}
