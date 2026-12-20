<script lang="ts">
  import {
    Undo2,
    Redo2,
    Bold,
    Italic,
    Underline,
    Strikethrough,
    Highlighter,
    Code,
    List,
    ListOrdered,
    ListTodo,
    Quote,
    StickyNote,
    Minus,
    Link,
    Image,
    Video,
    PenTool,
    Table,
    AArrowDown,
    AArrowUp,
    Baseline,
  } from "@lucide/svelte";
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { settings, stepFontSize } from "$lib/stores/settings";

  export type FormatAction =
    | "undo"
    | "redo"
    | "p"
    | "h1"
    | "h2"
    | "h3"
    | "bold"
    | "italic"
    | "underline"
    | "strike"
    | "highlight"
    | `highlight:${string}`
    | `foreColor:${string}`
    | "code"
    | "ul"
    | "ol"
    | "task"
    | "quote"
    | "note"
    | "hr"
    | "link"
    | "image"
    | "video"
    | "draw"
    | "table";

  let {
    onFormat,
    sticky = true,
  }: {
    onFormat: (action: FormatAction) => void;
    sticky?: boolean;
  } = $props();

  function trigger(e: MouseEvent, action: FormatAction) {
    e.preventDefault();
    onFormat(action);
  }

  let systemFonts = $state<string[]>([]);
  let openPicker = $state<"highlight" | "color" | null>(null);

  const HIGHLIGHT_COLORS = [
    { label: "Yellow", value: "#fef08a" },
    { label: "Green", value: "#bbf7d0" },
    { label: "Blue", value: "#bfdbfe" },
    { label: "Pink", value: "#fbcfe8" },
    { label: "Orange", value: "#fed7aa" },
    { label: "Purple", value: "#e9d5ff" },
  ];

  const TEXT_COLORS = [
    { label: "Indigo", value: "#4f46e5" },
    { label: "Red", value: "#dc2626" },
    { label: "Green", value: "#16a34a" },
    { label: "Blue", value: "#2563eb" },
    { label: "Amber", value: "#d97706" },
    { label: "Purple", value: "#9333ea" },
    { label: "Gray", value: "#71717a" },
  ];

  onMount(() => {
    invoke<string[]>("list_system_fonts")
      .then((list) => {
        if (Array.isArray(list)) systemFonts = list;
      })
      .catch(() => {});
  });

  function changeFontFamily(e: Event) {
    const val = (e.target as HTMLSelectElement).value;
    settings.update((s) => ({ ...s, fontFamily: val }));
  }

  function stepSize(e: MouseEvent, delta: number) {
    e.preventDefault();
    settings.update((s) => ({ ...s, fontSize: stepFontSize(s.fontSize, delta) }));
  }
</script>

<div class="fmt-bar" class:sticky-bar={sticky} role="toolbar" aria-label="Formatting">
  <div class="fmt-group">
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "undo")} title="Undo (Ctrl+Z)"><Undo2 size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "redo")} title="Redo (Ctrl+Y)"><Redo2 size={14} /></button>
  </div>

  <div class="fmt-sep"></div>

  <div class="fmt-group">
    <button class="fmt-btn fmt-text" onmousedown={(e) => trigger(e, "p")} title="Paragraph">P</button>
    <button class="fmt-btn fmt-text" onmousedown={(e) => trigger(e, "h1")} title="Heading 1">H1</button>
    <button class="fmt-btn fmt-text" onmousedown={(e) => trigger(e, "h2")} title="Heading 2">H2</button>
    <button class="fmt-btn fmt-text" onmousedown={(e) => trigger(e, "h3")} title="Heading 3">H3</button>
  </div>

  <div class="fmt-sep"></div>

  <div class="fmt-group">
    <select class="fmt-select" value={$settings.fontFamily} onchange={changeFontFamily} title="Font Family">
      <optgroup label="Default">
        <option value="sans">Sans</option>
        <option value="serif">Serif</option>
        <option value="mono">Mono</option>
      </optgroup>
      {#if systemFonts.length > 0}
        <optgroup label="Installed Fonts">
          {#each systemFonts as font}
            <option value={font}>{font}</option>
          {/each}
        </optgroup>
      {/if}
    </select>
    <button class="fmt-btn" onmousedown={(e) => stepSize(e, -1)} title="Decrease Font Size"><AArrowDown size={14} /></button>
    <span class="fmt-size">{$settings.fontSize}</span>
    <button class="fmt-btn" onmousedown={(e) => stepSize(e, 1)} title="Increase Font Size"><AArrowUp size={14} /></button>
  </div>

  <div class="fmt-sep"></div>

  <div class="fmt-group">
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "bold")} title="Bold (Ctrl+B)"><Bold size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "italic")} title="Italic (Ctrl+I)"><Italic size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "underline")} title="Underline (Ctrl+U)"><Underline size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "strike")} title="Strikethrough"><Strikethrough size={14} /></button>

    <div class="fmt-pop-wrap">
      <button
        class="fmt-btn"
        onmousedown={(e) => {
          e.preventDefault();
          openPicker = openPicker === "color" ? null : "color";
        }}
        title="Font Color"
      ><Baseline size={14} /></button>
      {#if openPicker === "color"}
        <div class="fmt-popover">
          <button
            class="fmt-clear-btn"
            onmousedown={(e) => { e.preventDefault(); openPicker = null; onFormat("foreColor:none"); }}
          >Default</button>
          <div class="fmt-swatch-row">
            {#each TEXT_COLORS as c}
              <button
                class="fmt-swatch"
                style="background: {c.value};"
                title={c.label}
                onmousedown={(e) => { e.preventDefault(); openPicker = null; onFormat(`foreColor:${c.value}`); }}
              ></button>
            {/each}
            <input
              type="color"
              class="fmt-color-input"
              title="Custom color"
              oninput={(e) => { onFormat(`foreColor:${e.currentTarget.value}`); }}
            />
          </div>
        </div>
      {/if}
    </div>

    <div class="fmt-pop-wrap">
      <button
        class="fmt-btn"
        onmousedown={(e) => {
          e.preventDefault();
          openPicker = openPicker === "highlight" ? null : "highlight";
        }}
        title="Highlight Color"
      ><Highlighter size={14} /></button>
      {#if openPicker === "highlight"}
        <div class="fmt-popover">
          <button
            class="fmt-clear-btn"
            onmousedown={(e) => { e.preventDefault(); openPicker = null; onFormat("highlight:none"); }}
          >Clear Highlight</button>
          <div class="fmt-swatch-row">
            {#each HIGHLIGHT_COLORS as c}
              <button
                class="fmt-swatch"
                style="background: {c.value};"
                title={c.label}
                onmousedown={(e) => { e.preventDefault(); openPicker = null; onFormat(`highlight:${c.value}`); }}
              ></button>
            {/each}
            <input
              type="color"
              value="#fef08a"
              class="fmt-color-input"
              title="Custom highlight"
              oninput={(e) => { onFormat(`highlight:${e.currentTarget.value}`); }}
            />
          </div>
        </div>
      {/if}
    </div>

    <button class="fmt-btn" onmousedown={(e) => trigger(e, "code")} title="Inline Code"><Code size={14} /></button>
  </div>

  <div class="fmt-sep"></div>

  <div class="fmt-group">
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "ul")} title="Bullet List"><List size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "ol")} title="Numbered List"><ListOrdered size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "task")} title="Checklist"><ListTodo size={14} /></button>
  </div>

  <div class="fmt-sep"></div>

  <div class="fmt-group">
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "note")} title="Add Note Callout"><StickyNote size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "quote")} title="Blockquote"><Quote size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "table")} title="Insert Table"><Table size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "hr")} title="Divider"><Minus size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "link")} title="Insert Link"><Link size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "image")} title="Insert Image"><Image size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "video")} title="Insert Video"><Video size={14} /></button>
    <button class="fmt-btn" onmousedown={(e) => trigger(e, "draw")} title="Draw / Sketch"><PenTool size={14} /></button>
  </div>
</div>

<style>
  .fmt-bar {
    width: 100%;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 3px;
    padding: 5px 12px;
    background: rgba(250, 250, 250, 0.94);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    border-bottom: 1px solid #e5e5e5;
    z-index: 12;
    user-select: none;
  }

  .fmt-bar.sticky-bar {
    position: sticky;
    top: var(--chrome-top, 44px);
  }

  :global(html.dark) .fmt-bar {
    background: rgba(24, 24, 27, 0.94);
    border-bottom-color: #2c2c2e;
  }

  .fmt-group {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .fmt-sep {
    width: 1px;
    height: 16px;
    background: #d4d4d8;
    margin: 0 4px;
  }

  :global(html.dark) .fmt-sep {
    background: #3f3f46;
  }

  .fmt-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    height: 26px;
    padding: 0 5px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: #52525b;
    cursor: pointer;
    transition: background 0.12s, color 0.12s;
  }

  .fmt-text {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  .fmt-btn:hover {
    background: rgba(79, 70, 229, 0.1);
    color: #4F46E5;
  }

  :global(html.dark) .fmt-btn {
    color: #a1a1aa;
  }

  :global(html.dark) .fmt-btn:hover {
    background: rgba(129, 140, 248, 0.14);
    color: #818CF8;
  }

  .fmt-select {
    height: 24px;
    padding: 0 6px;
    border: 1px solid #d4d4d8;
    border-radius: 5px;
    background: transparent;
    color: #3f3f46;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    outline: none;
  }

  :global(html.dark) .fmt-select {
    border-color: #3f3f46;
    color: #d4d4d8;
    background: #18181b;
  }

  .fmt-size {
    font-size: 11px;
    font-weight: 600;
    color: #71717a;
    min-width: 20px;
    text-align: center;
  }

  :global(html.dark) .fmt-size {
    color: #a1a1aa;
  }

  .fmt-pop-wrap {
    position: relative;
    display: inline-flex;
  }

  .fmt-popover {
    position: absolute;
    top: 100%;
    left: 0;
    margin-top: 4px;
    padding: 8px;
    background: #ffffff;
    border: 1px solid #e4e4e7;
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    z-index: 30;
    min-width: 170px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  :global(html.dark) .fmt-popover {
    background: #1c1c1e;
    border-color: #2c2c2e;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }

  .fmt-clear-btn {
    font-size: 11px;
    padding: 3px 6px;
    border: 1px solid #e4e4e7;
    border-radius: 5px;
    background: transparent;
    color: #52525b;
    cursor: pointer;
    text-align: left;
  }

  :global(html.dark) .fmt-clear-btn {
    border-color: #3f3f46;
    color: #d4d4d8;
  }

  .fmt-swatch-row {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .fmt-swatch {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    border: 1px solid rgba(0, 0, 0, 0.15);
    cursor: pointer;
  }

  .fmt-color-input {
    width: 22px;
    height: 20px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }
</style>
