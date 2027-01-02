/** The address the app serves the page at, which it writes into the HTML. */
export const at = () => document.getElementById("root")?.dataset.at ?? "/app";
