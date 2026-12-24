// Asks the API of the container. When only these files are being served, as in
// the public demo, it asks GitHub directly and builds the same answer.

const GITHUB = "https://api.github.com"
const DEFAULT_USER = "docker"
const DAY = 86_400_000

const $ = (id) => document.getElementById(id)
const number = new Intl.NumberFormat("en")
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" })

// ---------- Data ----------

class LookupError extends Error {}

const MESSAGES = {
  400: "That is not a valid GitHub username.",
  403: "GitHub allows 60 requests per hour without signing in, and they ran out. Try again later.",
  404: "There is no GitHub user with that name.",
  429: "GitHub asks for a pause. Try again in a few minutes.",
  503: "GitHub's request limit was reached. Try again in a few minutes.",
}

async function json(url) {
  const response = await fetch(url)
  if (!response.ok) throw new LookupError(MESSAGES[response.status] ?? "GitHub did not answer. Try again.")
  return response.json()
}

// The container says which commit it runs. A static server has no /healthz.
const container = fetch("healthz")
  .then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : null))
  .catch(() => null)

async function load(username) {
  const name = encodeURIComponent(username)
  if (await container) return (await json(`api/profile/${name}`)).profile
  const [user, repos] = await Promise.all([
    json(`${GITHUB}/users/${name}`),
    json(`${GITHUB}/users/${name}/repos?per_page=100&sort=pushed`),
  ])
  return summarize(user, repos)
}

// The same as summarize() in github.py
function summarize(user, repos) {
  const sum = (key) => repos.reduce((total, repo) => total + repo[key], 0)
  const languages = {}
  for (const { language } of repos) if (language) languages[language] = (languages[language] ?? 0) + 1

  return {
    username: user.login,
    name: user.name,
    bio: user.bio,
    location: user.location,
    company: user.company,
    since: user.created_at.slice(0, 4),
    avatar_url: user.avatar_url,
    url: user.html_url,
    followers: user.followers,
    public_repos: user.public_repos,
    stars: sum("stargazers_count"),
    forks: sum("forks_count"),
    active_repos: repos.filter((r) => r.pushed_at && Date.now() - Date.parse(r.pushed_at) <= 90 * DAY).length,
    languages: Object.fromEntries(Object.entries(languages).sort((a, b) => b[1] - a[1])),
    top_repos: [...repos]
      .sort((a, b) => b.stargazers_count - a.stargazers_count || (b.pushed_at ?? "").localeCompare(a.pushed_at ?? ""))
      .slice(0, 5)
      .map((r) => ({
        name: r.name,
        description: r.description,
        language: r.language,
        stars: r.stargazers_count,
        pushed_at: r.pushed_at,
        url: r.html_url,
      })),
  }
}

// ---------- Page ----------

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(Boolean))
  return node
}

function ago(iso) {
  const days = Math.round((Date.parse(iso) - Date.now()) / DAY)
  if (days > -45) return relative.format(days, "day")
  if (days > -365) return relative.format(Math.round(days / 30.4), "month")
  return relative.format(Math.round(days / 365.25), "year")
}

function render(profile) {
  $("avatar").src = profile.avatar_url
  $("name").textContent = profile.name || profile.username
  $("login").textContent = `@${profile.username}`
  $("login").href = profile.url
  $("bio").textContent = profile.bio ?? ""
  $("facts").textContent = [profile.company, profile.location, `on GitHub since ${profile.since}`].filter(Boolean).join(", ")

  for (const dd of document.querySelectorAll("[data-number]")) {
    const value = profile[dd.dataset.number]
    dd.textContent = value < 10_000 ? number.format(value) : compact.format(value)
  }

  $("repos").replaceChildren(
    ...profile.top_repos.map((repo) =>
      element(
        "li",
        {},
        element("a", { href: repo.url, textContent: repo.name }),
        element("span", { className: "stars", textContent: `${number.format(repo.stars)} ${repo.stars === 1 ? "star" : "stars"}` }),
        repo.description && element("p", { textContent: repo.description }),
        element("p", {
          className: "meta",
          textContent: [repo.language, repo.pushed_at && `updated ${ago(repo.pushed_at)}`].filter(Boolean).join(", "),
        })
      )
    )
  )
  if (!profile.top_repos.length) $("repos").append(element("li", { textContent: "No public repositories yet." }))

  const section = $("profile")
  section.hidden = false
  section.classList.remove("in")
  tower(profile.languages)
  void section.offsetWidth // restarts the entrance
  section.classList.add("in")
}

// ---------- Languages, as a stack of layers: the thicker, the more repositories ----------

const TONES = ["orange", "teal", "bone", "deep"]
const COS = Math.cos(Math.PI / 6)
const project = (x, y, z) => `${((x - y) * COS).toFixed(1)},${((x + y) / 2 - z).toFixed(1)}`

function svg(tag, attributes, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  node.append(...children)
  return node
}

function tower(languages) {
  const entries = Object.entries(languages)
  const shown = entries.slice(0, 6)
  const others = entries.slice(6).reduce((total, [, count]) => total + count, 0)
  if (others) shown.push(["Other", others])
  if (!shown.length) return $("tower").replaceChildren(element("p", { textContent: "GitHub detected no languages." }))

  const total = shown.reduce((sum, [, count]) => sum + count, 0)
  const half = 46
  const gap = 8
  let z = 0
  const layers = []
  // From the bottom up: the most used language ends on top
  for (const [index, [name, count]] of [...shown.entries()].reverse()) {
    const height = 12 + (count / total) * 78
    const [low, top] = [z, z + height]
    const middle = (low + top) / 2
    const [px, py] = project(half, -half, middle).split(",").map(Number)
    layers.push(
      svg(
        "g",
        { class: `layer ${index < 4 && name !== "Other" ? TONES[index] : "deep"}` },
        svg("polygon", { class: "left", points: [project(-half, half, low), project(half, half, low), project(half, half, top), project(-half, half, top)].join(" ") }),
        svg("polygon", { class: "right", points: [project(half, -half, low), project(half, half, low), project(half, half, top), project(half, -half, top)].join(" ") }),
        svg("polygon", { class: "face", points: [project(-half, -half, top), project(half, -half, top), project(half, half, top), project(-half, half, top)].join(" ") }),
        svg("line", { x1: px + 8, x2: px + 24, y1: py, y2: py }),
        svg("text", { x: px + 32, y: py, dy: "0.34em" }, name, svg("tspan", { dx: "8" }, `${count}`))
      )
    )
    layers.at(-1).style.setProperty("--k", layers.length - 1)
    z = top + gap
  }

  const label = shown.map(([name, count]) => `${name}: ${count}`).join(", ")
  const drawing = svg("svg", { role: "img", "aria-label": label }, ...layers)
  $("tower").replaceChildren(drawing)
  // Fits the longest name, which can be as long as "Open Policy Agent"
  const { x, y, width, height } = drawing.getBBox()
  drawing.setAttribute("viewBox", `${x - 2} ${y - 2} ${Math.max(width + 4, 300)} ${height + 4}`)
}

// ---------- Search ----------

// On a phone the answer lands below the fold
function reveal(section) {
  if (section.getBoundingClientRect().top < innerHeight * 0.7) return
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
  section.scrollIntoView({ behavior: calm ? "auto" : "smooth" })
}

let latest = 0

async function show(username, remember = true) {
  const turn = ++latest
  document.body.toggleAttribute("data-busy", true)
  $("status").textContent = `Asking GitHub about ${username}`
  try {
    const profile = await load(username)
    if (turn !== latest) return // a newer search is on its way
    render(profile)
    $("status").textContent = ""
    if (remember) {
      history.replaceState(null, "", `?u=${encodeURIComponent(profile.username)}`)
      reveal($("profile"))
    }
  } catch (error) {
    if (turn !== latest) return
    $("status").textContent = error instanceof LookupError ? error.message : "GitHub did not answer. Check your connection."
  } finally {
    if (turn === latest) document.body.toggleAttribute("data-busy", false)
  }
}

$("search").addEventListener("submit", (event) => {
  event.preventDefault()
  show($("username").value.trim().replace(/^@/, ""))
})
for (const button of document.querySelectorAll("[data-user]"))
  button.addEventListener("click", () => {
    $("username").value = button.dataset.user
    show(button.dataset.user)
  })

container.then((health) => {
  $("version").textContent = health
    ? `This page is served by commit ${health.version.slice(0, 7)}, in ${health.environment}.`
    : "This demo is the same page, served as static files."
})

const asked = new URLSearchParams(location.search).get("u")
if (asked) $("username").value = asked
show(asked ?? DEFAULT_USER, false)
