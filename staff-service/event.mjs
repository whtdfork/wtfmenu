// Fixed event names and short page identifiers only. No raw device or referral data.
const allowed = new Set([
  "MENU_OPEN",
  "MENU_PAGE_VIEW",
  "WHATSAPP_CLICK",
  "INSTAGRAM_CLICK",
  "FACEBOOK_CLICK",
  "YOUTUBE_CLICK",
  "MAP_CLICK",
]);
export function eventRecord(body, createdAt) {
  const { eventType, sessionId, pageViewed } = body;
  if (
    !allowed.has(eventType) ||
    typeof sessionId !== "string" ||
    !/^[a-f0-9-]{16,48}$/i.test(sessionId)
  )
    throw Error("Invalid event");
  const result = {
    eventType,
    sessionId,
    createdAt,
    page: "index",
    source: "website",
    processed: false,
  };
  if (eventType === "MENU_PAGE_VIEW") {
    if (
      typeof pageViewed !== "string" ||
      !/^[a-zA-Z0-9 _-]{1,60}$/.test(pageViewed)
    )
      throw Error("Invalid page");
    result.pageViewed = pageViewed;
    result.page = pageViewed;
  }
  return result;
}
