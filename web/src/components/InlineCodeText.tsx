import { Fragment } from "react";

/** Render inline backtick spans as crisp monospaced <code> elements without raw backticks. */
export function InlineCodeText({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
          return (
            <code
              key={idx}
              style={{
                backgroundColor: "var(--bg-surface-strong)",
                color: "var(--ink-primary)",
                borderRadius: "4px",
              }}
              className="px-1 py-0.5 text-[0.88em] font-medium"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </>
  );
}
