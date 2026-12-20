<script lang="ts">
  import { tick } from "svelte";
  import { Eraser, Highlighter, PenTool, RotateCcw, Trash2, X } from "@lucide/svelte";

  let {
    visible = $bindable(false),
    onInsert,
  }: {
    visible: boolean;
    onInsert: (dataUrl: string) => void;
  } = $props();

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let tool = $state<"pen" | "highlighter" | "eraser">("pen");
  let color = $state("#18181b");
  let size = $state(3);
  let drawing = false;
  let history: ImageData[] = [];

  const COLORS = ["#18181b", "#4F46E5", "#EF4444", "#10B981", "#F59E0B", "#EC4899"];

  $effect(() => {
    if (visible) {
      tick().then(() => {
        if (!canvasEl) return;
        const ctx = canvasEl.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
        history = [ctx.getImageData(0, 0, canvasEl.width, canvasEl.height)];
      });
    }
  });

  function getPos(e: PointerEvent) {
    const rect = canvasEl!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvasEl!.width,
      y: ((e.clientY - rect.top) / rect.height) * canvasEl!.height,
    };
  }

  function startDraw(e: PointerEvent) {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    drawing = true;
    canvasEl.setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (tool === "eraser") {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = size * 4;
    } else if (tool === "highlighter") {
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = color === "#18181b" ? "#FACC15" : color;
      ctx.lineWidth = size * 5;
    } else {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
    }
  }

  function moveDraw(e: PointerEvent) {
    if (!drawing || !canvasEl) return;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function endDraw() {
    if (!drawing || !canvasEl) return;
    drawing = false;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    ctx.globalAlpha = 1;
    history.push(ctx.getImageData(0, 0, canvasEl.width, canvasEl.height));
    if (history.length > 30) history.shift();
  }

  function undoCanvas() {
    if (!canvasEl || history.length <= 1) return;
    history.pop();
    const ctx = canvasEl.getContext("2d");
    ctx?.putImageData(history[history.length - 1], 0, 0);
  }

  function clearCanvas() {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
    history.push(ctx.getImageData(0, 0, canvasEl.width, canvasEl.height));
  }

  function insertDrawing() {
    if (!canvasEl) return;
    const dataUrl = canvasEl.toDataURL("image/png");
    visible = false;
    onInsert(dataUrl);
  }
</script>

{#if visible}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="draw-backdrop" onclick={(e) => { if (e.target === e.currentTarget) visible = false; }} onkeydown={(e) => { if (e.key === "Escape") visible = false; }}>
    <div class="draw-modal">
      <div class="draw-header">
        <span class="draw-title">Sketch / Drawing Pad</span>
        <div class="draw-tools">
          <button class="d-btn" class:active={tool === "pen"} onclick={() => (tool = "pen")} title="Pen"><PenTool size={14} /></button>
          <button class="d-btn" class:active={tool === "highlighter"} onclick={() => (tool = "highlighter")} title="Highlighter"><Highlighter size={14} /></button>
          <button class="d-btn" class:active={tool === "eraser"} onclick={() => (tool = "eraser")} title="Eraser"><Eraser size={14} /></button>
          <span class="d-sep"></span>
          {#each COLORS as c}
            <button
              class="d-swatch"
              class:active={color === c}
              style="background: {c};"
              onclick={() => { color = c; if (tool === "eraser") tool = "pen"; }}
              aria-label={`Color ${c}`}
            ></button>
          {/each}
          <span class="d-sep"></span>
          <input type="range" min="1" max="12" bind:value={size} class="d-range" title="Stroke width" />
          <button class="d-btn" onclick={undoCanvas} title="Undo stroke"><RotateCcw size={14} /></button>
          <button class="d-btn" onclick={clearCanvas} title="Clear canvas"><Trash2 size={14} /></button>
        </div>
        <button class="d-btn" onclick={() => (visible = false)} aria-label="Close"><X size={15} /></button>
      </div>
      <div class="draw-canvas-wrap">
        <canvas
          bind:this={canvasEl}
          width={760}
          height={420}
          class="draw-canvas"
          onpointerdown={startDraw}
          onpointermove={moveDraw}
          onpointerup={endDraw}
          onpointercancel={endDraw}
        ></canvas>
      </div>
      <div class="draw-footer">
        <button class="btn-cancel" onclick={() => (visible = false)}>Cancel</button>
        <button class="btn-insert" onclick={insertDrawing}>Insert Drawing</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .draw-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(0, 0, 0, 0.55);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .draw-modal {
    background: #ffffff;
    border-radius: 12px;
    border: 1px solid #e4e4e7;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
    max-width: 820px;
    width: 100%;
    overflow: hidden;
  }

  :global(html.dark) .draw-modal {
    background: #1c1c1e;
    border-color: #2c2c2e;
  }

  .draw-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid #e4e4e7;
    flex-wrap: wrap;
  }

  :global(html.dark) .draw-header {
    border-bottom-color: #2c2c2e;
  }

  .draw-title {
    font-size: 13px;
    font-weight: 600;
    color: #18181b;
  }

  :global(html.dark) .draw-title {
    color: #f4f4f5;
  }

  .draw-tools {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .d-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #52525b;
    cursor: pointer;
  }

  .d-btn:hover,
  .d-btn.active {
    background: rgba(79, 70, 229, 0.14);
    color: #4F46E5;
  }

  :global(html.dark) .d-btn {
    color: #a1a1aa;
  }

  :global(html.dark) .d-btn:hover,
  :global(html.dark) .d-btn.active {
    background: rgba(129, 140, 248, 0.18);
    color: #818CF8;
  }

  .d-sep {
    width: 1px;
    height: 16px;
    background: #d4d4d8;
    margin: 0 3px;
  }

  :global(html.dark) .d-sep {
    background: #3f3f46;
  }

  .d-swatch {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
  }

  .d-swatch.active {
    border-color: #4F46E5;
    transform: scale(1.15);
  }

  .d-range {
    width: 64px;
    accent-color: #4F46E5;
  }

  .draw-canvas-wrap {
    padding: 12px;
    background: #f4f4f5;
    display: flex;
    justify-content: center;
  }

  :global(html.dark) .draw-canvas-wrap {
    background: #111113;
  }

  .draw-canvas {
    width: 100%;
    max-width: 760px;
    height: auto;
    border-radius: 8px;
    border: 1px solid #d4d4d8;
    cursor: crosshair;
    touch-action: none;
  }

  .draw-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 10px 14px;
    border-top: 1px solid #e4e4e7;
  }

  :global(html.dark) .draw-footer {
    border-top-color: #2c2c2e;
  }

  .btn-cancel {
    padding: 6px 14px;
    border-radius: 6px;
    border: 1px solid #d4d4d8;
    background: transparent;
    color: #52525b;
    font-size: 12px;
    cursor: pointer;
  }

  :global(html.dark) .btn-cancel {
    border-color: #3f3f46;
    color: #a1a1aa;
  }

  .btn-insert {
    padding: 6px 14px;
    border-radius: 6px;
    border: none;
    background: #4F46E5;
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-insert:hover {
    background: #4338CA;
  }
</style>
