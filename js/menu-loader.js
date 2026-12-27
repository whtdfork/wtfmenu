// js/menu-loader.js
let db, doc, getDoc, onSnapshot;

// DOM Containers
const menuContainer = document.getElementById("dynamicMenuContainer");
const pageNavWrap = document.getElementById("menuPageNavWrap");
const pageNav = document.getElementById("menuPageNav");
const pageCounter = document.getElementById("menuPageCounter");

// Lightbox elements
const lightbox = document.getElementById("menuLightbox");
const lightboxStage = document.getElementById("lightboxStage");
const lightboxImg = document.getElementById("lightboxImage");
const lightboxLoading = document.getElementById("lightboxLoading");
const lightboxTitle = document.getElementById("lightboxTitle");
const lightboxCounter = document.getElementById("lightboxCounter");
const lightboxZoomLabel = document.getElementById("lightboxZoomLevel");
const lightboxPrev = document.getElementById("lightboxPrev");
const lightboxNext = document.getElementById("lightboxNext");
const lightboxClose = document.getElementById("lightboxClose");
const lightboxZoomIn = document.getElementById("lightboxZoomIn");
const lightboxZoomOut = document.getElementById("lightboxZoomOut");
const lightboxZoomReset = document.getElementById("lightboxZoomReset");

// Cache state
let renderedPageIds = "";
let currentPages = [];
let activeLightboxIndex = 0;
let zoomScale = 1;
let scrollSpyObserver = null;

const legacyMenuImages = [
    { id: "fallback_1", title: "Cover", url: "images/menu/1_cover.JPG" },
    { id: "fallback_2", title: "Pizzas, Sandwiches & Burgers", url: "images/menu/2_pizza_menu.JPG" },
    { id: "fallback_3", title: "Momos & Starters", url: "images/menu/3_momos.JPG" },
    { id: "fallback_4", title: "Drinks & Shakes", url: "images/menu/4_drinks.JPG" },
    { id: "fallback_5", title: "Desserts", url: "images/menu/5_desserts.JPG" },
    { id: "fallback_6", title: "Garlic Bread & Sides", url: "images/menu/6_garlic_bread.JPG" },
    { id: "fallback_7", title: "Thank You", url: "images/menu/7_thank_you.JPG" }
];

function hidePageLoader() {
    const pageLoader = document.getElementById("pageLoader");
    if (pageLoader) {
        pageLoader.classList.add("hidden");
    }
}

function applyLegacyFallback(image, page, index) {
    const fallback = legacyMenuImages[index];
    if (!fallback || image.dataset.legacyFallbackApplied === "true") return;

    image.dataset.legacyFallbackApplied = "true";
    image.src = fallback.url;
    if (currentPages[index]) {
        currentPages[index].resolvedUrl = fallback.url;
    }
    console.warn(`// Menu image unavailable for ${page.id}; using local fallback.`);
}

// ---------- Live Announcement Sync ----------
async function syncOfferBanner() {
    try {
        const snap = await getDoc(doc(db, "settings", "site_settings"));
        if (snap.exists() && snap.data()?.announcement) {
            const banner = document.getElementById("menuOfferBanner");
            if (banner) {
                banner.textContent = snap.data().announcement;
                banner.classList.add("has-offer");
            }
        }
    } catch (error) {
        console.warn("// Menu Page: Using local offer announcement.", error);
    }
}

// ---------- Lightbox & Zoom Controls ----------
function applyZoom(scale) {
    zoomScale = Math.min(2.75, Math.max(1, Number(scale.toFixed(2))));
    if (lightboxZoomLabel) {
        lightboxZoomLabel.textContent = `${Math.round(zoomScale * 100)}%`;
    }
    if (!lightboxStage || !lightboxImg) return;

    if (zoomScale <= 1.01) {
        lightboxStage.classList.remove("is-zoomed");
        lightboxImg.style.width = "";
    } else {
        lightboxStage.classList.add("is-zoomed");
        const baseWidth = Math.min(window.innerWidth - 48, 900);
        lightboxImg.style.width = `${Math.round(baseWidth * zoomScale)}px`;
    }
}

function updateLightboxSlide(index) {
    if (!currentPages.length) return;
    activeLightboxIndex = Math.max(0, Math.min(currentPages.length - 1, index));
    const page = currentPages[activeLightboxIndex];
    const displayImg = menuContainer?.querySelector(`img[data-page="${activeLightboxIndex + 1}"]`) || document.getElementById(page.id);
    const loadedDisplaySrc =
        displayImg && displayImg.complete && displayImg.naturalWidth > 0
            ? (displayImg.currentSrc || displayImg.src)
            : "";
    const src = page.resolvedUrl || loadedDisplaySrc || page.url;

    if (lightboxImg) {
        const expectedSrc = src;
        lightboxImg.alt = page.title || `Menu Page ${activeLightboxIndex + 1}`;
        lightboxImg.onload = () => {
            if (lightboxLoading) lightboxLoading.hidden = true;
            lightboxImg.style.opacity = "1";
        };
        lightboxImg.onerror = () => {
            const fallback = legacyMenuImages[activeLightboxIndex];
            if (fallback && lightboxImg.dataset.fallbackSrc !== fallback.url) {
                lightboxImg.dataset.fallbackSrc = fallback.url;
                lightboxImg.src = fallback.url;
            } else if (lightboxLoading) {
                lightboxLoading.hidden = true;
            }
        };
        lightboxImg.dataset.fallbackSrc = "";
        if (lightboxLoading) lightboxLoading.hidden = false;
        lightboxImg.style.opacity = "0";
        lightboxImg.src = expectedSrc;
        if (lightboxImg.complete && lightboxImg.naturalWidth > 0) {
            if (lightboxLoading) lightboxLoading.hidden = true;
            lightboxImg.style.opacity = "1";
        }
    }
    if (lightboxTitle) {
        lightboxTitle.textContent = page.title || `Menu Page ${activeLightboxIndex + 1}`;
    }
    if (lightboxCounter) {
        lightboxCounter.textContent = `${activeLightboxIndex + 1} / ${currentPages.length}`;
    }
    if (lightboxPrev) lightboxPrev.disabled = activeLightboxIndex === 0;
    if (lightboxNext) lightboxNext.disabled = activeLightboxIndex === currentPages.length - 1;

    applyZoom(1);
    if (lightboxStage) {
        lightboxStage.scrollTop = 0;
        lightboxStage.scrollLeft = 0;
    }
}

function openLightbox(index) {
    if (!lightbox || !currentPages.length) return;
    updateLightboxSlide(index);
    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
}

function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    applyZoom(1);
    const drawer = document.getElementById("dropdownDrawer");
    if (!drawer?.classList.contains("active")) {
        document.body.style.overflow = "";
    }
}

function initLightboxEvents() {
    if (!lightbox) return;

    lightboxClose?.addEventListener("click", closeLightbox);
    lightboxPrev?.addEventListener("click", () => updateLightboxSlide(activeLightboxIndex - 1));
    lightboxNext?.addEventListener("click", () => updateLightboxSlide(activeLightboxIndex + 1));
    lightboxZoomIn?.addEventListener("click", () => applyZoom(zoomScale + 0.4));
    lightboxZoomOut?.addEventListener("click", () => applyZoom(zoomScale - 0.4));
    lightboxZoomReset?.addEventListener("click", () => applyZoom(1));

    lightboxImg?.addEventListener("click", (e) => {
        e.stopPropagation();
        applyZoom(zoomScale > 1.05 ? 1 : 1.75);
    });

    lightboxStage?.addEventListener("click", (e) => {
        if (e.target === lightboxStage) {
            closeLightbox();
        }
    });

    window.addEventListener("keydown", (e) => {
        if (lightbox.hidden) return;
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowRight") updateLightboxSlide(activeLightboxIndex + 1);
        else if (e.key === "ArrowLeft") updateLightboxSlide(activeLightboxIndex - 1);
        else if (e.key === "+" || e.key === "=") applyZoom(zoomScale + 0.4);
        else if (e.key === "-") applyZoom(zoomScale - 0.4);
        else if (e.key === "0") applyZoom(1);
    });
}

// ---------- Sticky Page Jump Bar & Scroll Spy ----------
let lastActivePillIndex = -1;
let scrollSpyBound = false;
let scrollSpyRaf = null;

function setActivePill(activeIndex, scrollPillIntoView = false) {
    if (!pageNav || activeIndex === lastActivePillIndex) return;
    lastActivePillIndex = activeIndex;
    const pills = pageNav.querySelectorAll(".page-pill");
    pills.forEach((pill, i) => {
        const isCurrent = i === activeIndex;
        pill.classList.toggle("is-active", isCurrent);
        if (isCurrent && scrollPillIntoView) {
            pill.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        }
    });
    if (pageCounter && currentPages.length > 0) {
        pageCounter.textContent = `${activeIndex + 1} / ${currentPages.length}`;
    }
}

function updateActivePageFromScroll() {
    scrollSpyRaf = null;
    if (!currentPages.length) return;
    const stickyOffset = 165;
    let bestIndex = 0;

    for (let i = 0; i < currentPages.length; i++) {
        const sheet = document.getElementById(`sheet-${currentPages[i].id}`);
        if (!sheet) continue;
        const rect = sheet.getBoundingClientRect();
        if (rect.top <= stickyOffset) {
            bestIndex = i;
        } else {
            break;
        }
    }
    setActivePill(bestIndex, true);
}

function renderPageNav(pages) {
    if (!pageNavWrap || !pageNav) return;

    if (pages.length <= 1) {
        pageNavWrap.hidden = true;
        return;
    }

    pageNavWrap.hidden = false;
    pageNav.innerHTML = "";
    lastActivePillIndex = -1;

    pages.forEach((page, index) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `page-pill${index === 0 ? " is-active" : ""}`;
        btn.textContent = page.title ? `${index + 1}. ${page.title}` : `Page ${index + 1}`;
        btn.addEventListener("click", () => {
            const targetSheet = document.getElementById(`sheet-${page.id}`);
            if (targetSheet) {
                targetSheet.scrollIntoView({ behavior: "smooth", block: "start" });
            }
            setActivePill(index, true);
        });
        pageNav.appendChild(btn);
    });

    if (pageCounter) {
        pageCounter.textContent = `1 / ${pages.length}`;
    }

    if (!scrollSpyBound) {
        scrollSpyBound = true;
        window.addEventListener(
            "scroll",
            () => {
                if (scrollSpyRaf === null) {
                    scrollSpyRaf = window.requestAnimationFrame(updateActivePageFromScroll);
                }
            },
            { passive: true }
        );
    }

    updateActivePageFromScroll();
}

// Track recent Moments overlay dismissals to prevent mobile ghost click-through into lightbox
let momentDismissedAt = 0;
document.addEventListener(
    "click",
    (e) => {
        if (e.target.closest?.(".moment-overlay")) {
            momentDismissedAt = Date.now();
        }
    },
    true
);

// ---------- Render Menu Pages ----------
function renderPages(activePages) {
    if (!menuContainer) return;

    const currentFootprint = activePages.map(p => `${p.id}_${p.url}_${p.title || ""}`).join("|");
    if (currentFootprint === renderedPageIds) {
        return;
    }

    currentPages = activePages.map((p) => ({ ...p }));

    const loadingBox = document.getElementById("menuLoading");
    if (loadingBox) loadingBox.remove();
    hidePageLoader();

    menuContainer.innerHTML = "";

    activePages.forEach((page, index) => {
        const friendlyIndex = String(index + 1);
        const paddedNumber = String(index + 1).padStart(2, "0");
        const pageLabel = page.title || `Menu Page ${friendlyIndex}`;

        const sheet = document.createElement("article");
        sheet.className = "menu-sheet";
        sheet.id = `sheet-${page.id}`;
        sheet.dataset.sheetIndex = String(index);

        const bar = document.createElement("div");
        bar.className = "menu-sheet-bar";
        const label = document.createElement("span");
        label.className = "menu-sheet-label";
        const number = document.createElement("span");
        number.className = "menu-sheet-index";
        number.textContent = paddedNumber;
        const title = document.createElement("span");
        title.textContent = pageLabel;
        label.appendChild(number);
        label.appendChild(title);
        bar.appendChild(label);

        const zoomBtn = document.createElement("button");
        zoomBtn.type = "button";
        zoomBtn.className = "menu-zoom-trigger";
        zoomBtn.setAttribute("aria-label", `Zoom ${pageLabel}`);
        zoomBtn.innerHTML = `
            <svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            <span>Zoom</span>
        `;
        zoomBtn.addEventListener("click", () => {
            if (Date.now() - momentDismissedAt < 450) return;
            openLightbox(index);
        });
        bar.appendChild(zoomBtn);

        const frame = document.createElement("div");
        frame.className = "menu-sheet-frame";
        frame.addEventListener("click", () => {
            if (Date.now() - momentDismissedAt < 450) return;
            openLightbox(index);
        });

        const img = document.createElement("img");
        img.id = page.id;
        img.className = "menu-image";
        img.src = page.url;
        img.alt = pageLabel;
        img.onerror = () => applyLegacyFallback(img, page, index);
        img.dataset.page = friendlyIndex;
        img.dataset.pageId = page.id;
        if (page.title) img.dataset.pageTitle = page.title;
        img.loading = index === 0 ? "eager" : "lazy";

        frame.appendChild(img);
        sheet.appendChild(bar);
        sheet.appendChild(frame);
        menuContainer.appendChild(sheet);
    });

    renderedPageIds = currentFootprint;
    renderPageNav(activePages);
}

// ---------- Real-time Firestore Listener with Graceful Fallback ----------
function listenForMenuUpdates() {
    if (!menuContainer) {
        console.error("// Error: Dynamic menu container (#dynamicMenuContainer) not found.");
        return;
    }

    const menuDocRef = doc(db, "menu", "dynamic_cards");

    onSnapshot(menuDocRef, (docSnap) => {
        clearTimeout(fallbackTimer);

        if (docSnap.exists() && Array.isArray(docSnap.data().pages)) {
            const activePages = docSnap.data().pages
                .filter(page => page && typeof page.id === "string" && page.id.trim()
                    && typeof page.url === "string" && page.url.trim())
                .map(page => ({
                    ...page,
                    title: typeof page.title === "string" ? page.title : "",
                    order: typeof page.order === "number" && Number.isFinite(page.order) ? page.order : 0
                }))
                .sort((a, b) => a.order - b.order);

            if (activePages.length === 0) {
                renderPages(legacyMenuImages);
                return;
            }

            console.log(`// Rendering ${activePages.length} pages instantly to DOM.`);
            renderPages(activePages);
        } else {
            renderPages(legacyMenuImages);
        }
    }, (error) => {
        clearTimeout(fallbackTimer);
        console.error("// Error fetching live menu updates; using local fallback:", error);
        renderPages(legacyMenuImages);
    });
}

// Start independently of the Firebase SDK and of DOMContentLoaded timing.
const fallbackTimer = setTimeout(() => renderPages(legacyMenuImages), 1500);
initLightboxEvents();
async function startLiveMenu() {
    const [config, store] = await Promise.all([
        import("./firebase-config.js"),
        import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js")
    ]);
    db = config.db;
    ({ doc, getDoc, onSnapshot } = store);
    syncOfferBanner();
    listenForMenuUpdates();
}
startLiveMenu().catch(() => {
    clearTimeout(fallbackTimer);
    renderPages(legacyMenuImages);
});
