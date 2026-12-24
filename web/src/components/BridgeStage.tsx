import { useState } from "react";
import {
  Check,
  Film,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  RotateCcw,
  Terminal,
} from "lucide-react";
import { SCENARIOS, type BridgeScenarioId } from "../data/bridgeContent";

const SCENARIO_ICONS: Record<BridgeScenarioId, typeof Film> = {
  reel: Film,
  approve: Check,
  reset: RotateCcw,
};

export function BridgeStage() {
  const [activeId, setActiveId] = useState<BridgeScenarioId>("reel");
  const active = SCENARIOS.find((s) => s.id === activeId) ?? SCENARIOS[0];

  return (
    <div style={{ color: "var(--stage-ink)" }} className="flex flex-col">
      {/* Stage top bar + interactive scenario switcher */}
      <div
        style={{
          borderColor: "var(--stage-border)",
          backgroundColor: "var(--stage-shell)",
        }}
        className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <span
            style={{ backgroundColor: "var(--stage-ok)" }}
            className="inline-block size-2 rounded-full"
            aria-hidden="true"
          />
          <span className="font-mono text-xs sm:text-sm">
            ig-agy-bridge / v27.0 relay + termux worker
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Interactive DM workflow examples"
          className="flex flex-wrap gap-2"
        >
          {SCENARIOS.map((scenario) => {
            const Icon = SCENARIO_ICONS[scenario.id];
            const selected = scenario.id === active.id;
            return (
              <button
                key={scenario.id}
                id={`tab-${scenario.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls="bridge-stage-panel"
                onClick={() => setActiveId(scenario.id)}
                style={{
                  backgroundColor: selected
                    ? "var(--stage-elevated)"
                    : "transparent",
                  borderColor: selected
                    ? "var(--stage-accent)"
                    : "var(--stage-border)",
                  color: selected ? "var(--stage-ink)" : "var(--stage-muted)",
                  borderRadius: "var(--radius-sm)",
                }}
                className="inline-flex min-h-[44px] items-center gap-2 border px-3 py-2 text-xs font-medium transition-colors sm:min-h-[36px]"
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{scenario.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dual pane: Instagram DM thread + synchronized local pipeline trace */}
      <div
        id="bridge-stage-panel"
        role="tabpanel"
        aria-labelledby={`tab-${active.id}`}
        className="grid grid-cols-1 lg:grid-cols-12"
      >
        {/* Left: Instagram DM thread */}
        <div
          style={{ borderColor: "var(--stage-border)" }}
          className="flex flex-col justify-between border-b p-4 sm:p-5 lg:col-span-5 lg:border-r lg:border-b-0"
        >
          <div>
            <div
              style={{
                borderColor: "var(--stage-border)",
                color: "var(--stage-muted)",
              }}
              className="mb-4 flex items-center justify-between border-b pb-3 text-xs"
            >
              <span className="inline-flex items-center gap-2 font-medium" style={{ color: "var(--stage-ink)" }}>
                <MessageSquare className="size-4" aria-hidden="true" />
                Instagram DM thread
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Lock className="size-3" aria-hidden="true" />
                allowlisted owner
              </span>
            </div>

            <div className="flex flex-col gap-3">
              {active.messages.map((msg, idx) => {
                const isUser = msg.from === "user";
                return (
                  <div
                    key={`${active.id}-msg-${idx}`}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      style={{
                        backgroundColor: isUser
                          ? "var(--stage-bubble-user)"
                          : "var(--stage-bubble-bot)",
                        color: "var(--stage-ink)",
                        borderRadius: "var(--radius-md)",
                      }}
                      className="max-w-[92%] px-3.5 py-2.5 text-sm leading-relaxed"
                    >
                      {msg.attachment && (
                        <div
                          style={{
                            borderColor: "var(--stage-border)",
                            backgroundColor: "var(--stage-shell)",
                            borderRadius: "var(--radius-sm)",
                          }}
                          className="mb-2 flex items-center gap-2 border px-2.5 py-1.5 font-mono text-xs"
                        >
                          {msg.attachment.kind === "reel" ? (
                            <Film className="size-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{msg.attachment.label}</span>
                        </div>
                      )}
                      <p className="m-0 whitespace-pre-line">{msg.text}</p>
                    </div>
                    <span
                      style={{ color: "var(--stage-muted)" }}
                      className="mt-1 font-mono text-[11px]"
                    >
                      {isUser ? "You" : "Bot account"} at {msg.time}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            style={{
              borderColor: "var(--stage-border)",
              color: "var(--stage-muted)",
            }}
            className="mt-5 border-t pt-3 font-mono text-xs"
          >
            Session state: {active.sessionNote}
          </div>
        </div>

        {/* Right: Synchronized relay + Termux + agy trace */}
        <div className="flex flex-col p-4 sm:p-5 lg:col-span-7">
          <div
            style={{
              borderColor: "var(--stage-border)",
              color: "var(--stage-muted)",
            }}
            className="mb-4 flex items-center justify-between border-b pb-3 text-xs"
          >
            <span className="inline-flex items-center gap-2 font-medium" style={{ color: "var(--stage-ink)" }}>
              <Terminal className="size-4" aria-hidden="true" />
              Execution trace
            </span>
            <span className="font-mono">{active.summaryTag}</span>
          </div>

          <ol className="m-0 flex list-none flex-col gap-2.5 p-0 font-mono text-xs sm:text-[13px]">
            {active.trace.map((entry, idx) => (
              <li
                key={`${active.id}-trace-${idx}`}
                style={{
                  backgroundColor: "var(--stage-shell)",
                  borderColor: "var(--stage-border)",
                  borderRadius: "var(--radius-sm)",
                }}
                className="border px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span style={{ color: "var(--stage-accent)" }} className="font-medium">
                    {entry.component}
                  </span>
                  <span style={{ color: "var(--stage-ok)" }}>{entry.status}</span>
                </div>
                <p
                  style={{ color: "var(--stage-ink)" }}
                  className="mt-1 mb-0 break-words leading-relaxed"
                >
                  {entry.command}
                </p>
                {entry.detail && (
                  <p
                    style={{ color: "var(--stage-muted)" }}
                    className="mt-1 mb-0 break-words"
                  >
                    {entry.detail}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
