import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PlannerPage } from "./planner/PlannerPage";
import "./styles.css";

/** Tiny hash router: "#/classic" shows the original page; anything else the new design. */
function readRoute(): "new" | "classic" {
  return window.location.hash.startsWith("#/classic") ? "classic" : "new";
}

function Root() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route === "new" ? <PlannerPage /> : <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
