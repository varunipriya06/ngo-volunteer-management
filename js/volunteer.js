let currentVolunteer = null;
let attendanceRecords = [];
let activityChart = null;

function setVolunteerStatus(message, isError = true) {
  const status = document.getElementById("volunteer-status");
  if (!status) return;
  status.textContent = message;
  if (!message) return;
  status.className = isError
    ? "text-sm font-medium px-4 py-2.5 rounded-xl border border-[#F4BEBE] bg-[#FDECEC] text-[#991B1B]"
    : "text-sm font-medium px-4 py-2.5 rounded-xl border border-[#B8DEC9] bg-[#E6F4EE] text-[#0F6042]";
}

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
    row.className = "flex justify-between gap-4 py-2 border-b border-[#E3E8E8] text-sm";
    const labelElement = document.createElement("span");
    labelElement.className = "text-[#707D7F]";
    labelElement.textContent = label;
    const valueElement = document.createElement("span");
    valueElement.className = "text-right font-medium text-[#142022]";
    valueElement.textContent = value;
    row.append(labelElement, valueElement);
    container.appendChild(row);
  });

  const skillLabel = document.createElement("span");
  skillLabel.className = "block text-[11px] font-semibold uppercase tracking-wider text-[#707D7F] mt-4 mb-2";
  skillLabel.textContent = "Skills";
  container.appendChild(skillLabel);

  const skills = document.createElement("div");
  skills.className = "flex flex-wrap gap-1.5";
  currentVolunteer.skills.forEach((skill) => {
    const badge = document.createElement("span");
    badge.className = "hh-badge hh-badge-verified";
    badge.textContent = skill;
    skills.appendChild(badge);
  });
  if (!currentVolunteer.skills.length) {
    skills.textContent = "No skills added yet.";
    skills.className = "text-xs text-[#707D7F]";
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
    tbody.innerHTML = '<tr><td colspan="4" class="px-4 py-8 text-center text-sm text-[#707D7F]">No attendance logs recorded yet. Apply for an opportunity and check in using its event code.</td></tr>';
    return;
  }

  attendanceRecords.forEach((record) => {
    const row = document.createElement("tr");
    const statusClass = record.status === "Present" ? "hh-badge-verified" : "hh-badge-rejected";
    row.innerHTML = `
      <td class="font-semibold text-[#142022]">${Api.escapeHtml(record.event)}</td>
      <td><span class="hh-badge ${statusClass}">${Api.escapeHtml(record.status)}</span></td>
      <td class="text-[#4B585A]">${Api.escapeHtml(record.update_note || "—")}</td>
      <td class="text-xs text-[#707D7F] tabular-nums whitespace-nowrap">${Api.escapeHtml(new Date(record.attended_at).toLocaleString())}</td>`;
    tbody.appendChild(row);
  });
}

function renderVolunteerChart() {
  const canvas = document.getElementById("activityChart");
  if (typeof Chart !== "function") {
    canvas.insertAdjacentHTML("afterend", '<p role="status" class="text-sm text-[#707D7F]">The activity chart could not be loaded.</p>');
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
        backgroundColor: ["#0F6976", "#1F8A9A", "#6CB2BD"],
        borderRadius: 6,
        maxBarThickness: 48
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#4B585A", font: { size: 12 } }
        },
        y: {
          beginAtZero: true,
          grid: { color: "#E3E8E8" },
          ticks: { precision: 0, color: "#707D7F", font: { size: 11 } }
        }
      }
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
    setVolunteerStatus(error.message, true);
  }
});

document.getElementById("qrCheckInForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await Api.post("/api/volunteer/check-in", {
      code: document.getElementById("checkInCodeInput").value.trim()
    });
    await refreshVolunteerDashboard();
    setVolunteerStatus("Attendance recorded successfully.", false);
    event.currentTarget.reset();
  } catch (error) {
    setVolunteerStatus(error.message, true);
  }
});

document.getElementById("downloadCertBtn").addEventListener("click", () => {
  const attended = attendanceRecords.filter((record) => record.status === "Present");
  if (!attended.length) {
    setVolunteerStatus("A certificate is available after an attendance record is confirmed.", true);
    return;
  }
  if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
    setVolunteerStatus("The certificate generator could not be loaded. Check your connection and reload.", true);
    return;
  }

  const { jsPDF } = window.jspdf;
  const documentPdf = new jsPDF({ orientation: "landscape" });
  documentPdf.setDrawColor(15, 105, 118);
  documentPdf.setLineWidth(3);
  documentPdf.rect(12, 12, 273, 186);
  documentPdf.setFontSize(26);
  documentPdf.setTextColor(15, 105, 118);
  documentPdf.text("CERTIFICATE OF VOLUNTEER CONTRIBUTION", 148.5, 45, { align: "center" });
  documentPdf.setFontSize(14);
  documentPdf.setTextColor(75, 88, 90);
  documentPdf.text("Presented to", 148.5, 68, { align: "center" });
  documentPdf.setFontSize(24);
  documentPdf.setTextColor(20, 32, 34);
  documentPdf.text(currentVolunteer.name, 148.5, 86, { align: "center" });
  documentPdf.setFontSize(12);
  documentPdf.setTextColor(75, 88, 90);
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
    setVolunteerStatus(error.message, true);
  }
});
