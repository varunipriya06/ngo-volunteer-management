let opportunities = [];
let selectedCategory = "All";
let searchQuery = "";
let showAllOpportunities = false;
let currentPage = 1;
const PAGE_SIZE = 3;
let bookmarkedIds = new Set();
let appliedIds = new Set();
let currentUser = null;
let authMode = "login";
let selectedAuthRole = "volunteer";
let lastFocusedElement = null;

const categoryStyles = {
  "Tree Plantation": ["bg-[#E6F4EE]", "text-[#0F6042]", "border-[#B8DEC9]"],
  "Social Welfare": ["bg-[#E6F2F4]", "text-[#0F6976]", "border-[#B3D5DA]"],
  Education: ["bg-[#FEF5E7]", "text-[#8A5300]", "border-[#F2D6A2]"]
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

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  let visible;
  let rangeStart = 0;
  let rangeEnd = 0;
  if (showAllOpportunities || selectedCategory !== "All" || query) {
    visible = filtered;
    rangeStart = totalItems ? 1 : 0;
    rangeEnd = totalItems;
  } else {
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    visible = filtered.slice(startIdx, startIdx + PAGE_SIZE);
    rangeStart = totalItems ? startIdx + 1 : 0;
    rangeEnd = startIdx + visible.length;
  }

  renderPagination(totalItems, rangeStart, rangeEnd, totalPages);

  if (!visible.length) {
    grid.innerHTML = `
      <div class="hh-card p-10 text-center">
        <p class="text-base font-bold text-[#142022]">No matching opportunities found</p>
        <p class="text-sm text-[#707D7F] mt-1">Try clearing your search filter or exploring all causes.</p>
        <button type="button" data-action="reset" class="mt-4 hh-btn hh-btn-primary hh-btn-sm">Reset Filters</button>
      </div>`;
    updateDashboardCounts();
    return;
  }

  grid.innerHTML = visible.map((opportunity) => {
    const isSaved = bookmarkedIds.has(opportunity.id);
    const isApplied = appliedIds.has(opportunity.id) || opportunity.hasApplied;
    const safeId = Api.escapeHtml(opportunity.id);
    const safeImage = Api.escapeHtml(opportunity.image);
    const safeTitle = Api.escapeHtml(opportunity.title);
    const safeCategory = Api.escapeHtml(opportunity.category);
    const safeLocation = Api.escapeHtml(opportunity.location);
    const safeDate = Api.escapeHtml(opportunity.date);
    const safeNgo = Api.escapeHtml(opportunity.ngo);

    return `
      <article class="hh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#B3D5DA] transition-colors">
        <div class="flex flex-col sm:flex-row sm:items-center gap-4 flex-1 min-w-0">
          <!-- Thumbnail -->
          <div class="w-full sm:w-40 h-28 rounded-xl overflow-hidden bg-[#EFF3F4] relative shrink-0">
            <img src="${safeImage}" alt="${safeTitle}" loading="lazy" class="w-full h-full object-cover" />
            <span class="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#142022]/80 text-white">
              ${opportunity.verified ? "&#10003; Verified" : "Sample"}
            </span>
          </div>

          <!-- Opportunity Details -->
          <div class="flex-1 min-w-0">
            <h3 class="text-[16px] font-bold text-[#142022] leading-snug">${safeTitle}</h3>
            <p class="text-xs font-medium text-[#4B585A] mt-0.5">${safeNgo}</p>

            <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#707D7F]">
              <span class="inline-flex items-center gap-1">
                <svg class="w-3.5 h-3.5 text-[#707D7F] shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/>
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/>
                </svg>
                <span>${safeLocation}</span>
              </span>
              <span class="tabular-nums">${safeDate}</span>
            </div>

            <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span class="hh-tag">${safeCategory}</span>
              <span class="hh-tag tabular-nums">+${opportunity.hours} Hrs</span>
              <span class="hh-tag tabular-nums">${opportunity.spots} spots left</span>
            </div>
          </div>
        </div>

        <!-- Right Action Column -->
        <div class="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0 sm:self-stretch pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E3E8E8]">
          <button type="button" data-action="bookmark" data-id="${safeId}" aria-label="${isSaved ? "Remove saved opportunity" : "Save opportunity"}"
            aria-pressed="${isSaved}" class="w-9 h-9 rounded-full bg-[#F4F8F8] border border-[#E3E8E8] text-[#4B585A] hover:border-[#0F6976] hover:text-[#0F6976] flex items-center justify-center transition-colors">
            <svg class="w-4 h-4 ${isSaved ? "fill-[#0F6976] text-[#0F6976]" : "fill-none"}" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/>
            </svg>
          </button>

          ${isApplied
            ? '<span class="hh-badge hh-badge-verified px-4 py-1.5">&#10003; Applied</span>'
            : `<button type="button" data-action="apply" data-id="${safeId}" class="hh-btn hh-btn-primary px-6">Apply</button>`}
        </div>
      </article>`;
  }).join("");
  updateDashboardCounts();
}

function renderPagination(totalItems, rangeStart, rangeEnd, totalPages) {
  const summary = document.getElementById("pagination-summary");
  const controls = document.getElementById("pagination-controls");
  if (summary) {
    summary.textContent = `Showing ${rangeStart}–${rangeEnd} of ${totalItems}`;
  }
  if (!controls) return;

  if (showAllOpportunities || selectedCategory !== "All" || searchQuery.trim() || totalPages <= 1) {
    controls.replaceChildren();
    return;
  }

  let html = `
    <button type="button" data-page="${Math.max(1, currentPage - 1)}" ${currentPage === 1 ? "disabled" : ""} aria-label="Previous page"
      class="w-7 h-7 rounded-full flex items-center justify-center text-[#4B585A] hover:bg-[#EFF3F4] disabled:opacity-40">&lsaquo;</button>`;
  for (let p = 1; p <= totalPages; p++) {
    html += p === currentPage
      ? `<button type="button" data-page="${p}" aria-current="page" class="w-7 h-7 rounded-full text-xs font-bold border border-[#0F6976] text-[#0F6976] bg-white">${p}</button>`
      : `<button type="button" data-page="${p}" class="w-7 h-7 rounded-full text-xs font-medium text-[#4B585A] hover:bg-[#EFF3F4]">${p}</button>`;
  }
  html += `
    <button type="button" data-page="${Math.min(totalPages, currentPage + 1)}" ${currentPage === totalPages ? "disabled" : ""} aria-label="Next page"
      class="w-7 h-7 rounded-full flex items-center justify-center text-[#4B585A] hover:bg-[#EFF3F4] disabled:opacity-40">&rsaquo;</button>`;
  controls.innerHTML = html;
}

function filterByCategory(category) {
  selectedCategory = category;
  currentPage = 1;
  document.querySelectorAll(".cat-pill").forEach((button) => {
    const active = button.dataset.cat === category;
    button.className = active
      ? "cat-pill active px-4 py-1.5 rounded-full text-xs font-semibold bg-white text-[#0F6976] border border-[#0F6976] transition-colors"
      : "cat-pill px-4 py-1.5 rounded-full text-xs font-medium bg-[#EFF3F4] text-[#4B585A] border border-transparent hover:border-[#CBD3D4] transition-colors";
    button.setAttribute("aria-pressed", String(active));
  });
  renderOpportunities();
}

function toggleFilterChips() {
  const bar = document.getElementById("category-filters");
  if (bar) bar.classList.toggle("hidden");
}

function toggleViewAll() {
  showAllOpportunities = !showAllOpportunities;
  document.getElementById("view-all-text").textContent = showAllOpportunities ? "Show Paged" : "View All";
  renderOpportunities();
}

function resetFilters() {
  selectedCategory = "All";
  searchQuery = "";
  showAllOpportunities = false;
  currentPage = 1;
  const searchInput = document.getElementById("global-search-input");
  if (searchInput) searchInput.value = "";
  document.getElementById("view-all-text").textContent = "View All";
  filterByCategory("All");
}

function setActiveSidebarNav(section) {
  const navHome = document.getElementById("nav-home");
  const navExplore = document.getElementById("nav-explore");
  const overview = document.getElementById("home-overview");
  const isHome = section === "home";
  if (navHome) navHome.classList.toggle("is-active", isHome);
  if (navExplore) navExplore.classList.toggle("is-active", !isHome);
  if (overview) overview.classList.toggle("hidden", !isHome);
}

function focusExploreSection(event) {
  if (event) event.preventDefault();
  setActiveSidebarNav("explore");
  scrollToOpportunities();
}

function resetToHome(event) {
  if (event) event.preventDefault();
  resetFilters();
  setActiveSidebarNav("home");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleSearchInput(value) {
  searchQuery = value;
  currentPage = 1;
  renderOpportunities();
}

function toggleSidebar() {
  const sidebar = document.getElementById("app-sidebar");
  const icon = document.getElementById("sidebar-collapse-icon");
  if (!sidebar) return;
  sidebar.classList.toggle("is-collapsed");
  if (icon) icon.classList.toggle("rotate-180");
}

function renderAuthUI() {
  const guestBox = document.getElementById("topbar-auth-guest");
  const userBox = document.getElementById("topbar-auth-user");
  const sidebarLabel = document.getElementById("sidebar-auth-label");

  if (currentUser) {
    if (guestBox) guestBox.classList.add("hidden");
    if (userBox) {
      userBox.classList.remove("hidden");
      userBox.classList.add("flex");
    }
    const nameEl = document.getElementById("topbar-user-name");
    const avatarEl = document.getElementById("topbar-user-avatar");
    const dashLink = document.getElementById("topbar-dashboard-link");
    const displayName = currentUser.name || currentUser.email || "User";
    if (nameEl) nameEl.textContent = displayName;
    if (avatarEl) avatarEl.textContent = displayName.trim().charAt(0).toUpperCase();
    if (dashLink) {
      dashLink.href = currentUser.role === "ngo_admin"
        ? "admin-dashboard.html"
        : currentUser.role === "super_admin"
          ? "superadmin.html"
          : "volunteer-dashboard.html";
    }
    if (sidebarLabel) sidebarLabel.textContent = "Log out";
  } else {
    if (guestBox) guestBox.classList.remove("hidden");
    if (userBox) {
      userBox.classList.add("hidden");
      userBox.classList.remove("flex");
    }
    if (sidebarLabel) sidebarLabel.textContent = "Sign In";
  }
}

async function handleSidebarAuthAction() {
  if (currentUser) {
    try {
      await Api.logout();
      currentUser = null;
      appliedIds.clear();
      bookmarkedIds.clear();
      renderAuthUI();
      renderOpportunities();
      showToast("Signed out.");
    } catch (error) {
      showToast(error.message);
    }
    return;
  }
  openAuthModal("login");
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
  if (currentUser && currentUser.role === "ngo_admin") {
    window.location.assign("admin-dashboard.html");
    return;
  }
  setAuthRole("ngo");
  openAuthModal("login");
}

function openVolunteerDashboardLogin() {
  if (currentUser && currentUser.role === "volunteer") {
    window.location.assign("volunteer-dashboard.html");
    return;
  }
  setAuthRole("volunteer");
  openAuthModal("login");
}

function setAuthRole(role) {
  selectedAuthRole = role === "ngo" ? "ngo" : "volunteer";
  [["role-vol-btn", selectedAuthRole === "volunteer"], ["role-ngo-btn", selectedAuthRole === "ngo"]]
    .forEach(([id, selected]) => {
      const button = document.getElementById(id);
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("bg-[#0F6976]", selected);
      button.classList.toggle("text-white", selected);
      button.classList.toggle("text-[#4B585A]", !selected);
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
        <div class="p-3 rounded-xl bg-[#F4F8F8] border border-[#E3E8E8] flex justify-between gap-2">
          <span class="font-semibold text-[#142022] text-xs">${Api.escapeHtml(opportunity.title)}</span>
          <span class="text-[11px] text-[#707D7F] tabular-nums shrink-0">${Api.escapeHtml(opportunity.date)}</span>
        </div>`).join("")
    : '<p class="text-xs text-[#707D7F]">You have not applied to any drives yet.</p>';
  document.getElementById("dash-hours-count").textContent = `${totalHours} hrs`;
  const savedItems = Array.from(bookmarkedIds)
    .map((id) => opportunities.find((opportunity) => opportunity.id === id))
    .filter(Boolean);
  savedList.innerHTML = savedItems.length
    ? savedItems.map((opportunity) => `
        <div class="p-3 rounded-xl bg-[#F4F8F8] border border-[#E3E8E8] flex items-center justify-between gap-2">
          <div>
            <div class="font-semibold text-[#142022] text-xs">${Api.escapeHtml(opportunity.title)}</div>
            <div class="text-[11px] text-[#707D7F]">${Api.escapeHtml(opportunity.location)}</div>
          </div>
          <button type="button" data-saved-id="${Api.escapeHtml(opportunity.id)}" class="saved-apply hh-btn hh-btn-primary hh-btn-sm">Apply</button>
        </div>`).join("")
    : '<p class="text-xs text-[#707D7F]">Save opportunities to find them here.</p>';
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
      card.className = "p-4 rounded-xl bg-[#F4F8F8] border border-[#E3E8E8]";
      const name = document.createElement("h4");
      name.className = "font-semibold text-[#142022]";
      name.textContent = ngo.name;
      const city = document.createElement("p");
      city.className = "text-xs text-[#4B585A] mt-1";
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

document.getElementById("pagination-controls").addEventListener("click", (event) => {
  const button = event.target.closest("[data-page]");
  if (!button || button.disabled) return;
  currentPage = Number(button.dataset.page) || 1;
  renderOpportunities();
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

window.addEventListener("DOMContentLoaded", async () => {
  try {
    const session = await Api.get("/api/session");
    currentUser = session.user;
    if (session.csrfToken) Api.setCsrfToken(session.csrfToken);
    renderAuthUI();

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
