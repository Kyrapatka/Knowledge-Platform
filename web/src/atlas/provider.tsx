import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  applyAppearance,
  defaults,
  normalizePreferences,
  type Preferences,
} from "./appearance";

const Context = createContext<{
  preferences: Preferences;
  update: (p: Preferences) => boolean;
  storageFailed: boolean;
} | null>(null);
export const useAppearance = () => useContext(Context)!;
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
const subscribeSystem = (notify: () => void) => {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
export const useSystemDark = () =>
  useSyncExternalStore(subscribeSystem, systemDark);

export function AppearanceProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const key = `knowledge:appearance:v1:${userId}`;
  const [preferences, setPreferences] = useState(() => {
    try {
      return normalizePreferences(
        JSON.parse(localStorage.getItem(key) || "null"),
      );
    } catch {
      return { ...defaults };
    }
  });
  const [storageFailed, setStorageFailed] = useState(false);
  useLayoutEffect(() => {
    applyAppearance(preferences);
    const media = matchMedia("(prefers-color-scheme: dark)");
    const change = () => applyAppearance(preferences);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [preferences]);
  useLayoutEffect(() => () => applyAppearance(defaults), []);
  useEffect(() => {
    const receive = (e: StorageEvent) => {
      if (e.key !== key && e.key !== null) return;
      try {
        setPreferences(normalizePreferences(JSON.parse(e.newValue || "null")));
      } catch {
        setPreferences({ ...defaults });
      }
    };
    window.addEventListener("storage", receive);
    return () => window.removeEventListener("storage", receive);
  }, [key]);
  const update = (value: Preferences) => {
    const normalized = normalizePreferences(value);
    setPreferences(normalized);
    try {
      localStorage.setItem(key, JSON.stringify(normalized));
      setStorageFailed(false);
      return true;
    } catch {
      setStorageFailed(true);
      return false;
    }
  };
  return (
    <Context.Provider value={{ preferences, update, storageFailed }}>
      {children}
    </Context.Provider>
  );
}
