export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest(path, { method = "GET", body, authenticated = true, raw = false } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = raw ? body.type : "application/json";
  if (authenticated) {
    const { getCurrentFirebaseUser } = await import("./firebase.js");
    const user = getCurrentFirebaseUser();
    if (!user) throw new ApiError("Verify your phone number to continue.", 401);
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const result = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(result?.error || `The server returned an error (${response.status}).`, response.status);
  }
  return result;
}
