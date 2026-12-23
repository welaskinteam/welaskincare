export async function apiFetch(endpoint, options = {}) {
  if (typeof endpoint !== "string" || !endpoint.startsWith("/api/")) {
    throw new Error("API requests must use a same-origin /api route.");
  }

  const response = await fetch(endpoint, options);

  const contentType =
    response.headers.get("content-type") || "";

  let data = null;

  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    const text = await response.text();

    console.error(
      "API returned non-JSON:",
      text
    );

    data = {
      detail: text,
    };
  }

  if (!response.ok) {
    const detail = data?.detail;

    throw new Error(
      detail
        ? typeof detail === "string"
          ? detail
          : JSON.stringify(detail)
      : `API Error: ${response.status}`
    );
  }

  return data;
}
