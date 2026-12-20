import { invoke } from "@tauri-apps/api/core";
import { get } from "svelte/store";
import { tabStore, type Tab } from "$lib/stores/tabs";
import { renderFull } from "$lib/renderer/pipeline";
import { allowAssets, getBaseDir } from "./files";

export interface DraftEntry {
  filePath: string;
  fileName: string;
  content: string;
  editContent: string;
  isEditing: boolean;
  isActive: boolean;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
const pendingDrafts = new Map<string, DraftEntry>();

export function consumePendingDraft(filePath: string): DraftEntry | undefined {
  const d = pendingDrafts.get(filePath);
  if (d) pendingDrafts.delete(filePath);
  return d;
}

function buildDrafts(tabs: Tab[], activeTabId: string | null): DraftEntry[] {
  const list: DraftEntry[] = [];
  for (const t of tabs) {
    if (t.loaded === false) {
      const pending = pendingDrafts.get(t.filePath);
      if (pending) {
        list.push({ ...pending, isActive: t.id === activeTabId });
      }
      continue;
    }
    if (t.dirty || t.filePath.startsWith("new://")) {
      list.push({
        filePath: t.filePath,
        fileName: t.fileName,
        content: t.content,
        editContent: t.editContent,
        isEditing: t.isEditing,
        isActive: t.id === activeTabId,
      });
    }
  }
  return list;
}

export async function flushDraftSave(tabs: Tab[], activeTabId: string | null): Promise<void> {
  clearTimeout(saveTimer);
  try {
    const drafts = buildDrafts(tabs, activeTabId);
    await invoke("save_drafts_json", { json: JSON.stringify(drafts) });
  } catch {}
}

export function scheduleDraftSave(tabs: Tab[], activeTabId: string | null): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void flushDraftSave(tabs, activeTabId);
  }, 400);
}

export async function restoreDrafts(opts: { skipAutoActivate?: boolean } = {}): Promise<void> {
  try {
    const raw = await invoke<string>("load_drafts_json");
    const drafts = JSON.parse(raw) as DraftEntry[];
    if (!Array.isArray(drafts) || drafts.length === 0) return;

    const prevActive = get(tabStore.activeTabId);
    let activeToSelect: string | null = null;

    for (const d of drafts) {
      if (!d || typeof d.filePath !== "string") continue;

      const existing = get(tabStore.tabs).find((t) => t.filePath === d.filePath);
      if (existing) {
        if (existing.loaded === false) {
          pendingDrafts.set(d.filePath, d);
          if (!opts.skipAutoActivate && d.isActive) activeToSelect = existing.id;
        } else {
          tabStore.updateEditContent(existing.id, d.editContent);
          if (d.isEditing) tabStore.setEditing(existing.id, true);
          if (!opts.skipAutoActivate && d.isActive) activeToSelect = existing.id;
        }
      } else if (d.filePath.startsWith("new://")) {
        const rendered = renderFull(d.editContent ?? "", "");
        const id = tabStore.addTab(
          d.filePath,
          d.fileName || "Untitled",
          d.content ?? "",
          rendered.html,
          rendered.frontmatter,
          rendered.wordCount
        );
        if (d.editContent) {
          tabStore.updateEditContent(id, d.editContent);
        }
        if (d.isEditing) tabStore.setEditing(id, true);
        if (!opts.skipAutoActivate && d.isActive) {
          activeToSelect = id;
        } else if (prevActive && opts.skipAutoActivate) {
          tabStore.switchTab(prevActive);
        }
      }
    }

    if (!opts.skipAutoActivate && activeToSelect) {
      tabStore.switchTab(activeToSelect);
    }
  } catch {}
}
