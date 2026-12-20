<script lang="ts">
  import { X, Copy, Check, ExternalLink, Heart } from "@lucide/svelte";
  import upiQr from "$lib/assets/upi-qr.png";

  let { visible = $bindable(false) }: { visible: boolean } = $props();

  const PAYPAL_URL = "https://www.paypal.com/paypalme/my/profile";
  const UPI_ID = "predit@ikwik";
  const UPI_URI = "upi://pay?pa=predit@ikwik&pn=Smarth%20MD%20Pro&cu=INR";
  let copied = $state(false);

  async function openExternal(url: string) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
    } catch {
      window.open(url, "_blank");
    }
  }

  function copyUpi() {
    navigator.clipboard.writeText(UPI_ID).then(() => {
      copied = true;
      setTimeout(() => (copied = false), 1800);
    });
  }
</script>

{#if visible}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="donate-backdrop" onclick={(e) => { if (e.target === e.currentTarget) visible = false; }} onkeydown={(e) => { if (e.key === "Escape") visible = false; }}>
    <div class="donate-card">
      <div class="donate-header">
        <span class="donate-title"><Heart size={15} class="text-rose-500" /> Support Smarth MD Pro</span>
        <button class="donate-close" onclick={() => (visible = false)} aria-label="Close"><X size={16} /></button>
      </div>

      <div class="donate-body">
        <p class="donate-sub">If Smarth MD Pro saves you time, consider supporting development!</p>

        <div class="donate-methods">
          <div class="donate-box">
            <div class="box-label">PayPal</div>
            <p class="box-desc">International cards &amp; PayPal balance</p>
            <button class="btn-paypal" onclick={() => openExternal(PAYPAL_URL)}>
              <ExternalLink size={14} /> Donate via PayPal
            </button>
          </div>

          <div class="donate-box">
            <div class="box-label">UPI (India)</div>
            <img src={upiQr} alt="UPI QR predit@ikwik" class="upi-qr" />
            <div class="upi-row">
              <code class="upi-id">{UPI_ID}</code>
              <button class="btn-copy" onclick={copyUpi} title="Copy UPI ID">
                {#if copied}<Check size={13} /> Copied{:else}<Copy size={13} /> Copy{/if}
              </button>
            </div>
            <button class="btn-upi" onclick={() => openExternal(UPI_URI)}>
              <ExternalLink size={13} /> Open UPI App
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .donate-backdrop {
    position: fixed;
    inset: 0;
    z-index: 65;
    background: rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .donate-card {
    background: #ffffff;
    border: 1px solid #e4e4e7;
    border-radius: 12px;
    max-width: 480px;
    width: 100%;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
    overflow: hidden;
  }

  :global(html.dark) .donate-card {
    background: #1c1c1e;
    border-color: #2c2c2e;
  }

  .donate-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    border-bottom: 1px solid #e4e4e7;
  }

  :global(html.dark) .donate-header {
    border-bottom-color: #2c2c2e;
  }

  .donate-title {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 14px;
    font-weight: 600;
    color: #18181b;
  }

  :global(html.dark) .donate-title {
    color: #f4f4f5;
  }

  .donate-close {
    border: none;
    background: transparent;
    color: #71717a;
    cursor: pointer;
    padding: 2px;
  }

  .donate-body {
    padding: 16px;
  }

  .donate-sub {
    margin: 0 0 14px;
    font-size: 12.5px;
    color: #52525b;
    text-align: center;
  }

  :global(html.dark) .donate-sub {
    color: #a1a1aa;
  }

  .donate-methods {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .donate-box {
    border: 1px solid #e4e4e7;
    border-radius: 10px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    text-align: center;
  }

  :global(html.dark) .donate-box {
    border-color: #2c2c2e;
  }

  .box-label {
    font-size: 13px;
    font-weight: 600;
    color: #18181b;
  }

  :global(html.dark) .box-label {
    color: #f4f4f5;
  }

  .box-desc {
    margin: 0;
    font-size: 11.5px;
    color: #71717a;
  }

  .upi-qr {
    width: 130px;
    height: 130px;
    border-radius: 8px;
    background: #ffffff;
    padding: 4px;
  }

  .upi-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .upi-id {
    font-size: 11.5px;
    padding: 2px 6px;
    border-radius: 4px;
    background: #f4f4f5;
    color: #18181b;
  }

  :global(html.dark) .upi-id {
    background: #2c2c2e;
    color: #e4e4e7;
  }

  .btn-paypal,
  .btn-upi {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    padding: 7px 12px;
    border: none;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    color: #ffffff;
  }

  .btn-paypal {
    background: #0070ba;
  }

  .btn-paypal:hover {
    background: #005ea6;
  }

  .btn-upi {
    background: #4F46E5;
  }

  .btn-upi:hover {
    background: #4338CA;
  }

  .btn-copy {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 7px;
    border: 1px solid #d4d4d8;
    border-radius: 5px;
    background: transparent;
    color: #52525b;
    font-size: 11px;
    cursor: pointer;
  }

  :global(html.dark) .btn-copy {
    border-color: #3f3f46;
    color: #d4d4d8;
  }
</style>
