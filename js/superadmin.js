function setSuperadminStatus(message, isError = true) {
  const status = document.getElementById("sa-status");
  status.textContent = message;
  status.className = isError ? "text-sm text-red-700" : "text-sm text-[#164234]";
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
    tbody.innerHTML = '<tr><td colspan="6" class="px-5 py-8 text-center text-sm text-gray-500">No NGO applications submitted yet.</td></tr>';
    return;
  }

  applications.forEach((application) => {
    const row = document.createElement("tr");
    row.className = "hover:bg-[#FAF9F6] transition-colors";
    const statusClass = application.status === "Verified"
      ? "bg-[#DDF2E4] text-[#164234]"
      : application.status === "Rejected"
        ? "bg-red-50 text-red-700"
        : "bg-amber-100 text-amber-900";
    const submittedAt = new Date(application.submittedAt).toLocaleDateString();
    row.innerHTML = `
      <td class="px-5 py-4 font-bold text-[#11221B]">${Api.escapeHtml(application.name)}</td>
      <td class="px-5 py-4 text-xs font-mono font-semibold text-gray-700">${Api.escapeHtml(application.regId)}</td>
      <td class="px-5 py-4 text-sm text-gray-600">${Api.escapeHtml(application.city)}<br><span class="text-xs text-gray-500">${Api.escapeHtml(application.email)}</span></td>
      <td class="px-5 py-4">
        <a class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF9F6] border border-gray-200 text-xs font-semibold text-[#164234] underline"
          href="/api/superadmin/applications/${encodeURIComponent(application.id)}/document">Download ${Api.escapeHtml(application.documentName)}</a>
        <div class="mt-1 text-xs text-gray-500">Submitted ${Api.escapeHtml(submittedAt)}</div>
      </td>
      <td class="px-5 py-4"><span class="px-3 py-1 rounded-full ${statusClass} text-xs font-bold">${Api.escapeHtml(application.status)}</span></td>
      <td class="px-5 py-4 text-right whitespace-nowrap">
        ${application.status === "Pending"
          ? `<button type="button" data-application-id="${Api.escapeHtml(application.id)}" data-next-status="Verified" class="px-3.5 py-1.5 rounded-full bg-[#164234] text-white text-xs font-bold">Approve</button>
             <button type="button" data-application-id="${Api.escapeHtml(application.id)}" data-next-status="Rejected" class="ml-1 px-3.5 py-1.5 rounded-full bg-white border border-gray-200 text-gray-700 text-xs font-bold hover:bg-red-50">Reject</button>`
          : '<span class="text-xs text-gray-500">Decision recorded</span>'}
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
