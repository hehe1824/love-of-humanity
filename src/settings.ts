import "./settings.css";
import { getCurrentWindow } from "@tauri-apps/api/window";

const currentWindow = getCurrentWindow();
const navItems = Array.from(document.querySelectorAll<HTMLButtonElement>(".nav-item"));
const panels = Array.from(document.querySelectorAll<HTMLElement>(".panel"));
const sectionIndex = document.getElementById("section-index");

navItems.forEach((item, index) => {
  item.addEventListener("click", () => {
    const target = item.dataset.panel;
    if (!target) return;

    navItems.forEach((nav) => nav.classList.toggle("active", nav === item));
    panels.forEach((panel) => {
      const active = panel.id === `panel-${target}`;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
    if (sectionIndex) sectionIndex.textContent = String(index + 1).padStart(2, "0");
  });
});

document.getElementById("minimize")?.addEventListener("click", () => {
  void currentWindow.minimize();
});

document.getElementById("close")?.addEventListener("click", () => {
  void currentWindow.hide();
});

void currentWindow.onCloseRequested((event) => {
  event.preventDefault();
  void currentWindow.hide();
});
