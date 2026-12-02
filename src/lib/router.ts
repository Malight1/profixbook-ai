import { useEffect, useState } from "react";

function read() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, qs = ""] = raw.split("?");
  return { path, params: new URLSearchParams(qs) };
}

export function useRoute() {
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export function go(path: string) {
  window.location.hash = `/${path}`;
}

/** Remove a one-off query flag (like ?new=1) without adding a history entry. */
export function clearParams() {
  const [path] = window.location.hash.replace(/^#\/?/, "").split("?");
  history.replaceState(null, "", `#/${path}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
