let opportunities = [];
let selectedCategory = "All";
let searchQuery = "";
let showAllOpportunities = false;
let bookmarkedIds = new Set();
let appliedIds = new Set();
let currentUser = null;
let authMode = "login";
let selectedAuthRole = "volunteer";
let lastFocusedElement = null;

const categoryStyles = {
  "Tree Plantation": ["bg-[#E6EFEA]", "text-[#153B2E]", "border-[#B6C9BE]"],
  "Social Welfare": ["bg-[#EEF2F6]", "text-[#1F3A52]", "border-[#C7D4E2]"],
  Education: ["bg-[#F8F2E8]", "text-[#7A511D]", "border-[#E0CFAF]"]
};

function renderOpportunities() {
  const grid = document.getElementById("opportunities-grid");
  if (!grid) return;

  const query = searchQuery.trim().toLowerCase();
  const filtered = opportunities.filter((opportunity) => {
    const categoryMatches = selectedCategory === "All" || opportunity.category === selectedCategory;
    const searchMatches = !query || [
      opportunity.title,
      opportunity.location,
      opportunity.category,
      opportunity.ngo
    ].some((value) => value.toLowerCase().includes(query));
    return categoryMatches && searchMatches;
  });
  const visible = showAllOpportunities || selectedCategory !== "All" || query
    ? filtered
    : filtered.slice(0, 3);

  if (!visible.length) {
    grid.innerHTML = `
      <div class="col-span-full hh-card p-10 text-center">
        <p class="text-base font-bold text-[#121815]">No matching opportunities found</p>
        <p class="text-sm text-[#707A74] mt-1">Try clearing your search filter or exploring all causes.</p>
        <button type="button" data-action="reset" class="mt-4 hh-btn hh-btn-primary hh-btn-sm">Reset Filters</button>
      </div>`;
    updateDashboardCounts();
    return;
  }

  grid.innerHTML = visible.map((opportunity) => {
    const [badgeBg, badgeText, badgeBorder] = categoryStyles[opportunity.category] || categoryStyles.Education;
    const isSaved = bookmarkedIds.has(opportunity.id);
    const isApplied = appliedIds.has(opportunity.id) || opportunity.hasApplied;
    const safeId = Api.escapeHtml(opportunity.id);
    const safeImage = Api.escapeHtml(opportunity.image);
    const safeTitle = Api.escapeHtml(opportunity.title);
    const safeCategory = Api.escapeHtml(opportunity.category);
    const safeLocation = Api.escapeHtml(opportunity.location);
    const safeDate = Api.escapeHtml(opportunity.date);
    const safeNgo = Api.escapeHtml(opportunity.ngo);
    const listingStatus = opportunity.verified ? "Verified NGO" : "Sample listing";
    const statusClass = opportunity.verified ? "text-[#153B2E]" : "text-[#707A74]";

    return `
      <article class="hh-card overflow-hidden flex flex-col justify-between group">
        <div>
          <div class="aspect-[16/9] w-full overflow-hidden bg-[#ECE8DF] border-b border-[#DFDCD3] relative">
            <img src="${safeImage}" alt="${safeTitle}" loading="lazy" class="w-full h-full object-cover" />
            <button type="button" data-action="bookmark" data-id="${safeId}" aria-label="${isSaved ? "Remove saved opportunity" : "Save opportunity"}"
              aria-pressed="${isSaved}" class="absolute top-3 right-3 w-8 h-8 rounded bg-white border border-[#C5C0B4] text-[#48534D] hover:text-[#153B2E] hover:border-[#153B2E] flex items-center justify-center transition-colors">
              <svg class="w-4 h-4 ${isSaved ? "fill-[#153B2E] text-[#153B2E]" : "fill-none"}" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/>
              </svg>
            </button>
          </div>

          <div class="p-5">
            <div class="flex items-center justify-between gap-2">
              <span class="hh-badge ${badgeBg} ${badgeText} ${badgeBorder}">${safeCategory}</span>
              <span class="text-[11px] font-semibold ${statusClass}">${listingStatus}</span>
            </div>

            <h3 class="mt-3 text-[17px] font-bold text-[#121815] leading-snug line-clamp-2">${safeTitle}</h3>
            <p class="mt-1 text-xs font-medium text-[#707A74]">${safeNgo}</p>

            <dl class="mt-4 pt-3 border-t border-[#DFDCD3] grid grid-cols-2 gap-2 text-xs text-[#48534D]">
              <div>
                <dt class="text-[10px] font-semibold uppercase tracking-wider text-[#707A74]">Location</dt>
                <dd class="mt-0.5 font-medium text-[#121815] truncate">${safeLocation}</dd>
              </div>
              <div>
                <dt class="text-[10px] font-semibold uppercase tracking-wider text-[#707A74]">Date</dt>
                <dd class="mt-0.5 font-medium text-[#121815] tabular-nums truncate">${safeDate}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div class="px-5 py-3.5 bg-[#F6F4EF] border-t border-[#DFDCD3] flex items-center justify-between gap-3">
          <span class="font-mono-code text-[11px] font-medium text-[#48534D] tabular-nums">${opportunity.hours}h &middot; ${opportunity.spots} spots</span>
          ${isApplied
            ? '<span class="hh-badge hh-badge-verified">✓ Applied</span>'
            : `<button type="button" data-action="apply" data-id="${safeId}" class="hh-btn hh-btn-primary hh-btn-sm">Apply</button>`}
        </div>
      </article>`;
  }).join("");
  updateDashboardCounts();
}

function filterByCategory(category) {
  selectedCategory = category;
  document.querySelectorAll(".cat-pill").forEach((button) => {
    const active = button.dataset.cat === category;
    button.className = active
      ? "cat-pill active px-3 py-1.5 rounded text-xs font-semibold bg-[#153B2E] text-white border border-[#153B2E] transition-colors"
      : "cat-pill px-3 py-1.5 rounded text-xs font-medium bg-white text-[#48534D] border border-[#C5C0B4] hover:border-[#153B2E] transition-colors";
    button.setAttribute("aria-pressed", String(active));
  });
  renderOpportunities();
}

function toggleViewAll() {
  showAllOpportunities = !showAllOpportunities;
  document.getElementById("view-all-text").textContent = showAllOpportunities ? "Show Featured" : "View All";
  renderOpportunities();
}

function resetFilters() {
  selectedCategory = "All";
  searchQuery = "";
  showAllOpportunities = false;
  const searchInput = document.getElementById("global-search-input");
  if (searchInput) searchInput.value = "";
  document.getElementById("view-all-text").textContent = "View All";
  filterByCategory("All");
}

function resetToHome(event) {
  if (event) event.preventDefault();
  resetFilters();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleSearchInput(value) {
  searchQuery = value;
  renderOpportunities();
}

async function toggleBookmark(id) {
  if (!currentUser || currentUser.role !== "volunteer") {
    openAuthModal("login");
    setAuthRole("volunteer");
    showToast("Sign in as a volunteer to save opportunities.");
    return;
  }
  try {
    if (bookmarkedIds.has(id)) {
      await Api.delete(`/api/volunteer/bookmarks/${encodeURIComponent(id)}`);
      bookmarkedIds.delete(id);
    } else {
      await Api.put(`/api/volunteer/bookmarks/${encodeURIComponent(id)}`, {});
      bookmarkedIds.add(id);
    }
    renderOpportunities();
  } catch (error) {
    showToast(error.message);
  }
}

function openApplyModal(id) {
  const opportunity = opportunities.find((item) => item.id === id);
  if (!opportunity) return;
  if (!currentUser || currentUser.role !== "volunteer") {
    setAuthRole("volunteer");
    openAuthModal("login");
    showToast("Sign in as a volunteer to apply.");
    return;
  }

  document.getElementById("apply-opp-id").value = opportunity.id;
  document.getElementById("modal-opp-img").src = opportunity.image;
  document.getElementById("modal-opp-img").alt = opportunity.title;
  document.getElementById("modal-opp-title").textContent = opportunity.title;
  const ngoLine = document.getElementById("modal-opp-ngo");
  ngoLine.textContent = opportunity.verified
    ? `Organised by ${opportunity.ngo} · Verified NGO`
    : `Sample listing by ${opportunity.ngo} (not verified)`;
  document.getElementById("modal-opp-hours").textContent = `+${opportunity.hours} Hrs`;
  document.getElementById("modal-opp-location").textContent = opportunity.location;
  document.getElementById("modal-opp-date").textContent = opportunity.date;
  document.getElementById("modal-opp-desc").textContent = opportunity.description;
  document.getElementById("modal-opp-spots").textContent = `${opportunity.spots} volunteer spots remaining`;
  document.getElementById("apply-error").textContent = "";
  const badge = document.getElementById("modal-opp-badge");
  const [badgeBg, badgeText, badgeBorder] = categoryStyles[opportunity.category] || categoryStyles.Education;
  badge.textContent = opportunity.category;
  badge.className = `absolute bottom-3 left-4 hh-badge ${badgeBg} ${badgeText} ${badgeBorder}`;
  openModal("apply-modal");
}

async function submitVolunteerApplication(event) {
  event.preventDefault();
  const id = document.getElementById("apply-opp-id").value;
  const errorElement = document.getElementById("apply-error");
  try {
    await Api.post(`/api/opportunities/${encodeURIComponent(id)}/apply`, {});
    appliedIds.add(id);
    closeModal("apply-modal");
    renderOpportunities();
    showToast("Your application has been submitted.");
  } catch (error) {
    errorElement.textContent = error.message;
  }
}

function openNgoModal(tab = "register") {
  switchNgoTab(tab);
  if (tab === "post" && (!currentUser || currentUser.role !== "ngo_admin")) {
    setAuthRole("ngo");
    openAuthModal("login");
    showToast("Sign in with your NGO account to post an opportunity.");
    return;
  }
  if (tab === "post" && currentUser.verificationStatus !== "Verified") {
    showToast("Your NGO must be verified before publishing opportunities.");
    return;
  }
  openModal("ngo-modal");
}

function switchNgoTab(tab) {
  const register = tab === "register";
  document.getElementById("ngo-register-form").classList.toggle("hidden", !register);
  document.getElementById("ngo-post-form").classList.toggle("hidden", register);

  const regBtn = document.getElementById("tab-ngo-register");
  const postBtn = document.getElementById("tab-ngo-post");
  regBtn.setAttribute("aria-pressed", String(register));
  postBtn.setAttribute("aria-pressed", String(!register));
  regBtn.className = register ? "hh-btn hh-btn-sm hh-btn-primary" : "hh-btn hh-btn-sm hh-btn-secondary";
  postBtn.className = !register ? "hh-btn hh-btn-sm hh-btn-primary" : "hh-btn hh-btn-sm hh-btn-secondary";
}

async function handleNgoRegistration(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  try {
    const result = await Api.upload("/api/ngo/applications", formData);
    currentUser = result.user;
    closeModal("ngo-modal");
    window.location.assign("admin-dashboard.html");
  } catch (error) {
    showToast(error.message);
  }
}

async function handlePostOpportunity(event) {
  event.preventDefault();
  const startAtInput = document.getElementById("new-opp-date");
  const payload = {
    title: document.getElementById("new-opp-title").value.trim(),
    category: document.getElementById("new-opp-cat").value,
    location: document.getElementById("new-opp-loc").value.trim(),
    startAt: new Date(startAtInput.value).toISOString(),
    hours: Number(document.getElementById("new-opp-hours").value),
    spots: Number(document.getElementById("new-opp-spots").value),
    description: document.getElementById("new-opp-description").value.trim()
  };
  try {
    await Api.post("/api/admin/opportunities", payload);
    document.getElementById("ngo-post-form").reset();
    closeModal("ngo-modal");
    await refreshOpportunities();
    filterByCategory("All");
    showToast("Your opportunity has been published.");
  } catch (error) {
    showToast(error.message);
  }
}

function openAuthModal(mode = "login") {
  authMode = mode;
  const nameField = document.getElementById("auth-name-field");
  const passwordInput = document.getElementById("auth-password");
  const isSignup = authMode === "signup";
  document.getElementById("auth-modal-title").textContent = isSignup ? "Create Your Account" : "Sign In";
  document.getElementById("auth-modal-sub").textContent = isSignup
    ? "Create an account to apply for volunteer opportunities."
    : "Sign in to manage your volunteer impact or NGO opportunities.";
  document.getElementById("auth-submit-btn").textContent = isSignup ? "Create Account" : "Sign In";
  document.getElementById("auth-mode-toggle").textContent = isSignup
    ? "Already have an account? Sign in"
    : "New here? Create an account";
  nameField.classList.toggle("hidden", !isSignup);
  document.getElementById("auth-name-input").required = isSignup;
  passwordInput.minLength = isSignup ? 12 : 1;
  passwordInput.autocomplete = isSignup ? "new-password" : "current-password";
  document.getElementById("auth-error").textContent = "";
  openModal("auth-modal");
}

function openNgoDashboardLogin() {
  setAuthRole("ngo");
  openAuthModal("login");
}

function openVolunteerDashboardLogin() {
  setAuthRole("volunteer");
  openAuthModal("login");
}

function setAuthRole(role) {
  selectedAuthRole = role === "ngo" ? "ngo" : "volunteer";
  [["role-vol-btn", selectedAuthRole === "volunteer"], ["role-ngo-btn", selectedAuthRole === "ngo"]]
    .forEach(([id, selected]) => {
      const button = document.getElementById(id);
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("bg-[#153B2E]", selected);
      button.classList.toggle("text-white", selected);
      button.classList.toggle("text-[#48534D]", !selected);
    });
}

function toggleAuthMode() {
  if (selectedAuthRole === "ngo") {
    closeModal("auth-modal");
    openNgoModal("register");
    return;
  }
  openAuthModal(authMode === "login" ? "signup" : "login");
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const email = document.getElementById("auth-email").value.trim().toLowerCase();
  const password = document.getElementById("auth-password").value;
  const name = document.getElementById("auth-name-input").value.trim();
  const errorElement = document.getElementById("auth-error");
  const role = selectedAuthRole === "ngo" ? "ngo_admin" : "volunteer";
  try {
    let result;
    if (authMode === "signup") {
      if (role === "ngo_admin") {
        closeModal("auth-modal");
        openNgoModal("register");
        showToast("Use NGO registration to submit verification documents.");
        return;
      }
      result = await Api.post("/api/auth/register/volunteer", { name, email, password });
    } else {
      result = await Api.post("/api/auth/login", { email, password, role });
    }
    currentUser = result.user;
    closeModal("auth-modal");
    window.location.assign(currentUser.role === "ngo_admin" ? "admin-dashboard.html" : "volunteer-dashboard.html");
  } catch (error) {
    errorElement.textContent = error.message;
  }
}

function openDashboardDrawer() {
  if (!currentUser || currentUser.role !== "volunteer") {
    setAuthRole("volunteer");
    openAuthModal("login");
    showToast("Sign in as a volunteer to view your impact.");
    return;
  }
  updateDashboardCounts();
  openModal("dashboard-drawer");
}

function updateDashboardCounts() {
  const savedCount = document.getElementById("nav-saved-count");
  const appliedCount = document.getElementById("dash-applied-count");
  if (!savedCount || !appliedCount) return;

  savedCount.textContent = bookmarkedIds.size + appliedIds.size;
  appliedCount.textContent = appliedIds.size;
  let totalHours = 0;
  const appliedList = document.getElementById("dash-applied-list");
  const savedList = document.getElementById("dash-saved-list");
  const appliedItems = Array.from(appliedIds)
    .map((id) => opportunities.find((opportunity) => opportunity.id === id))
    .filter(Boolean);
  totalHours = appliedItems.reduce((sum, opportunity) => sum + opportunity.hours, 0);
  appliedList.innerHTML = appliedItems.length
    ? appliedItems.map((opportunity) => `
        <div class="p-3 rounded bg-[#F6F4EF] border border-[#DFDCD3] flex justify-between gap-2">
          <span class="font-semibold text-[#121815] text-xs">${Api.escapeHtml(opportunity.title)}</span>
          <span class="text-[11px] text-[#707A74] tabular-nums shrink-0">${Api.escapeHtml(opportunity.date)}</span>
        </div>`).join("")
    : '<p class="text-xs text-[#707A74]">You have not applied to any drives yet.</p>';
  document.getElementById("dash-hours-count").textContent = `${totalHours} hrs`;
  const savedItems = Array.from(bookmarkedIds)
    .map((id) => opportunities.find((opportunity) => opportunity.id === id))
    .filter(Boolean);
  savedList.innerHTML = savedItems.length
    ? savedItems.map((opportunity) => `
        <div class="p-3 rounded bg-[#F6F4EF] border border-[#DFDCD3] flex items-center justify-between gap-2">
          <div>
            <div class="font-semibold text-[#121815] text-xs">${Api.escapeHtml(opportunity.title)}</div>
            <div class="text-[11px] text-[#707A74]">${Api.escapeHtml(opportunity.location)}</div>
          </div>
          <button type="button" data-saved-id="${Api.escapeHtml(opportunity.id)}" class="saved-apply hh-btn hh-btn-primary hh-btn-sm">Apply</button>
        </div>`).join("")
    : '<p class="text-xs text-[#707A74]">Save opportunities to find them here.</p>';
}

async function openVerifiedNgosModal() {
  openModal("verified-ngos-modal");
  const list = document.getElementById("verified-ngo-list");
  list.textContent = "Loading verified partners…";
  try {
    const result = await Api.get("/api/verified-ngos");
    list.replaceChildren();
    if (!result.ngos.length) {
      list.textContent = "There are no verified NGO partners yet.";
      return;
    }
    result.ngos.forEach((ngo) => {
      const card = document.createElement("article");
      card.className = "p-4 rounded bg-[#F6F4EF] border border-[#DFDCD3]";
      const name = document.createElement("h4");
      name.className = "font-semibold text-[#121815]";
      name.textContent = ngo.name;
      const city = document.createElement("p");
      city.className = "text-xs text-[#48534D] mt-1";
      city.textContent = ngo.city;
      const verified = document.createElement("span");
      verified.className = "hh-badge hh-badge-verified mt-2.5";
      verified.textContent = "✓ Verified partner";
      card.append(name, city, verified);
      list.appendChild(card);
    });
  } catch (error) {
    list.textContent = error.message;
  }
}

function toggleSearchOverlay() {
  const overlay = document.getElementById("search-overlay");
  overlay.classList.toggle("hidden");
  if (!overlay.classList.contains("hidden")) document.getElementById("global-search-input").focus();
}

function toggleMobileMenu() {
  const menu = document.getElementById("mobile-menu");
  menu.classList.toggle("hidden");
  const toggle = document.querySelector('[aria-label="Open menu"]');
  if (toggle) toggle.setAttribute("aria-expanded", String(!menu.classList.contains("hidden")));
}

function scrollToOpportunities() {
  document.getElementById("opportunities-section")?.scrollIntoView({ behavior: "smooth" });
}

function openModal(id) {
  const element = document.getElementById(id);
  if (!element) return;
  lastFocusedElement = document.activeElement;
  element.classList.remove("hidden");
  element.classList.add("flex");
  element.setAttribute("aria-hidden", "false");
  const focusable = element.querySelector("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]");
  if (focusable) focusable.focus();
}

function closeModal(id) {
  const element = document.getElementById(id);
  if (!element) return;
  element.classList.add("hidden");
  element.classList.remove("flex");
  element.setAttribute("aria-hidden", "true");
  if (lastFocusedElement && typeof lastFocusedElement.focus === "function") lastFocusedElement.focus();
}

let toastTimeout;
function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  document.getElementById("toast-message").textContent = message;
  toast.classList.remove("translate-y-24", "opacity-0");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.add("translate-y-24", "opacity-0"), 4000);
}

async function refreshOpportunities() {
  const result = await Api.get("/api/opportunities");
  opportunities = result.opportunities;
  renderOpportunities();
}

async function refreshPublicStats() {
  const { stats } = await Api.get("/api/public/stats");
  document.getElementById("stat-volunteer-count").textContent = stats.volunteers;
  document.getElementById("stat-ngo-count").textContent = stats.ngos;
  document.getElementById("stat-opportunity-count").textContent = stats.opportunities;
  document.getElementById("stat-city-count").textContent = stats.cities;
}

document.getElementById("opportunities-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  if (button.dataset.action === "apply") openApplyModal(button.dataset.id);
  if (button.dataset.action === "bookmark") toggleBookmark(button.dataset.id);
  if (button.dataset.action === "reset") resetFilters();
});

document.getElementById("dash-saved-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-saved-id]");
  if (!button) return;
  closeModal("dashboard-drawer");
  openApplyModal(button.dataset.savedId);
});

document.querySelectorAll(".fixed[role='dialog'], #dashboard-drawer").forEach((modal) => {
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal(modal.id);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    const visibleModal = document.querySelector(".fixed[role='dialog']:not(.hidden), #dashboard-drawer:not(.hidden)");
    if (visibleModal) closeModal(visibleModal.id);
  } else if (event.key === "Tab") {
    const visibleModal = document.querySelector(".fixed[role='dialog']:not(.hidden), #dashboard-drawer:not(.hidden)");
    if (!visibleModal) return;
    const focusable = Array.from(visibleModal.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )).filter((element) => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

document.querySelectorAll('[role="button"][tabindex="0"]').forEach((element) => {
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      element.click();
    }
  });
});

window.addEventListener("DOMContentLoaded", async () => {
  try {
    const session = await Api.get("/api/session");
    currentUser = session.user;
    if (session.csrfToken) Api.setCsrfToken(session.csrfToken);

    const [opportunitiesResult, statsResult] = await Promise.allSettled([
      refreshOpportunities(),
      refreshPublicStats()
    ]);
    if (opportunitiesResult.status === "rejected") throw opportunitiesResult.reason;
    if (statsResult.status === "rejected") {
      [
        "stat-volunteer-count",
        "stat-ngo-count",
        "stat-opportunity-count",
        "stat-city-count"
      ].forEach((id) => {
        document.getElementById(id).textContent = "—";
      });
      showToast(`Could not load live statistics: ${statsResult.reason.message}`);
    }
    if (currentUser && currentUser.role === "volunteer") {
      const dashboard = await Api.get("/api/volunteer/dashboard");
      appliedIds = new Set(dashboard.applications);
      bookmarkedIds = new Set(dashboard.bookmarks);
      renderOpportunities();
    }
  } catch (error) {
    const grid = document.getElementById("opportunities-grid");
    grid.textContent = `Could not load opportunities: ${error.message}`;
  }
});
