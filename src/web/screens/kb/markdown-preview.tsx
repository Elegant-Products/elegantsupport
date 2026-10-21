import type { ReactNode } from "react";

/**
 * A small, safe Markdown preview: ## and ### headings, paragraphs, - and 1.
 * lists, **bold** and `code`. It builds React elements, never HTML strings,
 * so nothing typed into the editor can run as markup.
 */

type ListKind = "bullets" | "numbered";

type MarkdownBlock = { kind: "heading"; level: 2 | 3; text: string } | { kind: "paragraph"; text: string } | { kind: ListKind; items: string[] };

export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraphLines: string[] = [];
  let listKind: ListKind | null = null;
  let listItems: string[] = [];

  function endParagraph() {
    if (paragraphLines.length > 0) {
      blocks.push({ kind: "paragraph", text: paragraphLines.join(" ") });
      paragraphLines = [];
    }
  }

  function endList() {
    if (listKind) {
      blocks.push({ kind: listKind, items: listItems });
      listKind = null;
      listItems = [];
    }
  }

  function addListItem(kind: ListKind, text: string) {
    endParagraph();
    if (listKind !== kind) {
      endList();
      listKind = kind;
    }
    listItems.push(text);
  }

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    const bullet = line.match(/^- (.+)$/);
    const numbered = line.match(/^\d+\.\s+(.+)$/);

    if (line === "") {
      endParagraph();
      endList();
    } else if (line.startsWith("### ")) {
      endParagraph();
      endList();
      blocks.push({ kind: "heading", level: 3, text: line.slice(4) });
    } else if (line.startsWith("## ")) {
      endParagraph();
      endList();
      blocks.push({ kind: "heading", level: 2, text: line.slice(3) });
    } else if (bullet) {
      addListItem("bullets", bullet[1]);
    } else if (numbered) {
      addListItem("numbered", numbered[1]);
    } else {
      endList();
      paragraphLines.push(line);
    }
  }
  endParagraph();
  endList();
  return blocks;
}

/** Turns **bold** and `code` into elements; everything else stays plain text. */
function renderInline(text: string): ReactNode[] {
  const pieces = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/);
  const nodes: ReactNode[] = [];
  for (let index = 0; index < pieces.length; index++) {
    const piece = pieces[index];
    const isBold = piece.length > 4 && piece.startsWith("**") && piece.endsWith("**");
    const isCode = piece.length > 2 && piece.startsWith("`") && piece.endsWith("`");
    if (isBold) {
      nodes.push(
        <strong key={index} className="font-semibold text-ink">
          {piece.slice(2, -2)}
        </strong>,
      );
    } else if (isCode) {
      nodes.push(
        <code key={index} className="rounded bg-sunken px-1 py-0.5 font-mono text-[0.9em] text-ink">
          {piece.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(piece);
    }
  }
  return nodes;
}

function renderBlock(block: MarkdownBlock, index: number): ReactNode {
  if (block.kind === "heading" && block.level === 2) {
    return (
      <h2 key={index} className="mt-2 text-lg font-semibold text-ink">
        {renderInline(block.text)}
      </h2>
    );
  }
  if (block.kind === "heading") {
    return (
      <h3 key={index} className="mt-1 text-base font-semibold text-ink">
        {renderInline(block.text)}
      </h3>
    );
  }
  if (block.kind === "paragraph") {
    return (
      <p key={index} className="leading-relaxed">
        {renderInline(block.text)}
      </p>
    );
  }

  const items = block.items.map((item, itemIndex) => (
    <li key={itemIndex} className="leading-relaxed">
      {renderInline(item)}
    </li>
  ));
  if (block.kind === "bullets") {
    return (
      <ul key={index} className="flex list-disc flex-col gap-1 pl-5">
        {items}
      </ul>
    );
  }
  return (
    <ol key={index} className="flex list-decimal flex-col gap-1 pl-5">
      {items}
    </ol>
  );
}

export function MarkdownPreview({ source, label, emptyText }: { source: string; label: string; emptyText: string }) {
  const blocks = parseMarkdownBlocks(source);

  return (
    <div role="region" aria-label={label} className="min-h-72 rounded-control border border-line bg-surface p-4 text-sm text-text">
      {blocks.length === 0 ? (
        <p className="text-muted">{emptyText}</p>
      ) : (
        <div className="flex flex-col gap-3">{blocks.map((block, index) => renderBlock(block, index))}</div>
      )}
    </div>
  );
}
