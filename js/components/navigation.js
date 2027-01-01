// js/components/navigation.js

import { loadFirebaseFiles } from "./firebase-files.js";
import { loadMomentsMedia } from "./moments-media.js";

export function initNavigation() {
    const navItems = document.querySelectorAll(".nav-item");
    const tabContents = document.querySelectorAll(".tab-content");
    const pageTitle = document.getElementById("pageTitle");
    const sidebar = document.getElementById("adminSidebar");
    const scrim = document.getElementById("adminSidebarScrim");
    const openSidebarBtn = document.getElementById("openSidebarBtn");
    const closeSidebarBtn = document.getElementById("closeSidebarBtn");

    const closeSidebar = () => {
        sidebar?.classList.remove("is-open");
        scrim?.classList.remove("is-open");
    };

    const openSidebar = () => {
        sidebar?.classList.add("is-open");
        scrim?.classList.add("is-open");
    };

    openSidebarBtn?.addEventListener("click", openSidebar);
    closeSidebarBtn?.addEventListener("click", closeSidebar);
    scrim?.addEventListener("click", closeSidebar);

    const switchTab = (targetTab) => {
        if (!targetTab) return;

        navItems.forEach((btn) => {
            btn.classList.toggle("active", btn.getAttribute("data-tab") === targetTab);
        });
        tabContents.forEach((content) => content.classList.remove("active"));

        const activeTabContent = document.getElementById(`tab-${targetTab}`);
        if (activeTabContent) {
            activeTabContent.classList.add("active");
        }

        document.dispatchEvent(new CustomEvent("studio-tab", {detail: targetTab}));
        if (pageTitle) {
            switch (targetTab) {
                case "admin-home":
                    pageTitle.textContent = "Dashboard";
                    break;
                case "staff-management":
                    pageTitle.textContent = "Staff Management";
                    break;
                case "menu-images":
                    pageTitle.textContent = "Menu Images";
                    break;
                case "today-offer":
                    pageTitle.textContent = "Today's Offer";
                    break;
                case "restaurant-info":
                    pageTitle.textContent = "Restaurant Info";
                    break;
                case "moments":
                    pageTitle.textContent = "Moments";
                    break;
                case "moments-media":
                    pageTitle.textContent = "Moments Media";
                    break;
                case "gallery":
                    pageTitle.textContent = "Gallery";
                    break;
                case "opening-hours":
                    pageTitle.textContent = "Opening Hours";
                    break;
                case "firebase-files":
                    pageTitle.textContent = "Firebase Files";
                    break;
                default:
                    pageTitle.textContent = "Admin Panel";
            }
        }

        if (targetTab === "moments-media") {
            loadMomentsMedia();
        }
        if (targetTab === "firebase-files") {
            loadFirebaseFiles();
        }

        closeSidebar();
    };

    navItems.forEach((button) => {
        button.addEventListener("click", () => {
            switchTab(button.getAttribute("data-tab"));
        });
    });

    // Wire Dashboard quick shortcut buttons (e.g. "Manage Menu Images", "Update Offer")
    document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
            switchTab(btn.getAttribute("data-jump-tab"));
        });
    });
}