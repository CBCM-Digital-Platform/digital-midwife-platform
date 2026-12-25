"use client";

import { useLanguage } from "@/providers/language-provider";

export function LocalizedText({ text }: { text: string }) {
  const { t } = useLanguage();
  return <>{t(text)}</>;
}
