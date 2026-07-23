import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initMonitoring } from "./lib/monitoring";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastProvider } from "./lib/ToastContext";
import { ConfirmProvider } from "./lib/ConfirmContext";
import { AuthProvider } from "./lib/AuthContext";
import { KitchenProvider } from "./lib/KitchenContext";
import { App } from "./App";
import "./index.css";

// Fire-and-forget: never block first paint on the (optional) monitoring SDK.
void initMonitoring();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <KitchenProvider>
              <App />
            </KitchenProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>,
);
