<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";

  let {
    visible = $bindable(false),
  }: {
    visible: boolean;
  } = $props();

  const ALL_EXTS = [
    "md", "markdown", "txt", "skill", "mdown", "mkd", "mdx",
    "rst", "log", "json", "yaml", "yml", "toml", "csv",
  ];
  let selected = $state<string[]>(["md", "markdown"]);

  function toggle(ext: string) {
    selected = selected.includes(ext)
      ? selected.filter((e) => e !== ext)
      : [...selected, ext];
  }

  function finish(apply: boolean) {
    localStorage.setItem("smarth-md-pro-assoc-onboarded", "1");
    if (apply && selected.length > 0) {
      invoke("set_file_associations", { extensions: selected }).catch(() => {});
    }
    visible = false;
  }
</script>

{#if visible}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="onboard-backdrop" onkeydown={(e) => { if (e.key === "Escape") finish(false); }}>
    <div class="onboard-card">
      <h2 class="onboard-title">Welcome to Smarth MD Pro</h2>
      <p class="onboard-desc">Choose which file types you want to open with Smarth MD Pro by default (you can change this anytime in Settings):</p>
      <div class="onboard-grid">
        {#each ALL_EXTS as ext}
          <label class="onboard-chip">
            <input type="checkbox" checked={selected.includes(ext)} onchange={() => toggle(ext)} />
            <span>.{ext}</span>
          </label>
        {/each}
      </div>
      <div class="onboard-actions">
        <button class="btn-skip" onclick={() => finish(false)}>Skip for now</button>
        <button class="btn-save" onclick={() => finish(true)}>Set Default Apps</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .onboard-backdrop {
    position: fixed;
    inset: 0;
    z-index: 65;
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .onboard-card {
    background: #ffffff;
    border: 1px solid #e4e4e7;
    border-radius: 12px;
    padding: 20px;
    max-width: 440px;
    width: 100%;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
  }

  :global(html.dark) .onboard-card {
    background: #1c1c1e;
    border-color: #2c2c2e;
  }

  .onboard-title {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 600;
    color: #18181b;
  }

  :global(html.dark) .onboard-title {
    color: #f4f4f5;
  }

  .onboard-desc {
    margin: 0 0 14px;
    font-size: 12.5px;
    color: #52525b;
    line-height: 1.5;
  }

  :global(html.dark) .onboard-desc {
    color: #a1a1aa;
  }

  .onboard-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 18px;
  }

  .onboard-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border: 1px solid #d4d4d8;
    border-radius: 6px;
    font-size: 12px;
    cursor: pointer;
  }

  :global(html.dark) .onboard-chip {
    border-color: #3f3f46;
    color: #e4e4e7;
  }

  .onboard-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .btn-skip {
    padding: 6px 12px;
    border: 1px solid #d4d4d8;
    border-radius: 6px;
    background: transparent;
    color: #52525b;
    font-size: 12px;
    cursor: pointer;
  }

  :global(html.dark) .btn-skip {
    border-color: #3f3f46;
    color: #a1a1aa;
  }

  .btn-save {
    padding: 6px 14px;
    border: none;
    border-radius: 6px;
    background: #4F46E5;
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-save:hover {
    background: #4338CA;
  }
</style>
