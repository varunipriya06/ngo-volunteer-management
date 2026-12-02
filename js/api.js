(function () {
  let csrfToken = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  async function request(url, options = {}) {
    const method = options.method || "GET";
    const headers = new Headers(options.headers || {});
    if (csrfToken && !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) {
      headers.set("X-CSRF-Token", csrfToken);
    }

    const response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: "same-origin"
    });
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json") ? await response.json() : null;

    if (payload && payload.csrfToken) csrfToken = payload.csrfToken;
    if (!response.ok) {
      const error = new Error(payload && payload.error ? payload.error : `Request failed (${response.status}).`);
      error.status = response.status;
      error.code = payload && payload.code;
      throw error;
    }
    return payload;
  }

  function jsonRequest(url, method, body) {
    return request(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });
  }

  window.Api = Object.freeze({
    escapeHtml,
    get: (url) => request(url),
    post: (url, body) => jsonRequest(url, "POST", body),
    put: (url, body) => jsonRequest(url, "PUT", body),
    patch: (url, body) => jsonRequest(url, "PATCH", body),
    delete(url) {
      return request(url, { method: "DELETE" });
    },
    upload: (url, formData) => request(url, { method: "POST", body: formData }),
    setCsrfToken(value) {
      csrfToken = value || null;
    },
    async logout() {
      return jsonRequest("/api/auth/logout", "POST");
    }
  });
})();
