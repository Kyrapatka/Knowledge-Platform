import { createContext, useContext } from "react";
import type { Library, Source } from "../types";
export type LibraryContextValue = {
  data: Library | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  notify: (message: string) => void;
  repeatTraining: (sources: Source[]) => void;
  launch: (
    ids: string[],
    topics?: string[],
    planId?: string,
    materialIDs?: string[],
  ) => void;
};
export const LibraryContext = createContext<LibraryContextValue>(null!);
export const useLibrary = () => useContext(LibraryContext);
