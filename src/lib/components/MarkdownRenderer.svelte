<script lang="ts">
  import { onMount, tick } from "svelte";
  import { get } from "svelte/store";
  import { invoke } from "@tauri-apps/api/core";
  import { settings, getFontFamilyCss, getContentMaxWidth } from "$lib/stores/settings";
  import { tocEntries, activeHeadingId, extractToc, isObserverPaused } from "$lib/stores/toc";
  import { aiLookup, setPendingSelection } from "$lib/stores/aiLookup";
  import { t, translate } from "$lib/i18n";
  import mermaid from "mermaid";
  import DOMPurify from "dompurify";
  import { MERMAID_SANITIZE_CONFIG } from "$lib/renderer/mermaid-sanitize";
  import type { FormatAction } from "./FormattingBar.svelte";

  let {
    html = "",
    editable = false,
    onDirectEdit,
    onRequestDraw,
    onRequestMedia,
    onImageClick = (_src: string, _all: string[], _idx: number) => {},
    onLocalLink,
  }: {
    html: string;
    editable?: boolean;
    onDirectEdit?: (articleEl: HTMLElement) => void;
    onRequestDraw?: () => void;
    onRequestMedia?: (kind: "image" | "video") => void;
    onImageClick?: (src: string, allImages: string[], index: number) => void;
    /**
     * Called when a link to a local file (relative or absolute path, no URL
     * scheme) is clicked. The parent resolves it against the current document
     * and opens it in-app or via the OS (issue #30). When omitted, such links
     * fall back to the external opener.
     */
    onLocalLink?: (href: string) => void;
  } = $props();

  /** True for hrefs that are real URLs (browser/mail/etc.), not filesystem paths. */
  function isUrlHref(href: string): boolean {
    // Any explicit scheme except file: — http, https, mailto, tel, data, blob…
    // `file:` is a local file (handled by onLocalLink), so it's excluded here.
    return /^(?!file:)[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");
  }

  let articleEl: HTMLElement | undefined = $state();
  let observer: IntersectionObserver | undefined;
  let lastMermaidTheme = "";
  let tooltipEl: HTMLDivElement | undefined;

  // Slash command menu state (rich-text View mode)
  const SLASH_ITEMS: { label: string; action: FormatAction; hint: string }[] = [
    { label: "Heading 1", action: "h1", hint: "# Big heading" },
    { label: "Heading 2", action: "h2", hint: "## Section" },
    { label: "Heading 3", action: "h3", hint: "### Subsection" },
    { label: "Bullet List", action: "ul", hint: "• Dots" },
    { label: "Numbered List", action: "ol", hint: "1. Numbers" },
    { label: "Checklist", action: "task", hint: "☑ To-do" },
    { label: "Note Callout", action: "note", hint: "> Note block" },
    { label: "Table", action: "table", hint: "3×3 table" },
    { label: "Divider", action: "hr", hint: "---" },
    { label: "Image", action: "image", hint: "Insert image" },
    { label: "Video", action: "video", hint: "Insert video" },
    { label: "Draw / Sketch", action: "draw", hint: "Canvas pad" },
  ];
  let slashVisible = $state(false);
  let slashPos = $state({ x: 0, y: 0 });
  let slashQuery = $state("");
  let slashIdx = $state(0);
  let filteredSlash = $derived(
    SLASH_ITEMS.filter((it) => it.label.toLowerCase().includes(slashQuery.toLowerCase()))
  );

  function updateSlashMenu() {
    if (!editable || !articleEl) { slashVisible = false; return; }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) { slashVisible = false; return; }
    const node = sel.anchorNode;
    if (!node || node.nodeType !== 3) { slashVisible = false; return; }
    const textBefore = (node.textContent ?? "").slice(0, sel.anchorOffset);
    const m = textBefore.match(/(?:^|\s)\/([a-z0-9]*)$/i);
    if (!m) { slashVisible = false; return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    slashQuery = m[1];
    slashIdx = 0;
    slashPos = { x: Math.min(rect.left, window.innerWidth - 230), y: Math.min(rect.bottom + 6, window.innerHeight - 260) };
    slashVisible = true;
  }

  function runSlashItem(action: FormatAction) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && sel.anchorNode?.nodeType === 3) {
      const node = sel.anchorNode;
      const off = sel.anchorOffset;
      const text = node.textContent ?? "";
      const before = text.slice(0, off);
      const m = before.match(/(\/[a-z0-9]*)$/i);
      if (m) {
        const start = off - m[1].length;
        node.textContent = text.slice(0, start) + text.slice(off);
        const r = document.createRange();
        r.setStart(node, start);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    }
    slashVisible = false;
    applyFormat(action);
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.style.display = "none";
  }

  function initMermaid() {
    const isDark = document.documentElement.classList.contains("dark");
    const theme = isDark ? "dark" : "default";
    if (theme === lastMermaidTheme) return;
    lastMermaidTheme = theme;
    mermaid.initialize({
      startOnLoad: false,
      theme,
      // #security: strict keeps Mermaid from emitting HTML labels or click-node
      // JS/URL bindings from untrusted diagram source; the SVG is then sanitized
      // again below as defense in depth. (Felipe Boralli disclosure, 2026-08-14.)
      securityLevel: "strict",
      // #security: render labels as SVG <text>, never as HTML inside
      // <foreignObject>. DOMPurify >= 3.4 strips HTML from foreignObject (it is
      // a known XSS vector -- the same class the Mermaid disclosure was about),
      // which would otherwise leave every diagram with empty shapes. Keeping
      // labels in pure SVG means there is no HTML inside the SVG to sanitize.
      // The Quick Look path already carries these (#117); the drift guard in
      // tests/unit/quicklook-bundle.test.ts keeps the two from separating.
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      class: { htmlLabels: false },
      themeVariables: isDark ? {
        primaryColor: "#1E1B4B",
        primaryTextColor: "#e5e5e7",
        primaryBorderColor: "#4F46E5",
        lineColor: "#8e8e93",
        secondaryColor: "#1c1c1e",
        tertiaryColor: "#2c2c2e",
        noteBkgColor: "#2c2c2e",
        noteTextColor: "#e5e5e7",
        actorTextColor: "#e5e5e7",
        actorLineColor: "#636366",
        signalColor: "#aeaeb2",
        signalTextColor: "#e5e5e7",
      } : {},
    });
  }

  async function renderMermaidBlocks() {
    if (!articleEl) return;
    const blocks = articleEl.querySelectorAll("code.language-mermaid");
    if (blocks.length === 0) return;

    initMermaid();

    for (const block of blocks) {
      const pre = block.parentElement;
      if (!pre || pre.tagName !== "PRE") continue;
      if (pre.dataset.mermaidRendered) continue;

      const source = block.textContent ?? "";
      const id = `mermaid-${Math.random().toString(36).slice(2, 10)}`;

      try {
        const { svg } = await mermaid.render(id, source);
        const container = document.createElement("div");
        container.className = "mermaid-diagram my-4 flex justify-center";
        container.dataset.mermaidSource = source;
        container.contentEditable = "false";
        // #security: never trust Mermaid's SVG straight into the DOM. Even in
        // strict mode this is the last gate before an <svg> from an untrusted
        // document is live. The allowlist lives in renderer/mermaid-sanitize.ts
        // because the Quick Look extension renders diagrams too and the two
        // paths must not drift apart; see the notes there before changing it.
        container.innerHTML = DOMPurify.sanitize(svg, MERMAID_SANITIZE_CONFIG);
        pre.replaceWith(container);
      } catch {
        // Leave the code block as-is if Mermaid fails
        pre.dataset.mermaidRendered = "failed";
      }
    }
  }

  function setupTocObserver() {
    if (!articleEl) return;
    if (observer) observer.disconnect();

    const headings = articleEl.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]");
    if (headings.length === 0) return;

    observer = new IntersectionObserver(
      (entries) => {
        if (isObserverPaused()) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            activeHeadingId.set(entry.target.id);
            break;
          }
        }
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 }
    );

    headings.forEach((h) => observer!.observe(h));
  }

  // Right-click on the rendered article opens the AI Lookup native context
  // menu. We suppress the default webview menu (Cut/Copy/Paste — they're
  // rebuilt as the first items of our menu) and pass a slim provider payload
  // to Rust (no urlTemplate, no prompt template body — those stay
  // frontend-side; Rust only needs id/name to build the menu).
  function handleContextMenu(e: MouseEvent) {
    e.preventDefault();
    const selection = window.getSelection()?.toString() ?? "";
    setPendingSelection(selection);

    const providers = get(aiLookup).providers.map((p) => ({
      id: p.id,
      name: p.name,
      prompts: p.prompts.map((pr) => ({ id: pr.id, name: pr.name })),
    }));

    invoke("show_ai_context_menu", {
      providers,
      hasSelection: selection.trim().length > 0,
      // Localized labels — the menu is built in Rust, which has no access to
      // the frontend i18n tables, so we pass the strings across (same pattern
      // as set_menu_language for the menu bar).
      labels: {
        searchGoogle: translate("contextMenu.searchGoogle"),
        ask: translate("contextMenu.ask"),
        noPrompts: translate("contextMenu.noPrompts"),
        customPrompt: translate("contextMenu.customPrompt"),
        cut: translate("menu.cut"),
        copy: translate("menu.copy"),
        paste: translate("menu.paste"),
      },
    }).catch((err) => console.error("show_ai_context_menu failed:", err));
  }

  onMount(() => {
    articleEl?.addEventListener("contextmenu", handleContextMenu);
    return () => {
      articleEl?.removeEventListener("contextmenu", handleContextMenu);
      observer?.disconnect();
      // Remove the body-level tooltip so it can't outlive the component.
      tooltipEl?.remove();
      tooltipEl = undefined;
    };
  });

  let lastAppliedHtml = "";

  export function applyFormat(action: FormatAction) {
    if (!editable || !articleEl) return;
    if (document.activeElement !== articleEl && !articleEl.contains(document.activeElement)) {
      articleEl.focus();
    }

    switch (action) {
      case "undo":
        document.execCommand("undo");
        break;
      case "redo":
        document.execCommand("redo");
        break;
      case "p":
        document.execCommand("formatBlock", false, "p");
        break;
      case "h1":
        document.execCommand("formatBlock", false, "h1");
        break;
      case "h2":
        document.execCommand("formatBlock", false, "h2");
        break;
      case "h3":
        document.execCommand("formatBlock", false, "h3");
        break;
      case "bold":
        document.execCommand("bold");
        break;
      case "italic":
        document.execCommand("italic");
        break;
      case "underline":
        document.execCommand("underline");
        break;
      case "strike":
        document.execCommand("strikeThrough");
        break;
      default: {
        if (action.startsWith("foreColor:")) {
          const val = action.slice("foreColor:".length);
          if (val === "none") {
            document.execCommand("removeFormat");
          } else {
            document.execCommand("styleWithCSS", false, "true");
            document.execCommand("foreColor", false, val);
          }
          break;
        }
        if (action === "highlight" || action.startsWith("highlight:")) {
          const val = action === "highlight" ? "#fef08a" : action.slice("highlight:".length);
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            const parentMark = (range.commonAncestorContainer.nodeType === 1
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement)?.closest("mark");
            if (val === "none") {
              if (parentMark && articleEl.contains(parentMark)) {
                parentMark.replaceWith(document.createTextNode(parentMark.textContent ?? ""));
              }
            } else if (parentMark && articleEl.contains(parentMark)) {
              parentMark.style.backgroundColor = val;
            } else {
              const mark = document.createElement("mark");
              mark.style.backgroundColor = val;
              mark.style.color = "#18181b";
              if (range.collapsed) {
                mark.textContent = "highlighted";
                range.insertNode(mark);
                range.selectNodeContents(mark);
                sel.removeAllRanges();
                sel.addRange(range);
              } else {
                mark.appendChild(range.extractContents());
                range.insertNode(mark);
              }
            }
          }
          break;
        }
        break;
      }
      case "code": {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const parentCode = (range.commonAncestorContainer.nodeType === 1
            ? (range.commonAncestorContainer as HTMLElement)
            : range.commonAncestorContainer.parentElement)?.closest("code");
          if (parentCode && articleEl.contains(parentCode)) {
            const text = document.createTextNode(parentCode.textContent ?? "");
            parentCode.replaceWith(text);
          } else {
            const code = document.createElement("code");
            if (range.collapsed) {
              code.textContent = "code";
              range.insertNode(code);
              range.selectNodeContents(code);
              sel.removeAllRanges();
              sel.addRange(range);
            } else {
              code.appendChild(range.extractContents());
              range.insertNode(code);
            }
          }
        }
        break;
      }
      case "ul":
        document.execCommand("insertUnorderedList");
        break;
      case "ol":
        document.execCommand("insertOrderedList");
        break;
      case "task": {
        const sel = window.getSelection();
        const li = document.createElement("li");
        li.className = "task-list-item";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "task-list-item-checkbox";
        li.appendChild(cb);
        li.appendChild(document.createTextNode(" "));
        const ul = document.createElement("ul");
        ul.className = "contains-task-list";
        ul.appendChild(li);
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(ul);
          range.setStart(li.lastChild!, 1);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          articleEl.appendChild(ul);
        }
        break;
      }
      case "note": {
        const bq = document.createElement("blockquote");
        bq.innerHTML = "<p><strong>Note:</strong> Write your note here...</p>";
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(bq);
        } else {
          articleEl.appendChild(bq);
        }
        break;
      }
      case "table": {
        const tbl = document.createElement("table");
        tbl.innerHTML = "<thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead><tbody><tr><td>Cell 1</td><td>Cell 2</td><td>Cell 3</td></tr></tbody>";
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(tbl);
        } else {
          articleEl.appendChild(tbl);
        }
        break;
      }
      case "quote":
        document.execCommand("formatBlock", false, "blockquote");
        break;
      case "hr":
        document.execCommand("insertHorizontalRule");
        break;
      case "link": {
        const url = window.prompt("Enter URL:", "https://");
        if (url) {
          document.execCommand("createLink", false, url);
        }
        break;
      }
      case "image":
        onRequestMedia?.("image");
        return;
      case "video":
        onRequestMedia?.("video");
        return;
      case "draw":
        onRequestDraw?.();
        return;
    }

    onDirectEdit?.(articleEl);
  }

  export function insertMediaElement(kind: "image" | "video", resolvedSrc: string, rawSrc: string) {
    if (!editable || !articleEl) return;
    articleEl.focus();
    const p = document.createElement("p");
    if (kind === "image") {
      const img = document.createElement("img");
      img.src = resolvedSrc;
      img.setAttribute("data-raw-src", rawSrc);
      img.alt = "image";
      p.appendChild(img);
    } else {
      const vid = document.createElement("video");
      vid.controls = true;
      vid.preload = "metadata";
      vid.contentEditable = "false";
      vid.src = resolvedSrc;
      vid.setAttribute("data-raw-src", rawSrc);
      vid.style.maxWidth = "100%";
      vid.style.borderRadius = "8px";
      p.appendChild(vid);
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && articleEl.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(p);
    } else {
      articleEl.appendChild(p);
    }
    onDirectEdit?.(articleEl);
  }

  function handleArticleKeydown(e: KeyboardEvent) {
    if (!editable) return;
    if (slashVisible && filteredSlash.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        slashIdx = (slashIdx + 1) % filteredSlash.length;
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        slashIdx = (slashIdx - 1 + filteredSlash.length) % filteredSlash.length;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        runSlashItem(filteredSlash[slashIdx].action);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        slashVisible = false;
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b") {
        e.preventDefault();
        applyFormat("bold");
      } else if (k === "i") {
        e.preventDefault();
        applyFormat("italic");
      } else if (k === "u") {
        e.preventDefault();
        applyFormat("underline");
      }
    }
  }

  $effect(() => {
    // Re-run when html changes, without clobbering the DOM while the user is typing directly.
    const nextHtml = html;
    if (!articleEl) return;
    if (nextHtml === lastAppliedHtml && !(editable && articleEl.innerHTML === "")) return;
    if (editable && document.activeElement === articleEl) return;

    lastAppliedHtml = nextHtml;
    articleEl.innerHTML = nextHtml || (editable ? "<p><br></p>" : "");

    if (editable && nextHtml === "") {
      tick().then(() => {
        if (!articleEl) return;
        articleEl.focus();
        const p = articleEl.querySelector("p");
        const sel = window.getSelection();
        if (p && sel) {
          const r = document.createRange();
          r.setStart(p, 0);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }
      });
    }

    // A re-render (e.g. opening a linked file in a new tab) replaces the
    // article, so a hover's mouseleave may never fire — clear any stuck tooltip.
    hideTooltip();

    tick().then(() => {
      if (!articleEl) return;

      // Protect KaTeX blocks and videos from accidental inline DOM corruption while editing.
      articleEl.querySelectorAll<HTMLElement>(".katex, .katex-display, video").forEach((el) => {
        el.contentEditable = "false";
      });

      // Extract TOC entries
      const entries = extractToc(articleEl);
      tocEntries.set(entries);

      // Set up intersection observer for active heading
      setupTocObserver();

      // Add copy buttons to code blocks
      addCodeCopyButtons();

      // Add image click handlers for lightbox
      addImageClickHandlers();

      // Add link hover tooltips
      addLinkTooltips();

      // Open external links in system browser
      addLinkHandlers();

      // Render Mermaid diagrams
      renderMermaidBlocks();
    });
  });

  // The copy buttons are plain DOM, so relabel them when the language changes.
  $effect(() => {
    const label = $t("markdown.copy");
    articleEl?.querySelectorAll(".code-copy-btn").forEach((btn) => (btn.textContent = label));
  });

  function addImageClickHandlers() {
    if (!articleEl) return;
    const imgs = articleEl.querySelectorAll("img");
    const allSrcs = Array.from(imgs).map((img) => img.src).filter(Boolean);

    imgs.forEach((img, idx) => {
      if (img.dataset.lightboxBound) return;
      img.dataset.lightboxBound = "true";
      img.style.cursor = "zoom-in";
      img.addEventListener("click", () => {
        onImageClick(img.src, allSrcs, idx);
      });
    });
  }

  function addLinkTooltips() {
    if (!articleEl) return;

    // Create tooltip element once
    // Sweep any orphaned tooltips left by dev HMR reloads so they can't pile up.
    document.querySelectorAll(".link-tooltip").forEach((el) => {
      if (el !== tooltipEl) el.remove();
    });
    if (!tooltipEl || !tooltipEl.isConnected) {
      tooltipEl = document.createElement("div");
      tooltipEl.className = "link-tooltip";
      document.body.appendChild(tooltipEl);
    }

    const links = articleEl.querySelectorAll("a[href]");
    links.forEach((link) => {
      if ((link as HTMLElement).dataset.tooltipBound) return;
      (link as HTMLElement).dataset.tooltipBound = "true";

      link.addEventListener("mouseenter", (e) => {
        const href = link.getAttribute("href") ?? "";
        if (!href || href.startsWith("#")) return;
        tooltipEl!.textContent = href;
        tooltipEl!.style.display = "block";
        const rect = (e.target as HTMLElement).getBoundingClientRect();
        tooltipEl!.style.left = `${rect.left}px`;
        tooltipEl!.style.top = `${rect.bottom + 4}px`;
      });

      link.addEventListener("mouseleave", hideTooltip);
    });
  }

  function addLinkHandlers() {
    if (!articleEl) return;
    const links = articleEl.querySelectorAll("a[href]");
    links.forEach((link) => {
      if ((link as HTMLElement).dataset.linkBound) return;
      const href = link.getAttribute("href") ?? "";
      // Skip anchor links (in-page navigation handled by the browser default).
      if (!href || href.startsWith("#")) return;
      (link as HTMLElement).dataset.linkBound = "true";
      link.addEventListener("click", async (e) => {
        e.preventDefault();
        // When inline-editable, plain click places the caret to edit link text;
        // Ctrl/Cmd+Click opens the link.
        const me = e as MouseEvent;
        if (editable && !me.ctrlKey && !me.metaKey) return;
        hideTooltip();
        // Local file path (no URL scheme, or a file: URL) → let the parent
        // resolve it against the current document and open it (#30).
        if (onLocalLink && !isUrlHref(href)) {
          onLocalLink(href);
          return;
        }
        // Real URL → external opener (browser, mail client, …).
        try {
          const { openUrl } = await import("@tauri-apps/plugin-opener");
          await openUrl(href);
        } catch {
          window.open(href, "_blank");
        }
      });
    });
  }

  function addCodeCopyButtons() {
    if (!articleEl) return;
    const pres = articleEl.querySelectorAll("pre");

    for (const pre of pres) {
      if (pre.querySelector(".code-copy-btn")) continue;
      if (pre.dataset.mermaidRendered) continue;

      // Make pre relative for absolute positioning of the button
      pre.style.position = "relative";

      const btn = document.createElement("button");
      btn.className = "code-copy-btn";
      btn.contentEditable = "false";
      btn.textContent = translate("markdown.copy");
      btn.addEventListener("click", () => {
        const code = pre.querySelector("code");
        const text = code?.textContent ?? pre.textContent ?? "";
        navigator.clipboard.writeText(text).then(() => {
          btn.textContent = translate("markdown.copied");
          setTimeout(() => (btn.textContent = translate("markdown.copy")), 1500);
        });
      });

      pre.appendChild(btn);
    }
  }
</script>

<article
  bind:this={articleEl}
  contenteditable={editable ? "true" : undefined}
  spellcheck={editable ? false : undefined}
  oninput={() => { if (editable && articleEl) { onDirectEdit?.(articleEl); updateSlashMenu(); } }}
  onpaste={() => { if (editable && articleEl) { setTimeout(() => { if (articleEl) onDirectEdit?.(articleEl); }, 0); } }}
  onkeydown={handleArticleKeydown}
  onblur={() => { setTimeout(() => (slashVisible = false), 150); }}
  class="md-content prose prose-slate dark:prose-invert max-w-none mx-auto px-8 py-8 transition-all"
  class:wrap-code={$settings.wrapCodeBlocks}
  style="
    max-width: {getContentMaxWidth($settings)};
    font-size: {$settings.fontSize}px;
    line-height: {$settings.lineHeight};
    font-family: {getFontFamilyCss($settings.fontFamily)};
  "
></article>

{#if slashVisible && filteredSlash.length > 0}
  <div class="slash-menu" style="left: {slashPos.x}px; top: {slashPos.y}px;">
    {#each filteredSlash as item, i}
      <button
        class="slash-item"
        class:active={i === slashIdx}
        onmousedown={(e) => { e.preventDefault(); runSlashItem(item.action); }}
      >
        <span class="slash-label">{item.label}</span>
        <span class="slash-hint">{item.hint}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .md-content {
    color: #1c1c1e;
  }

  .md-content[contenteditable="true"] {
    outline: none;
    cursor: text;
    min-height: calc(100vh - 160px);
  }

  .slash-menu {
    position: fixed;
    z-index: 45;
    width: 220px;
    max-height: 250px;
    overflow-y: auto;
    background: #ffffff;
    border: 1px solid #e4e4e7;
    border-radius: 8px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14);
    padding: 4px;
    display: flex;
    flex-direction: column;
  }

  :global(html.dark) .slash-menu {
    background: #1c1c1e;
    border-color: #2c2c2e;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  }

  .slash-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: #18181b;
    font-size: 12px;
    cursor: pointer;
    text-align: left;
  }

  :global(html.dark) .slash-item {
    color: #e4e4e7;
  }

  .slash-item:hover,
  .slash-item.active {
    background: rgba(79, 70, 229, 0.12);
    color: #4F46E5;
  }

  :global(html.dark) .slash-item:hover,
  :global(html.dark) .slash-item.active {
    background: rgba(129, 140, 248, 0.18);
    color: #818CF8;
  }

  .slash-hint {
    font-size: 10.5px;
    color: #71717a;
  }

  :global(html.dark) .md-content {
    color: #d1d1d6;
    background: transparent;
  }

  /* Override any Tailwind prose white backgrounds in dark mode */
  :global(html.dark) article.prose {
    --tw-prose-body: #d1d1d6;
    --tw-prose-headings: #f2f2f7;
    --tw-prose-bold: #e5e5e7;
    --tw-prose-counters: #8e8e93;
    --tw-prose-bullets: #636366;
    --tw-prose-quotes: #8e8e93;
    --tw-prose-code: #67E8F9;
    --tw-prose-pre-bg: #1c1c1e;
    --tw-prose-th-borders: #3a3a3c;
    --tw-prose-td-borders: #2c2c2e;
  }

  /* Typography refinement */
  article :global(h1) {
    font-size: 1.75em;
    font-weight: 700;
    letter-spacing: -0.02em;
    margin-top: 1.5em;
    color: #1c1c1e;
  }

  :global(html.dark) article :global(h1) {
    color: #f2f2f7;
  }

  article :global(h2) {
    font-size: 1.4em;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #1c1c1e;
  }

  :global(html.dark) article :global(h2) {
    color: #e5e5e7;
  }

  article :global(h3) {
    font-size: 1.15em;
    font-weight: 600;
    color: #1c1c1e;
  }

  :global(html.dark) article :global(h3) {
    color: #e5e5e7;
  }

  /* Code */
  article :global(pre) {
    border-radius: 10px;
    padding: 1em 1.2em;
    overflow-x: auto;
    font-size: 0.8em;
    border: 1px solid #e5e5ea;
    background: #f6f8fa !important;
    color: #24292f !important;
  }

  :global(html.dark) article :global(pre) {
    border-color: #2c2c2e;
  }

  /* overflow-wrap breaks a URL or hash longer than the block, which would
     otherwise still force a scrollbar. */
  article.wrap-code :global(pre) {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  article :global(code) {
    font-family: "SF Mono", "JetBrains Mono", "Fira Code", Menlo, monospace;
  }

  article :global(:not(pre) > code) {
    background: #f2f2f7;
    padding: 0.15em 0.4em;
    border-radius: 5px;
    font-size: 0.85em;
    color: #4338CA;
  }

  :global(html.dark) article :global(:not(pre) > code) {
    background: #2c2c2e;
    color: #67E8F9;
  }

  /* Strip the literal backticks @tailwindcss/typography adds around inline
     code via ::before/::after — every other markdown renderer omits them. */
  article :global(:not(pre) > code)::before,
  article :global(:not(pre) > code)::after {
    content: none;
  }

  /* Tables */
  article :global(table) {
    border-collapse: collapse;
    width: 100%;
    overflow-x: auto;
    display: block;
    font-size: 0.9em;
  }

  article :global(th),
  article :global(td) {
    border: 1px solid #e5e5ea;
    padding: 0.5em 0.75em;
    text-align: start;
  }

  :global(html.dark) article :global(th),
  :global(html.dark) article :global(td) {
    border-color: #3a3a3c;
  }

  article :global(th) {
    background: #f2f2f7;
    font-weight: 600;
    font-size: 0.9em;
    color: #636366;
  }

  :global(html.dark) article :global(th) {
    background: #1c1c1e;
    color: #aeaeb2;
  }

  /* Blockquotes */
  article :global(blockquote) {
    border-left: 3px solid #4F46E5;
    padding-left: 1em;
    margin-left: 0;
    color: #636366;
  }

  :global(html.dark) article :global(blockquote) {
    border-left-color: rgba(8, 145, 178, 0.6);
    color: #8e8e93;
  }

  /* Images */
  article :global(img) {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
  }

  /* Horizontal rules — subtle divider, not a slab */
  article :global(hr) {
    border: none;
    border-top: 1px solid #ededf0;
    margin: 2.5em 0;
  }

  :global(html.dark) article :global(hr) {
    border-top-color: #242426;
  }

  /* Task lists */
  article :global(.task-list-item) {
    list-style: none;
    margin-left: -1.5em;
  }

  article :global(.task-list-item input[type="checkbox"]) {
    margin-right: 0.5em;
    accent-color: #4F46E5;
  }

  /* Links */
  article :global(a) {
    color: #4F46E5;
    text-decoration: none;
  }

  article :global(a:hover) {
    text-decoration: underline;
  }

  :global(html.dark) article :global(a) {
    color: #818CF8;
  }

  /* Code copy button */
  article :global(.code-copy-btn) {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 10px;
    font-size: 11px;
    font-weight: 500;
    font-family: -apple-system, sans-serif;
    color: #8e8e93;
    background: rgba(255,255,255,0.8);
    border: 1px solid #e5e5ea;
    border-radius: 5px;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s, background 0.15s;
    z-index: 2;
    backdrop-filter: blur(4px);
  }

  :global(html.dark) article :global(.code-copy-btn) {
    background: rgba(44,44,46,0.8);
    border-color: #3a3a3c;
    color: #aeaeb2;
  }

  article :global(pre:hover .code-copy-btn) {
    opacity: 1;
  }

  article :global(.code-copy-btn:hover) {
    background: rgba(255,255,255,0.95);
    color: #1c1c1e;
  }

  :global(html.dark) article :global(.code-copy-btn:hover) {
    background: rgba(58,58,60,0.95);
    color: #e5e5e7;
  }

  /* Link tooltip */
  :global(.link-tooltip) {
    display: none;
    position: fixed;
    z-index: 50;
    max-width: 400px;
    padding: 4px 8px;
    font-size: 11px;
    font-family: "SF Mono", monospace;
    color: #636366;
    background: white;
    border: 1px solid #e5e5ea;
    border-radius: 6px;
    box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
  }

  :global(html.dark .link-tooltip) {
    background: #2c2c2e;
    border-color: #3a3a3c;
    color: #aeaeb2;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
  }

  /* Code block dark mode override for highlight.js.
   *
   * This mirrors highlight.js's own `github-dark` theme, selector group for
   * selector group, against the `github` (light) theme imported in app.css.
   * It deliberately covers EVERY class the light theme colours — not a
   * hand-picked subset.
   *
   * The subset approach was the bug in #67: any class the light theme styled
   * but the dark override missed kept its light colour against #0d1117.
   * `.hljs-subst`, `.hljs-emphasis` and `.hljs-strong` are #24292e — near-black
   * on a near-black background, i.e. invisible — and `.hljs-bullet` (#735c0f),
   * `.hljs-literal`/`.hljs-operator` (#005cc5) and friends were barely legible.
   * Fixing only the tokens in the bug report would have left the rest invisible.
   *
   * Source: node_modules/highlight.js/styles/github-dark.min.css
   * `tests/unit/hljs-dark-coverage.test.ts` fails if the two ever drift apart,
   * so a highlight.js upgrade that adds a class can't silently reintroduce this.
   */
  :global(html.dark) article :global(pre) {
    background: #0d1117 !important;
    color: #c9d1d9 !important;
  }
  :global(html.dark) article :global(.hljs) { color: #c9d1d9 !important; background: #0d1117 !important; }

  :global(html.dark) article :global(.hljs-doctag),
  :global(html.dark) article :global(.hljs-keyword),
  :global(html.dark) article :global(.hljs-meta .hljs-keyword),
  :global(html.dark) article :global(.hljs-template-tag),
  :global(html.dark) article :global(.hljs-template-variable),
  :global(html.dark) article :global(.hljs-type),
  :global(html.dark) article :global(.hljs-variable.language_) { color: #ff7b72 !important; }

  :global(html.dark) article :global(.hljs-title),
  :global(html.dark) article :global(.hljs-title.class_),
  :global(html.dark) article :global(.hljs-title.class_.inherited__),
  :global(html.dark) article :global(.hljs-title.function_) { color: #d2a8ff !important; }

  :global(html.dark) article :global(.hljs-attr),
  :global(html.dark) article :global(.hljs-attribute),
  :global(html.dark) article :global(.hljs-literal),
  :global(html.dark) article :global(.hljs-meta),
  :global(html.dark) article :global(.hljs-number),
  :global(html.dark) article :global(.hljs-operator),
  :global(html.dark) article :global(.hljs-selector-attr),
  :global(html.dark) article :global(.hljs-selector-class),
  :global(html.dark) article :global(.hljs-selector-id),
  :global(html.dark) article :global(.hljs-variable) { color: #79c0ff !important; }

  :global(html.dark) article :global(.hljs-meta .hljs-string),
  :global(html.dark) article :global(.hljs-regexp),
  :global(html.dark) article :global(.hljs-string) { color: #a5d6ff !important; }

  :global(html.dark) article :global(.hljs-built_in),
  :global(html.dark) article :global(.hljs-symbol) { color: #ffa657 !important; }

  :global(html.dark) article :global(.hljs-code),
  :global(html.dark) article :global(.hljs-comment),
  :global(html.dark) article :global(.hljs-formula) { color: #8b949e !important; }

  :global(html.dark) article :global(.hljs-name),
  :global(html.dark) article :global(.hljs-quote),
  :global(html.dark) article :global(.hljs-selector-pseudo),
  :global(html.dark) article :global(.hljs-selector-tag) { color: #7ee787 !important; }

  :global(html.dark) article :global(.hljs-subst) { color: #c9d1d9 !important; }
  /* The one deliberate deviation from upstream github-dark: its #1f6feb scores
   * 4.08:1 against #0d1117, under the 4.5:1 WCAG AA floor the test enforces.
   * #58a6ff is GitHub's own dark-mode blue and scores 7.49:1. */
  :global(html.dark) article :global(.hljs-section) { color: #58a6ff !important; font-weight: 700; }
  :global(html.dark) article :global(.hljs-bullet) { color: #f2cc60 !important; }
  :global(html.dark) article :global(.hljs-emphasis) { color: #c9d1d9 !important; font-style: italic; }
  :global(html.dark) article :global(.hljs-strong) { color: #c9d1d9 !important; font-weight: 700; }
  :global(html.dark) article :global(.hljs-addition) { color: #aff5b4 !important; background-color: #033a16 !important; }
  :global(html.dark) article :global(.hljs-deletion) { color: #ffdcd7 !important; background-color: #67060c !important; }

  /* Mermaid */
  article :global(.mermaid-diagram) {
    overflow-x: auto;
  }

  article :global(.mermaid-diagram svg) {
    max-width: 100%;
    height: auto;
  }


  /* KaTeX */
  article :global(.katex-display) {
    overflow-x: auto;
    padding: 0.5em 0;
  }

  article :global(.katex) {
    font-size: 1.1em;
  }
</style>
