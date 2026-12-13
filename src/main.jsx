import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./auth/AuthProvider.jsx";
import { OfflineSyncProvider } from "./components/OfflineSyncProvider.jsx";
import PWAManager from "./pwa/PWAManager.jsx";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || "/"}>
      <AuthProvider>
        <OfflineSyncProvider>
          <App />
          <PWAManager />
        </OfflineSyncProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
