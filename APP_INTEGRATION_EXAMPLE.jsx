import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { OfflineSyncProvider } from "./components/OfflineSyncProvider";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <OfflineSyncProvider>
      <App />
    </OfflineSyncProvider>
  </React.StrictMode>
);
