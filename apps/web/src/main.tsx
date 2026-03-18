import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles/globals.css";

// StrictMode intentionally omitted — xterm.js uses imperative DOM manipulation
// that breaks on StrictMode's double-mount/unmount cycle.
createRoot(document.getElementById("root")!).render(<App />);
