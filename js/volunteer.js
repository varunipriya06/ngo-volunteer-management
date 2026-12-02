let currentVolunteer = null;
let attendanceRecords = [];
let activityChart = null;

function renderVolunteerProfile() {
  const container = document.getElementById("volunteerProfileDetails");
  container.replaceChildren();

  const fields = [
    ["Full Name", currentVolunteer.name],
    ["Email", currentVolunteer.email],
    ["Phone", currentVolunteer.phone || "Not provided"],
    ["City", currentVolunteer.city || "Not provided"]
  ];
  fields.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.className = "flex justify-between gap-4 py-1.5 border-b border-gray-100 text-sm";
    const labelElement = document.createElement("span");
    labelElement.className = "text-gray-500";
    labelElement.textContent = label;
    const valueElement = document.createElement("span");
    valueElement.className = "text-right text-[#11221B]";
    valueElement.textContent = value;
    row.append(labelElement, valueElement);
    container.appendChild(row);
  });

  const skillLabel = document.createElement("span");
  skillLabel.className = "block text-xs font-bold uppercase tracking-wider text-gray-500 my-3";
  skillLabel.textContent = "Skills";
  container.appendChild(skillLabel);

  const skills = document.createElement("div");
  skills.className = "flex flex-wrap gap-2";
  currentVolunteer.skills.forEach((skill) => {
    const badge = document.createElement("span");
    badge.className = "inline-block px-3 py-1 rounded-full bg-[#DDF2E4] text-[#164234] text-xs font-semibold";
    badge.textContent = skill;
    skills.appendChild(badge);
  });
  if (!currentVolunteer.skills.length) {
    skills.textContent = "No skills added yet.";
    skills.className = "text-sm text-gray-500";
  }
  container.appendChild(skills);

  const attended = attendanceRecords.filter((record) => record.status === "Present");
  document.getElementById("vol-stat-events").textContent = attended.length;
  document.getElementById("vol-stat-hours").textContent =
    `${attended.reduce((total, record) => total + Number(record.hours), 0)} hrs`;
  document.getElementById("vol-stat-skills").textContent = currentVolunteer.skills.length;
}

function renderVolunteerAttendance() {
  const tbody = document.getElementById("myAttendanceTableBody");
  tbody.replaceChildren();
  if (!attendanceRecords.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="px-5 py-8 text-center text-sm text-gray-500">No attendance logs recorded yet. Apply for an opportunity and check in using its event code.</td></tr>';
    return;
  }

  attendanceRecords.forEach((record) => {
    const row = document.createElement("tr");
    row.className = "hover:bg-[#FAF9F6] transition-colors";
    row.innerHTML = `
      <td class="px-5 py-4 font-bold text-[#11221B]">${Api.escapeHtml(record.event)}</td>
      <td class="px-5 py-4"><span class="px-3 py-1 rounded-full bg-[#DDF2E4] text-[#164234] text-xs font-bold">${Api.escapeHtml(record.status)}</span></td>
      <td class="px-5 py-4 text-sm text-gray-600">${Api.escapeHtml(record.update_note || "—")}</td>
      <td class="px-5 py-4 text-xs text-gray-500">${Api.escapeHtml(new Date(record.attended_at).toLocaleString())}</td>`;
    tbody.appendChild(row);
  });
}

function renderVolunteerChart() {
  const canvas = document.getElementById("activityChart");
  if (typeof Chart !== "function") {
    canvas.insertAdjacentHTML("afterend", '<p role="status" class="text-sm text-gray-500">The activity chart could not be loaded.</p>');
    return;
  }
  if (activityChart) activityChart.destroy();

  const totals = new Map();
  attendanceRecords.filter((record) => record.status === "Present").forEach((record) => {
    totals.set(record.category, (totals.get(record.category) || 0) + Number(record.hours));
  });
  activityChart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: Array.from(totals.keys()),
      datasets: [{
        label: "Verified volunteer hours",
        data: Array.from(totals.values()),
        backgroundColor: ["#164234", "#2D6A4F", "#52B788"],
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  });
}

async function refreshVolunteerDashboard() {
  const data = await Api.get("/api/volunteer/dashboard");
  currentVolunteer = data.volunteer;
  attendanceRecords = data.attendance;
  renderVolunteerProfile();
  renderVolunteerAttendance();
  renderVolunteerChart();
}

document.getElementById("volLogoutBtn").addEventListener("click", async () => {
  try {
    await Api.logout();
    window.location.assign("index.html");
  } catch (error) {
    document.getElementById("volunteer-status").textContent = error.message;
  }
});

document.getElementById("qrCheckInForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.getElementById("volunteer-status");
  try {
    await Api.post("/api/volunteer/check-in", {
      code: document.getElementById("checkInCodeInput").value.trim()
    });
    await refreshVolunteerDashboard();
    status.textContent = "Attendance recorded successfully.";
    event.currentTarget.reset();
  } catch (error) {
    status.textContent = error.message;
  }
});

document.getElementById("downloadCertBtn").addEventListener("click", () => {
  const attended = attendanceRecords.filter((record) => record.status === "Present");
  if (!attended.length) {
    document.getElementById("volunteer-status").textContent =
      "A certificate is available after an attendance record is confirmed.";
    return;
  }
  if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
    document.getElementById("volunteer-status").textContent =
      "The certificate generator could not be loaded. Check your connection and reload.";
    return;
  }

  const { jsPDF } = window.jspdf;
  const documentPdf = new jsPDF({ orientation: "landscape" });
  documentPdf.setDrawColor(22, 66, 52);
  documentPdf.setLineWidth(3);
  documentPdf.rect(12, 12, 273, 186);
  documentPdf.setFontSize(26);
  documentPdf.setTextColor(22, 66, 52);
  documentPdf.text("CERTIFICATE OF VOLUNTEER CONTRIBUTION", 148.5, 45, { align: "center" });
  documentPdf.setFontSize(14);
  documentPdf.setTextColor(75, 85, 99);
  documentPdf.text("Presented to", 148.5, 68, { align: "center" });
  documentPdf.setFontSize(24);
  documentPdf.setTextColor(17, 34, 27);
  documentPdf.text(currentVolunteer.name, 148.5, 86, { align: "center" });
  documentPdf.setFontSize(12);
  documentPdf.setTextColor(75, 85, 99);
  const eventLines = attended.map((record) => `${record.event} (${record.hours} hours)`).join("; ");
  documentPdf.text(eventLines, 148.5, 112, { align: "center", maxWidth: 230 });
  documentPdf.text(`Issued on: ${new Date().toLocaleDateString()}`, 40, 172);
  documentPdf.text("Hands Of Hope", 255, 172, { align: "right" });
  documentPdf.save(`${currentVolunteer.name.replace(/[^\w-]+/g, "_")}_Volunteer_Certificate.pdf`);
});

window.addEventListener("DOMContentLoaded", async () => {
  try {
    const session = await Api.get("/api/session");
    if (!session.user || session.user.role !== "volunteer") {
      window.location.replace("index.html");
      return;
    }
    if (session.csrfToken) Api.setCsrfToken(session.csrfToken);
    await refreshVolunteerDashboard();
  } catch (error) {
    document.getElementById("volunteer-status").textContent = error.message;
  }
});
