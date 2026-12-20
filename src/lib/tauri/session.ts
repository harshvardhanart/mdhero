import { get } from "svelte/store";
import { tabStore } from "../stores/tabs";
import { openFile, pathExists } from "./files";
import { basename } from "../utils/path";

/**
 * Restore the previous run's tabs as lightweight sleeping tabs (#72) so
 * startup stays instant and newly opened files load first. Only the active
 * tab is loaded from disk immediately (unless another file was just opened);
 * sleeping tabs load on demand when clicked.
 */
export async function restoreSession(
  opts: { skipAutoActivate?: boolean } = {}
): Promise<number> {
  const saved = tabStore.getSavedSession();
  if (!saved || saved.paths.length === 0) return 0;

  let added = 0;
  for (const path of saved.paths) {
    tabStore.addSleepingTab(path, basename(path));
    added++;
  }
  if (added === 0) return 0;

  if (!opts.skipAutoActivate) {
    if (saved.activePath) {
      try {
        if (await pathExists(saved.activePath)) {
          await openFile(saved.activePath);
        }
      } catch {}
    } else if (saved.activePath === null) {
      tabStore.goHome();
    }
  }
  return added;
}
