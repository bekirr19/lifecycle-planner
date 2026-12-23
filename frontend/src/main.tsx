import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PlannerPage } from "./planner/PlannerPage";
import { ResearchPage } from "./research/ResearchPage";
import "./styles.css";

/** Tiny hash router: "#/classic" shows the original page, "#/research" (or
    "#/research/<section>") how the model works; anything else the new design. */
function readRoute(): "new" | "classic" | "research" {
  if (window.location.hash.startsWith("#/research")) return "research";
  return window.location.hash.startsWith("#/classic") ? "classic" : "new";
}

function Root() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => {
      const next = readRoute();
      setRoute(next);
      if (next !== "research") window.scrollTo(0, 0); // the research page scrolls to its section
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (route === "research") return <ResearchPage />;
  return route === "new" ? <PlannerPage /> : <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
