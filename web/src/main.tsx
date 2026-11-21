import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth";
import { App } from "./App";
import "./styles.css";
import "katex/dist/katex.min.css";
import "./atlas/atlas.css";
import "./atlas/motion-tokens.css";
import "./atlas/library-donor.css";
import "./atlas/library-adapter.css";
import "./atlas/shell-fidelity.css";
import "./atlas/workspace-adapter.css";
import "./atlas/import-adapter.css";
import "./atlas/focus-adapter.css";
import "./atlas/interview-adapter.css";
import "./atlas/segmented.css";
import "./atlas/statistics-adapter.css";
import "./atlas/settings-adapter.css";
import { applyAppearance, defaults } from "./atlas/appearance";
applyAppearance(defaults);

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <AuthProvider>
      <App />
    </AuthProvider>
  </BrowserRouter>,
);
