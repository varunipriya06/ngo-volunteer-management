let dashboardData = null;

function showAdminMessage(message, isError = false) {
  const status = document.getElementById("admin-status");
  if (!status) return;
  status.textContent = message;
  status.className = isError
    ? "rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800"
    : "rounded-2xl border border-[#164234]/20 bg-[#E9F5EE] px-5 py-3 text-sm text-[#164234]";
}

function renderAdminStats(stats) {
  document.getElementById("stat-volunteers").textContent = stats.volunteers;
  document.getElementById("stat-events").textContent = stats.events;
  document.getElementById("stat-attendance").textContent = stats.attendance;
  document.getElementById("stat-donations").textContent =
    `₹${Number(stats.donations).toLocaleString("en-IN")}`;
}

function renderVolunteers(filterText = "") {
  const tbody = document.getElementById("volunteerTableBody");
  const query = filterText.trim().toLowerCase();
  const volunteers = dashboardData.volunteers.filter((volunteer) => [
    volunteer.name,
    volunteer.email,
    volunteer.city,
    ...(volunteer.skills || [])
  ].some((value) => String(value).toLowerCase().includes(query)));

  tbody.replaceChildren();
  if (!volunteers.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-5 py-8 text-center text-sm text-gray-500">No volunteers have applied to your opportunities yet.</td></tr>';
    return;
  }

  volunteers.forEach((volunteer) => {
    const row = document.createElement("tr");
    row.className = "hover:bg-[#FAF9F6] transition-colors";
    row.innerHTML = `
      <td class="px-5 py-4 font-bold text-[#11221B]">${Api.escapeHtml(volunteer.name)}</td>
      <td class="px-5 py-4 text-sm text-gray-600">${Api.escapeHtml(volunteer.email)}<br><span class="text-xs text-gray-500">${Api.escapeHtml(volunteer.phone || "Phone not provided")}</span></td>
      <td class="px-5 py-4 text-sm text-gray-700">${Api.escapeHtml(volunteer.city || "Not provided")}</td>
      <td class="px-5 py-4 text-sm text-gray-700">${volunteer.skills.map(Api.escapeHtml).join(", ") || "None listed"}</td>
      <td class="px-5 py-4 text-sm text-gray-700">${volunteer.participated.map(Api.escapeHtml).join(", ") || "No events yet"}</td>
      <td class="px-5 py-4 text-sm text-gray-500">${Api.escapeHtml(volunteer.latest_update || "No recent update")}</td>`;
    tbody.appendChild(row);
  });
}

function renderEvents(events) {
  const tbody = document.getElementById("eventsTableBody");
  const qrSelect = document.getElementById("qrEventSelect");
  const attendanceSelect = document.getElementById("attEventSelect");
  tbody.replaceChildren();
  qrSelect.replaceChildren();
  attendanceSelect.replaceChildren();

  if (!events.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="px-5 py-8 text-center text-sm text-gray-500">No opportunities have been published by this NGO yet.</td></tr>';
    qrSelect.add(new Option("No events available", ""));
    attendanceSelect.add(new Option("No events available", ""));
    return;
  }

  events.forEach((event) => {
    const row = document.createElement("tr");
    row.className = "hover:bg-[#FAF9F6] transition-colors";
    row.innerHTML = `
      <td class="px-5 py-4 font-bold text-[#11221B]">${Api.escapeHtml(event.title)}</td>
      <td class="px-5 py-4 text-sm text-gray-700">${Api.escapeHtml(dashboardData.ngo.name)}</td>
      <td class="px-5 py-4 text-sm text-gray-600">${Api.escapeHtml(event.date)}</td>
      <td class="px-5 py-4 text-sm text-gray-700">${Api.escapeHtml(event.volunteers)} (${event.signup_count} applied)</td>`;
    tbody.appendChild(row);

    qrSelect.add(new Option(`${event.title} (${event.date})`, event.id));
    if (event.signup_count > 0) attendanceSelect.add(new Option(event.title, event.id));
  });
  if (qrSelect.options.length) qrSelect.selectedIndex = 0;
  if (attendanceSelect.options.length) attendanceSelect.selectedIndex = 0;
  if (!attendanceSelect.options.length) {
    attendanceSelect.add(new Option("No event applications to record", ""));
  }
  refreshAttendanceVolunteerOptions();
}

function refreshAttendanceVolunteerOptions() {
  const volunteerSelect = document.getElementById("attVolunteerSelect");
  volunteerSelect.replaceChildren();
  const eventId = document.getElementById("attEventSelect").value;
  const event = dashboardData.events.find((item) => item.id === eventId);
  const volunteerIds = new Set(event ? event.volunteerIds : []);
  const volunteers = dashboardData.volunteers.filter((volunteer) => volunteerIds.has(volunteer.id));
  if (!volunteers.length) {
    volunteerSelect.add(new Option("No registered volunteers", ""));
    return;
  }
  volunteers.forEach((volunteer) => volunteerSelect.add(new Option(volunteer.name, volunteer.id)));
}

function renderAttendance(records) {
  const tbody = document.getElementById("attendanceTableBody");
  tbody.replaceChildren();
  if (!records.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="px-5 py-8 text-center text-sm text-gray-500">There are no attendance records yet.</td></tr>';
    return;
  }

  records.forEach((record) => {
    const row = document.createElement("tr");
    row.className = "hover:bg-[#FAF9F6] transition-colors";
    row.innerHTML = `
      <td class="px-5 py-4 font-bold text-[#11221B]">${Api.escapeHtml(record.volunteer)}</td>
      <td class="px-5 py-4 text-sm text-gray-700">${Api.escapeHtml(record.event)}</td>
      <td class="px-5 py-4 text-sm text-gray-700">${Api.escapeHtml(record.status)}${record.checkin_method === "qr" ? " (QR)" : ""}</td>
      <td class="px-5 py-4 text-sm text-gray-600">${Api.escapeHtml(record.update_note || "—")}</td>
      <td class="px-5 py-4 text-xs text-gray-500">${Api.escapeHtml(new Date(record.attended_at).toLocaleString())}</td>`;
    tbody.appendChild(row);
  });
}

function renderDonations(donations) {
  const tbody = document.getElementById("donationsTableBody");
  if (!donations.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-5 py-8 text-center text-sm text-gray-500">No donation records yet. Donation collection is not enabled.</td></tr>';
    return;
  }
  tbody.replaceChildren();
}

function renderVerification(application) {
  const pill = document.getElementById("ngo-verification-pill");
  const notice = document.getElementById("verification-notice");
  if (!application || application.status === "Pending") {
    pill.textContent = "Pending Review";
    pill.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900";
    notice.textContent = "Your registration is awaiting document review. You can view the dashboard, but publishing opportunities is available after verification.";
    notice.classList.remove("hidden");
  } else if (application.status === "Rejected") {
    pill.textContent = "Verification Rejected";
    pill.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800";
    notice.textContent = "Your registration was not approved. Contact the platform team before resubmitting documents.";
    notice.classList.remove("hidden");
  } else {
    pill.textContent = "Verified Partner";
    pill.className = "px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#DDF2E4] text-[#164234]";
    notice.classList.add("hidden");
  }
}

function renderDashboard(data) {
  dashboardData = data;
  document.getElementById("active-ngo-title").textContent = data.ngo.name;
  document.getElementById("eventNgo").value = data.ngo.name;
  renderVerification(data.application);
  renderAdminStats(data.stats);
  renderVolunteers(document.getElementById("volunteerSearch").value);
  renderEvents(data.events);
  renderAttendance(data.attendance);
  renderDonations(data.donations);
}

async function loadAdminDashboard() {
  try {
    const session = await Api.get("/api/session");
    if (!session.user || session.user.role !== "ngo_admin") {
      window.location.replace("index.html");
      return;
    }
    if (session.csrfToken) Api.setCsrfToken(session.csrfToken);
    renderDashboard(await Api.get("/api/admin/dashboard"));
  } catch (error) {
    showAdminMessage(error.message, true);
  }
}

document.getElementById("logoutBtn").addEventListener("click", async () => {
  try {
    await Api.logout();
  } catch (error) {
    showAdminMessage(error.message, true);
    return;
  }
  window.location.assign("index.html");
});

document.getElementById("volunteerSearch").addEventListener("input", (event) => {
  if (dashboardData) renderVolunteers(event.target.value);
});

document.getElementById("generateQrBtn").addEventListener("click", async () => {
  const opportunityId = document.getElementById("qrEventSelect").value;
  if (!opportunityId) {
    showAdminMessage("Create an event before generating a check-in code.", true);
    return;
  }
  try {
    if (typeof QRCode !== "function") throw new Error("The QR generator could not be loaded. Check your connection and reload.");
    const result = await Api.post(`/api/admin/events/${encodeURIComponent(opportunityId)}/checkin-code`, {});
    const event = dashboardData.events.find((item) => item.id === opportunityId);
    const container = document.getElementById("qrCodeCanvas");
    container.replaceChildren();
    new QRCode(container, {
      text: result.code,
      width: 112,
      height: 112,
      colorDark: "#164234",
      colorLight: "#ffffff"
    });
    document.getElementById("qrEventLabel").textContent = event.title;
    document.getElementById("qrEventCode").textContent = result.code;
    const preview = document.getElementById("qrPreviewBox");
    preview.classList.remove("hidden");
    preview.classList.add("flex");
    showAdminMessage("Check-in code created; it expires in six hours.");
  } catch (error) {
    showAdminMessage(error.message, true);
  }
});

document.getElementById("attendanceForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    volunteerId: document.getElementById("attVolunteerSelect").value,
    opportunityId: document.getElementById("attEventSelect").value,
    status: document.getElementById("attStatus").value,
    note: document.getElementById("attUpdateNote").value.trim()
  };
  try {
    await Api.post("/api/admin/attendance", payload);
    event.currentTarget.reset();
    closeAdminModal("attendance-modal");
    renderDashboard(await Api.get("/api/admin/dashboard"));
    showAdminMessage("Attendance record saved.");
  } catch (error) {
    showAdminMessage(error.message, true);
  }
});

document.getElementById("attEventSelect").addEventListener("change", refreshAttendanceVolunteerOptions);

document.getElementById("eventForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const date = new Date(document.getElementById("eventDate").value);
    if (!Number.isFinite(date.getTime())) throw new Error("Choose a valid event date and time.");
    const payload = {
      title: document.getElementById("eventTitle").value.trim(),
      category: document.getElementById("eventCategory").value,
      location: document.getElementById("eventLocation").value.trim(),
      startAt: date.toISOString(),
      hours: Number(document.getElementById("eventHours").value),
      spots: Number(document.getElementById("eventSpots").value),
      description: document.getElementById("eventDescription").value.trim()
    };
    await Api.post("/api/admin/opportunities", payload);
    event.currentTarget.reset();
    document.getElementById("eventNgo").value = dashboardData.ngo.name;
    closeAdminModal("event-modal");
    renderDashboard(await Api.get("/api/admin/dashboard"));
    showAdminMessage("Opportunity published.");
  } catch (error) {
    showAdminMessage(error.message, true);
  }
});

window.addEventListener("DOMContentLoaded", loadAdminDashboard);
