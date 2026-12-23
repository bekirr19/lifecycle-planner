import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { WorkspaceApp, WorkspaceMode } from "./WorkspaceApp";
import "./styles.css";

type Route = "planner" | "research" | "classic";

/** Hash router: "#/research" opens the Research & Model Lab, "#/classic" keeps the archive page. */
function readRoute(): Route {
  const hash = window.location.hash;
  if (hash.startsWith("#/classic")) return "classic";
  if (hash.startsWith("#/research")) return "research";
  return "planner";
}

function Root() {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function navigateMode(next: WorkspaceMode) {
    const targetHash = next === "research" ? "#/research" : "#/";
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setRoute(next);
    window.scrollTo(0, 0);
  }

  if (route === "classic") {
    return <App />;
  }
  return <WorkspaceApp mode={route} onChangeMode={navigateMode} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
