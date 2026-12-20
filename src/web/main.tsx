import { App } from "@/web/App";
import { createRoot } from "react-dom/client";
import "@/web/style.css";
const root = document.getElementById("root");
if (!root) throw new Error("Root element was not found");
createRoot(root).render(<App />);
