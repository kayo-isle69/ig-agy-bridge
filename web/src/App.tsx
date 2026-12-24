import { MotionConfig } from "motion/react";
import {
  ArrowUpRight,
  GitBranch,
  Layers,
  ShieldCheck,
  TerminalSquare,
} from "lucide-react";
import { ContainerScroll } from "./components/ui/container-scroll-animation";
import { BridgeStage } from "./components/BridgeStage";
import { CopyCommand } from "./components/CopyCommand";
import { InlineCodeText } from "./components/InlineCodeText";
import {
  ARCHITECTURE_LAYERS,
  FAQ_ITEMS,
  REPO_URL,
  SECURITY_SPECS,
  SETUP_STEPS,
} from "./data/bridgeContent";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen" style={{ backgroundColor: "var(--bg-canvas)" }}>
        {/* Minimal architectural header */}
        <header
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-canvas)",
          }}
          className="sticky top-0 z-30 border-b"
        >
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <a
              href="#top"
              style={{ color: "var(--ink-primary)" }}
              className="inline-flex min-h-[44px] items-center gap-2 font-mono text-sm font-semibold tracking-tight no-underline"
            >
              <TerminalSquare className="size-4" aria-hidden="true" />
              <span>ig-agy-bridge</span>
            </a>

            <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
              <a href="#architecture" className="token-link text-sm font-medium no-underline">
                Architecture
              </a>
              <a href="#security" className="token-link text-sm font-medium no-underline">
                Security
              </a>
              <a href="#setup" className="token-link text-sm font-medium no-underline">
                Setup
              </a>
              <a href="#faq" className="token-link text-sm font-medium no-underline">
                FAQ
              </a>
            </nav>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="token-btn-primary inline-flex min-h-[44px] items-center gap-1.5 px-3.5 text-sm font-medium no-underline sm:min-h-[38px]"
            >
              <GitBranch className="size-4" aria-hidden="true" />
              <span>GitHub</span>
            </a>
          </div>
        </header>

        <main id="top">
          {/* Hero + 21st.dev ContainerScroll interactive stage */}
          <section className="pt-12 pb-8 sm:pt-16 md:pt-20">
            <ContainerScroll
              titleComponent={
                <div className="mx-auto max-w-3xl text-left md:text-center">
                  <p
                    style={{ color: "var(--accent-signal)" }}
                    className="mb-3 text-sm font-medium"
                  >
                    Open-source Instagram DM bridge for local coding agents
                  </p>
                  <h1
                    style={{ color: "var(--ink-primary)" }}
                    className="m-0 text-3xl font-semibold tracking-tight sm:text-5xl sm:leading-[1.08]"
                  >
                    Control your local Ubuntu coding agent from Instagram DMs
                  </h1>
                  <p
                    style={{ color: "var(--ink-secondary)" }}
                    className="mx-auto mt-5 max-w-2xl text-base leading-relaxed sm:text-lg"
                  >
                    Send a Reel or text prompt from your phone. A Vercel webhook relay queues it in
                    Supabase, your Termux worker wakes Ubuntu with{" "}
                    <code className="text-[0.92em]">ubuwrk</code>, extracts videos locally at zero
                    API cost, and replies in one persistent Antigravity thread.
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-3 md:justify-center">
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="token-btn-primary inline-flex min-h-[44px] items-center gap-2 px-5 text-sm font-medium no-underline"
                    >
                      <span>Clone repository on GitHub</span>
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                    </a>
                    <a
                      href="#setup"
                      className="token-btn-secondary inline-flex min-h-[44px] items-center px-5 text-sm font-medium no-underline"
                    >
                      Read the 5-step setup
                    </a>
                  </div>

                  <div className="mx-auto mt-6 max-w-2xl text-left">
                    <CopyCommand
                      command={`git clone ${REPO_URL}.git && cd ig-agy-bridge`}
                      label="Copy git clone command"
                    />
                  </div>
                </div>
              }
            >
              <BridgeStage />
            </ContainerScroll>
          </section>

          {/* Verified technical facts strip (factual, zero invented marketing metrics) */}
          <section
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
            className="border-y"
          >
            <div className="mx-auto grid max-w-6xl grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x" style={{ borderColor: "var(--border-hairline)" }}>
              {[
                { label: "Worker dependencies", value: "Python 3 stdlib only" },
                { label: "Graph API target", value: "graph.facebook.com v27.0" },
                { label: "Temp media window", value: "15-min TTL, 3 MiB cap" },
                { label: "Automated tests", value: "13 Python + 3 Node passing" },
              ].map((item) => (
                <div key={item.label} className="px-5 py-5 sm:px-6">
                  <p style={{ color: "var(--ink-muted)" }} className="m-0 text-xs font-medium">
                    {item.label}
                  </p>
                  <p
                    style={{ color: "var(--ink-primary)" }}
                    className="mt-1 mb-0 font-mono text-sm font-semibold"
                  >
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Architecture section: asymmetric 2-column layout */}
          <section id="architecture" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p
                  style={{ color: "var(--accent-signal)" }}
                  className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium"
                >
                  <Layers className="size-4" aria-hidden="true" />
                  <span>Four-part pipeline</span>
                </p>
                <h2
                  style={{ color: "var(--ink-primary)" }}
                  className="m-0 text-2xl font-semibold tracking-tight sm:text-3xl"
                >
                  Each layer stays small enough to audit in five minutes
                </h2>
                <p
                  style={{ color: "var(--ink-secondary)" }}
                  className="mt-4 mb-0 text-base leading-relaxed"
                >
                  Meta requires a public HTTPS webhook endpoint, while your coding agent and local
                  files live inside Android Termux and Ubuntu proot. Splitting the bridge into a
                  stateless relay plus a polling worker keeps inbound ports closed on your phone.
                </p>
              </div>

              <div
                style={{ borderColor: "var(--border-hairline)" }}
                className="divide-y border-t border-b lg:col-span-8"
              >
                {ARCHITECTURE_LAYERS.map((layer) => (
                  <div key={layer.name} className="py-6">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                      <h3
                        style={{ color: "var(--ink-primary)" }}
                        className="m-0 text-lg font-semibold"
                      >
                        {layer.name}
                      </h3>
                      <code
                        style={{ color: "var(--ink-muted)" }}
                        className="text-xs sm:text-[13px]"
                      >
                        {layer.path}
                      </code>
                    </div>
                    <p
                      style={{ color: "var(--ink-secondary)" }}
                      className="mt-2.5 mb-0 max-w-2xl text-sm leading-relaxed sm:text-base"
                    >
                      <InlineCodeText text={layer.summary} />
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Security specification grid */}
          <section
            id="security"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
            className="border-y py-16 md:py-24"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="max-w-2xl">
                <h2
                  style={{ color: "var(--ink-primary)" }}
                  className="m-0 flex items-center gap-2.5 text-2xl font-semibold tracking-tight sm:text-3xl"
                >
                  <ShieldCheck className="size-6 shrink-0" aria-hidden="true" />
                  <span>Built to fail closed when exposing a local shell</span>
                </h2>
                <p
                  style={{ color: "var(--ink-secondary)" }}
                  className="mt-3 mb-0 text-base leading-relaxed"
                >
                  Bridging a public messaging webhook to a local workspace requires strict trust
                  boundaries. Every layer enforces its own check independently.
                </p>
              </div>

              <div
                style={{
                  borderColor: "var(--border-hairline)",
                  backgroundColor: "var(--bg-canvas)",
                  borderRadius: "var(--radius-md)",
                }}
                className="mt-10 grid grid-cols-1 divide-y border md:grid-cols-2 md:divide-y-0"
              >
                {SECURITY_SPECS.map((item, idx) => (
                  <div
                    key={item.title}
                    style={{ borderColor: "var(--border-hairline)" }}
                    className={`p-6 ${idx % 2 === 1 ? "md:border-l" : ""} ${idx >= 2 ? "md:border-t" : ""}`}
                  >
                    <h3
                      style={{ color: "var(--ink-primary)" }}
                      className="m-0 text-base font-semibold"
                    >
                      {item.title}
                    </h3>
                    <p
                      style={{ color: "var(--ink-secondary)" }}
                      className="mt-2 mb-0 text-sm leading-relaxed"
                    >
                      <InlineCodeText text={item.spec} />
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Sequential 5-step setup guide */}
          <section id="setup" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
            <div className="max-w-2xl">
              <h2
                style={{ color: "var(--ink-primary)" }}
                className="m-0 text-2xl font-semibold tracking-tight sm:text-3xl"
              >
                Deploy your own bridge in five steps
              </h2>
              <p
                style={{ color: "var(--ink-secondary)" }}
                className="mt-3 mb-0 text-base leading-relaxed"
              >
                Every file and SQL migration is in the repository. Bring your own Meta Developer
                App, Supabase project, Vercel account, and Android Termux environment.
              </p>
            </div>

            <ol className="mt-10 m-0 flex list-none flex-col gap-6 p-0">
              {SETUP_STEPS.map((item) => (
                <li
                  key={item.step}
                  style={{
                    borderColor: "var(--border-hairline)",
                    borderRadius: "var(--radius-md)",
                  }}
                  className="grid grid-cols-1 gap-4 border p-5 sm:p-6 lg:grid-cols-12 lg:items-start"
                >
                  <div className="flex items-start gap-3.5 lg:col-span-5">
                    <span
                      style={{
                        backgroundColor: "var(--ink-primary)",
                        color: "var(--bg-canvas)",
                        borderRadius: "var(--radius-sm)",
                      }}
                      className="inline-flex size-7 shrink-0 items-center justify-center font-mono text-xs font-semibold"
                    >
                      {item.step}
                    </span>
                    <div>
                      <h3
                        style={{ color: "var(--ink-primary)" }}
                        className="m-0 text-base font-semibold"
                      >
                        {item.title}
                      </h3>
                      <p
                        style={{ color: "var(--ink-secondary)" }}
                        className="mt-1.5 mb-0 text-sm leading-relaxed"
                      >
                        <InlineCodeText text={item.description} />
                      </p>
                    </div>
                  </div>
                  <div className="lg:col-span-7">
                    <CopyCommand
                      command={item.command}
                      label={`Copy step ${item.step} command`}
                    />
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Technical FAQ */}
          <section
            id="faq"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
            className="border-t py-16 md:py-24"
          >
            <div className="mx-auto max-w-4xl px-4 sm:px-6">
              <h2
                style={{ color: "var(--ink-primary)" }}
                className="m-0 text-2xl font-semibold tracking-tight sm:text-3xl"
              >
                Common engineering questions
              </h2>

              <div
                style={{ borderColor: "var(--border-hairline)" }}
                className="mt-8 divide-y border-t border-b"
              >
                {FAQ_ITEMS.map((item) => (
                  <details key={item.question} className="group py-5">
                    <summary
                      style={{ color: "var(--ink-primary)" }}
                      className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 text-base font-medium"
                    >
                      <span>
                        <InlineCodeText text={item.question} />
                      </span>
                      <span
                        style={{ color: "var(--ink-muted)" }}
                        className="font-mono text-sm group-open:hidden"
                        aria-hidden="true"
                      >
                        +
                      </span>
                      <span
                        style={{ color: "var(--ink-muted)" }}
                        className="hidden font-mono text-sm group-open:inline"
                        aria-hidden="true"
                      >
                        -
                      </span>
                    </summary>
                    <p
                      style={{ color: "var(--ink-secondary)" }}
                      className="mt-2 mb-0 max-w-3xl text-sm leading-relaxed sm:text-base"
                    >
                      <InlineCodeText text={item.answer} />
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        </main>

        {/* Clean footer */}
        <footer
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-canvas)",
          }}
          className="border-t py-12"
        >
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
            <div>
              <p
                style={{ color: "var(--ink-primary)" }}
                className="m-0 font-mono text-sm font-semibold"
              >
                ig-agy-bridge
              </p>
              <p style={{ color: "var(--ink-muted)" }} className="mt-1 mb-0 text-sm">
                Open-source Instagram DM relay and Termux worker. MIT License.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="token-btn-primary inline-flex min-h-[44px] items-center gap-2 px-4 text-sm font-medium no-underline"
              >
                <span>Open repository on GitHub</span>
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
