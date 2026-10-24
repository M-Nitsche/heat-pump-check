import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

// /brief#… is the installer brief a homeowner shares; it loads its own small chunk (QR code).
const BriefPage = lazy(() => import("./brief/BriefPage"));
const path = location.pathname;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {path.startsWith("/brief") ? (
      <Suspense fallback={null}>
        <BriefPage />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
