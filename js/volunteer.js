let currentVolunteer = null;
let attendanceRecords = [];
let activityChart = null;

function setVolunteerStatus(message, isError = true) {
  const status = document.getElementById("volunteer-status");
  if (!status) return;
  status.textContent = message;
  if (!message) return;
  status.className = isError
    ? "text-sm font-medium px-4 py-2.5 rounded border border-[#EABDBD] bg-[#FCEEEE] text-[#8B1E1E]"
    : "text-sm font-medium px-4 py-2.5 rounded border border-[#B6C9BE] bg-[#E6EFEA] text-[#153B2E]";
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
    row.className = "flex justify-between gap-4 py-2 border-b border-[#DFDCD3] text-sm";
    const labelElement = document.createElement("span");
    labelElement.className = "text-[#707A74]";
    labelElement.textContent = label;
    const valueElement = document.createElement("span");
    valueElement.className = "text-right font-medium text-[#121815]";
    valueElement.textContent = value;
    row.append(labelElement, valueElement);
    container.appendChild(row);
  });

  const skillLabel = document.createElement("span");
  skillLabel.className = "block text-[11px] font-semibold uppercase tracking-wider text-[#707A74] mt-4 mb-2";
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
    skills.className = "text-xs text-[#707A74]";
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
    tbody.innerHTML = '<tr><td colspan="4" class="px-4 py-8 text-center text-sm text-[#707A74]">No attendance logs recorded yet. Apply for an opportunity and check in using its event code.</td></tr>';
    return;
  }

  attendanceRecords.forEach((record) => {
    const row = document.createElement("tr");
    const statusClass = record.status === "Present" ? "hh-badge-verified" : "hh-badge-rejected";
    row.innerHTML = `
      <td class="font-semibold text-[#121815]">${Api.escapeHtml(record.event)}</td>
      <td><span class="hh-badge ${statusClass}">${Api.escapeHtml(record.status)}</span></td>
      <td class="text-[#48534D]">${Api.escapeHtml(record.update_note || "—")}</td>
      <td class="text-xs text-[#707A74] tabular-nums whitespace-nowrap">${Api.escapeHtml(new Date(record.attended_at).toLocaleString())}</td>`;
    tbody.appendChild(row);
  });
}

function renderVolunteerChart() {
  const canvas = document.getElementById("activityChart");
  if (typeof Chart !== "function") {
    canvas.insertAdjacentHTML("afterend", '<p role="status" class="text-sm text-[#707A74]">The activity chart could not be loaded.</p>');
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
        backgroundColor: ["#153B2E", "#2D5A49", "#9C6B2F"],
        borderRadius: 3,
        maxBarThickness: 48
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#48534D", font: { size: 12 } }
        },
        y: {
          beginAtZero: true,
          grid: { color: "#DFDCD3" },
          ticks: { precision: 0, color: "#707A74", font: { size: 11 } }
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
  documentPdf.setDrawColor(21, 59, 46);
  documentPdf.setLineWidth(3);
  documentPdf.rect(12, 12, 273, 186);
  documentPdf.setDrawColor(156, 107, 47);
  documentPdf.setLineWidth(0.75);
  documentPdf.rect(16, 16, 265, 178);
  documentPdf.setFontSize(26);
  documentPdf.setTextColor(21, 59, 46);
  documentPdf.text("CERTIFICATE OF VOLUNTEER CONTRIBUTION", 148.5, 45, { align: "center" });
  documentPdf.setFontSize(14);
  documentPdf.setTextColor(72, 83, 77);
  documentPdf.text("Presented to", 148.5, 68, { align: "center" });
  documentPdf.setFontSize(24);
  documentPdf.setTextColor(18, 24, 21);
  documentPdf.text(currentVolunteer.name, 148.5, 86, { align: "center" });
  documentPdf.setFontSize(12);
  documentPdf.setTextColor(72, 83, 77);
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
