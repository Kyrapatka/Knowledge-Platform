import { AtlasHome } from "./atlas/home";
import { AtlasShell } from "./atlas/shell";
import { AppearanceProvider } from "./atlas/provider";
import { AppearancePage } from "./atlas/appearance-page";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import type { Source } from "./types";
import { useAuth } from "./auth";
import { InterviewPage } from "./interview";
import { StatisticsPage } from "./statistics";
import { TrainingPage, TrainingSetup } from "./training";
import { Empty } from "./ui";

import { LibraryContext, type LibraryContextValue } from "./library/context";
import { SectionPage } from "./library/sections";
import { FolderPage } from "./library/folder-page";
import { LibraryPage } from "./library/library-page";
import {
  LibraryPreferencesProvider,
  useLibraryPreferences,
} from "./library/preferences-context";
import { useLibraryData } from "./library/use-library-data";

export function App() {
  const { user } = useAuth();
  return (
    <AppearanceProvider key={user.id} userId={user.id}>
      <LibraryPreferencesProvider key={user.id} userId={user.id}>
        <LibraryApp />
      </LibraryPreferencesProvider>
    </AppearanceProvider>
  );
}
function LibraryApp() {
  const location = useLocation();
  const { data, loading, error, reload } = useLibraryData();
  const { prune } = useLibraryPreferences();
  useEffect(() => {
    if (data) prune(data.folders);
  }, [data, prune]);
  const [toast, setToast] = useState("");
  const [setup, setSetup] = useState<{
    ids: string[];
    topics?: string[];
    planId?: string;
    materialIDs?: string[];
    sources?: Source[];
  } | null>(null);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 4500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const value: LibraryContextValue = {
    data,
    loading,
    error,
    reload,
    notify: setToast,
    repeatTraining: (sources) =>
      setSetup({ ids: sources.map((s) => s.folder_id), sources }),
    launch: (ids, topics, planId, materialIDs) =>
      setSetup({ ids, topics, planId, materialIDs }),
  };
  return (
    <LibraryContext.Provider value={value}>
      <Routes>
        <Route
          path="/train"
          element={
            <AtlasShell>
              <TrainingPage key={location.key} />
            </AtlasShell>
          }
        />
        <Route
          path="*"
          element={
            <AtlasShell>
              <Routes>
                <Route path="/" element={<LibraryPage />} />
                <Route path="/home" element={<AtlasHome />} />
                <Route path="/folders/:folderID" element={<FolderPage />} />
                <Route path="/sections/:sectionID" element={<SectionPage />} />
                <Route path="/training" element={<TrainingHome />} />
                <Route path="/settings" element={<AppearancePage />} />
                <Route path="/statistics" element={<StatisticsPage />} />
                <Route path="/interview" element={<InterviewPage />} />
                <Route
                  path="*"
                  element={
                    <Empty
                      title="A little off the path"
                      action={
                        <Link className="button primary" to="/">
                          Back to library
                        </Link>
                      }
                    >
                      This page doesn't exist.
                    </Empty>
                  }
                />
              </Routes>
            </AtlasShell>
          }
        />
      </Routes>
      {setup && data && (
        <TrainingSetup
          key={setup.sources ? "repeat" : "choose"}
          initial={setup}
          folders={data.folders}
          onClose={() => setSetup(null)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </LibraryContext.Provider>
  );
}
function TrainingHome() {
  return <TrainingPage />;
}
