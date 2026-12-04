/* The Christmas Collection by Zako Studio — shared settings, tracking and helpers.
   Edit CAMPAIGN below to update details shown on the landing and booking pages. */

window.CAMPAIGN = {
  instagram: "zakostudi0",
  city: "South Surrey",
  fromPrice: 190,

  // ---- Details you haven't confirmed yet. Leave null to show the neutral wording. ----
  studioArea: "South Surrey", // e.g. "Kitsilano, Vancouver" — the exact address is only sent after confirming
  deliveryTime: "within 1–2 days of your session", // e.g. "within 2 weeks of your session"
  reschedulePolicy: null,    // e.g. "You can move your session once, up to 48 hours before, at no cost."
  maxCouplesNote: null,      // optional extra line for couples

  // ---- Where the session happens. "home" is only for families already decorated at home. ----
  locations: {
    studio: {
      label: "In our studio",
      sub: "South Surrey · sets ready",
      helper: "A fireplace living room, a cozy reading nook and a Christmas kitchen, styled and ready in our South Surrey studio.",
      where: "In our South Surrey studio",
      request: "In studio (South Surrey)"
    },
    home: {
      label: "At your home",
      sub: "Already decorated for Christmas",
      helper: "Already decorated for Christmas? I’ll photograph your family at home, with your own tree and traditions. Available for homes that are set up for the season.",
      where: "At your decorated home",
      request: "At the family's home (already decorated)"
    }
  },

  // ---- The experiences (prices are fixed; session lengths can be changed in the admin page) ----
  packages: {
    quick: {
      name: "The Keepsake",
      price: 190,
      minutes: 15,
      images: "10+",
      people: 5,
      line: "Your Christmas card photo, done beautifully. One festive scene and a timeless family portrait you’ll frame for years.",
      homeLine: "Your Christmas card photo, by your own tree. One festive corner of your home, done beautifully.",
      photo: "/christmas/img/pkg-keepsake",
      alt: "A family of three hugging on a bench beside a white-and-gold Christmas tree"
    },
    mini: {
      name: "The Story",
      price: 300,
      minutes: 30,
      images: "20+",
      people: 5,
      line: "Most popular. Two scenes, the fireside and the Christmas kitchen, with time for the kids to warm up and simply be themselves.",
      homeLine: "Most popular. The tree, the couch, the kitchen. Time for the kids to warm up in their own space and simply be themselves.",
      photo: "/christmas/img/pkg-story",
      alt: "A brother and sister sharing cookies and hot chocolate by the fireplace"
    },
    extended: {
      name: "The Heirloom",
      price: 600,
      minutes: 60,
      images: "40+",
      people: 7,
      line: "Baby’s first Christmas, the grandparents, every set in the studio. The whole story, told properly, with photos you’ll pass down.",
      homeLine: "Baby’s first Christmas at home, the grandparents, every room you’ve decorated. The whole story, told properly.",
      photo: "/christmas/img/pkg-heirloom-baby",
      focus: "50% 42%",
      alt: "Parents curled around their baby in a Santa suit, kissing his cheeks, seen from above"
    }
  }
};

(function () {
  const store = (() => {
    try { const s = window.sessionStorage; s.setItem("_t", "1"); s.removeItem("_t"); return s; }
    catch { return null; }
  })();
  const get = (k) => { try { return store ? store.getItem(k) : null; } catch { return null; } };
  const set = (k, v) => { try { store && store.setItem(k, v); } catch {} };

  // Anonymous id for this browser tab only (no cookies, cleared when the tab closes).
  let sid = get("zs_sid");
  if (!sid) {
    sid = Math.random().toString(36).slice(2, 12);
    set("zs_sid", sid);
  }

  // Campaign source from UTM parameters (first one seen in this tab wins).
  const params = new URLSearchParams(location.search);
  const fromUrl = {
    source: params.get("utm_source"),
    medium: params.get("utm_medium"),
    campaign: params.get("utm_campaign"),
    content: params.get("utm_content")
  };
  if (fromUrl.source || fromUrl.campaign) {
    if (!get("zs_utm")) set("zs_utm", JSON.stringify(fromUrl));
  } else if (!get("zs_utm") && /instagram|facebook|fbclid/i.test(document.referrer + location.search)) {
    set("zs_utm", JSON.stringify({ source: /facebook/i.test(document.referrer) ? "facebook" : "instagram", medium: "referral" }));
  }
  const utm = (() => { try { return JSON.parse(get("zs_utm") || "{}"); } catch { return {}; } })();

  // Devices marked "don't count me" on the bookings page are never tracked.
  const internal = (() => { try { return localStorage.getItem("zs_internal") === "1"; } catch { return false; } })();

  const sent = new Set();
  function track(e, extra = {}, once = false) {
    if (internal) return;
    if (once) {
      const key = `${e}:${extra.pkg || ""}`;
      if (sent.has(key) || get(`zs_once_${key}`)) return;
      sent.add(key);
      set(`zs_once_${key}`, "1");
    }
    const body = JSON.stringify({ e, s: sid, p: location.pathname, pkg: extra.pkg || null, utm });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }))) return;
    } catch {}
    try { fetch("/api/track", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => {}); } catch {}
  }

  // Any element with data-track="event" (and optional data-pkg) is tracked on click.
  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-track]");
    if (el) track(el.dataset.track, { pkg: el.dataset.pkg });
  });

  const money = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

  // Open start times on a session day, kept next to existing bookings so families are
  // booked back to back (each rented studio hour is used well). On an empty day the
  // first few consecutive slots from opening are offered.
  function openTimes(day, busy, dur, buf) {
    const taken = (busy[day.date] || []).filter(([s, e]) => e > day.start && s < day.end);
    const fits = (s) => s >= day.start && s + dur <= day.end && !taken.some(([bs, be]) => s < be + buf && bs < s + dur + buf);
    const cands = new Set();
    if (!taken.length) {
      for (let k = 0; k < 3; k++) cands.add(day.start + k * (dur + buf));
    } else {
      cands.add(day.start);
      for (const [bs, be] of taken) {
        cands.add(be + buf);
        cands.add(be + buf + dur + buf);
        cands.add(bs - buf - dur);
      }
    }
    return [...cands].filter(fits).sort((a, b) => a - b);
  }

  const clock = (m) => { const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 === 0 ? 12 : h % 12}:${String(mm).padStart(2, "0")} ${h >= 12 ? "p.m." : "a.m."}`; };
  const fmtDate = (iso, o) => new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", ...o }).format(new Date(`${iso}T12:00:00Z`));

  window.ZS = {
    track, utm, sid, money, openTimes, clock, fmtDate,
    instagramUrl: `https://instagram.com/${window.CAMPAIGN.instagram}`,
    // Opens a direct message in the Instagram app (works inside Instagram's in-app browser too).
    dmUrl: `https://ig.me/m/${window.CAMPAIGN.instagram}`
  };
})();

/* Studio / home toggle shared by the landing and booking pages. */
window.ZSLocation = {
  current() {
    const q = new URLSearchParams(location.search).get("loc");
    if (q === "home" || q === "studio") return q;
    try { return sessionStorage.getItem("zs_loc") || "studio"; } catch { return "studio"; }
  },
  set(v) { try { sessionStorage.setItem("zs_loc", v); } catch {} },
  html(active) {
    const L = window.CAMPAIGN.locations;
    return `<div class="loc-toggle" role="radiogroup" aria-label="Where would you like your session?">` +
      ["studio", "home"].map((k) => `<button type="button" role="radio" class="loc-opt" data-loc="${k}" aria-checked="${active === k}">` +
        `<span class="loc-label">${L[k].label}</span><span class="loc-sub">${L[k].sub}</span></button>`).join("") + `</div>`;
  },
  mount(el, onChange) {
    const draw = (v) => {
      el.innerHTML = this.html(v);
      el.querySelectorAll(".loc-opt").forEach((b) => b.addEventListener("click", () => {
        const next = b.dataset.loc; this.set(next); draw(next); onChange(next);
        if (window.ZS && ZS.track) ZS.track("location_select", { loc: next });
      }));
    };
    draw(this.current());
  }
};
