import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./domain/authStore";
import { PwaUpdateBanner } from "./ui/PwaUpdateBanner";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <App />
        <PwaUpdateBanner />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
