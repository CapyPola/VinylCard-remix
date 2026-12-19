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

function measureIndent(line: string): number {
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === " ") count += 1;
    else if (line[i] === "\t") count += 2;
    else break;
  }
  return count;
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let plainBuf = "";
  let partIdx = 0;

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      nodes.push(plainBuf);
      plainBuf = "";
    }
  };

  while (i < text.length) {
    // Backslash escapes (e.g. \*, \_, \`, \[, \], \\, \~, \|)
    if (text[i] === "\\" && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!~|>]/.test(text[i + 1])) {
      plainBuf += text[i + 1];
      i += 2;
      continue;
    }

    // Inline code (`code` or ``code``)
    if (text[i] === "`") {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === "`") tickLen += 1;
      const delim = "`".repeat(tickLen);
      const end = text.indexOf(delim, i + tickLen);
      if (end !== -1 && end > i + tickLen) {
        flushPlain();
        const codeContent = text.slice(i + tickLen, end);
        nodes.push(
          <code
            key={`${keyPrefix}-code-${partIdx++}`}
            className="whitespace-pre-wrap rounded-md border border-black/[0.08] bg-black/[0.045] px-1.5 py-0.5 font-mono text-[0.9em] text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#F5F5F7]"
          >
            {codeContent}
          </code>
        );
        i = end + tickLen;
        continue;
      }
    }

    // Image ![alt](url)
    if (text[i] === "!" && text[i + 1] === "[") {
      const closeBracket = text.indexOf("]", i + 2);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          const alt = text.slice(i + 2, closeBracket);
          const rawUrl = text.slice(closeBracket + 2, closeParen).trim();
          const urlToken = rawUrl.split(/\s+/)[0] || "";
          if (isSafeHttpUrl(urlToken)) {
            flushPlain();
            nodes.push(
              <img
                key={`${keyPrefix}-img-${partIdx++}`}
                src={urlToken}
                alt={alt}
                loading="lazy"
                className="my-1.5 inline-block max-h-[420px] max-w-full rounded-xl border border-black/[0.08] object-contain dark:border-white/[0.1]"
              />
            );
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Link [label](url)
    if (text[i] === "[") {
      const closeBracket = text.indexOf("]", i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket);
          const rawUrl = text.slice(closeBracket + 2, closeParen).trim();
          const urlToken = rawUrl.split(/\s+/)[0] || "";
          if (isSafeHttpUrl(urlToken)) {
            flushPlain();
            const linkKey = `${keyPrefix}-a-${partIdx++}`;
            nodes.push(
              <a
                key={linkKey}
                href={urlToken}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#007AFF] underline decoration-[#007AFF]/40 underline-offset-2 transition-colors hover:text-[#0051B3] dark:text-[#64D2FF] dark:decoration-[#64D2FF]/45 dark:hover:text-[#9CE0FF]"
              >
                {renderInlineMarkdown(label, linkKey)}
              </a>
            );
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Strikethrough ~~text~~
    if (text.startsWith("~~", i)) {
      const end = text.indexOf("~~", i + 2);
      if (end !== -1 && end > i + 2) {
        flushPlain();
        const delKey = `${keyPrefix}-del-${partIdx++}`;
        nodes.push(
          <del
            key={delKey}
            className="text-[#86868B] line-through dark:text-[#8E8E93]"
          >
            {renderInlineMarkdown(text.slice(i + 2, end), delKey)}
          </del>
        );
        i = end + 2;
        continue;
      }
    }

    // Bold + Italic ***text*** or ___text___
    if (text.startsWith("***", i) || text.startsWith("___", i)) {
      const delim = text.slice(i, i + 3);
      const end = text.indexOf(delim, i + 3);
      if (end !== -1 && end > i + 3) {
        flushPlain();
        const biKey = `${keyPrefix}-bi-${partIdx++}`;
        nodes.push(
          <strong
            key={biKey}
            className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            <em className="italic">
              {renderInlineMarkdown(text.slice(i + 3, end), biKey)}
            </em>
          </strong>
        );
        i = end + 3;
        continue;
      }
    }

    // Bold **text** or __text__
    if (text.startsWith("**", i) || text.startsWith("__", i)) {
      const delim = text.slice(i, i + 2);
      const end = text.indexOf(delim, i + 2);
      if (end !== -1 && end > i + 2) {
        flushPlain();
        const bKey = `${keyPrefix}-b-${partIdx++}`;
        nodes.push(
          <strong
            key={bKey}
            className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {renderInlineMarkdown(text.slice(i + 2, end), bKey)}
          </strong>
        );
        i = end + 2;
        continue;
      }
    }

    // Italic *text* or _text_ (avoid matching snake_case mid-word)
    if (text[i] === "*" || (text[i] === "_" && (i === 0 || !/[A-Za-z0-9]/.test(text[i - 1])))) {
      const delim = text[i];
      if (text[i + 1] !== " " && text[i + 1] !== "\t" && text[i + 1] !== delim) {
        let end = i + 1;
        while (end < text.length) {
          if (text[end] === delim && text[end - 1] !== "\\") {
            const afterOk =
              delim === "*" || end + 1 >= text.length || !/[A-Za-z0-9]/.test(text[end + 1]);
            if (afterOk && text[end - 1] !== " " && text[end - 1] !== "\t") break;
          }
          end += 1;
        }
        if (end < text.length && end > i + 1) {
          flushPlain();
          const emKey = `${keyPrefix}-em-${partIdx++}`;
          nodes.push(
            <em key={emKey} className="italic">
              {renderInlineMarkdown(text.slice(i + 1, end), emKey)}
            </em>
          );
          i = end + 1;
          continue;
        }
      }
    }

    // Autolink bare http(s) URL
    if (text.startsWith("http://", i) || text.startsWith("https://", i)) {
      const urlMatch = text.slice(i).match(/^https?:\/\/[^\s<>()]+/);
      if (urlMatch) {
        const cleanedUrl = urlMatch[0].replace(/[.,;:!?，。；：！？]+$/, "");
        if (isSafeHttpUrl(cleanedUrl)) {
          flushPlain();
          nodes.push(
            <a
              key={`${keyPrefix}-url-${partIdx++}`}
              href={cleanedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all font-medium text-[#007AFF] underline decoration-[#007AFF]/40 underline-offset-2 transition-colors hover:text-[#0051B3] dark:text-[#64D2FF] dark:decoration-[#64D2FF]/45 dark:hover:text-[#9CE0FF]"
            >
              {cleanedUrl}
            </a>
          );
          i += cleanedUrl.length;
          continue;
        }
      }
    }

    plainBuf += text[i];
    i += 1;
  }

  flushPlain();
  return nodes.length > 0 ? nodes : [text];
}

function splitTableCells(line: string): string[] {
  const withoutEdges = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < withoutEdges.length; i += 1) {
    if (withoutEdges[i] === "\\" && withoutEdges[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (withoutEdges[i] === "|") {
      cells.push(current);
      current = "";
    } else {
      current += withoutEdges[i];
    }
  }
  cells.push(current);
  return cells;
}

function parseTableAlignRow(line: string): Array<"left" | "center" | "right"> | null {
  if (!line.includes("|")) return null;
  const parts = splitTableCells(line).map((c) => c.trim());
  if (parts.length === 0) return null;
  const aligns: Array<"left" | "center" | "right"> = [];
  for (const part of parts) {
    if (!/^:?-{3,}:?$/.test(part)) return null;
    if (part.startsWith(":") && part.endsWith(":")) aligns.push("center");
    else if (part.endsWith(":")) aligns.push("right");
    else aligns.push("left");
  }
  return aligns;
}

interface ParsedListItem {
  ordered: boolean;
  start?: number;
  task?: boolean;
  checked?: boolean;
  text: string;
  children: ParsedListNode[];
}

interface ParsedListNode {
  ordered: boolean;
  start: number;
  items: ParsedListItem[];
}

const LIST_ITEM_RE = /^([ \t]*)([-*+]|\d+\.)\s+(.*)$/;
const TASK_PREFIX_RE = /^\[([ xX])\]\s+(.*)$/;

function parseListBlock(
  lines: string[],
  startIndex: number
): { node: ParsedListNode; nextIndex: number } {
  const firstMatch = lines[startIndex].match(LIST_ITEM_RE)!;
  const baseIndent = measureIndent(firstMatch[1]);
  const rootOrdered = /^\d+\.$/.test(firstMatch[2]);
  const rootStart = rootOrdered ? parseInt(firstMatch[2], 10) || 1 : 1;
  const root: ParsedListNode = { ordered: rootOrdered, start: rootStart, items: [] };

  const stack: Array<{ indent: number; list: ParsedListNode }> = [
    { indent: baseIndent, list: root },
  ];

  let i = startIndex;
  while (i < lines.length) {
    const rawLine = lines[i];
    const match = rawLine.match(LIST_ITEM_RE);
    if (!match) break;

    const indent = measureIndent(match[1]);
    const marker = match[2];
    const ordered = /^\d+\.$/.test(marker);
    const startNum = ordered ? parseInt(marker, 10) || 1 : 1;
    let body = match[3];

    let task = false;
    let checked = false;
    const taskMatch = body.match(TASK_PREFIX_RE);
    if (taskMatch && !ordered) {
      task = true;
      checked = taskMatch[1].toLowerCase() === "x";
      body = taskMatch[2];
    }

    const newItem: ParsedListItem = {
      ordered,
      start: startNum,
      task,
      checked,
      text: body,
      children: [],
    };

    if (indent > stack[stack.length - 1].indent) {
      const parentList = stack[stack.length - 1].list;
      const parentItem = parentList.items[parentList.items.length - 1];
      if (parentItem) {
        const subList: ParsedListNode = { ordered, start: startNum, items: [newItem] };
        parentItem.children.push(subList);
        stack.push({ indent, list: subList });
      } else {
        parentList.items.push(newItem);
      }
    } else {
      while (stack.length > 1 && indent < stack[stack.length - 1].indent) {
        stack.pop();
      }
      const targetList = stack[stack.length - 1].list;
      if (targetList.ordered !== ordered && stack.length === 1) {
        break;
      }
      targetList.items.push(newItem);
    }

    i += 1;
  }

  return { node: root, nextIndex: i };
}

function renderListNode(list: ParsedListNode, key: string): React.ReactNode {
  const hasTasks = !list.ordered && list.items.every((item) => item.task);
  const Tag = list.ordered ? "ol" : "ul";
  return (
    <Tag
      key={key}
      start={list.ordered && list.start > 1 ? list.start : undefined}
      className={
        list.ordered
          ? "list-decimal space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
          : hasTasks
            ? "list-none space-y-1.5 pl-1 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
            : "list-disc space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
      }
    >
      {list.items.map((item, idx) => {
        const itemKey = `${key}-i-${idx}`;
        return (
          <li key={itemKey} className="whitespace-pre-wrap break-words">
            {item.task ? (
              <span className="inline-flex items-start gap-2">
                <input
                  type="checkbox"
                  readOnly
                  checked={Boolean(item.checked)}
                  className="pointer-events-none mt-1 h-3.5 w-3.5 shrink-0 rounded accent-[#007AFF] dark:accent-[#64D2FF]"
                />
                <span className={item.checked ? "line-through opacity-70" : ""}>
                  {renderInlineMarkdown(item.text, itemKey)}
                </span>
              </span>
            ) : (
              renderInlineMarkdown(item.text, itemKey)
            )}
            {item.children.length > 0 && (
              <div className="mt-1.5 space-y-1.5">
                {item.children.map((child, cIdx) =>
                  renderListNode(child, `${itemKey}-c-${cIdx}`)
                )}
              </div>
            )}
          </li>
        );
      })}
    </Tag>
  );
}

function isBlockStarter(lines: string[], idx: number): boolean {
  const raw = lines[idx];
  const trimmedStart = raw.trimStart();
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^(`{3,}|~{3,})/.test(trimmedStart)) return true;
  if (/^>/.test(trimmedStart)) return true;
  if (/^(#{1,6})\s+/.test(trimmedStart)) return true;
  if (LIST_ITEM_RE.test(raw)) return true;
  if (/^(?:-\s*){3,}$|^(?:\*\s*){3,}$|^(?:_\s*){3,}$/.test(trimmed)) return true;
  if (idx + 1 < lines.length && raw.includes("|") && parseTableAlignRow(lines[idx + 1])) {
    return true;
  }
  return false;
}

function renderMarkdownBlocks(lines: string[], keyPrefix: string): React.ReactNode[] {
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    const trimmedStart = rawLine.trimStart();

    // Preserve explicit blank lines (single separator between blocks stays clean; extra blank lines remain visible)
    if (!trimmed) {
      let blankCount = 0;
      while (i < lines.length && !lines[i].trim()) {
        blankCount += 1;
        i += 1;
      }
      // Keep extra blank lines visually instead of collapsing them all away
      const extraLines = blocks.length === 0 ? blankCount : Math.max(0, blankCount - 1);
      for (let b = 0; b < extraLines; b += 1) {
        blocks.push(
          <div
            key={`${keyPrefix}-blank-${blockKey++}`}
            aria-hidden="true"
            className="h-3"
          />
        );
      }
      continue;
    }

    // Fenced code block (``` or ~~~) — preserves exact whitespace, indentation & blank lines
    const fenceMatch = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const closeFenceRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      const lang = fenceMatch[2].trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !closeFenceRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && closeFenceRe.test(lines[i])) {
        i += 1;
      }
      blocks.push(
        <div
          key={`${keyPrefix}-code-${blockKey++}`}
          className="overflow-hidden rounded-2xl border border-black/[0.08] bg-black/[0.04] dark:border-white/[0.1] dark:bg-white/[0.05]"
        >
          {lang && (
            <div className="border-b border-black/[0.06] px-3.5 py-1.5 font-mono text-[10.5px] font-medium text-[#6E6E73] dark:border-white/[0.08] dark:text-[#98989D]">
              {lang}
            </div>
          )}
          <pre className="vc-thumb-scrollbar overflow-x-auto whitespace-pre px-3.5 py-2.5 font-mono text-[12px] leading-relaxed text-[#1D1D1F] dark:text-[#F5F5F7]">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(?:-\s*){3,}$|^(?:\*\s*){3,}$|^(?:_\s*){3,}$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`${keyPrefix}-hr-${blockKey++}`}
          className="border-0 border-t border-black/[0.1] dark:border-white/[0.12]"
        />
      );
      i += 1;
      continue;
    }

    // Headings H1 .. H6 (preserve inner/trailing spaces)
    const headingMatch = trimmedStart.match(/^(#{1,6})\s(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `${keyPrefix}-h-${blockKey++}`;
      const cls =
        level === 1
          ? "text-[17px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
          : level === 2
            ? "pt-1 text-[15px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
            : level === 3
              ? "pt-0.5 text-[13.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              : level === 4
                ? "text-[12.5px] font-semibold text-[#3A3A3C] dark:text-[#E5E5EA]"
                : level === 5
                  ? "text-[12px] font-semibold text-[#48484A] dark:text-[#D1D1D6]"
                  : "text-[11.5px] font-semibold text-[#6E6E73] dark:text-[#AEAEB2]";
      const HeadingTag = `h${level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      blocks.push(
        <HeadingTag key={key} className={`whitespace-pre-wrap break-words ${cls}`}>
          {renderInlineMarkdown(text, key)}
        </HeadingTag>
      );
      i += 1;
      continue;
    }

    // GFM Table
    if (i + 1 < lines.length && rawLine.includes("|")) {
      const aligns = parseTableAlignRow(lines[i + 1]);
      if (aligns) {
        const headerCells = splitTableCells(rawLine);
        const bodyRows: string[][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          bodyRows.push(splitTableCells(lines[i]));
          i += 1;
        }
        const tKey = `${keyPrefix}-tbl-${blockKey++}`;
        blocks.push(
          <div
            key={tKey}
            className="vc-thumb-scrollbar overflow-x-auto rounded-2xl border border-black/[0.08] dark:border-white/[0.1]"
          >
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="bg-black/[0.035] dark:bg-white/[0.06]">
                <tr>
                  {headerCells.map((cell, cIdx) => {
                    const align = aligns[cIdx] ?? "left";
                    return (
                      <th
                        key={`${tKey}-th-${cIdx}`}
                        style={{ textAlign: align }}
                        className="whitespace-pre-wrap border-b border-r border-black/[0.07] px-3 py-2 font-semibold text-[#1D1D1F] last:border-r-0 dark:border-white/[0.09] dark:text-[#F5F5F7]"
                      >
                        {renderInlineMarkdown(cell.replace(/^ | $/g, ""), `${tKey}-th-${cIdx}`)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rIdx) => (
                  <tr
                    key={`${tKey}-tr-${rIdx}`}
                    className="border-b border-black/[0.05] last:border-b-0 dark:border-white/[0.07]"
                  >
                    {aligns.map((align, cIdx) => {
                      const cell = row[cIdx] ?? "";
                      return (
                        <td
                          key={`${tKey}-td-${rIdx}-${cIdx}`}
                          style={{ textAlign: align }}
                          className="whitespace-pre-wrap border-r border-black/[0.05] px-3 py-1.5 text-[#3A3A3C] last:border-r-0 dark:border-white/[0.07] dark:text-[#D1D1D6]"
                        >
                          {renderInlineMarkdown(
                            cell.replace(/^ | $/g, ""),
                            `${tKey}-td-${rIdx}-${cIdx}`
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Blockquote (supports nested blockquotes and preserves inner formatting/spaces)
    if (trimmedStart.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith(">")) {
        quoteLines.push(lines[i].replace(/^[ \t]*> ?/, ""));
        i += 1;
      }
      const key = `${keyPrefix}-bq-${blockKey++}`;
      blocks.push(
        <blockquote
          key={key}
          className="space-y-2 rounded-r-xl border-l-2 border-[#007AFF]/55 bg-black/[0.03] px-3.5 py-2 text-[12.5px] leading-relaxed text-[#3A3A3C] dark:border-[#64D2FF]/55 dark:bg-white/[0.04] dark:text-[#D1D1D6]"
        >
          {renderMarkdownBlocks(quoteLines, key)}
        </blockquote>
      );
      continue;
    }

    // Lists (unordered, ordered, nested, task checkboxes)
    if (LIST_ITEM_RE.test(rawLine)) {
      const { node, nextIndex } = parseListBlock(lines, i);
      blocks.push(renderListNode(node, `${keyPrefix}-list-${blockKey++}`));
      i = nextIndex;
      continue;
    }

    // Paragraph (gather consecutive non-block lines while preserving ALL leading/internal/trailing spaces)
    const paraLines: string[] = [];
    while (i < lines.length && !isBlockStarter(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const key = `${keyPrefix}-p-${blockKey++}`;
    blocks.push(
      <p
        key={key}
        className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]"
      >
        {paraLines.map((pl, idx) => (
          <React.Fragment key={`${key}-l-${idx}`}>
            {idx > 0 && <br />}
            {renderInlineMarkdown(pl, `${key}-l-${idx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return blocks;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = "",
}) => {
  const normalized = (content || "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  return (
    <div className={`space-y-2.5 select-text ${className}`}>
      {renderMarkdownBlocks(lines, "md")}
    </div>
  );
};
