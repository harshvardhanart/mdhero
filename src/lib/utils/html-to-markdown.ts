const FRONTMATTER_PREFIX_RE = /^(\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n)/;

/**
 * Extract any leading BOM + YAML frontmatter block from the original markdown
 * so direct-view edits preserve frontmatter (which renderFull strips).
 */
export function extractFrontmatterPrefix(originalMarkdown?: string): string {
  if (!originalMarkdown) return "";
  const m = originalMarkdown.match(FRONTMATTER_PREFIX_RE);
  return m ? m[1] : "";
}

function cssColorToHex(raw: string): string {
  const s = raw.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s.toLowerCase();
  const rgb = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!rgb) return "";
  const hex = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, "0");
  return `#${hex(rgb[1])}${hex(rgb[2])}${hex(rgb[3])}`;
}

function escapeInlineCode(text: string): string {
  const matches = text.match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const fence = "`".repeat(maxRun + 1);
  const needsPad = text.startsWith("`") || text.endsWith("`");
  return needsPad ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

function serializeInline(node: Node): string {
  if (node.nodeType === 3 /* TEXT_NODE */) {
    // contenteditable often inserts non-breaking spaces (\u00A0); normalize to regular spaces.
    return (node.textContent ?? "").replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== 1 /* ELEMENT_NODE */) return "";

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (el.classList.contains("code-copy-btn")) return "";

  // KaTeX math
  if (el.classList.contains("katex-display") || el.classList.contains("katex")) {
    const ann = el.querySelector('annotation[encoding="application/x-tex"]');
    const tex = ann?.textContent?.trim();
    if (tex) {
      return el.classList.contains("katex-display") ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
    }
  }

  if (tag === "br") return "\n";
  if (tag === "input" && (el as HTMLInputElement).type === "checkbox") return "";

  if (tag === "code") {
    return escapeInlineCode(el.textContent ?? "");
  }
  if (tag === "strong" || tag === "b") {
    const inner = childrenInline(el);
    return inner ? `**${inner}**` : "";
  }
  if (tag === "em" || tag === "i") {
    const inner = childrenInline(el);
    return inner ? `*${inner}*` : "";
  }
  if (tag === "del" || tag === "s" || tag === "strike") {
    const inner = childrenInline(el);
    return inner ? `~~${inner}~~` : "";
  }
  if (tag === "u") {
    const inner = childrenInline(el);
    return inner ? `++${inner}++` : "";
  }
  if (tag === "mark") {
    const inner = childrenInline(el);
    if (!inner) return "";
    const bg = cssColorToHex(el.style.backgroundColor || "");
    return bg ? `==${bg}|${inner}==` : `==${inner}==`;
  }
  if (tag === "font") {
    const inner = childrenInline(el);
    if (!inner) return "";
    const col = cssColorToHex(el.getAttribute("color") || el.style.color || "");
    return col ? `^^${col}|${inner}^^` : inner;
  }
  if (tag === "span") {
    const inner = childrenInline(el);
    if (!inner) return "";
    const bg = cssColorToHex(el.style.backgroundColor || "");
    if (bg) return `==${bg}|${inner}==`;
    const col = cssColorToHex(el.style.color || "");
    if (col) return `^^${col}|${inner}^^`;
    return inner;
  }
  if (tag === "video") {
    const src = el.getAttribute("data-raw-src") || el.getAttribute("src") || "";
    return src ? `![video](${src})` : "";
  }
  if (tag === "a") {
    const href = el.getAttribute("href") ?? "";
    const inner = childrenInline(el);
    return `[${inner}](${href})`;
  }
  if (tag === "img") {
    const alt = el.getAttribute("alt") ?? "";
    const src = el.getAttribute("data-raw-src") || el.getAttribute("src") || "";
    return `![${alt}](${src})`;
  }

  return childrenInline(el);
}

function childrenInline(el: HTMLElement): string {
  let out = "";
  for (const child of Array.from(el.childNodes)) {
    out += serializeInline(child);
  }
  return out;
}

function serializeListItem(li: HTMLElement, prefix: string, indent: string): string {
  const checkbox = li.querySelector<HTMLInputElement>(":scope > input[type='checkbox'], :scope > label > input[type='checkbox']");
  const taskPrefix = checkbox ? (checkbox.checked ? "[x] " : "[ ] ") : "";

  const inlineParts: string[] = [];
  const nestedBlocks: string[] = [];

  for (const child of Array.from(li.childNodes)) {
    if (child.nodeType === 1) {
      const cel = child as HTMLElement;
      const ctag = cel.tagName.toLowerCase();
      if (ctag === "ul" || ctag === "ol") {
        nestedBlocks.push(serializeList(cel, indent + "  "));
        continue;
      }
      if (ctag === "p" || ctag === "div") {
        const text = childrenInline(cel).trim();
        if (text) inlineParts.push(text);
        continue;
      }
    }
    const txt = serializeInline(child);
    if (txt) inlineParts.push(txt);
  }

  const firstLine = `${indent}${prefix}${taskPrefix}${inlineParts.join(" ").trim()}`;
  return nestedBlocks.length > 0 ? `${firstLine}\n${nestedBlocks.join("\n")}` : firstLine;
}

function serializeList(listEl: HTMLElement, indent = ""): string {
  const ordered = listEl.tagName.toLowerCase() === "ol";
  const startAttr = parseInt(listEl.getAttribute("start") || "1", 10);
  let idx = Number.isNaN(startAttr) ? 1 : startAttr;

  const lines: string[] = [];
  for (const child of Array.from(listEl.children)) {
    if (child.tagName.toLowerCase() !== "li") continue;
    const prefix = ordered ? `${idx++}. ` : "- ";
    lines.push(serializeListItem(child as HTMLElement, prefix, indent));
  }
  return lines.join("\n");
}

function serializeTable(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  if (rows.length === 0) return "";

  const matrix = rows.map((tr) =>
    Array.from(tr.children).map((cell) =>
      childrenInline(cell as HTMLElement).replace(/\n+/g, " ").replace(/\|/g, "\\|").trim()
    )
  );

  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  const padRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push("");
    return `| ${padded.join(" | ")} |`;
  };

  const headerCells = Array.from(rows[0].children);
  const alignRow = headerCells.map((cell) => {
    const align = (cell as HTMLElement).style.textAlign || cell.getAttribute("align") || "";
    if (align === "center") return ":---:";
    if (align === "right") return "---:";
    if (align === "left") return ":---";
    return "---";
  });
  while (alignRow.length < colCount) alignRow.push("---");

  const lines = [padRow(matrix[0]), `| ${alignRow.join(" | ")} |`];
  for (let i = 1; i < matrix.length; i++) {
    lines.push(padRow(matrix[i]));
  }
  return lines.join("\n");
}

function serializeBlocks(container: HTMLElement): string[] {
  const blocks: string[] = [];

  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? "").replace(/\u00a0/g, " ").trim();
      if (text) blocks.push(text);
      continue;
    }
    if (node.nodeType !== 1) continue;

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.classList.contains("mermaid-diagram")) {
      const src = el.dataset.mermaidSource ?? "";
      blocks.push("```mermaid\n" + src.replace(/\n+$/, "") + "\n```");
      continue;
    }

    if (el.classList.contains("katex-display") || el.tagName.toLowerCase() === "section" && el.querySelector(".katex-display")) {
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      const tex = ann?.textContent?.trim();
      if (tex) {
        blocks.push(`$$\n${tex}\n$$`);
        continue;
      }
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = parseInt(tag[1], 10);
      const text = childrenInline(el).trim();
      blocks.push(`${"#".repeat(level)} ${text}`);
      continue;
    }

    if (tag === "p" || tag === "div") {
      // Browser contenteditable inserts <div><br></div> for blank lines; skip empty trailing <br>.
      const text = childrenInline(el).replace(/\n+$/, "").trimEnd();
      if (text.trim().length > 0) {
        blocks.push(text);
      }
      continue;
    }

    if (tag === "pre") {
      const codeEl = el.querySelector("code");
      const langClass = Array.from(codeEl?.classList ?? []).find((c) => c.startsWith("language-"));
      const lang = langClass ? langClass.slice("language-".length) : "";
      let raw = "";
      if (codeEl) {
        raw = codeEl.textContent ?? "";
      } else {
        const clone = el.cloneNode(true) as HTMLElement;
        clone.querySelectorAll(".code-copy-btn").forEach((b) => b.remove());
        raw = clone.textContent ?? "";
      }
      const clean = raw.replace(/\n$/, "");
      blocks.push("```" + lang + "\n" + clean + "\n```");
      continue;
    }

    if (tag === "blockquote") {
      const inner = serializeBlocks(el).join("\n\n");
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      blocks.push(quoted);
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      const listMd = serializeList(el);
      if (listMd) blocks.push(listMd);
      continue;
    }

    if (tag === "table") {
      const tableMd = serializeTable(el);
      if (tableMd) blocks.push(tableMd);
      continue;
    }

    if (tag === "hr") {
      blocks.push("---");
      continue;
    }

    const nested = serializeBlocks(el);
    if (nested.length > 0) {
      blocks.push(nested.join("\n\n"));
    } else {
      const fallback = childrenInline(el).trim();
      if (fallback) blocks.push(fallback);
    }
  }

  return blocks;
}

/**
 * Convert the rendered (and possibly contenteditable-modified) `<article>` DOM
 * back into Markdown, preserving any leading frontmatter from `originalMarkdown`.
 */
export function domToMarkdown(articleEl: HTMLElement, originalMarkdown?: string): string {
  const prefix = extractFrontmatterPrefix(originalMarkdown);
  const body = serializeBlocks(articleEl).join("\n\n");
  const combined = prefix ? `${prefix}${body}` : body;
  return combined.endsWith("\n") ? combined : `${combined}\n`;
}
