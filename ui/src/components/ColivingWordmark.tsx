import type { Company } from "@paperclipai/shared";
import wordmark from "@/assets/coliving-wordmark.svg";

export function isColivingWorkspace(company: Pick<Company, "issuePrefix" | "name"> | null | undefined) {
  return import.meta.env.VITE_PAPERCLIP_COLIVING_WORDMARK === "true"
    && company?.issuePrefix.toUpperCase() === "COL" && /^coliving(?:\.com)?$/i.test(company.name.trim());
}

export function ColivingWordmark() {
  return <img src={wordmark} alt="" width={696} height={175} className="h-auto max-h-8 w-36 max-w-full object-contain object-left" />;
}
