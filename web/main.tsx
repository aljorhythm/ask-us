import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import "../app/theme.css";
import { Inbox } from "./inbox.tsx";
import "./inbox.css";

z.config({ jitless: true }); // otherwise zod tries to make code from text, which the page's rules forbid
const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root");
createRoot(root).render(<StrictMode><Inbox /></StrictMode>);
