import React from "react";
import { useNavigate } from "react-router-dom";
import {
  createDemoSession,
  isDemoModeEnabled,
} from "../auth/demoAuth";
import "./DemoSignInButton.css";

export default function DemoSignInButton({
  redirectTo = "/dashboard",
  onSignedIn,
}) {
  const navigate = useNavigate();

  if (!isDemoModeEnabled()) return null;

  const handleDemoSignIn = () => {
    const session = createDemoSession();
    onSignedIn?.(session);
    navigate(redirectTo, { replace: true });
  };

  return (
    <button
      type="button"
      className="demo-signin-button"
      onClick={handleDemoSignIn}
    >
      Sign In as DEMO
    </button>
  );
}
