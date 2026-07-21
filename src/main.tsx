import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "./lib/AuthContext";
import { KitchenProvider } from "./lib/KitchenContext";
import { App } from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <KitchenProvider>
        <App />
      </KitchenProvider>
    </AuthProvider>
  </StrictMode>,
);
