import "./components/staff-management.js";
// js/admin.js

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { initAuth } from "./components/auth.js";
import { initNavigation } from "./components/navigation.js";
import { loadDynamicMenu } from "./components/dynamic-menu.js";
import { setupImageModal } from "./components/modal.js";
import { initFirebaseFileUpload, loadFirebaseFiles } from "./components/firebase-files.js";
import { initMomentsMediaUpload, loadMomentsMedia } from "./components/moments-media.js";
import { initMomentsMediaPicker } from "./components/moments-media-picker.js";
import { doc, getDoc, setDoc, collection, getDocs, query, where, serverTimestamp, Timestamp, orderBy, limit, startAfter } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import "./moments.js";

function setAdminLoader(show, message = "Loading...") {
    const loader = document.getElementById("adminLoader");
    const text = document.getElementById("adminLoaderText");
    if (!loader) return;
    if (text) text.textContent = message;
    loader.classList.toggle("hidden", !show);
    loader.setAttribute("aria-busy", show ? "true" : "false");
}

window.showAdminLoader = (message = "Loading...") => setAdminLoader(true, message);
window.hideAdminLoader = () => setAdminLoader(false);

let currentSiteSettings = null;

async function loadExistingImages() {}
async function loadMoments() {}

async function loadSiteSettings() {
    const defaultSettings = window.SITE_CONFIG || {};
    try {
        const settingsDoc = await getDoc(doc(db, "settings", "site_settings"));
        if (settingsDoc.exists()) {
            return { ...defaultSettings, ...settingsDoc.data() };
        }
    } catch (error) {
        console.error("// Admin Error: Could not load site settings from Firestore", error);
    }
    return defaultSettings;
}

function setFormValue(id, value) {
    const element = document.getElementById(id);
    if (element) {
        element.value = value || "";
    }
}

function populateRestaurantInfoForm(settings) {
    setFormValue("siteAddressInput", settings.address);
    setFormValue("sitePhoneInput", settings.phone);
    setFormValue("siteEmailInput", settings.email);
    setFormValue("siteWhatsappInput", settings.whatsappNumber);
    setFormValue("siteMapUrlInput", settings.mapUrl);
    setFormValue("siteInstagramInput", settings.socials?.Instagram);
    setFormValue("siteFacebookInput", settings.socials?.Facebook);
    setFormValue("siteYoutubeInput", settings.socials?.YouTube);
}

function populateTodayOfferForm(settings) {
    setFormValue("todayOfferAnnouncementInput", settings.announcement);
}

function formatTimestamp(value) {
    if (!value) return "Not available";
    if (value?.toDate) {
        return new Date(value.toDate()).toLocaleString();
    }
    if (typeof value === "string") {
        return value;
    }
    return new Date(value).toLocaleString();
}

function renderDashboard(settings, menuCount = 0, activeMomentCount = 0) {
    const offerText = settings.announcement || "No offer set yet.";
    const dashboardOffer = document.getElementById("dashboardOfferText");
    const menuCountEl = document.getElementById("dashboardMenuPagesCount");
    const activeMomentEl = document.getElementById("dashboardActiveMomentsCount");
    const lastUpdatedEl = document.getElementById("dashboardLastUpdated");

    if (menuCountEl) menuCountEl.textContent = String(menuCount);
    if (activeMomentEl) activeMomentEl.textContent = String(activeMomentCount);
    if (dashboardOffer) dashboardOffer.textContent = offerText;
    if (lastUpdatedEl) lastUpdatedEl.textContent = formatTimestamp(settings.lastUpdated);
}

function analyticsText(value) {
    return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
const eventPages = [];
function eventsSince(date) {
    return eventPages.filter(row => !date || row.data().createdAt?.toMillis() >= date.getTime());
}
async function refreshDashboard() {
    const menuDoc = await getDoc(doc(db, "menu", "dynamic_cards"));
    const menuCount = menuDoc.exists() && Array.isArray(menuDoc.data()?.pages) ? menuDoc.data().pages.length : 0;

    const activeQuery = query(collection(db, "moments"), where("isActive", "==", true));
    const snapshot = await getDocs(activeQuery);
    const activeMomentCount = snapshot.size;

    renderDashboard(currentSiteSettings || {}, menuCount, activeMomentCount);
    const load = document.getElementById("loadEvents");
    const progress = document.getElementById("eventProgress");
    load.onclick = async () => {
        if (load.disabled) return;
        load.disabled = true;
        try {
            const cursor = eventPages.at(-1);
            const page = await getDocs(query(collection(db, "customerEvents"),
                orderBy("createdAt", "desc"), ...(cursor ? [startAfter(cursor)] : []), limit(100)));
            eventPages.push(...page.docs);
            await loadCustomerEventsStats();
            if (detailedDiv.style.display !== 'none') await loadDetailedAnalytics();
            document.getElementById("dashboardStats").style.display = "";
            progress.textContent = eventPages.length + (page.size === 100 ? " newest events · partial totals" : " events · complete");
            load.textContent = "Load 100 older events";
            load.hidden = page.size < 100;
        } catch {
            progress.textContent = "Analytics unavailable. Try again.";
        } finally { load.disabled = false; }
    };

    // wire up detailed analytics button (lazy load)
    const showBtn = document.getElementById('showDetailedBtn');
    const hideBtn = document.getElementById('hideDetailedBtn');
    const detailedDiv = document.getElementById('detailedAnalytics');
    if (showBtn) {
        showBtn.addEventListener('click', async () => {
            showBtn.style.display = 'none';
            if (hideBtn) hideBtn.style.display = '';
            if (detailedDiv) detailedDiv.style.display = '';
            await loadDetailedAnalytics();
        });
    }
    if (hideBtn) {
        hideBtn.addEventListener('click', () => {
            hideBtn.style.display = 'none';
            if (showBtn) showBtn.style.display = '';
            if (detailedDiv) detailedDiv.style.display = 'none';
        });
    }
}

// Fetch detailed analytics on demand
async function loadDetailedAnalytics() {
    // Last 7 days
    const now = new Date();
    const last7 = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);

    const statsLast7 = await fetchEventTotalsSince(Timestamp.fromDate(last7));
    const statsMonth = await fetchEventTotalsSince(Timestamp.fromDate(monthStart));
    const statsYear = await fetchEventTotalsSince(Timestamp.fromDate(yearStart));
    const statsAll = await fetchEventTotalsSince(null); // all time

    const setDetail = (containerId, stats, label) => {
        const el = document.getElementById(containerId);
        if (!el) return;
        el.innerHTML = `<strong>${analyticsText(label)}</strong><div>Visitors: ${stats.visitors}</div><div>Unique Sessions: ${stats.sessions}</div><div>Page Views: ${stats.pageViews}</div><div>Other Events: ${stats.otherEvents}</div>`;
    };

    setDetail('detailedLast7', statsLast7, 'Last 7 days');
    setDetail('detailedMonthly', statsMonth, 'This Month');
    setDetail('detailedYearly', statsYear, 'This Year');
    setDetail('detailedAllTime', statsAll, 'All Time');
}

async function fetchEventTotalsSince(sinceTimestamp) {
    const snap = eventsSince(sinceTimestamp?.toDate());
    const totals = { visitors: 0, pageViews: 0, sessions: new Set(), otherEvents: 0 };
    snap.forEach(docSnap => {
        const d = docSnap.data();
        const type = d.eventType || '';
        if (type === 'MENU_OPEN') totals.visitors += 1;
        else if (type === 'MENU_PAGE_VIEW') totals.pageViews += 1;
        else totals.otherEvents += 1;
        if (d.sessionId) totals.sessions.add(d.sessionId);
    });
    return { visitors: totals.visitors, pageViews: totals.pageViews, sessions: totals.sessions.size, otherEvents: totals.otherEvents };
}

function clearElement(id) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = "";
}

async function loadCustomerEventsStats() {
    // Summary: Today (local midnight -> now) and Current Month (1st day -> now)
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

    const todaySnap = eventsSince(todayStart);
    const monthSnap = eventsSince(monthStart);
    const totals = { visitors: 0, pageViews: 0, sessions: new Set(), byEvent: {}, byPage: {}, byDeviceType: {}, byOS: {}, byBrand: {}, byBrowser: {}, byScreen: {}, deviceHierarchy: { Phone: { total: 0, os: {} }, Computer: { total: 0, os: {} }, Other: { total: 0, os: {} } } };
    const recent = [];

    todaySnap.forEach(docSnap => {
        const d = docSnap.data();
        const type = d.eventType || "unknown";
        totals.byEvent[type] = (totals.byEvent[type] || 0) + 1;
        if (type === "MENU_OPEN") totals.visitors += 1;
        if (type === "MENU_PAGE_VIEW") {
            totals.pageViews += 1;
            const page = d.pageViewed || d.page || "unknown";
            totals.byPage[page] = (totals.byPage[page] || 0) + 1;
        }
        if (d.sessionId) totals.sessions.add(d.sessionId);
        const dtype = d.deviceType || 'Unknown';
        const dos = d.deviceOS || 'Unknown';
        const dbrand = d.deviceBrand || d.brand || 'Unknown';
        const dbrowser = d.browser || 'Unknown';
        const screenKey = (d.screenWidth && d.screenHeight) ? `${d.screenWidth}x${d.screenHeight}` : 'Unknown';
        // Build hierarchical device breakdown: Phone | Computer | Other
        let primaryDevice = 'Other';
        const dtypeKey = String(dtype || 'Unknown').toLowerCase();
        if (dtypeKey === 'phone' || dtypeKey === 'tablet') primaryDevice = 'Phone';
        else if (dtypeKey === 'desktop') primaryDevice = 'Computer';
        else primaryDevice = 'Other';

        totals.deviceHierarchy[primaryDevice].total = (totals.deviceHierarchy[primaryDevice].total || 0) + 1;
        const osBucket = totals.deviceHierarchy[primaryDevice].os;
        const osKey = dos || 'Unknown OS';
        if (!osBucket[osKey]) osBucket[osKey] = { total: 0, brands: {} };
        osBucket[osKey].total += 1;
        const brandKey = dbrand || 'Unknown Brand';
        osBucket[osKey].brands[brandKey] = (osBucket[osKey].brands[brandKey] || 0) + 1;

        // Also keep flat summaries for legacy views
        totals.byDeviceType[dtype] = (totals.byDeviceType[dtype] || 0) + 1;
        totals.byOS[dos] = (totals.byOS[dos] || 0) + 1;
        totals.byBrand[dbrand] = (totals.byBrand[dbrand] || 0) + 1;
        totals.byBrowser[dbrowser] = (totals.byBrowser[dbrowser] || 0) + 1;
        totals.byScreen[screenKey] = (totals.byScreen[screenKey] || 0) + 1;
        recent.push({ id: docSnap.id, ...d });
    });

    // Month stats separately
    const monthTotals = { visitors: 0, pageViews: 0, sessions: new Set() };
    monthSnap.forEach(docSnap => {
        const d = docSnap.data();
        const type = d.eventType || "unknown";
        if (type === "MENU_OPEN") monthTotals.visitors += 1;
        if (type === "MENU_PAGE_VIEW") monthTotals.pageViews += 1;
        if (d.sessionId) monthTotals.sessions.add(d.sessionId);
    });

    // Render summary stats
    const visitorsEl = document.getElementById("statVisitorsToday");
    const sessionsEl = document.getElementById("statUniqueSessions");
    const pageViewsEl = document.getElementById("statPageViews");
    if (visitorsEl) visitorsEl.textContent = String(totals.visitors);
    if (sessionsEl) sessionsEl.textContent = String(totals.sessions.size);
    if (pageViewsEl) pageViewsEl.textContent = String(totals.pageViews);

    // Month summary
    const visitorsMonthEl = document.getElementById("statVisitorsMonth");
    const sessionsMonthEl = document.getElementById("statUniqueSessionsMonth");
    const pageViewsMonthEl = document.getElementById("statPageViewsMonth");
    if (visitorsMonthEl) visitorsMonthEl.textContent = String(monthTotals.visitors);
    if (sessionsMonthEl) sessionsMonthEl.textContent = String(monthTotals.sessions.size);
    if (pageViewsMonthEl) pageViewsMonthEl.textContent = String(monthTotals.pageViews);

    // Events breakdown
    const eventsBreakdownEl = document.getElementById("eventsBreakdown");
    if (eventsBreakdownEl) {
        eventsBreakdownEl.innerHTML = "";
        Object.keys(totals.byEvent).sort().forEach(evt => {
            const card = document.createElement("div");
            card.style.background = "#f8fafc";
            card.style.padding = "10px";
            card.style.borderRadius = "8px";
            card.style.border = "1px solid #eef2ff";
            card.innerHTML = `<small style=\"color:#64748b;\">${analyticsText(evt)}</small><div style=\"font-weight:700;font-size:1.2rem;\">${analyticsText(totals.byEvent[evt])}</div>`;
            eventsBreakdownEl.appendChild(card);
        });
    }

    // Page views list
    const pageViewsListEl = document.getElementById("pageViewsList");
    if (pageViewsListEl) {
        pageViewsListEl.innerHTML = "";
        const entries = Object.entries(totals.byPage).sort((a,b) => b[1]-a[1]);
        if (entries.length === 0) {
            pageViewsListEl.innerHTML = "<p class=\"muted\">No page views in the last 24 hours.</p>";
        } else {
            entries.forEach(([page, count]) => {
                const row = document.createElement("div");
                row.style.display = "flex";
                row.style.justifyContent = "space-between";
                row.style.padding = "6px 8px";
                row.style.borderBottom = "1px dashed #eef2ff";
                row.innerHTML = `<span>Page ${analyticsText(page)}</span><strong>${count}</strong>`;
                pageViewsListEl.appendChild(row);
            });
        }
    }

    // Recent events (human-friendly compact): time-ago, short session, friendly page, minimal device; click to expand full details
    const recentEl = document.getElementById("recentEventsList");
    if (recentEl) {
        recentEl.innerHTML = "";

        const timeAgo = (d) => {
            if (!d) return '-';
            const dt = (d.toDate ? d.toDate() : new Date(d));
            const diff = Math.floor((Date.now() - dt.getTime()) / 1000);
            if (diff < 60) return `${diff}s ago`;
            if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
            if (diff < 86400) return `${Math.floor(diff/3600)}h ago`;
            return `${Math.floor(diff/86400)}d ago`;
        };

        const prettyPage = (p) => {
            if (!p) return null;
            if (p === 'index' || p === '/' || p === 'home') return 'Home';
            return String(p).replace(/^\//, '');
        };

        const shortSession = (s) => {
            if (!s) return null;
            const parts = String(s).split('-');
            return parts.length ? parts[parts.length-1].slice(-6) : String(s).slice(-6);
        };

        const eventLabel = (type) => {
            if (!type) return 'Event';
            const map = { MENU_OPEN: 'Menu opened', MENU_PAGE_VIEW: 'Page view', MENU_SCAN: 'Menu scan' };
            return map[type] || type.replace(/_/g,' ').toLowerCase().replace(/(^|\s)\w/g, c=>c.toUpperCase());
        };

        recent.slice(0, 200).forEach(evt => {
            const created = evt.createdAt;
            const timeText = timeAgo(created);
            const label = eventLabel(evt.eventType);
            const pageVal = prettyPage(evt.page || evt.pageViewed);
            const sess = shortSession(evt.sessionId);

            const line = document.createElement('div');
            line.style.padding = '8px 6px';
            line.style.borderBottom = '1px solid #f1f5f9';
            line.style.display = 'flex';
            line.style.flexDirection = 'column';

            const top = document.createElement('div');
            top.style.display = 'flex';
            top.style.justifyContent = 'space-between';
            top.style.alignItems = 'center';

            const left = document.createElement('div');
            left.innerHTML = `<strong>${analyticsText(label)}</strong>${pageVal ? ` · <span style="color:#0f172a">${analyticsText(pageVal)}</span>` : ''}`;
            left.style.fontSize = '0.95rem';

            const right = document.createElement('div');
            right.style.color = '#94a3b8';
            right.textContent = timeText + (sess ? ` · s:${sess}` : '');

            top.appendChild(left);
            top.appendChild(right);
            line.appendChild(top);

            // minimal device summary
            const deviceParts = [];
            if (evt.deviceType) deviceParts.push(evt.deviceType);
            else if (evt.deviceOS) deviceParts.push(evt.deviceOS);
            else if (evt.browser) deviceParts.push(evt.browser);
            if (evt.screenWidth && evt.screenHeight) deviceParts.push(`${evt.screenWidth}x${evt.screenHeight}`);
            if (deviceParts.length) {
                const dev = document.createElement('div');
                dev.style.color = '#475569';
                dev.style.fontSize = '0.9rem';
                dev.textContent = deviceParts.join(' · ');
                line.appendChild(dev);
            }

            // expandable details (hidden by default)
            const details = document.createElement('div');
            details.style.display = 'none';
            details.style.marginTop = '6px';
            details.style.color = '#334155';
            details.style.fontSize = '0.85rem';

            const detailRows = [];
            if (evt.userAgent) detailRows.push(`User-Agent: ${evt.userAgent}`);
            if (evt.deviceBrand) detailRows.push(`Brand: ${evt.deviceBrand}`);
            if (evt.browser) detailRows.push(`Browser: ${evt.browser}`);
            if (evt.deviceOS) detailRows.push(`OS: ${evt.deviceOS}`);
            if (evt.page) detailRows.push(`Page: ${evt.page}`);
            if (evt.pageViewed) detailRows.push(`Page Viewed: ${evt.pageViewed}`);
            if (evt.referrer) detailRows.push(`Referrer: ${evt.referrer}`);

            if (detailRows.length === 0) {
                details.textContent = 'No additional details.';
            } else {
                details.innerHTML = detailRows.map(r => `<div>${analyticsText(r)}</div>`).join('');
            }

            // toggle button
            const toggle = document.createElement('button');
            toggle.textContent = 'Details';
            toggle.style.marginTop = '6px';
            toggle.style.alignSelf = 'start';
            toggle.style.fontSize = '0.8rem';
            toggle.style.padding = '4px 8px';
            toggle.style.borderRadius = '6px';
            toggle.style.border = '1px solid #e6eef8';
            toggle.style.background = '#fff';
            toggle.style.cursor = 'pointer';
            toggle.addEventListener('click', () => {
                const open = details.style.display !== 'none';
                details.style.display = open ? 'none' : 'block';
                toggle.textContent = open ? 'Details' : 'Hide';
            });

            line.appendChild(toggle);
            line.appendChild(details);

            recentEl.appendChild(line);
        });
    }

    // Render hierarchical device breakdown optimized for mobile
    const renderDeviceHierarchy = (hierarchy, containerId) => {
        const el = document.getElementById(containerId);
        if (!el) return;
        el.innerHTML = '';
        const containerStyle = 'background:#ffffff;padding:12px;border-radius:10px;border:1px solid #eef2ff;display:flex;flex-direction:column;gap:10px;';

        Object.keys(hierarchy).forEach(primary => {
            const block = document.createElement('div');
            block.style.cssText = containerStyle;

            const header = document.createElement('div');
            header.style.display = 'flex';
            header.style.justifyContent = 'space-between';
            header.style.alignItems = 'center';
            header.innerHTML = `<div style="font-weight:700">${primary}</div><div style="font-size:1.2rem;font-weight:800;color:#0f172a">${hierarchy[primary].total || 0}</div>`;
            block.appendChild(header);

            const osList = document.createElement('div');
            osList.style.display = 'flex';
            osList.style.flexDirection = 'column';
            osList.style.gap = '8px';
            osList.style.marginTop = '8px';

            const osEntries = hierarchy[primary].os ? Object.entries(hierarchy[primary].os) : [];
            if (osEntries.length === 0) {
                const none = document.createElement('div');
                none.style.color = '#64748b';
                none.textContent = 'No data';
                osList.appendChild(none);
            } else {
                osEntries.sort((a,b)=>b[1].total-a[1].total).forEach(([osName, osData]) => {
                    const osRow = document.createElement('div');
                    osRow.style.display = 'flex';
                    osRow.style.flexDirection = 'column';
                    osRow.style.gap = '6px';

                    const osHeader = document.createElement('div');
                    osHeader.style.display = 'flex';
                    osHeader.style.justifyContent = 'space-between';
                    osHeader.style.alignItems = 'center';
                    osHeader.innerHTML = `<div style="font-weight:600;color:#0f172a">${analyticsText(osName)}</div><div style="font-weight:700;color:#0f172a">${analyticsText(osData.total)}</div>`;
                    osRow.appendChild(osHeader);

                    const brandsWrap = document.createElement('div');
                    brandsWrap.style.display = 'flex';
                    brandsWrap.style.flexWrap = 'wrap';
                    brandsWrap.style.gap = '6px';

                    Object.keys(osData.brands || {}).sort((a,b)=>osData.brands[b]-osData.brands[a]).forEach(brand => {
                        const chip = document.createElement('div');
                        chip.style.background = '#f8fafc';
                        chip.style.padding = '6px 8px';
                        chip.style.borderRadius = '999px';
                        chip.style.border = '1px solid #e6eef8';
                        chip.style.fontSize = '0.9rem';
                        chip.textContent = `${brand} · ${osData.brands[brand]}`;
                        brandsWrap.appendChild(chip);
                    });

                    osRow.appendChild(brandsWrap);
                    osList.appendChild(osRow);
                });
            }

            block.appendChild(osList);
            el.appendChild(block);
        });
    };

    // Render device breakdowns (legacy fallback below)
    const renderBreakdown = (map, containerId) => {
        const el = document.getElementById(containerId);
        if (!el) return;
        el.innerHTML = '';
        Object.keys(map).sort((a,b)=>map[b]-map[a]).forEach(k => {
            const chip = document.createElement('div');
            chip.style.background = '#f8fafc';
            chip.style.padding = '8px 10px';
            chip.style.borderRadius = '8px';
            chip.style.border = '1px solid #eef2ff';
            chip.innerHTML = `<small style=\"color:#64748b;display:block;\">${analyticsText(k)}</small><strong style=\"display:block;\">${analyticsText(map[k])}</strong>`;
            el.appendChild(chip);
        });
    };
    // Use hierarchical view for device types (mobile-first)
    renderDeviceHierarchy(totals.deviceHierarchy, 'deviceTypeBreakdown');
    renderBreakdown(totals.byOS, 'osBreakdown');
    renderBreakdown(totals.byBrand, 'brandBreakdown');
    renderBreakdown(totals.byBrowser, 'browserBreakdown');
    renderBreakdown(totals.byScreen, 'screenSizeBreakdown');

}

async function saveSiteSettings(changes) {
    try {
        window.showAdminLoader("Saving site settings...");
        await setDoc(doc(db, "settings", "site_settings"), {
            ...changes,
            lastUpdated: serverTimestamp()
        }, { merge: true });
        currentSiteSettings = { ...currentSiteSettings, ...changes, lastUpdated: new Date() };
        if (changes.announcement) {
            const dashboardOffer = document.getElementById("dashboardOfferText");
            if (dashboardOffer) dashboardOffer.textContent = changes.announcement;
        }
        renderDashboard(currentSiteSettings);
        alert("Site settings saved successfully.");
    } catch (error) {
        console.error("// Admin Error: Failed to save site settings", error);
        alert("Failed to save settings. Check console for details.");
    } finally {
        window.hideAdminLoader();
    }
}

async function initSiteSettings() {
    currentSiteSettings = await loadSiteSettings();
    populateRestaurantInfoForm(currentSiteSettings);
    populateTodayOfferForm(currentSiteSettings);
    await refreshDashboard();
}

function initSettingsListeners() {
    const saveRestaurantButton = document.getElementById("saveRestaurantInfoBtn");
    const saveOfferButton = document.getElementById("saveTodayOfferBtn");

    if (saveRestaurantButton) {
        saveRestaurantButton.addEventListener("click", async () => {
            const changes = {
                address: document.getElementById("siteAddressInput")?.value || "",
                phone: document.getElementById("sitePhoneInput")?.value || "",
                email: document.getElementById("siteEmailInput")?.value || "",
                whatsappNumber: document.getElementById("siteWhatsappInput")?.value || "",
                mapUrl: document.getElementById("siteMapUrlInput")?.value || "",
                socials: {
                    Instagram: document.getElementById("siteInstagramInput")?.value || "",
                    Facebook: document.getElementById("siteFacebookInput")?.value || "",
                    YouTube: document.getElementById("siteYoutubeInput")?.value || ""
                }
            };
            await saveSiteSettings(changes);
        });
    }

    if (saveOfferButton) {
        saveOfferButton.addEventListener("click", async () => {
            const announcement = document.getElementById("todayOfferAnnouncementInput")?.value || "";
            await saveSiteSettings({ announcement });
        });
    }
}

// Track initialization state to prevent double execution
let isAppInitialized = false;

// Initialize Auth Guard & App Bootstrapping
const studioUid = auth.currentUser?.uid;
onAuthStateChanged(auth, async (user) => {
    if (!user || user.uid !== studioUid) {
        window.location.href = "../admin/login.html";
    } else {

        const emailEl = document.getElementById("userEmail");
        if (emailEl) emailEl.textContent = user.email;
        
        if (!isAppInitialized) {
            isAppInitialized = true;
            await loadDynamicMenu();
            await loadExistingImages();
            await loadMoments();
            setupImageModal();
            await initMomentsMediaPicker();
            await initSiteSettings();
            
            // Initialize moments button event listeners (Save, Preview, Deactivate)
            if (typeof initMoments === "function") {
                initMoments();
            }
        }
    }
});

// Initialize Modular Components on DOM Load
function bootApp() {
    console.log("// Booting admin panel modular components...");
    initAuth();
    initNavigation();
    initFirebaseFileUpload();
    initMomentsMediaUpload();
    initSettingsListeners();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootApp);
} else {
    bootApp();
}