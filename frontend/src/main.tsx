import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";
import { watchForCrashes } from "./lib/crashes";
import { recordVisits } from "./lib/visits";
import "./index.css";

if (import.meta.env.PROD) {
  watchForCrashes();
  recordVisits();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
