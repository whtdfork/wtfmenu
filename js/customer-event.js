import { settings } from "../order/settings.js";
import { appHeaders } from "../order/check.js";
// Keys and config
const SESSION_ID_KEY = "whtdfork.customerSessionId";
const MENU_OPEN_KEY = "whtdfork.menuOpenRecorded";
const PAGE_VIEW_KEY_PREFIX = "whtdfork.pageView:"; // prefix + page

const DEFAULT_PAGE = "index";
const DEFAULT_SOURCE = "website";

function safeSessionStorageGet(key) {
    try {
        return window.sessionStorage.getItem(key);
    } catch (error) {
        console.error("// TRACKER sessionStorage read failed:", error);
        return null;
    }
}

function safeSessionStorageSet(key, value) {
    try {
        window.sessionStorage.setItem(key, value);
    } catch (error) {
        console.error("// TRACKER sessionStorage write failed:", error);
    }
}

function generateSessionId() {
    const existing = safeSessionStorageGet(SESSION_ID_KEY);
    if (existing) return existing;
    let id = null;
    try {
        if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
            id = crypto.randomUUID();
        }
    } catch (e) {
        // fallthrough
    }
    if (!id) {
        const randomPart = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).substring(1);
        id = `${Date.now()}-${randomPart()}-${randomPart()}`;
    }
    safeSessionStorageSet(SESSION_ID_KEY, id);
    return id;
}

function trackAnalyticsEvent(name, params = {}) {
    try {
        if (typeof window.gtag === "function") {
            window.gtag("event", name, Object.assign({
                event_category: "customer_interaction",
                page: DEFAULT_PAGE
            }, params));
        }
    } catch (error) {
        console.error("// TRACKER GA tracking failed:", error);
    }
}

async function sendEventToFirestore(eventType, extra = {}) {
    if (!settings.endpoint || !settings.appCheckKey) return "analytics-only";
    try {
        const response = await fetch(settings.endpoint.replace(/\/orders$/, "/events"), {
            method: "POST",
            headers: { "Content-Type": "application/json", ...await appHeaders() },
            body: JSON.stringify({ eventType, sessionId: generateSessionId(), pageViewed: extra.pageViewed }),
            signal: AbortSignal.timeout(6000),
        });
        return response.ok ? "recorded" : null;
    } catch {
        return null;
    }
}

async function createMenuOpenIfNeeded() {
    const already = safeSessionStorageGet(MENU_OPEN_KEY);
    if (already) return;
    const id = await sendEventToFirestore("MENU_OPEN", { source: DEFAULT_SOURCE, page: DEFAULT_PAGE });
    if (id) {
        safeSessionStorageSet(MENU_OPEN_KEY, id);
        // Only send GA when the Firestore/session guard allowed the first MENU_OPEN
        trackAnalyticsEvent("menu_open", { event_label: DEFAULT_PAGE });
    }
}

function setupPageImageViews() {
    const observed = new WeakSet();
    const obs = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const el = entry.target;
                // Prefer a friendly page index if set by the loader, but also capture raw page id/title
                const pageViewed = el.dataset.page || (el.id ? String(el.id) : null) || el.alt || "unknown";
                const pageId = el.dataset.pageId || el.id || null;
                const pageTitle = el.dataset.pageTitle || el.alt || null;
                const key = PAGE_VIEW_KEY_PREFIX + pageViewed;
                // Use sessionStorage key to guard both Firestore and GA4: send only once per session per page
                if (safeSessionStorageGet(key)) return;

                // perform Firestore write and only on success set session key and send GA
                (async () => {
                    try {
                        const extraPayload = { pageViewed: pageViewed, pageId: pageId, pageTitle: pageTitle, page: pageViewed };
                        // if pageViewed is a numeric string, provide pageIndex for admin convenience
                        if (pageViewed && !isNaN(Number(pageViewed))) {
                            extraPayload.pageIndex = Number(pageViewed);
                        }
                        const id = await sendEventToFirestore("MENU_PAGE_VIEW", extraPayload);
                        if (id) {
                            safeSessionStorageSet(key, id);
                            trackAnalyticsEvent("menu_page_view", { page: pageViewed });
                        }
                    } catch (e) {
                        console.error("// TRACKER MENU_PAGE_VIEW failed:", e);
                    }
                })();
            }
        });
    }, { threshold: 0.5 });

    function observeImage(el) {
        if (!el || !(el instanceof Element)) return;
        if (observed.has(el)) return;
        // ensure a stable page id
        if (!el.dataset.page) el.dataset.page = el.id || String(Math.floor(Math.random() * 1e9));
        obs.observe(el);
        observed.add(el);
    }

    // Observe existing images
    document.querySelectorAll('.menu-image').forEach(el => observeImage(el));

    // Watch for images added dynamically under #dynamicMenuContainer or the main container
    const container = document.getElementById('dynamicMenuContainer') || document.querySelector('.menu-container') || document.body;
    try {
        const mo = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'childList' && m.addedNodes && m.addedNodes.length) {
                    m.addedNodes.forEach(node => {
                        if (!(node instanceof Element)) return;
                        if (node.matches && node.matches('.menu-image')) {
                            observeImage(node);
                        }
                        // If container appends images inside wrappers, query inside
                        node.querySelectorAll && node.querySelectorAll('.menu-image').forEach(el => observeImage(el));
                    });
                }
            }
        });
        mo.observe(container, { childList: true, subtree: true });
    } catch (e) {
        // MutationObserver unsupported? still okay — existing images handled above
        console.error("// TRACKER MutationObserver init failed:", e);
    }
}

function setupScrollTracking() {
    let lastSent = 0;
    window.addEventListener("scroll", () => {
        const now = Date.now();
        if (now - lastSent < 5000) return; // throttle to 5s
        lastSent = now;
        const scY = window.scrollY || window.pageYOffset || 0;
        // Only send scroll analytics to GA4 (do NOT write scroll events to Firestore)
        trackAnalyticsEvent("menu_scroll", { scrollY: Math.round(scY) });
    }, { passive: true });
}

function setupClickTracking() {
    // Use delegated listener so elements added later are also tracked
    const idToEvent = {
        menuWhatsapp: "WHATSAPP_CLICK",
        menuInstagram: "INSTAGRAM_CLICK",
        menuFacebook: "FACEBOOK_CLICK",
        menuYoutube: "YOUTUBE_CLICK",
        menuMap: "MAP_CLICK"
    };

    document.addEventListener('click', (ev) => {
        try {
            const btn = ev.target.closest && ev.target.closest(Object.keys(idToEvent).map(id => `#${id}`).join(','));
            if (!btn) return;
            const id = btn.id;
            const eventName = idToEvent[id];
            if (!eventName) return;
            // Firestore write for important application events
            sendEventToFirestore(eventName, { elementId: id });
            // GA event
            trackAnalyticsEvent(eventName.toLowerCase(), { element: id });
        } catch (e) {
            console.error("// TRACKER click handling failed:", e);
        }
    }, { passive: true });
}

function setupMenuItemViewTracking() {
    // Placeholder: if you later add structured menu items, attach listeners here.
}

function initTracker() {
    try {
        createMenuOpenIfNeeded();
        setupPageImageViews();
        setupScrollTracking();
        setupClickTracking();
        setupMenuItemViewTracking();
    } catch (error) {
        console.error("// TRACKER init failed:", error);
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTracker);
} else {
    initTracker();
}

