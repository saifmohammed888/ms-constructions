import { Sparkles } from "lucide-react";

/**
 * The web app only shows data; Claude (through the MCP tools) adds and changes it.
 * Each screen says so, with an example of what to ask.
 */
export function ClaudeHint({ example, children }: { example: string; children?: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-violet-200/70 bg-violet-50/70 px-3 py-2 text-sm text-violet-950">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-violet-600" aria-hidden="true" />
      <span>
        {children ?? "To add or change anything here, ask Claude."} <span className="text-violet-800/80">For example: “{example}”</span>
      </span>
    </p>
  );
}
