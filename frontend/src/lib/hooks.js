import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { useToast } from "./toast.jsx";

/** Load data from the API; `reload` re-fetches. */
export function useLoad(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try { setState({ data: await api(path), error: null, loading: false }); }
    catch (e) { setState({ data: null, error: e, loading: false }); }
  }, [path]);
  useEffect(() => { reload(); }, [reload, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload, setData: (data) => setState((s) => ({ ...s, data })) };
}

/** Run a server action with a busy flag and success / error toasts. */
export function useAction() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (label, fn, { success, quiet } = {}) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!quiet) toast({ kind: "success", title: success || label });
      return r;
    } catch (e) {
      toast({ kind: "error", title: `${label} failed`, body: e.message });
      throw e;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { busy, run };
}
