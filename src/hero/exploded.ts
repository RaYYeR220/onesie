/**
 * The landing object: an agent run replayed as a stack of sheets, one per step,
 * each showing only what that step added, compressing into the finished app.
 */

export interface HeroRun {
  id: "clue" | "brew" | "ten";
  who: string;
  app: string;
  dot: string;
  tasks: string[];
  built: string;
  credits: number;
  result: string;
}

export const STEPS = [
  "Reading the workshop rules",
  "Planning the app",
  "Writing app/app.js",
  "Styling app/app.css",
  "Filling in gift.json",
  "Checking the page loads",
];

export const RUNS: HeroRun[] = [
  {
    id: "clue",
    who: "Mabel",
    app: "Clue Pal",
    dot: "#e3a13a",
    tasks: [
      "Reading AGENTS.md and the template limits",
      "Sketching one screen: letters, answers, glasses",
      "Adding the pattern search for _ R _ S _",
      "Setting body text to 22px, big and clear",
      "Writing in Mabel's name and the hall table",
      "Opening the preview and typing a pattern",
    ],
    built: "7m 40s",
    credits: 11.2,
    result: "One-page crossword helper with a glasses note, deployed",
  },
  {
    id: "brew",
    who: "Tom",
    app: "Brew Day",
    dot: "#e8b04a",
    tasks: [
      "Reading AGENTS.md and the template limits",
      "Planning gravity inputs and an ABV readout",
      "Working out ABV from OG and FG",
      "Styling the readout, calm and tidy",
      "Writing in Tom's stout and brew day",
      "Opening the preview, entering 1.052 and 1.010",
    ],
    built: "6m 12s",
    credits: 9.4,
    result: "Gravity log with an ABV readout for one stout, deployed",
  },
  {
    id: "ten",
    who: "Dad",
    app: "Ten",
    dot: "#ff5a36",
    tasks: [
      "Reading AGENTS.md and the template limits",
      "Planning one session card and a Done button",
      "Building the nine-week plan to 10k",
      "Making the Done button big and cheerful",
      "Writing in Dad and today's session",
      "Opening the preview and pressing Done",
    ],
    built: "5m 58s",
    credits: 8.7,
    result: "Nine-week 10k plan showing today's session, deployed",
  },
];

const P = (a: string, b: string) => `<span class="p"><i class="p0">${a}</i><i class="p1">${b}</i></span>`;
const GUIDES = `<div class="g"><span>18px min · 44px targets</span></div>`;
const APPS: Record<HeroRun["id"], () => string> = {
  clue: () => `<div class="mini app-clue">${GUIDES}<div class="scr">
   <div class="top b"><span>Clue Pal</span><span>Sat 7 Dec</span></div>
   <div class="hello b">Good morning,<br>${P("{name}", "Mabel")}</div>
   <div class="lbl b">Letters you know</div>
   <div class="pat b ctl"><span class="c"></span><span class="c f"><em class="w" style="--i:0">R</em></span><span class="c"></span><span class="c f"><em class="w" style="--i:1">S</em></span><span class="c"></span></div>
   <div class="res"><div class="rw b"><em class="w" style="--i:2">CRISP</em></div><div class="rw b"><em class="w" style="--i:3">PROSE</em></div><div class="rw b"><em class="w" style="--i:4">ARISE</em></div></div>
   <div class="glass b ctl"><span class="k">Glasses · last seen</span><span class="v">${P("{place}, {time}", "hall table, 10:42")}</span></div>
 </div></div>`,
  brew: () => `<div class="mini app-brew">${GUIDES}<div class="scr">
   <div class="top b"><span>Brew Day</span><span>Batch 7</span></div>
   <div class="hello b">${P("{name}", "Tom")}’s stout</div>
   <div class="day b">Day ${P("{n}", "9")} in the fermenter</div>
   <div class="bar b"><i></i></div>
   <div class="grav"><div class="gf b ctl"><span class="k">OG</span><span class="v"><span class="ph">–</span><em class="w" style="--i:0">1.052</em></span></div><div class="gf b ctl"><span class="k">FG</span><span class="v"><span class="ph">–</span><em class="w" style="--i:1">1.010</em></span></div></div>
   <div class="abv b"><span class="n"><span class="ph">–</span><em class="w" style="--i:3">5.5%</em></span><small>ABV</small></div>
   <div class="btn2 b ctl">Log a reading</div>
 </div></div>`,
  ten: () => `<div class="mini app-ten">${GUIDES}<div class="scr">
   <div class="top b"><span>Ten</span><span>Week 4 of 9</span></div>
   <div class="hello b">Morning, ${P("{name}", "Dad")}</div>
   <div class="wk b">Week 4 · Day 2</div>
   <div class="sess b">Run 8<br>walk 2</div>
   <div class="rep b">×3</div>
   <div class="dots b"><i class="d"></i><i class="d"></i><i class="d"></i><i class="n"></i><i></i><i></i><i></i><i></i><i></i></div>
   <div class="done b ctl"><em class="w" style="--i:0">✓</em>Done</div>
 </div></div>`,
};

export function mountExploded(root: HTMLElement): () => void {
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector(s) as T;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const STEP_MS = reduce ? 2600 : 1500;
  const NEW_MS = 600;
  const PLAY_MS = 900;
  const COMP_MS = 950;
  const FIN_MS = 550;
  const FLAT_MS = reduce ? 300 : 1150;
  const HOLD_MS = 3400;
  const UNFLAT_MS = reduce ? 300 : 1050;
  const GAP = 56;
  const LIFT = 90;
  const CUM = [0, 0.05, 0.16, 0.45, 0.66, 0.81, 0.94, 1];
  const scene = $("#scene");
  const stack = $("#stack");
  const svg = root.querySelector("#leaders") as SVGSVGElement;
  const labsEl = $("#labs");
  const layers = [...stack.querySelectorAll<HTMLElement>(".layer")];
  const fin = layers[6];
  const sheets = layers.slice(0, 6);
  let ri = 0;
  let epoch = 0;
  let paused = false;
  let iso = -1;
  let cur = 0;
  let alive = true;
  let trackRaf = 0;
  const OWN = [1, 2, 3, 6, 6, 6];
  const PRE = [0, 1, 2, 6, 4, 5];

  const labs = STEPS.map((t, j) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lab";
    b.innerHTML = `<span class="ix">0${j + 1}</span><span class="tt">${t.replace(/(app\/app\.(?:js|css)|gift\.json)/, "<code>$1</code>")}</span><span class="st"></span>`;
    labsEl.appendChild(b);
    return b;
  });
  const lines = STEPS.map(() => {
    const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
    svg.appendChild(l);
    return l;
  });

  const setStage = (m: HTMLElement | null, s: number) => {
    if (!m) return;
    m.dataset.stage = String(s);
    for (let i = 1; i <= 6; i++) m.classList.toggle("ge" + i, s >= i);
  };
  const miniOf = (L: HTMLElement) => L.querySelector<HTMLElement>(".mini");

  function tween(el: HTMLElement, f: (x: number) => string) {
    let v = 0;
    let raf = 0;
    return {
      set(x: number) {
        cancelAnimationFrame(raf);
        v = x;
        el.textContent = f(x);
      },
      to(x: number, ms: number) {
        cancelAnimationFrame(raf);
        const a = v;
        const t0 = performance.now();
        const st = (n: number) => {
          const p = Math.min(1, (n - t0) / ms);
          const e = 1 - Math.pow(1 - p, 3);
          v = a + (x - a) * e;
          el.textContent = f(v);
          if (p < 1) raf = requestAnimationFrame(st);
        };
        raf = requestAnimationFrame(st);
      },
    };
  }
  const credits = tween($("#credits"), (x) => x.toFixed(1));
  const setState = (s: string) => {
    $("#state").dataset.s = s;
    $("#stateTxt").textContent = s;
  };
  function setTask(t: string) {
    const v = $("#task");
    v.classList.add("swap");
    setTimeout(() => {
      v.textContent = t;
      v.classList.remove("swap");
    }, reduce ? 0 : 200);
  }

  function place() {
    const comp = scene.classList.contains("comp");
    sheets.forEach((L, j) => {
      const on = j < cur;
      L.classList.toggle("on", on);
      L.classList.toggle("cur", j === cur - 1 && !comp);
      let z = on ? j * GAP : j * GAP + LIFT;
      if (comp) z = j * 1.2;
      if (iso === j) z += 34;
      L.style.transform = `translateZ(${z}px)`;
    });
    fin.style.transform = `translateZ(${comp ? 9 : 6 * GAP}px)`;
    labs.forEach((b, j) => {
      b.classList.toggle("on", j < cur);
      b.classList.toggle("cur", j === cur - 1 && !scene.classList.contains("done"));
    });
    $("#stepN").textContent = String(Math.max(cur, 0));
    const k = Math.max(cur, 1);
    $("#mstep").innerHTML = `<span class="ix">0${k}</span><span class="tt">${STEPS[k - 1]}</span>`;
  }
  function build(i: number) {
    ri = i;
    const r = RUNS[i];
    layers.forEach((L) => {
      L.innerHTML = APPS[r.id]() + '<i class="mk"></i>';
    });
    sheets.forEach((L, j) => setStage(miniOf(L), PRE[j]));
    setStage(miniOf(fin), 6);
    $("#appName").textContent = r.app;
    $("#who").textContent = r.who;
    $("#who2").textContent = r.who;
    $("#appDot").style.background = r.dot;
    $("#rTitle").textContent = `${r.app}, made for ${r.who}.`;
    $("#rcpt").innerHTML = `built in ${r.built}<br>${r.credits} credits · 6 steps`;
    $("#taskK").textContent = "current_task";
    scene.classList.remove("comp", "fin", "flat", "done");
    cur = 0;
    place();
    credits.set(0);
    setState("new");
    $("#task").textContent = "Waiting for a bench";
  }
  function land(k: number) {
    const r = RUNS[ri];
    cur = k;
    place();
    setTimeout(() => setStage(miniOf(sheets[k - 1]), OWN[k - 1]), reduce ? 0 : 380);
    setTask(r.tasks[k - 1]);
    credits.to(CUM[k] * r.credits, 1100);
  }
  const wait = (ms: number, my: number) =>
    new Promise<boolean>((res) => {
      let left = ms;
      let last = performance.now();
      const tick = () => {
        if (my !== epoch || !alive) return res(false);
        const n = performance.now();
        if (!paused) left -= n - last;
        last = n;
        if (left <= 0) res(true);
        else setTimeout(tick, 40);
      };
      setTimeout(tick, 40);
    });
  async function play(i: number, from: number, my: number) {
    for (;;) {
      if (from === 0) {
        build(i);
        if (!(await wait(NEW_MS, my))) return;
        from = 1;
      }
      setState("running");
      for (let k = from; k <= 6; k++) {
        land(k);
        if (!(await wait(k === 6 ? STEP_MS + PLAY_MS : STEP_MS, my))) return;
      }
      const r = RUNS[ri];
      scene.classList.add("done");
      setState("done");
      credits.to(r.credits, 500);
      place();
      $("#taskK").textContent = "result";
      setTask(r.result);
      scene.classList.add("comp");
      place();
      if (!(await wait(COMP_MS, my))) return;
      scene.classList.add("fin");
      if (!(await wait(FIN_MS, my))) return;
      scene.classList.add("flat");
      if (!(await wait(FLAT_MS + HOLD_MS, my))) return;
      scene.classList.remove("flat");
      if (!(await wait(UNFLAT_MS, my))) return;
      scene.classList.remove("fin");
      sheets.forEach((L) => L.classList.remove("on"));
      if (!(await wait(450, my))) return;
      i = (i + 1) % RUNS.length;
      from = 0;
    }
  }
  function isolate(j: number) {
    if (scene.classList.contains("comp") || j >= cur) return;
    iso = j;
    paused = true;
    scene.dataset.iso = String(j);
    sheets.forEach((L, x) => L.classList.toggle("iso", x === j));
    place();
  }
  function release() {
    iso = -1;
    paused = false;
    delete scene.dataset.iso;
    sheets.forEach((L) => L.classList.remove("iso"));
    place();
  }
  labs.forEach((b, j) => {
    b.addEventListener("mouseenter", () => isolate(j));
    b.addEventListener("focus", () => isolate(j));
    b.addEventListener("mouseleave", release);
    b.addEventListener("blur", release);
    b.addEventListener("click", () => (iso === j ? release() : isolate(j)));
  });

  function track() {
    if (!alive) return;
    const sr = scene.getBoundingClientRect();
    let maxX = 0;
    const pts = sheets.map((L) => {
      const m = L.querySelector(".mk");
      if (!m) return null;
      const q = m.getBoundingClientRect();
      const p = { x: q.left - sr.left, y: q.top - sr.top };
      maxX = Math.max(maxX, p.x);
      return p;
    });
    const LX = maxX + 44;
    pts.forEach((p, j) => {
      if (!p) return;
      labs[j].style.transform = `translate(${LX}px,${p.y - 15}px)`;
      const l = lines[j];
      l.setAttribute("x1", String(p.x + 5));
      l.setAttribute("y1", String(p.y));
      l.setAttribute("x2", String(LX - 12));
      l.setAttribute("y2", String(p.y));
      l.style.opacity = labs[j].classList.contains("on") && !scene.classList.contains("comp") ? "1" : "0";
      l.classList.toggle("cur", labs[j].classList.contains("cur"));
    });
    trackRaf = requestAnimationFrame(track);
  }

  stack.style.transition = "none";
  build(0);
  layers.forEach((L) => (L.style.transition = "none"));
  cur = 2;
  place();
  setStage(miniOf(sheets[0]), 1);
  setStage(miniOf(sheets[1]), 2);
  setState("running");
  $("#task").textContent = RUNS[0].tasks[1];
  credits.set(CUM[2] * RUNS[0].credits);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      stack.style.transition = "";
      layers.forEach((L) => (L.style.transition = ""));
    }),
  );
  track();
  const my = ++epoch;
  const start = setTimeout(() => {
    if (my === epoch) play(0, 3, my);
  }, 600);

  return () => {
    alive = false;
    epoch++;
    clearTimeout(start);
    cancelAnimationFrame(trackRaf);
    labsEl.replaceChildren();
    svg.replaceChildren();
  };
}
