export function customerLoginDestination(requestedPath) {
  if (typeof requestedPath !== "string" || !requestedPath.startsWith("/") || requestedPath.startsWith("//")) return "/";
  if (/^\/profile(?:\/|[?#]|$)/i.test(requestedPath) || /^\/delivery\/edit(?:\/|[?#]|$)/i.test(requestedPath)) return "/";
  return requestedPath;
}
