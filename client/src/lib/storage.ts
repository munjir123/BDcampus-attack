/** Browser storage that degrades to memory where it is blocked, such as some private windows and embedded pages. */
function safe(kind: 'localStorage' | 'sessionStorage') {
  const mem = new Map<string, string>();
  const real = () => { try { return window[kind]; } catch { return null; } };
  return {
    get: (k: string) => { try { return real()?.getItem(k) ?? mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
    set: (k: string, v: string) => { mem.set(k, v); try { real()?.setItem(k, v); } catch { /* memory copy is enough */ } },
    remove: (k: string) => { mem.delete(k); try { real()?.removeItem(k); } catch { /* nothing stored */ } },
  };
}
export const store = safe('localStorage');
export const session = safe('sessionStorage');
