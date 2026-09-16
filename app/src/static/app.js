// GitHub Profile Metrics — frontend.
//
// Talks to the Flask API when it is available (/api/profile/<user>). When the
// page is served as static files (the Netlify demo), it calls the GitHub REST
// API directly and builds the same response shape, so rendering is identical.

const $ = (selector) => document.querySelector(selector);

const DEFAULT_USER = "kelseyhightower";
const EXAMPLES = ["torvalds", "gaearon", "kelseyhightower", "frormoser"];
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const GITHUB_API = "https://api.github.com";

const LANGUAGE_COLORS = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", Go: "#00ADD8",
  Rust: "#dea584", Java: "#b07219", C: "#555555", "C++": "#f34b7d", "C#": "#178600",
  HCL: "#844FBA", Shell: "#89e051", Ruby: "#701516", PHP: "#4F5D95", HTML: "#e34c26",
  CSS: "#563d7c", Dockerfile: "#384d54", Kotlin: "#A97BFF", Swift: "#F05138",
};
const FALLBACK_PALETTE = ["#22d3ee", "#fb923c", "#a78bfa", "#34d399", "#f472b6", "#facc15", "#60a5fa", "#f87171"];

const numberFormat = new Intl.NumberFormat("en");
// Not on window: the canvas id already creates a global with that name.
let languageChart = null;
const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

// ---------- Data ----------

class LookupError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function fetchFromBackend(username) {
  // file:// has no backend at all.
  if (location.protocol === "file:") return null;
  try {
    const res = await fetch(`/api/profile/${encodeURIComponent(username)}`);
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    // Static hosting answers 404 or an HTML page: fall back to GitHub.
    if (!isJson) return null;
    const body = await res.json();
    if (!body.ok) throw new LookupError(body.error || "Request failed", body.status || res.status);
    return body.profile;
  } catch (err) {
    if (err instanceof LookupError) throw err;
    return null;
  }
}

async function githubGet(path) {
  const res = await fetch(`${GITHUB_API}${path}`, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) throw new LookupError(`GitHub answered ${res.status}`, res.status);
  return res.json();
}

async function fetchFromGitHub(username) {
  const user = await githubGet(`/users/${encodeURIComponent(username)}`);
  const repos = await githubGet(`/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed`);

  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const languages = {};
  for (const repo of repos) {
    const lang = repo.language || "Unknown";
    languages[lang] = (languages[lang] || 0) + 1;
  }

  const byStars = [...repos].sort((a, b) =>
    b.stargazers_count - a.stargazers_count || new Date(b.pushed_at) - new Date(a.pushed_at)
  );

  return {
    username: user.login,
    name: user.name,
    bio: user.bio,
    location: user.location,
    company: user.company,
    created_at: user.created_at,
    avatar_url: user.avatar_url,
    html_url: user.html_url,
    followers: user.followers,
    following: user.following,
    public_repos: user.public_repos,
    total_stars: repos.reduce((sum, r) => sum + r.stargazers_count, 0),
    total_forks: repos.reduce((sum, r) => sum + r.forks_count, 0),
    recent_repo_updates_90d: repos.filter((r) => r.pushed_at && Date.parse(r.pushed_at) > cutoff).length,
    languages,
    top_repos: byStars.slice(0, 6).map((r) => ({
      name: r.name,
      html_url: r.html_url,
      stars: r.stargazers_count,
      forks: r.forks_count,
      language: r.language,
      description: r.description,
      pushed_at: r.pushed_at,
    })),
  };
}

async function loadProfile(username) {
  return (await fetchFromBackend(username)) || fetchFromGitHub(username);
}

// ---------- Rendering ----------

function animateCount(el, target) {
  const duration = 900;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = numberFormat.format(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  // Final value first, so the number is right even if animation frames never run.
  el.textContent = numberFormat.format(target);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) requestAnimationFrame(step);
}

function timeAgo(iso) {
  if (!iso) return "";
  const days = Math.round((Date.parse(iso) - Date.now()) / 86_400_000);
  if (Math.abs(days) < 30) return relativeTime.format(days, "day");
  if (Math.abs(days) < 365) return relativeTime.format(Math.round(days / 30), "month");
  return relativeTime.format(Math.round(days / 365), "year");
}

function setFact(id, text) {
  const el = document.getElementById(id);
  el.hidden = !text;
  el.textContent = text || "";
}

function languageColor(lang, index) {
  return LANGUAGE_COLORS[lang] || FALLBACK_PALETTE[index % FALLBACK_PALETTE.length];
}

function renderRepos(repos) {
  const list = $("#top-repos");
  list.replaceChildren();
  if (!repos.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No public repositories yet.";
    list.append(empty);
    return;
  }

  repos.forEach((repo, i) => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    link.className = "repo";
    link.href = repo.html_url;
    link.target = "_blank";
    link.rel = "noopener";

    const title = document.createElement("strong");
    title.textContent = repo.name;
    link.append(title);

    if (repo.description) {
      const desc = document.createElement("p");
      desc.textContent = repo.description;
      link.append(desc);
    }

    const meta = document.createElement("div");
    meta.className = "meta";
    if (repo.language) {
      const lang = document.createElement("span");
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = languageColor(repo.language, i);
      lang.append(dot, repo.language);
      meta.append(lang);
    }
    const stars = document.createElement("span");
    stars.textContent = `★ ${numberFormat.format(repo.stars || 0)}`;
    meta.append(stars);
    if (repo.pushed_at) {
      const updated = document.createElement("span");
      updated.textContent = `updated ${timeAgo(repo.pushed_at)}`;
      meta.append(updated);
    }
    link.append(meta);
    li.append(link);
    list.append(li);
  });
}

function renderLanguages(languages) {
  const entries = Object.entries(languages).sort((a, b) => b[1] - a[1]);
  const top = entries.slice(0, 7);
  const rest = entries.slice(7).reduce((sum, [, n]) => sum + n, 0);
  if (rest) top.push(["Other", rest]);

  const canvas = $("#langChart");
  languageChart?.destroy();
  languageChart = null;
  // Chart.js comes from a CDN; the rest of the page works without it.
  if (typeof Chart === "undefined" || !top.length) return;

  languageChart = new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: top.map(([lang]) => lang),
      datasets: [{
        data: top.map(([, n]) => n),
        backgroundColor: top.map(([lang], i) => languageColor(lang, i)),
        borderColor: "#07111f",
        borderWidth: 3,
      }],
    },
    options: {
      maintainAspectRatio: false,
      cutout: "62%",
      plugins: {
        legend: {
          position: innerWidth < 560 ? "bottom" : "right",
          labels: { color: "#cbd5e1", boxWidth: 12, padding: 14 },
        },
      },
    },
  });
}

function renderProfile(p) {
  $("#avatar").src = p.avatar_url;
  $("#avatar").alt = `${p.username} avatar`;
  $("#name").textContent = p.name || p.username;
  $("#login").textContent = `@${p.username}`;
  $("#login").href = p.html_url;
  $("#bio").textContent = p.bio || "";
  setFact("location", p.location && `📍 ${p.location}`);
  setFact("company", p.company && `🏢 ${p.company}`);
  setFact("since", p.created_at && `On GitHub since ${new Date(p.created_at).getFullYear()}`);

  document.querySelectorAll("[data-metric]").forEach((el) => {
    animateCount(el, Number(p[el.dataset.metric]) || 0);
  });

  renderRepos(p.top_repos || []);

  const section = $("#profile");
  section.hidden = false;
  section.classList.remove("is-visible");
  void section.offsetWidth; // restart the entrance animation
  section.classList.add("is-visible");

  renderLanguages(p.languages || {});
}

// ---------- Interaction ----------

function setStatus(message, isError = false) {
  const status = $("#status");
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

function setLoading(isLoading) {
  $("#fetch").disabled = isLoading;
  $("#fetch").classList.toggle("is-loading", isLoading);
}

async function show(username) {
  username = username.trim().replace(/^@/, "");
  if (!USERNAME_RE.test(username)) {
    setStatus("That doesn't look like a GitHub username.", true);
    return;
  }

  document.querySelectorAll(".chip").forEach((chip) =>
    chip.classList.toggle("is-active", chip.dataset.user.toLowerCase() === username.toLowerCase())
  );
  setLoading(true);
  setStatus(`Loading @${username}…`);

  try {
    const profile = await loadProfile(username);
    renderProfile(profile);
    setStatus(`Showing @${profile.username}. Type any other username above.`);
    $("#username").value = "";
    // Shareable link: ?u=<username>
    history.replaceState(null, "", `?u=${encodeURIComponent(profile.username)}`);
  } catch (err) {
    const messages = {
      404: `No GitHub user called @${username}.`,
      403: "GitHub's hourly limit for anonymous requests was reached. Try again in a few minutes.",
    };
    setStatus(messages[err.status] || "Couldn't reach GitHub. Check your connection and try again.", true);
    console.error(err);
  } finally {
    setLoading(false);
  }
}

// Placeholder that types example usernames, so it is obvious what goes in the box.
function typePlaceholder(input) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    input.placeholder = "any GitHub username";
    return;
  }
  let word = 0;
  let chars = 0;
  let deleting = false;
  const tick = () => {
    const text = EXAMPLES[word];
    chars += deleting ? -1 : 1;
    input.placeholder = text.slice(0, chars);
    let delay = deleting ? 45 : 95;
    if (!deleting && chars === text.length) { deleting = true; delay = 1400; }
    if (deleting && chars === 0) { deleting = false; word = (word + 1) % EXAMPLES.length; delay = 300; }
    setTimeout(tick, delay);
  };
  tick();
}

$("#search").addEventListener("submit", (event) => {
  event.preventDefault();
  show($("#username").value);
});

document.querySelectorAll(".chip").forEach((chip) =>
  chip.addEventListener("click", () => show(chip.dataset.user))
);

typePlaceholder($("#username"));

// Open with a profile already loaded: ?u=<username> or a default example.
show(new URLSearchParams(location.search).get("u") || DEFAULT_USER);
