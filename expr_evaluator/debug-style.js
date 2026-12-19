import stylesheetUrl from "./debug.css";

const stylesheet = document.createElement("link");
stylesheet.rel = "stylesheet";
stylesheet.href = stylesheetUrl;
document.head.append(stylesheet);
