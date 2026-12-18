/**
 * What Saathi remembers in this browser: whether the first-visit greeting was shown, and whether the
 * person hid the floating button. Nothing else, and nothing leaves the browser.
 */
export const SAATHI_PREFS_KEY = "sachet.saathi.v1";

export interface SaathiPrefs {
  /** The welcome bubble has been shown once; returning visitors never see it again */
  greeted: boolean;
  /** The person hid the floating button; a small tab brings it back */
  hidden: boolean;
}

const DEFAULTS: SaathiPrefs = { greeted: false, hidden: false };

type Store = Pick<Storage, "getItem" | "setItem">;

export function readPrefs(store: Store | undefined = safeStore()): SaathiPrefs {
  try {
    const raw = store?.getItem(SAATHI_PREFS_KEY);
    if (!raw) return { ...DEFAULTS };
    const v = JSON.parse(raw) as Partial<SaathiPrefs>;
    return { greeted: v.greeted === true, hidden: v.hidden === true };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writePrefs(patch: Partial<SaathiPrefs>, store: Store | undefined = safeStore()): SaathiPrefs {
  const next = { ...readPrefs(store), ...patch };
  try {
    store?.setItem(SAATHI_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: the choice holds for this visit only */
  }
  return next;
}

function safeStore(): Store | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
