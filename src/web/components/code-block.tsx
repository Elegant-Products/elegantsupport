interface CodeBlockProps {
  label: string;
  code: string;
  /** Shown instead of the box when there is no text, e.g. "The endpoint sent nothing back." */
  emptyText?: string;
}

/** Raw text such as a JSON request body, in a scrolling monospace box under its label. */
export function CodeBlock({ label, code, emptyText }: CodeBlockProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {code === "" ? (
        <p className="text-[13px] text-muted">{emptyText}</p>
      ) : (
        <pre
          tabIndex={0}
          aria-label={label}
          className="max-h-72 overflow-auto rounded-control border border-line bg-sunken p-3 font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-text"
        >
          {code}
        </pre>
      )}
    </div>
  );
}
