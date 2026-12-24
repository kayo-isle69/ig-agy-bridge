import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyCommand({
  command,
  label = "Copy command",
}: {
  command: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
        borderRadius: "var(--radius-sm)",
      }}
      className="flex items-start justify-between gap-3 border px-3.5 py-3"
    >
      <pre
        style={{ color: "var(--ink-primary)" }}
        className="m-0 overflow-x-auto text-xs leading-relaxed sm:text-[13px]"
      >
        <code>{command}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={label}
        style={{
          borderColor: "var(--border-hairline)",
          color: copied ? "var(--accent-signal)" : "var(--ink-secondary)",
          backgroundColor: "var(--bg-canvas)",
          borderRadius: "var(--radius-sm)",
        }}
        className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center gap-1.5 border px-2.5 text-xs font-medium transition-colors"
      >
        {copied ? (
          <>
            <Check className="size-3.5" aria-hidden="true" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Copy</span>
          </>
        )}
      </button>
    </div>
  );
}
