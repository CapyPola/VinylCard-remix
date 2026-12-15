import React from "react";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

const SAFE_URL_RE = /^https?:\/\/[^\s)]+$/i;

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!SAFE_URL_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](url) | `code` | **bold** | *italic*
  const tokenRe =
    /(\[([^\]\n]+)\]\(([^)\s]+)\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-inline-${partIdx++}`;
    if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (isSafeHttpUrl(href)) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#007AFF] underline decoration-[#007AFF]/40 underline-offset-2 transition-colors hover:text-[#0051B3] dark:text-[#64D2FF] dark:decoration-[#64D2FF]/45 dark:hover:text-[#9CE0FF]"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(<span key={key}>{label}</span>);
      }
    } else if (match[4] !== undefined) {
      nodes.push(
        <code
          key={key}
          className="rounded-md border border-black/[0.08] bg-black/[0.045] px-1.5 py-0.5 font-mono text-[0.9em] text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#F5F5F7]"
        >
          {match[4]}
        </code>
      );
    } else if (match[5] !== undefined) {
      nodes.push(
        <strong
          key={key}
          className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
        >
          {match[5]}
        </strong>
      );
    } else if (match[6] !== undefined) {
      nodes.push(
        <em key={key} className="italic">
          {match[6]}
        </em>
      );
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = "",
}) => {
  const lines = (content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i += 1;
      }
      blocks.push(
        <div
          key={`md-block-${blockKey++}`}
          className="overflow-hidden rounded-2xl border border-black/[0.08] bg-black/[0.04] dark:border-white/[0.1] dark:bg-white/[0.05]"
        >
          {lang && (
            <div className="border-b border-black/[0.06] px-3.5 py-1.5 font-mono text-[10.5px] font-medium text-[#6E6E73] dark:border-white/[0.08] dark:text-[#98989D]">
              {lang}
            </div>
          )}
          <pre className="vc-db-scrollbar overflow-x-auto px-3.5 py-2.5 font-mono text-[12px] leading-relaxed text-[#1D1D1F] dark:text-[#F5F5F7]">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`md-block-${blockKey++}`}
          className="border-0 border-t border-black/[0.08] dark:border-white/[0.1]"
        />
      );
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const key = `md-block-${blockKey++}`;
      if (level === 1) {
        blocks.push(
          <h1
            key={key}
            className="text-base font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {renderInlineMarkdown(text, key)}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key}
            className="pt-1 text-[14.5px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {renderInlineMarkdown(text, key)}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={key}
            className="pt-0.5 text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {renderInlineMarkdown(text, key)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={key}
            className="text-[12.5px] font-semibold text-[#3A3A3C] dark:text-[#E5E5EA]"
          >
            {renderInlineMarkdown(text, key)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const key = `md-block-${blockKey++}`;
      blocks.push(
        <blockquote
          key={key}
          className="rounded-r-xl border-l-2 border-[#007AFF]/55 bg-black/[0.03] px-3.5 py-2 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:border-[#64D2FF]/55 dark:bg-white/[0.04] dark:text-[#D1D1D6]"
        >
          {quoteLines.map((ql, idx) => (
            <p key={`${key}-q-${idx}`}>
              {renderInlineMarkdown(ql, `${key}-q-${idx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      const key = `md-block-${blockKey++}`;
      blocks.push(
        <ul
          key={key}
          className="list-disc space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
        >
          {items.map((item, idx) => (
            <li key={`${key}-li-${idx}`}>
              {renderInlineMarkdown(item, `${key}-li-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      const key = `md-block-${blockKey++}`;
      blocks.push(
        <ol
          key={key}
          className="list-decimal space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
        >
          {items.map((item, idx) => (
            <li key={`${key}-ol-${idx}`}>
              {renderInlineMarkdown(item, `${key}-ol-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (gather consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith("```") ||
        cur.startsWith(">") ||
        /^#{1,4}\s+/.test(cur) ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    const key = `md-block-${blockKey++}`;
    blocks.push(
      <p
        key={key}
        className="text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
      >
        {paraLines.map((pl, idx) => (
          <React.Fragment key={`${key}-p-${idx}`}>
            {idx > 0 && <br />}
            {renderInlineMarkdown(pl, `${key}-p-${idx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={`space-y-3 select-text ${className}`}>{blocks}</div>;
};
