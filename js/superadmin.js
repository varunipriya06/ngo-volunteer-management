function setSuperadminStatus(message, isError = true) {
  const status = document.getElementById("sa-status");
  status.textContent = message;
  if (!message) {
    status.className = "empty:hidden";
    return;
  }
  status.className = isError
    ? "rounded-md border border-[#EABDBD] bg-[#FCEEEE] px-4 py-3 text-sm font-medium text-[#8B1E1E]"
    : "rounded-md border border-[#B6C9BE] bg-[#E6EFEA] px-4 py-3 text-sm font-medium text-[#153B2E]";
}

function renderApplications(applications) {
  document.getElementById("sa-pending").textContent =
    applications.filter((application) => application.status === "Pending").length;
  document.getElementById("sa-verified").textContent =
    applications.filter((application) => application.status === "Verified").length;
  document.getElementById("sa-total").textContent = applications.length;

  const tbody = document.getElementById("applicationsTableBody");
  tbody.replaceChildren();
  if (!applications.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-8 text-center text-sm text-[#707A74]">No NGO applications submitted yet.</td></tr>';
    return;
  }

  applications.forEach((application) => {
    const row = document.createElement("tr");
    const statusClass = application.status === "Verified"
      ? "hh-badge-verified"
      : application.status === "Rejected"
        ? "hh-badge-rejected"
        : "hh-badge-pending";
    const submittedAt = new Date(application.submittedAt).toLocaleDateString();
    row.innerHTML = `
      <td class="font-semibold text-[#121815]">${Api.escapeHtml(application.name)}</td>
      <td class="font-mono-code text-xs font-medium text-[#48534D]">${Api.escapeHtml(application.regId)}</td>
      <td class="text-[#48534D]">${Api.escapeHtml(application.city)}<br><span class="text-xs text-[#707A74]">${Api.escapeHtml(application.email)}</span></td>
      <td>
        <a class="hh-btn hh-btn-secondary hh-btn-sm text-xs text-[#153B2E]"
          href="/api/superadmin/applications/${encodeURIComponent(application.id)}/document">Download ${Api.escapeHtml(application.documentName)}</a>
        <div class="mt-1.5 text-[11px] text-[#707A74] tabular-nums">Submitted ${Api.escapeHtml(submittedAt)}</div>
      </td>
      <td><span class="hh-badge ${statusClass}">${Api.escapeHtml(application.status)}</span></td>
      <td class="text-right whitespace-nowrap">
        ${application.status === "Pending"
          ? `<button type="button" data-application-id="${Api.escapeHtml(application.id)}" data-next-status="Verified" class="hh-btn hh-btn-primary hh-btn-sm">Approve</button>
             <button type="button" data-application-id="${Api.escapeHtml(application.id)}" data-next-status="Rejected" class="ml-1.5 hh-btn hh-btn-danger-outline hh-btn-sm">Reject</button>`
          : '<span class="text-xs text-[#707A74]">Decision recorded</span>'}
      </td>`;
    tbody.appendChild(row);
  });
}

async function loadApplications() {
  const result = await Api.get("/api/superadmin/applications");
  renderApplications(result.applications);
}

async function showSuperadminDashboard(user) {
  if (!user || user.role !== "super_admin") {
    document.getElementById("superadmin-login").classList.remove("hidden");
    document.getElementById("superadmin-main").classList.add("hidden");
    document.getElementById("superadmin-logout").classList.add("hidden");
    return;
  }
  document.getElementById("superadmin-login").classList.add("hidden");
  document.getElementById("superadmin-main").classList.remove("hidden");
  document.getElementById("superadmin-logout").classList.remove("hidden");
  try {
    await loadApplications();
    setSuperadminStatus("", false);
  } catch (error) {
    setSuperadminStatus(error.message);
  }
}

document.getElementById("superadmin-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.getElementById("superadmin-auth-status");
  try {
    const result = await Api.post("/api/auth/login", {
      email: document.getElementById("superadmin-email").value.trim(),
      password: document.getElementById("superadmin-password").value,
      role: "super_admin"
    });
    status.textContent = "";
    await showSuperadminDashboard(result.user);
  } catch (error) {
    status.textContent = error.message;
  }
});

document.getElementById("applicationsTableBody").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-application-id]");
  if (!button) return;
  button.disabled = true;
  try {
    await Api.patch(`/api/superadmin/applications/${encodeURIComponent(button.dataset.applicationId)}`, {
      status: button.dataset.nextStatus
    });
    await loadApplications();
    setSuperadminStatus(`Application ${button.dataset.nextStatus.toLowerCase()}.`, false);
  } catch (error) {
    button.disabled = false;
    setSuperadminStatus(error.message);
  }
});

document.getElementById("superadmin-logout").addEventListener("click", async () => {
  try {
    await Api.logout();
    await showSuperadminDashboard(null);
  } catch (error) {
    setSuperadminStatus(error.message);
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  try {
    const session = await Api.get("/api/session");
    if (session.csrfToken) Api.setCsrfToken(session.csrfToken);
    await showSuperadminDashboard(session.user);
  } catch (error) {
    document.getElementById("superadmin-auth-status").textContent = error.message;
  }
});
