<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { Play, Pause, Square, Volume2, X } from "@lucide/svelte";
  import { document as docStore } from "../stores/document";

  let { visible = $bindable(false) }: { visible: boolean } = $props();

  let voices = $state<SpeechSynthesisVoice[]>([]);
  let selectedVoiceUri = $state(
    typeof localStorage !== "undefined" ? localStorage.getItem("smarth-md-pro-tts-voice") ?? "" : ""
  );
  let rate = $state(
    typeof localStorage !== "undefined" ? parseFloat(localStorage.getItem("smarth-md-pro-tts-rate") || "1") : 1
  );
  let speaking = $state(false);
  let paused = $state(false);

  let chunks: string[] = [];
  let chunkIndex = 0;
  let stoppedManually = false;

  function loadVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const list = window.speechSynthesis.getVoices();
    if (list.length > 0) {
      voices = list;
      if (!selectedVoiceUri || !list.some((v) => v.voiceURI === selectedVoiceUri)) {
        const def = list.find((v) => v.default) ?? list[0];
        if (def) selectedVoiceUri = def.voiceURI;
      }
    }
  }

  onMount(() => {
    loadVoices();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  });

  onDestroy(() => {
    stopSpeech();
  });

  function getSpeakText(): string {
    const sel = window.getSelection()?.toString().trim();
    if (sel) return sel;
    const article = globalThis.document?.querySelector<HTMLElement>("article.prose");
    if (article?.innerText.trim()) return article.innerText.trim();
    return $docStore.content.replace(/[#*`>_~\[\]()]/g, " ").trim();
  }

  function splitIntoChunks(text: string): string[] {
    const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?।])\s+/);
    const out: string[] = [];
    let buf = "";
    for (const s of sentences) {
      if ((buf + " " + s).length > 240 && buf) {
        out.push(buf.trim());
        buf = s;
      } else {
        buf = buf ? `${buf} ${s}` : s;
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  function speakNext() {
    if (stoppedManually || chunkIndex >= chunks.length) {
      speaking = false;
      paused = false;
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks[chunkIndex]);
    const voice = voices.find((v) => v.voiceURI === selectedVoiceUri);
    if (voice) utter.voice = voice;
    utter.rate = rate;
    utter.onend = () => {
      if (stoppedManually) return;
      chunkIndex++;
      speakNext();
    };
    utter.onerror = () => {
      speaking = false;
      paused = false;
    };
    window.speechSynthesis.speak(utter);
  }

  function startOrToggle() {
    if (!("speechSynthesis" in window)) return;
    if (speaking && !paused) {
      window.speechSynthesis.pause();
      paused = true;
      return;
    }
    if (speaking && paused) {
      window.speechSynthesis.resume();
      paused = false;
      return;
    }

    const text = getSpeakText();
    if (!text) return;

    window.speechSynthesis.cancel();
    stoppedManually = false;
    chunks = splitIntoChunks(text);
    chunkIndex = 0;
    speaking = true;
    paused = false;
    speakNext();
  }

  function stopSpeech() {
    stoppedManually = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    speaking = false;
    paused = false;
  }

  function onVoiceChange(e: Event) {
    selectedVoiceUri = (e.target as HTMLSelectElement).value;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("smarth-md-pro-tts-voice", selectedVoiceUri);
    }
    if (speaking) {
      const idx = chunkIndex;
      stoppedManually = true;
      window.speechSynthesis.cancel();
      stoppedManually = false;
      chunkIndex = idx;
      speakNext();
    }
  }

  function onRateChange(e: Event) {
    rate = parseFloat((e.target as HTMLSelectElement).value);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("smarth-md-pro-tts-rate", String(rate));
    }
    if (speaking) {
      const idx = chunkIndex;
      stoppedManually = true;
      window.speechSynthesis.cancel();
      stoppedManually = false;
      chunkIndex = idx;
      speakNext();
    }
  }
</script>

{#if visible}
  <div class="tts-panel" role="region" aria-label="Read Aloud">
    <div class="tts-header">
      <span class="tts-title"><Volume2 size={14} /> Read Aloud</span>
      <button class="tts-close" onclick={() => { stopSpeech(); visible = false; }} aria-label="Close">
        <X size={14} />
      </button>
    </div>

    <div class="tts-controls">
      <button class="tts-play" onclick={startOrToggle} title={speaking && !paused ? "Pause" : "Play"}>
        {#if speaking && !paused}
          <Pause size={14} /> Pause
        {:else}
          <Play size={14} /> {paused ? "Resume" : "Read"}
        {/if}
      </button>
      <button class="tts-stop" onclick={stopSpeech} disabled={!speaking} title="Stop">
        <Square size={13} /> Stop
      </button>
    </div>

    <label class="tts-field">
      <span>Voice</span>
      <select class="tts-select" value={selectedVoiceUri} onchange={onVoiceChange}>
        {#if voices.length === 0}
          <option value="">Default System Voice</option>
        {:else}
          {#each voices as v}
            <option value={v.voiceURI}>{v.name} ({v.lang})</option>
          {/each}
        {/if}
      </select>
    </label>

    <label class="tts-field">
      <span>Speed</span>
      <select class="tts-select" value={String(rate)} onchange={onRateChange}>
        <option value="0.75">0.75x</option>
        <option value="1">1.0x (Normal)</option>
        <option value="1.25">1.25x</option>
        <option value="1.5">1.5x</option>
        <option value="2">2.0x</option>
      </select>
    </label>
  </div>
{/if}

<style>
  .tts-panel {
    position: fixed;
    top: 48px;
    right: 64px;
    z-index: 40;
    width: 280px;
    background: #ffffff;
    border: 1px solid #e4e4e7;
    border-radius: 10px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  :global(html.dark) .tts-panel {
    background: #1c1c1e;
    border-color: #2c2c2e;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  }

  .tts-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .tts-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: #18181b;
  }

  :global(html.dark) .tts-title {
    color: #f4f4f5;
  }

  .tts-close {
    border: none;
    background: transparent;
    color: #71717a;
    cursor: pointer;
    padding: 2px;
    border-radius: 4px;
  }

  .tts-controls {
    display: flex;
    gap: 6px;
  }

  .tts-play {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 10px;
    border: none;
    border-radius: 6px;
    background: #4F46E5;
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .tts-play:hover {
    background: #4338CA;
  }

  .tts-stop {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 6px 10px;
    border: 1px solid #d4d4d8;
    border-radius: 6px;
    background: transparent;
    color: #52525b;
    font-size: 12px;
    cursor: pointer;
  }

  .tts-stop:disabled {
    opacity: 0.45;
    cursor: default;
  }

  :global(html.dark) .tts-stop {
    border-color: #3f3f46;
    color: #d4d4d8;
  }

  .tts-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11.5px;
    color: #71717a;
  }

  .tts-select {
    width: 100%;
    padding: 5px 8px;
    border: 1px solid #d4d4d8;
    border-radius: 6px;
    background: transparent;
    color: #18181b;
    font-size: 12px;
    outline: none;
  }

  :global(html.dark) .tts-select {
    border-color: #3f3f46;
    background: #2c2c2e;
    color: #e4e4e7;
  }
</style>
