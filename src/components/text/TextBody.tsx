"use client";

import { RTL_LANGUAGES } from "@/lib/settings";

export default function TextBody({ content, language, className = "" }: { content: string; language: string; className?: string }) {
  return (
    <div
      dir={RTL_LANGUAGES.has(language) ? "rtl" : "ltr"}
      lang={language}
      className={`whitespace-pre-wrap text-lg leading-9 ${className}`}
    >
      {content}
    </div>
  );
}
