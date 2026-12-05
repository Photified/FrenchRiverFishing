"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const clamp = (number, low, high) => Math.max(low, Math.min(high, number));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const amount = value => value.toFixed(2);
  const river=window.FrenchRiver;
  const {Tournament,species,habitats,choose,sessionLength,weight}=window.FishingTournament;
  const spots = [
    {name:"Left bank",x:-7.3,z:16.5,depth:.79,weight:.6},
    {name:"Straight ahead",x:1.0,z:21,depth:1,weight:0},
    {name:"Right bank",x:10.7,z:15.4,depth:.86,weight:.4}
  ];
  const cottageTargets=["Granite shelf","Cove mouth","Dock edge"];
  const lures = [
    {name:"Paddle Tail",speed:2.02,sink:.85,reach:5.1,lift:.31,swimDepth:1.15,dart:1.5,hint:"Steady swim or let it sink."},
    {name:"Jerkbait",speed:2.25,sink:-.049,reach:1.62,lift:-.59,dart:3.1,hint:"Twitch and pause above cover."},
    {name:"Blade Jig",speed:1.63,sink:3.25,bottomJig:true,dart:.92,hint:"Release the reel to hit bottom. Twitch, then let it fall again."},
    {name:"Spinnerbait",speed:2.31,sink:.48,reach:3.15,lift:.42,dart:1.4,hint:"Slow-roll along the weed edge."},
    {name:"Micro Spoon",speed:1.79,sink:1.14,reach:12.2,lift:.48,dart:1.72,hint:"Flutter it down to schooling fish."}
  ];
  const getStorage = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  const setStorage = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Play remains available in private mode. */ }
  };
  function drawWeight(element, value) {
    element.replaceChildren(document.createTextNode(amount(value) + " "));
    const label = document.createElement("small");
    label.textContent = "lb";
    element.append(label);
  }

  class GameSound {
    constructor() {
      this.muted = getStorage("frb.muted", false);
      this.nextDrag = 0;
    }

    wake() {
      if (this.muted) return;
      try {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        if (!this.context) this.context = new Context();
        if (this.context.state === "suspended") this.context.resume().catch(() => {});
      } catch { /* Audio is optional. */ }
    }

    tone(frequency, finish, duration, volume, type = "sine", delay = 0) {
      if (this.muted || !this.context || this.context.state !== "running") return;
      const start = this.context.currentTime + delay;
      const oscillation = this.context.createOscillator(), gain = this.context.createGain();
      oscillation.type = type;
      oscillation.frequency.setValueAtTime(frequency, start);
      oscillation.frequency.exponentialRampToValueAtTime(finish, start + duration);
      gain.gain.setValueAtTime(Math.max(.001, volume), start);
      gain.gain.exponentialRampToValueAtTime(.001, start + duration);
      oscillation.connect(gain).connect(this.context.destination);
      oscillation.start(start); oscillation.stop(start + duration + .015);
    }

    splash(volume = .17) {
      if (this.muted || !this.context || this.context.state !== "running") return;
      const ctx = this.context, source = ctx.createBufferSource(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
      const samples = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .43), ctx.sampleRate);
      const data = samples.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * .22));
      }
      source.buffer = samples;
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2100, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + .42);
      gain.gain.value = volume;
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
    }

    tick(time, running, reeling) {
      if ((!running && !reeling) || time < this.nextDrag) return;
      this.nextDrag = time + (running ? .07 : .125);
      this.tone(running ? 224 : 175, running ? 125 : 99, .048, running ? .065 : .025, "triangle");
    }

    call(kind) {
      switch (kind) {
        case "cast": this.tone(520, 135, .27, .05, "triangle"); break;
        case "water": this.splash(.22); break;
        case "strike": this.splash(.19); this.tone(123, 55, .20, .18, "triangle"); break;
        case "hook": this.tone(160, 58, .28, .14, "sawtooth"); break;
        case "lost": this.tone(380, 89, .24, .11, "triangle"); break;
        case "landed":
          this.splash(.13);
          this.tone(330, 331, .25, .10, "triangle");
          this.tone(440, 442, .28, .11, "triangle", .09);
          this.tone(660, 660, .38, .10, "triangle", .17);
          break;
      }
    }
  }

  const scene = new window.BassScene($("lake"));
  const start = $("start");
  start.disabled = true;
  start.textContent = "Loading the lake";
  scene.ready.then(() => {
    start.disabled = false;
    start.textContent = "Start fishing";
  }).catch(error => {
    console.error(error);
    start.textContent = "Reload to try again";
    start.disabled = false;
    start.addEventListener("click", () => location.reload(), {capture:true,once:true});
  });

  const audio = new GameSound();
  const boat={...river.start};
  const pockets=new Map();
  const lostLures=new Set(), testedCover=new Set();
  let cover=[],snag=null;
  const {coverAt,coverDistance}=window.RiverGraphics;
  let tournament=null,boatMode=false,water=river.spot(boat.x,boat.z),nextBoatHud=0;
  let chartStamp=-1;
  const records=getStorage("frb.tournament.records",{});
  let installPrompt, toastTimer, lastDialogFocus, elapsed = 0, lastFrame = 0, lastDisplayed = "", wasPlaying = false;
  let mode = "home", phase = "ready", modal = "", portraitAllowed = false;
  let remaining = sessionLength, selected = 0, lureIndex = 0;
  let aim = [spots[0].x, spots[0].z], rod = 0, rodTarget = 0, castCharge = 0;
  let flight = null, lure = null, ripple = null, fish = [], fight = null;
  let school = [], recall = false, retrieveSpeed = 0, lookCue = "";
  let strike=null, landing=null, twitchSide=1, strikeTipUntil=0;
  let twitchLeft=0, retrieveTime=0, stillTime=0, hookGrace=0, phaseStarted=0;
  let reelStreak=0, lastReelStop=-Infinity, lastTwitch=-Infinity, lastLook=-Infinity, lureLooks=0;
  const directions = new Map();
  const throttles = new Map();
  const lineReleaseInputs = new Set();
  let pressed = null, swipe = null, aimDrag = null;

  const spotButtons = spots.map((spot, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "spot";
    button.textContent = spot.name;
    button.addEventListener("click", () => { pickSpot(index); $("action").focus({preventScroll:true}); });
    $("spot-picker").append(button);
    return button;
  });

  const isBlocked = () => mode !== "game" || Boolean(modal) || !$("rotate").hidden || document.hidden;

  function notify(message) {
    window.clearTimeout(toastTimer);
    $("toast").textContent = message;
    $("toast").hidden = false;
    toastTimer = window.setTimeout(() => { $("toast").hidden = true; }, 2600);
  }

  function syncVolume() {
    $("sound").classList.toggle("muted", audio.muted);
    $("sound").setAttribute("aria-pressed", String(audio.muted));
    const description = audio.muted ? "Unmute sound" : "Mute sound";
    $("sound").setAttribute("aria-label", description);
    $("sound").title = description;
  }

  function syncOrientation() {
    const prompt = ($("app").clientHeight >= $("app").clientWidth) &&
      (matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
    const show = mode === "game" && !portraitAllowed && prompt;
    if (show && $("rotate").hidden) { clearInput(); wasPlaying = false; }
    $("rotate").hidden = !show;
  }

  function syncFullscreen() {
    const description = document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen";
    $("fullscreen").setAttribute("aria-label", description);
    $("fullscreen").title = description;
    syncOrientation();
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        if (typeof screen.orientation?.unlock === "function") screen.orientation.unlock();
        await document.exitFullscreen();
      } else if (typeof $("app").requestFullscreen === "function" && document.fullscreenEnabled) {
        await $("app").requestFullscreen();
        if (typeof screen.orientation?.lock === "function") {
          try { await screen.orientation.lock("landscape"); } catch { /* The player may rotate the device manually. */ }
        }
      } else {
        notify("Fullscreen is unavailable here. You can still rotate and play.");
      }
    } catch {
      notify("Fullscreen is unavailable here. You can still rotate and play.");
    }
    syncFullscreen();
  }

  function buttonInDialog(label, callback, primary = true) {
    const button = document.createElement("button");
    button.className = "button " + (primary ? "primary" : "ghost");
    button.textContent = label;
    button.addEventListener("click", callback);
    $("dialog-actions").append(button);
  }

  function showDialog(kind, title, copy, pose) {
    if(!modal)lastDialogFocus=document.activeElement;
    modal=kind;
    clearInput();
    wasPlaying=false;
    for(const id of ["home","game","results","utilities"])$(id).inert=true;
    $("dialog-title").textContent = title;
    $("dialog-copy").innerHTML = copy;
    $("dialog-actions").replaceChildren();
    $("dialog-details").replaceChildren();
    $("dialog-details").hidden=true;
    $("dialog-panel").dataset.kind=kind;
    const art=pose?scene.images?.["paul-"+pose]:null;
    $("dialog-host").hidden=!art;
    $("dialog-panel").classList.toggle("with-host",Boolean(art));
    if(art)$("dialog-paul").src=art.src;
    $("dialog").hidden = false;
    $("dialog-panel").scrollTop=0;
  }

  function dismissDialog() {
    $("dialog").hidden = true;
    modal = "";
    for(const id of ["home","game","results","utilities"])$(id).inert=false;
    if (lastDialogFocus instanceof HTMLElement && lastDialogFocus.offsetParent !== null) lastDialogFocus.focus();
    lastDialogFocus = null;
  }

  function pause() {
    if (isBlocked()) return;
    showDialog("pause", "Paused", "<p>Your fishing time is paused.</p>");
    buttonInDialog("Resume", dismissDialog);
    buttonInDialog("Paul’s fishing guide", () => howToPlay(true), false);
    buttonInDialog("Main menu", home, false);
    $("dialog-actions").firstElementChild.focus();
  }

  function dialogDetails(content) {
    const details=$("dialog-details");
    details.innerHTML=content;
    details.hidden=false;
  }

  function howToPlay(fromPause = false) {
    showDialog(fromPause ? "helpPaused" : "help", "Paul’s fishing guide",
      "<p>Try the granite shelf or my dock first. For walleye, let a Blade Jig hit bottom near rock or along a channel edge, then twitch it up and let it fall.</p>","guide");
    dialogDetails(`
      <ol class="guide-steps">
        <li><h3>Drive the boat</h3><p><kbd>↑</kbd> Throttle, <kbd>↓</kbd> reverse, <kbd>←</kbd> <kbd>→</kbd> steer. Switch to Fishing view wherever you stop.</p></li>
        <li><h3>Cast and retrieve</h3><p>Aim with <kbd>←</kbd> <kbd>→</kbd> or drag the marker. Hold and release <kbd>↑</kbd> to cast. Hold <kbd>↓</kbd> to reel. Tap <kbd>←</kbd> <kbd>→</kbd> or Twitch to work the lure. If fish turn away, try a pause or pick another lure in the Tackle Box.</p></li>
        <li><h3>Free a snag</h3><p>Tap the shown arrow when the needle hits green. Land three tugs before time runs out. Three bad tugs or a timeout costs that lure for the tournament.</p></li>
        <li><h3>Set the hook and fight</h3><p>When you see BITE, press <kbd>↓</kbd>, tap Set Hook, or swipe up. Hold <kbd>↑</kbd> to feed line during a run. Pull the rod against the fish and hold <kbd>↓</kbd> to reel when the line settles.</p></li>
        <li><h3>Weigh in</h3><p>Your three heaviest qualifying fish per five-minute session count. The highest combined weight after three sessions wins.</p></li>
      </ol>
      <p class="guide-shortcuts">Keyboard shortcuts <kbd>Space</kbd> main action · <kbd>W</kbd> twitch · <kbd>L</kbd> next lure · <kbd>B</kbd> bring in · <kbd>V</kbd> switch views · <kbd>P</kbd> pause</p>
    `);
    buttonInDialog(fromPause ? "Resume fishing" : "Back", dismissDialog);
    $("dialog-actions").firstElementChild.focus({preventScroll:true});
  }

  function showInstallHelp() {
    showDialog("install", "Install French River Fishing", `
      <p>On Android, open the browser menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>
      <p>On iPhone, open the game in Safari, tap Share, then choose <b>Add to Home Screen</b>.</p>
    `);
    buttonInDialog("Got it", dismissDialog);
    $("dialog-actions").firstElementChild.focus();
  }

  function setMode(nextMode) {
    mode = nextMode;
    $("home").hidden = mode !== "home";
    $("game").hidden = mode !== "game";
    $("results").hidden = mode !== "results";
    $("lake").setAttribute("aria-label",mode==="home"?"Paul’s Cottage overlooking the French River":
      mode==="results"?"Dockside weigh-in at Paul’s Cottage":"French River fishing view");
    syncOrientation();
  }

  function home() {
    dismissDialog();
    boatMode=false;
    setMode("home");
    school=[];
    ready();
    showRecord();
    $("start").focus({preventScroll:true});
  }

  function startGame() {
    if (!scene.images) return;
    audio.wake();
    const event=$("event").value;
    const name=$("event").selectedOptions[0].textContent;
    const bag=event==="open"?"Any of the four species counts today.":"Only "+name+" count today.";
    const tackle=event==="walleye"?"<p>I’ve tied on a Blade Jig. Let it reach bottom, then reel a little and pause.</p>":"";
    showDialog("briefing","Tournament briefing",
      "<p>We’re starting here at the cottage. Fish by the dock or take the boat out.</p>"+tackle,"welcome");
    dialogDetails(`
      <ul class="briefing-cards">
        <li><h3>Eligible fish</h3><p>${bag}</p></li>
        <li><h3>Three sessions</h3><p>You’ve got five minutes per session.</p></li>
        <li><h3>Weigh-in</h3><p>Bring your three heaviest qualifying fish each round. I’ll track the combined weight.</p></li>
      </ul>
    `);
    buttonInDialog("Start session 1",()=>{
      dismissDialog();
      tournament=new Tournament(event);
      lostLures.clear();
      Object.assign(boat,river.start);
      lureIndex=event==="walleye"?2:0;
      startSession();
    });
    buttonInDialog("Back",dismissDialog,false);
    $("dialog-actions").firstElementChild.focus({preventScroll:true});
  }

  function startSession() {
    remaining = sessionLength;
    wasPlaying = false;
    boatMode=false;
    boat.speed=0;
    pockets.clear();
    setWater(true);
    setMode("game");
    ready(water.area==="cottage"?"Try the dock edge or take the boat out.":undefined);
    syncHud();
    if ($("rotate").hidden) $("action").focus({preventScroll:true});
  }

  function result() {
    const session=tournament.finish(),ended=tournament.session===3;
    const total=session.standings.find(angler=>angler.player).weight;
    if(ended && total>(records[tournament.target]??0)) {
      records[tournament.target]=total;
      setStorage("frb.tournament.records",records);
    }
    clearInput();
    setMode("results");
    $("result-kicker").textContent=ended?"FINAL STANDINGS":"SESSION "+tournament.session+" / 3";
    drawWeight($("result-weight"), total);
    const place=session.standings.findIndex(angler=>angler.player)+1;
    const pose=ended&&place===1?"celebrate":"weigh-in";
    $("result-paul").src=scene.images["paul-"+pose].src;
    $("result-host-copy").textContent=ended?
      (place===1?"That’s the winning bag. Nice fishing!":"Thanks for fishing with us. Here’s where everyone finished."):
      (session.fish.length?"I’ve weighed your bag. There’s still time to move up.":
        "No qualifying fish this session. Try a different depth next round.");
    $("result-caption").textContent=ended?
      tournament.label+" · "+(place===1?"Tournament winner":"Finished "+ordinal(place)+" of "+session.standings.length):
      amount(session.weight)+" lb this session · "+ordinal(place)+" overall · "+tournament.label;
    $("result-fish").hidden=ended || !session.fish.length;
    $("result-fish").replaceChildren(...session.fish.map(entry => {
      const item = document.createElement("li");
      item.textContent = amount(entry.weight) + " lb · " + entry.name + " · " + entry.spot;
      return item;
    }));
    $("result-standings").replaceChildren(...standingRows(session.standings));
    $("again").textContent=ended?"New tournament":"Start session "+(tournament.session+1);
    $("again").focus({preventScroll:true});
  }

  function ordinal(n) {
    return n+({1:"st",2:"nd",3:"rd"}[n]??"th");
  }

  function showRecord() {
    drawWeight($("home-record"),Number(records[$("event").value])||0);
  }

  function standingRows(standings) {
    return standings.map((angler,index)=>{
      const item=document.createElement("li");
      if(angler.player)item.className="player";
      [ordinal(index+1),angler.name,amount(angler.weight)+" lb"].forEach(text=>{
        const part=document.createElement("span");
        part.textContent=text;
        item.append(part);
      });
      return item;
    });
  }

  function showStandings() {
    if(isBlocked()||!tournament)return;
    showDialog("standings",tournament.label,"<p>Combined weight from the best three qualifying fish per session.</p>");
    const list=document.createElement("ol");
    list.className="leaderboard";
    list.append(...standingRows(tournament.standings()));
    $("dialog-copy").append(list);
    buttonInDialog("Resume",dismissDialog);
    $("dialog-actions").firstElementChild.focus();
  }

  function syncHud() {
    const time = Math.max(0, Math.ceil(remaining));
    const value = Math.floor(time / 60) + ":" + String(time % 60).padStart(2, "0");
    if (value !== lastDisplayed) {
      $("timer").textContent = value;
      $("timer").classList.toggle("urgent", time <= 20);
      lastDisplayed = value;
    }
    if(!tournament)return;
    tournament.advance(sessionLength-remaining);
    const standings=tournament.standings();
    $("place").textContent=(standings.findIndex(angler=>angler.player)+1)+" / "+standings.length;
    $("session-label").textContent="SESSION "+tournament.session+" / 3";
    drawWeight($("total"),weight(tournament.player));
  }

  function tip(text, hot = false) {
    if ($("tip-text").textContent !== text) $("tip-text").textContent = text;
    $("cast-key").hidden=phase!=="ready" || boatMode || lostLures.size===lures.length;
    $("tip").classList.toggle("hot", hot);
  }

  function setPhase(next) {
    phase = next;
    $("game").dataset.phase=next;
    phaseStarted = elapsed;
    const available = ["ready", "retrieve", "strike", "fight", "snag"].includes(phase);
    const action = $("action");
    $("spot-picker").hidden = boatMode || phase !== "ready";
    $("aim-marker").hidden = boatMode || phase !== "ready";
    $("charge").hidden = phase !== "ready" || pressed?.kind !== "cast";
    $("left-controls").hidden = !boatMode && !available;
    $("view-switch").disabled = !boatMode && phase !== "ready";
    $("dock-guide").hidden=boatMode||phase!=="ready"||water.area!=="cottage";
    $("right").disabled = !boatMode && phase === "strike";
    $("left").disabled = !boatMode && phase === "strike";
    $("up").disabled = !boatMode && phase !== "ready" && phase !== "fight";
    $("down").disabled = !boatMode && !["retrieve","strike","fight"].includes(phase);
    $("up").setAttribute("aria-label",boatMode?"Throttle":phase==="fight"?"Let out line":lostLures.size===lures.length?"Weigh in":"Cast");
    $("down").setAttribute("aria-label",boatMode?"Reverse":phase==="strike"?"Set hook":"Reel");
    $("left").setAttribute("aria-label",boatMode?"Steer left":"Rod left");
    $("right").setAttribute("aria-label",boatMode?"Steer right":"Rod right");
    $("secondary").hidden = phase !== "retrieve" || recall;
    $("recall").hidden = phase !== "retrieve" || recall;
    $("action").disabled = recall;
    $("fight-meter").hidden = phase !== "fight";
    $("snag-meter").hidden = phase !== "snag";
    $("lure-readout").hidden = phase !== "retrieve" && phase !== "strike";
    $("catch-card").hidden = phase !== "landed";
    $("hook-meter").hidden = phase !== "strike";
    action.hidden = !available || phase==="snag";
    action.classList.toggle("strike", false);
    action.classList.remove("held");
    const phrases = {
      ready: lostLures.size===lures.length ? ["WEIGH IN", "No lures left"] : ["CAST", "Hold ↑ + release"],
      snag: ["TUG", "Use ← or →"], retrieve: ["REEL", "Hold to reel"],
      strike: ["SET HOOK", "Watch the fish"], fight: ["REEL", "↑ Lets out line"]
    };
    if (available) {
      action.firstElementChild.textContent = phrases[phase][0];
      action.lastElementChild.textContent = phrases[phase][1];
    }
  }

  function pickSpot(index) {
    if (phase !== "ready") return;
    selected = index;
    const spot = spots[selected];
    aim = [spot.x, spot.z];
    const floor=bedDepth();
    for(const fish of school) {
      if(fish.waterDepth===floor || fish.gone)continue;
      fish.home[1]=habitatY(fish.kind,fish.depthPreference,floor);
      fish.position[1]=fish.home[1];
      fish.waterDepth=floor;
    }
    updateWaterHud();
    spotButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  }

  function syncLure() {
    const count=lures.length-lostLures.size;
    const equipped=count ? lures[lureIndex].name : "No lure equipped";
    $("tackle-count").textContent=count ? count+" left" : "Empty";
    $("tacklebox").setAttribute("aria-label","Tackle Box. "+equipped+". "+count+" lures remaining.");
  }

  function bedDepth() {
    return Math.max(.88,water.depth*spots[selected].depth);
  }

  function updateWaterHud() {
    const depth=boatMode?water.depth:bedDepth();
    $("current-spot").textContent=water.name;
    $("water-info").textContent=habitats[water.area].name+" · "+Math.round(depth*3.28)+" ft";
  }

  function setWater(resetTarget=false) {
    water=river.spot(boat.x,boat.z);
    if(resetTarget)selected=water.area==="cottage"?2:0;
    const cell=Math.floor(boat.x/78)+":"+Math.floor(boat.z/78)+":"+water.area;
    if(!pockets.has(cell)) {
      const sites=coverAt(water.area,cell,spots);
      pockets.set(cell,{cover:sites,school:stockRiver(sites)});
    }
    ({cover,school}=pockets.get(cell));
    spotButtons.forEach((button,i)=>{button.textContent=water.area==="cottage"?cottageTargets[i]:spots[i].name;});
  }

  function syncView() {
    $("app").dataset.view=boatMode?"boat":"fishing";
    $("chart-panel").hidden=!boatMode;
    $("view-switch").textContent=boatMode?"Fishing view":"Boat view";
    $("lake").setAttribute("aria-label",mode!=="game"?"Paul’s Cottage overlooking the French River":
      boatMode?"Overhead view of the French River from your boat":"Fishing view at "+water.name);
    if(boatMode)$("boat-speed").textContent="0 km/h";
    updateWaterHud();
  }

  function switchView() {
    if(isBlocked() || (!boatMode && phase!=="ready"))return;
    boatMode=!boatMode;
    boat.speed=0;
    scene.resetBoat();
    chartStamp=-1;
    if(!boatMode)setWater();
    ready(boatMode?"↑ Throttle · ↓ Reverse · ← → Steer":"Aim near cover and cast");
    $("view-switch").focus({preventScroll:true});
  }

  function ready(message) {
    clearInput();
    flight=null; lure=null; fish=[]; fight=null; strike=null; landing=null; snag=null; recall=false; retrieveSpeed=0; hookGrace=0;
    school.forEach(bass=>{bass.interest=0; bass.engaged=0; bass.examined=false; bass.followTime=0; bass.followSide=0; bass.lunging=false;});
    castCharge = 0; rod = 0; rodTarget = 0;
    setPhase("ready");
    syncView();
    pickSpot(selected);
    syncLure();
    if (mode === "game" && !boatMode && $("rotate").hidden) $("action").focus({preventScroll:true});
    tip(message || (lostLures.size===lures.length?"You’re out of tackle. Weigh in your bag.":"Aim near cover and cast"));
  }

  function habitatY(kind,preference,bottom) {
    const clearance=kind.bottomClearance;
    const preferredDepth=clearance===undefined ? kind.depth+(preference-.5)*1.46 :
      bottom-clearance-preference*.39;
    return -clamp(preferredDepth,.38,bottom-.28);
  }

  function stockRiver(sites) {
    const population=[];
    const floor=bedDepth();
    const weights=habitats[water.area].weights;
    const target=tournament?.target;
    const likelyTarget=species[target] && (weights[target]>=12 || (target==="walleye" && water.area==="cottage"));
    for(let spotIndex=0;spotIndex<spots.length;spotIndex++) {
      const spot=spots[spotIndex];
      const number=4+Math.floor(Math.random()*2);
      const anchors=sites.filter(site=>site.lane===spotIndex);
      for(let i=0;i<number;i++) {
        const band=i%2===0 ? -1 : 1;
        const kind=likelyTarget && spotIndex===selected && i===0 ? species[target] : choose(weights);
        const depthPreference=Math.random();
        const anchor=anchors[i%anchors.length];
        const x=anchor.x+band*(.48+Math.random()*1.55);
        const z=anchor.z+(Math.random()-.5)*2.9;
        const y=habitatY(kind,depthPreference,floor);
        const position=[x,y,z];
        const neighbor=sites[((spotIndex+(spotIndex===2?2:1))%spots.length)*3+1];
        const roam=i===number-1 && (spotIndex===1 || Math.random()<.70) ? [neighbor.x,neighbor.z] : null;
        const weight=Math.round((kind.minWeight+spot.weight*.48+Math.random()**2.02*kind.weightRange)*100)/100;
        population.push({
          position,home:[...position],roam,kind,phase:Math.random()*6.283,depthPreference,waterDepth:floor,
          angle:Math.random()*6.283,stroke:0,bank:0,swimSpeed:0,weight,
          length:(.31+Math.cbrt(weight)*.69)*kind.size*(.94+Math.random()*.12),
          willingness:.22+Math.random()*.64, favorite:kind.preferred[Math.floor(Math.random()*kind.preferred.length)],
          shyUntil:0, interest:0, engaged:0, examined:false, followTime:0, lunging:false, gone:false, dive:0
        });
      }
    }
    return population;
  }

  function bringIn() {
    if(phase!=="retrieve" || isBlocked())return;
    recall=true;
    clearInput();
    $("action").disabled=true;
    $("secondary").hidden=true;
    $("recall").hidden=true;
    tip("Bringing the lure in…");
  }

  function cast() {
    if (phase !== "ready" || boatMode || lostLures.size===lures.length) return;
    testedCover.clear();
    const power = clamp(Math.max(castCharge, .32), 0, 1);
    const end = [aim[0], -.06, clamp(aim[1]+(power-.58)*8.0, 8, 25)];
    flight = {end, start: [aim[0]*.13-.55, 1.08, 1.15], age: 0, duration: .88+power*.32,
      release: .30, progress: 0};
    lure = [...flight.start];
    ripple = null;
    retrieveTime=0;stillTime=0;twitchLeft=0;
    reelStreak=0;lureLooks=0;
    lastReelStop=lastTwitch=lastLook=-Infinity;
    lookCue="";strikeTipUntil=0;
    fish=[];
    setPhase("cast");
    tip("Casting");
    audio.call("cast");
  }

  function underwater() {
    return phase === "retrieve" || phase === "strike" || phase === "fight" || phase === "snag";
  }

  function twitch(direction) {
    if (isBlocked()) return;
    if (phase === "strike") { hook(); return; }
    if (phase !== "retrieve" || recall || twitchLeft > .21) return;
    twitchLeft = .34;
    lastTwitch=retrieveTime;
    if(lures[lureIndex].bottomJig)lure[1]=Math.min(-.19,lure[1]+.60);
    twitchSide = typeof direction==="number" ? direction : rod > .17 ? 1 : rod < -.17 ? -1 : -twitchSide;
    audio.tone(226, 120, .074, .035, "triangle");
  }

  function beginSnag(site) {
    clearInput();
    recall=false;
    twitchLeft=0;
    retrieveSpeed=0;
    snag={age:0,tension:.10,next:0,pulls:0,errors:0,direction:lure[0]<=site.x?-1:1};
    setPhase("snag");
    $("snag-meter").dataset.pulls="0";
    $("snag-progress").textContent="0 of 3";
    refreshSnag();
    audio.tone(158,96,.15,.09,"triangle");
  }

  function refreshSnag() {
    const arrow=snag.direction<0?"←":"→";
    const inBand=snag.tension>=.34 && snag.tension<=.72;
    $("snag-needle").style.left=snag.tension*100+"%";
    const seconds=Math.max(0,Math.ceil(12-snag.age))+" s";
    if($("snag-time").textContent!==seconds)$("snag-time").textContent=seconds;
    if($("snag-arrow").textContent!==arrow)$("snag-arrow").textContent=arrow;
    const prompt=inBand?"TUG NOW":"WAIT FOR GREEN";
    if($("snag-prompt").textContent!==prompt)$("snag-prompt").textContent=prompt;
    const tries=3-snag.errors;
    const status=tries+(tries===1?" try left":" tries left");
    if($("snag-errors").textContent!==status)$("snag-errors").textContent=status;
    $("snag-meter").classList.toggle("live",inBand);
    tip("Snagged. Tug "+(snag.direction<0?"left":"right")+" when the needle is in the green.",true);
  }

  function tugSnag(direction) {
    if(snag.age<snag.next)return;
    snag.next=snag.age+.29;
    if(direction===snag.direction && snag.tension>=.34 && snag.tension<=.72) {
      snag.pulls++;
      $("snag-meter").dataset.pulls=String(snag.pulls);
      $("snag-progress").textContent=snag.pulls+" of 3";
      audio.tone(200,350,.10,.065,"triangle");
      if(snag.pulls===3) {
        snag=null;
        lure[1]=Math.min(-.20,lure[1]+.52);
        clearInput();
        setPhase("retrieve");
        lookCue="Lure freed. Reel up and away from cover.";
        strikeTipUntil=elapsed+2.5;
        tip(lookCue);
        return;
      }
      snag.direction*=-1;
    } else {
      snag.errors++;
      audio.tone(250,92,.18,.10,"triangle");
      if(snag.errors===3){snapSnag();return;}
    }
    refreshSnag();
  }

  function equipNextLure() {
    for(let offset=1;offset<=lures.length;offset++) {
      const next=(lureIndex+offset)%lures.length;
      if(!lostLures.has(next)){lureIndex=next;return;}
    }
  }

  function snapSnag() {
    const name=lures[lureIndex].name;
    lostLures.add(lureIndex);
    equipNextLure();
    audio.call("lost");
    ready(lostLures.size===lures.length?"Out of lures · Weigh in":name+" lost for the tournament.");
    notify("Line snapped. "+name+" lost.");
  }

  function weighInWithoutTackle() {
    showDialog("outOfTackle","Out of lures",
      "<p>All your lures are gone. You can finish the tournament now and weigh the fish you’ve already caught.</p>","weigh-in");
    buttonInDialog("Finish tournament",()=>{
      dismissDialog();
      while(tournament.session<3){tournament.finish();tournament.next();}
      result();
    });
    buttonInDialog("Back",dismissDialog,false);
    $("dialog-actions").firstElementChild.focus();
  }

  function beginStrike(bass) {
    const gap=Math.hypot(...bass.position.map((value,i)=>value-lure[i]));
    strike={bass,age:0,contact:clamp(.265+gap*.16,.37,.49),window:clamp(.47-(bass.weight-2.7)*.033,.36,.49),sound:false};
    fish=[bass,...fish.filter(candidate=>candidate!==bass)];
    setPhase("strike");
    $("hook-status").textContent="WAIT FOR THE BITE";
    $("hook-fill").style.width="0%";
    $("hook-meter").classList.remove("live");
    tip("Fish closing in");
    audio.tone(89,131,.11,.07,"triangle");
  }

  function lostStrike(message) {
    const bass=strike.bass;
    bass.shyUntil=elapsed+23;
    bass.lunging=false;
    bass.engaged=0;
    bass.interest=0;
    strike=null;
    clearInput();
    lookCue=message;strikeTipUntil=elapsed+1.45;
    setPhase("retrieve");
    tip(message);
    audio.call("lost");
  }

  function mouthPosition(bass) {
    const reach=bass.length*.415;
    return [bass.position[0]-Math.cos(bass.angle)*reach,
      bass.position[1]-.05+Math.sin(bass.dive)*reach,
      bass.position[2]+Math.sin(bass.angle)*reach];
  }

  function updateStrike(dt) {
    strike.age+=dt;
    const {bass,contact,window:hookTime,age}=strike;
    const live=age>=contact;
    if(!strike.sound) {
      const mouth=mouthPosition(bass);
      const goal=bass.position.map((value,i)=>value+lure[i]-mouth[i]);
      swimTo(bass,goal,dt,3.84,true);
    }
    if(!live) {
      $("hook-fill").style.width=(age/contact*100)+"%";
      return;
    }
    if(!strike.sound) {
      strike.sound=true;
      lure=mouthPosition(bass);
      $("hook-status").textContent="↓ SET THE HOOK";
      $("hook-meter").classList.add("live");
      $("action").classList.add("strike");
      $("action").lastElementChild.textContent="Down arrow or tap";
      tip("BITE!",true);
      ripple=[lure[0],lure[2],0];
      audio.call("strike");
      if(typeof navigator.vibrate==="function")navigator.vibrate(23);
    }
    const left=1-(age-contact)/hookTime;
    $("hook-fill").style.width=(clamp(left,0,1)*100)+"%";
    if(left<=0) lostStrike("Too late. The fish dropped it.");
  }

  function hook() {
    if(phase!=="strike" || !strike)return;
    if(strike.age<strike.contact) {
      lostStrike("Too early. You pulled it away.");
      return;
    }
    const target=strike.bass;
    const timing=(strike.age-strike.contact)/strike.window;
    if(timing>=1) { lostStrike("Too late. The fish dropped it."); return; }
    const quality=1-clamp(Math.abs(timing-.37)*1.58,0,1);
    const distance=Math.max(6.5,lure[2]-1.8);
    fight={remaining:distance,initial:distance,start:[...target.position],age:0,tension:.63-quality*.11,
      danger:0,slack:0,run:0,side:0,direction:Math.random()<.5?-1:1,quality,
      nextRun:.88,runLength:1.36+Math.sqrt(target.weight)*.38,burstAge:1};
    hookGrace=.16+quality*.44;
    target.fighting=true;
    fish=[target];
    strike=null;
    clearInput();
    setPhase("fight");
    showFightCue("↓",quality>.69?"Clean hookset. Reel!":"Fish on. Reel!","reel");
    audio.call("hook");
    ripple=[lure[0],lure[2],0];
    if(typeof navigator.vibrate==="function")navigator.vibrate(32);
  }

  function lose(message) {
    if(fish[0] && fight) {
      fish[0].shyUntil=elapsed+23;
      fish[0].fighting=false;
    }
    audio.call("lost");
    ready(message);
  }

  function land() {
    const {weight, kind} = fish[0];
    fish[0].gone=true;
    const entry = {weight, kind:kind.id, name:kind.name, spot:water.name};
    const onBoard=tournament.record(entry);
    drawWeight($("catch-weight"), weight);
    $("catch-ribbon").textContent = weight >= kind.trophy ? "TROPHY " + kind.name.toUpperCase() : kind.name.toUpperCase() + " LANDED";
    $("catch-note").textContent = onBoard ? "Added to your session bag" :
      tournament.qualifies(entry.kind) ? "Your session bag still stands" : "Target species is "+tournament.label;
    clearInput();
    landing={age:0,weight,species:kind.id};
    setPhase("landing");
    ripple=[lure[0],lure[2],0];
    lure=null;fish=[];
    tip("Bringing it aboard");
    syncHud();
    audio.splash(.16);
  }

  function updateLanding(dt) {
    landing.age+=dt;
    if(landing.age<1.01)return;
    setPhase("landed");
    tip("Nice catch");
    audio.call("landed");
    $("next-cast").focus({preventScroll:true});
  }

  function face(bass, dx, dz, dt, speed) {
    const blend=1-Math.exp(-dt*7);
    if (Math.hypot(dx,dz)<.02) {
      bass.bank=mix(bass.bank,0,blend);
      return;
    }
    const facing=Math.atan2(dz,-dx);
    const delta=Math.atan2(Math.sin(facing-bass.angle),Math.cos(facing-bass.angle));
    bass.angle+=delta*(1-Math.exp(-dt*speed));
    bass.bank=mix(bass.bank,clamp(delta*.32,-.27,.27),blend);
  }

  function stroke(bass,dt,speed) {
    bass.swimSpeed=mix(bass.swimSpeed,speed,1-Math.exp(-7*dt));
    const cadence=(7.5+bass.swimSpeed*2.8)/Math.sqrt(bass.length);
    bass.stroke=(bass.stroke+dt*cadence)%(Math.PI*2);
  }

  function swimTo(bass,goal,dt,speed,faceLure) {
    const difference=goal.map((value,i)=>value-bass.position[i]);
    const length=Math.hypot(...difference)||1;
    const surge=.90+Math.sin(bass.stroke+bass.phase)**2*.20;
    const step=Math.min(dt*speed*surge/length,1);
    stroke(bass,dt,Math.min(speed,length/Math.max(dt,.002)));
    bass.position=bass.position.map((value,i)=>value+difference[i]*step);
    const orientation=faceLure ? lure.map((value,i)=>mix(difference[i],value-bass.position[i],.78)) : difference;
    face(bass,orientation[0],orientation[2],dt,faceLure?6:2.8);
    bass.dive=mix(bass.dive,clamp(-difference[1]*.49,-.35,.35),1-Math.exp(-4*dt));
  }

  function patrol(bass,dt) {
    const [x,y,z]=bass.home;
    const angle=elapsed*(.56+bass.willingness*.36)+bass.phase;
    const shy=bass.shyUntil>elapsed;
    const bob=bass.kind.bottomClearance===undefined?.23:.11;
    const cruise=bass.roam ? .5-.5*Math.cos(elapsed*.155+bass.phase) : 0;
    const centerX=bass.roam?mix(x,bass.roam[0],cruise):x;
    const centerZ=bass.roam?mix(z,bass.roam[1],cruise):z;
    const goal=[centerX+Math.sin(angle)*(shy?2.4:.91),clamp(y+Math.sin(angle*.71)*bob,-bass.waterDepth+.28,-.36),
      centerZ+Math.cos(angle)*(shy?2.7:1.1)];
    swimTo(bass,goal,dt,shy?1.33:bass.roam?1.12:.66,false);
  }

  function updateRetrieve(dt, heldReel) {
    retrieveTime+=dt;
    const activeReel=heldReel || recall;
    stillTime=activeReel?0:stillTime+dt;
    if(heldReel)reelStreak+=dt;
    else {
      if(reelStreak>=.22)lastReelStop=retrieveTime;
      reelStreak=0;
    }
    const config=lures[lureIndex];
    const bed=bedDepth();
    twitchLeft=Math.max(0,twitchLeft-dt);
    const dart=twitchLeft*4;
    retrieveSpeed=mix(retrieveSpeed,activeReel ? (recall ? 8.1 : config.speed) : 0, 1-Math.exp(-dt*7.4));
    const zDelta=dt*(retrieveSpeed+.04+dart*config.dart);
    lure[0]-=lure[0]*Math.min(.74,zDelta*.75/Math.max(2,lure[2]));
    lure[0]+=dt*(rod*(activeReel?1.08:.21)+twitchSide*dart*.98);
    lure[2]-=zDelta;
    const previousDepth=lure[1];
    const floor=-Math.min(config.reach ?? Infinity,bed-.16);
    const lift=config.bottomJig ? clamp((.77-(bed+previousDepth))*1.85,-1.8,1.25) :
      config.swimDepth===undefined ? config.lift : clamp((-previousDepth-config.swimDepth)*1.8,-.95,config.lift);
    const kick=config.bottomJig?2.2:.65;
    lure[1]=clamp(previousDepth+dt*(recall?2.5:activeReel?lift:-config.sink)+dt*dart*kick,floor,-.19);
    const clearance=bed+lure[1];
    if(retrieveSpeed>.18 || dart>.35) {
      for(const site of cover) {
        const timber=site.type==="timber";
        if((!timber && site.type!=="rock") || testedCover.has(site.id))continue;
        if(clearance>site.h+.17 || coverDistance(site,lure[0],lure[2])>(timber?.46:site.r*.77))continue;
        testedCover.add(site.id);
        if(Math.random()<(timber?.43:.29)) { beginSnag(site);return; }
      }
    }
    const falling=previousDepth-lure[1]>dt*.08;

    const pausedAfterReeling=!heldReel && stillTime>=.16 && retrieveTime-lastReelStop<1.35;
    const workedLure=retrieveTime-lastTwitch<1.05;
    const jigging=config.bottomJig && clearance<1.45 && (pausedAfterReeling || workedLure);
    const presentation=jigging?.27:workedLure && lureIndex===1?.25:pausedAfterReeling||workedLure?.17:0;
    const activity=Math.min(1.65,(heldReel?.76:falling?.28:0)+dart*.93+presentation*.65);
    fish=[];
    let nearby=0;
    let following=false;
    let inspection=null,struck=null;
    for(const bass of school) {
      if(bass.gone)continue;
      const distance=Math.hypot(...bass.position.map((value,i)=>value-lure[i]));
      if(distance<3.35 && bass.shyUntil<=elapsed)nearby++;
      if(distance<8.8)fish.push(bass);
      if(recall||bass.shyUntil>elapsed) {
        bass.interest=0;bass.engaged=0;bass.lunging=false;bass.followTime=0;
        patrol(bass,dt);continue;
      }

      const bottomFeeder=bass.kind.bottomClearance!==undefined;
      const nearFeedingDepth=!bottomFeeder||clearance<1.55;
      const depthDifference=Math.abs(bass.position[1]-lure[1]);
      const sight=4.2+bass.willingness*1.56;
      const matchingLure=bass.kind.preferred.includes(lureIndex);
      if(activity>.10 && distance<sight && nearFeedingDepth && depthDifference<1.85) {
        const fit=clamp(1-depthDifference/2.25,.24,1);
        const range=clamp(1-distance/(sight+.9),.23,.98);
        bass.interest=clamp(bass.interest+dt*activity*fit*(matchingLure?1.22:.64)*(.61+range*.95),0,1.25);
      } else if(!nearFeedingDepth || stillTime>2.30 || distance>sight+1.2) {
        bass.interest=Math.max(0,bass.interest-dt*(!nearFeedingDepth||distance>sight+1.2?.48:.16));
      }

      const committed=nearFeedingDepth&&(bass.lunging || (bass.interest>.16 && distance<sight+.45));
      if(!committed) {
        bass.lunging=false;
        bass.engaged=0;
        bass.followSide=0;
        bass.followTime=0;
        patrol(bass,dt);
        continue;
      }
      following=true;
      const offset=bass.followSide ||= (bass.position[0]>=lure[0]?1:-1);
      bass.followTime+=dt;
      if(!bass.examined && !bass.lunging && distance<1.62 && bass.interest>.27 &&
        bass.followTime>(presentation>0?.48:1.65) && (activity>.13||presentation>0) &&
        retrieveTime-lastLook>1.10 && (!inspection||distance<inspection.distance)) {
        inspection={bass,distance,matchingLure,depthDifference};
      }

      const go=bass.lunging;
      const sweep=elapsed*2.45+bass.phase;
      const arc=go ? .35 : .75+Math.sin(sweep)*.43;
      const followDepth=clamp(lure[1]-(go?.025:.19)+Math.sin(sweep*.7)*(go?.02:.16),
        -bed+.28,bottomFeeder?Math.min(-.36,-bed+1.28):-.28);
      const goal=[lure[0]+offset*arc,followDepth,lure[2]+(go?.20:.82+Math.cos(sweep)*.34)];
      swimTo(bass,goal,dt,go?4.24:2.82,true);
      bass.engaged=go?1:.62;
      if(go && Math.hypot(...bass.position.map((value,i)=>value-lure[i]))<1.12 && !struck) struck=bass;
    }

    if(!struck && inspection) {
      const {bass, matchingLure, depthDifference}=inspection;
      bass.examined=true;
      lastLook=retrieveTime;
      const fit=clamp(1-depthDifference/1.6,0,1);
      const preference=bass.favorite===lureIndex?.14:matchingLure?.09:-.09;
      const quality=.032+bass.willingness*.10+fit*.035+preference+presentation;
      const biteChance=clamp(quality*(.67**lureLooks),.012,.58);
      lureLooks++;
      if(Math.random()<biteChance)bass.lunging=true;
      else {
        bass.shyUntil=elapsed+6+Math.random()*7;
        bass.interest=0;
        bass.engaged=0;
        lookCue="Fish turned away. Try a twitch, a pause, or a different lure.";
        strikeTipUntil=elapsed+2.6;
      }
    }

    const onBottom=clearance<=.29;
    $("lure-depth").textContent=(-lure[1]*3.28).toFixed(1)+" ft"+(onBottom?" · Bottom":"");
    if(struck) {
      beginStrike(struck);
    } else if(lure[2]<2.05) {
      ready(recall?"Lure back. Pick another spot.":"Lure back at the boat. Hold, then release to cast.");
    } else if(recall) {
      tip("Bringing the lure in…");
    } else if(lookCue && elapsed<strikeTipUntil) {
      tip(lookCue);
    } else if(fish.some(bass=>bass.lunging)) {
      tip("Coming in fast…");
    } else if(following) {
      tip(heldReel?"Fish following. Pause or twitch the lure.":
        config.bottomJig?"Fish following. Hop the jig off bottom.":"Fish following. Try a twitch.");
    } else if(tournament.target==="walleye" && (config.reach ?? Infinity)<bed-1.35) {
      tip("Try a Blade Jig to reach the walleye.");
    } else if(tournament.target==="walleye" && clearance>1.55) {
      tip("Release the reel and let the lure sink to bottom.");
    } else if(onBottom) {
      tip(config.bottomJig?"On bottom. Twitch to hop the jig, then let it fall.":"On bottom. Reel a little, then pause.");
    } else if(nearby===0 && retrieveTime>2.1) {
      tip("Quiet water. Work closer to cover.");
    } else {
      tip("Reel in short bursts or twitch the lure.");
    }
  }

  function showFightCue(icon,text,kind) {
    const meter=$("fight-meter");
    if($("fight-arrow").textContent!==icon)$("fight-arrow").textContent=icon;
    if($("fight-cue").textContent!==text)$("fight-cue").textContent=text;
    meter.dataset.cue=kind;
    tip(text,kind!=="reel");
  }

  function showCastPower() {
    $("power").value=castCharge;
    $("cast-percent").textContent=Math.round(castCharge*100)+"%";
    $("cast-fill").style.width=castCharge*100+"%";
  }

  function updateFight(dt, holdingReel) {
    const releasing=lineReleaseInputs.size>0;
    const reeling=holdingReel&&!releasing;
    fight.age += dt;
    fight.burstAge += dt;
    hookGrace = Math.max(0,hookGrace-dt);
    const bass = fish[0];
    const energy=clamp(fight.remaining/fight.initial,.17,1);
    const power=bass.kind.runForce*(.74+Math.sqrt(bass.weight)*.23);
    const surgeAge=fight.age-fight.nextRun;
    if(surgeAge>fight.runLength+1.26) {
      fight.nextRun=fight.age+.33+Math.random()*.43;
      fight.runLength=1.12+Math.sqrt(bass.weight)*.38+Math.random()*.49;
      fight.direction *= -1;
      fight.burstAge=1;
    }
    const progress=(fight.age-fight.nextRun)/fight.runLength;
    const active=progress>=0 && progress<1;
    const cue=progress<0 && progress>-.36;
    const force=active ? Math.sin(Math.PI*clamp(progress,0,1))**.61 : 0;
    const run=force*(.50+energy*.50)*power;
    fight.run=run;
    if(active && fight.burstAge>.8 && progress<.38) {
      fight.burstAge=0;
      if (typeof navigator.vibrate === "function") navigator.vibrate(14);
      audio.splash(.16);
    }
    const oppose=Math.max(0,-rod*fight.direction);
    const withRun=Math.max(0,rod*fight.direction);
    const correction=oppose*(.104+run*.18)-withRun*run*.076;
    const load=(bass.weight-2.2)*.022;
    const desired=releasing ? .105+run*.235+load*.38 :
      (reeling?.58:.29)+(reeling?.47:.39)*run-correction+load+
      Math.sin(fight.age*10.7)*(.022+run*.028);
    fight.tension=mix(fight.tension,clamp(desired,0,1),1-Math.exp(-dt*7.5));
    fight.danger=fight.tension>.88 ? fight.danger+dt : Math.max(0,fight.danger-dt*2.2);
    fight.slack=fight.tension<.172 && hookGrace===0 ? fight.slack+dt : Math.max(0,fight.slack-dt*1.4);
    if(fight.danger>1.12) { lose("Line snapped. Hold ↑ to let out line during a hard run."); return; }
    if(fight.slack>.97+fight.quality*.43) { lose("The hook slipped. Reel in the slack."); return; }

    const outgoing=run*(1.72-oppose*.95);
    if(releasing) {
      fight.remaining+=dt*(.92+outgoing);
    } else if(reeling && fight.tension>.22 && fight.tension<.78) {
      fight.remaining-=dt*(2.60+oppose*run*.88-run*.62);
    } else if(!reeling || fight.tension>.85) {
      fight.remaining+=dt*outgoing;
    } else {
      fight.remaining-=dt*.75;
    }
    fight.remaining=Math.min(fight.initial+9+power*2,fight.remaining);
    const previous=bass.position;
    const lateral=fight.direction*(.34+run*3.18)*(1-oppose*.19)+Math.sin(fight.age*3.8)*(.20+run*.12);
    fight.side=mix(fight.side,lateral,1-Math.exp(-dt*(2.9+run*3.4)));
    const distance=clamp(fight.remaining/fight.initial,.12,1);
    const hookBlend=clamp(fight.age/.34,0,1);
    const waterline=Math.min(-.47,mix(-.85,fight.start[1],distance)+Math.sin(fight.age*4.8)*.15+run*.45);
    const path=[fight.start[0]*distance+fight.side,waterline,Math.max(2.0,fight.remaining+1.75)];
    const position = path.map((value,i)=>mix(fight.start[i],value,hookBlend));
    bass.position=position;
    stroke(bass,dt,1.2+run*2.4);
    face(bass,active||cue?fight.direction*(.8+run*2.4):position[0]-previous[0],active ? .39 : -.58,dt,5);
    lure=mouthPosition(bass);
    audio.tick(elapsed,releasing||run>.52,reeling);

    if(fight.tension>.83)showFightCue("↑","Let out line","danger");
    else if(fight.tension<.22)showFightCue("↓",releasing?"Release ↑ · Reel in slack":"Reel in the slack","reel");
    else if(releasing)showFightCue("↑","Letting out line","drag");
    else if(cue || run>.30)showFightCue(fight.direction===1?"←":"→",
      fight.direction===1?"Fish running · Rod left":"Fish running · Rod right","steer");
    else if(fight.age>.67)showFightCue("↓","Reel while steady","reel");
    $("tension-marker").style.left=fight.tension*100+"%";
    $("fight-meter").classList.toggle("danger",fight.tension>.83 || fight.tension<.22);
    $("distance").textContent=Math.max(0,Math.round(fight.remaining*3.28))+" ft";
    $("fight-message").textContent=fight.tension>.83?"HIGH":fight.tension<.22?"SLACK":"STEADY";
    if(fight.remaining<=.15) land();
  }

  function tick(dt) {
    rodTarget = clamp([...directions.values()].reduce((sum,value) => sum+value,0),-1,1);
    if(boatMode) {
      const throttle=clamp([...throttles.values()].reduce((sum,value)=>sum+value,0),-1,1);
      river.navigate(boat,dt,rodTarget,throttle);
      if(elapsed>=nextBoatHud) {
        nextBoatHud=elapsed+.18;
        water=river.spot(boat.x,boat.z);
        updateWaterHud();
        $("boat-speed").textContent=Math.round(Math.abs(boat.speed)*3.6)+" km/h";
        tip(boat.grounding?"Shallow shoreline. Reverse or steer out.":"↑ Throttle · ↓ Reverse · ← → Steer");
      }
      return;
    }
    rod = mix(rod,rodTarget,1-Math.exp(-dt*9));
    const activeReel = pressed?.kind === "reel";
    if (ripple) ripple[2] += dt;
    if(phase==="ready" || phase==="cast" || phase==="splash"){
      for(const bass of school) if(!bass.gone) patrol(bass,dt);
    }

    switch (phase) {
      case "ready": {
        const spot = spots[selected];
        aim[0] = clamp(aim[0]+rod*dt*4.6,spot.x-4.1,spot.x+4.1);
        if (pressed?.kind === "cast") {
          castCharge = clamp(castCharge+dt*1.06,0,1);
          showCastPower();
        }
        break;
      }
      case "cast": {
        flight.age += dt;
        const amount = clamp(flight.age/flight.duration,0,1);
        flight.progress=clamp((amount-flight.release)/(1-flight.release),0,1);
        lure = flight.start.map((value,i) => mix(value,flight.end[i],flight.progress));
        lure[1] += Math.sin(flight.progress*Math.PI)*2.44;
        if (amount === 1) {
          lure[1] = -.23;
          ripple = [lure[0],lure[2],0];
          setPhase("splash");
          audio.call("water");
        }
        break;
      }
      case "splash":
        if(elapsed-phaseStarted>.28) {
          setPhase("retrieve");
          tip(tournament.target==="walleye"?"Let the lure sink close to bottom.":"Let it sink, then reel in short bursts.");
          $("lure-depth").textContent="0.8 ft";
        }
        break;
      case "retrieve":
        updateRetrieve(dt,activeReel);
        audio.tick(elapsed,false,activeReel);
        break;
      case "snag":
        snag.age+=dt;
        if(snag.age>=12){snapSnag();break;}
        snag.tension=.50+.42*Math.sin(snag.age*3.0-1.15);
        for(const bass of fish)if(!bass.gone)patrol(bass,dt);
        refreshSnag();
        break;
      case "strike": updateStrike(dt); break;
      case "fight": updateFight(dt,activeReel); break;
      case "landing":
      case "landed": if(landing) {
        if(phase==="landing") updateLanding(dt);
        else landing.age+=dt;
      }
      break;
    }
  }

  function frame(timestamp) {
    const wallTime = Math.max(0,(timestamp-(lastFrame || timestamp))/1000);
    const dt = Math.min(.42,wallTime);
    lastFrame = timestamp;
    const play = mode === "game" && !isBlocked();
    if (play || mode !== "game") elapsed += dt;
    if (play && wasPlaying) {
      remaining = Math.max(0,remaining-wallTime);
      const time = Math.ceil(remaining);
      const display = Math.floor(time/60) + ":" + String(time%60).padStart(2,"0");
      if (display !== lastDisplayed) syncHud();
      if (remaining === 0) {
        if(snag)snapSnag();
        result();
      }
      else {
        const steps=Math.max(1,Math.ceil(dt/.083));
        for(let step=0;step<steps;step++) tick(dt/steps);
      }
    }
    wasPlaying = play;
    if (scene && !document.hidden) {
      const marker = scene.render({
        home: mode !== "game", aim, underwater: mode === "game" && underwater(),
        boat:mode==="game"&&boatMode?boat:null, area:water.area,
        bedDepth:bedDepth(),cover,
        lure: mode === "game" ? lure : null, fish, school:school.filter(bass=>!bass.gone), phase, rod, ripple, lureIndex,
        charge: pressed?.kind === "cast" ? castCharge : 0, castSwing: flight ? flight.age/flight.duration : 0,
        castTarget:flight?.end, castRelease:flight?.release??.30, flightProgress:flight?.progress??0,
        phaseAge: elapsed-phaseStarted, reeling: pressed?.kind === "reel", twitch:twitchLeft, twitchSide,
        retrieveSpeed, landingAge:landing?.age??0, catchSpecies:landing?.species, catchWeight:landing?.weight??0,
        hookPhase:strike?(strike.sound?"bite":"closing"):"", contact:strike?.sound??false, contactAge:strike&&strike.sound?strike.age-strike.contact:0,
        tension: fight?.tension ?? snag?.tension ?? .5, run:fight?.run ?? 0, burstAge:fight?.burstAge ?? 1
      }, elapsed,dt);
      if(mode==="game" && boatMode && elapsed-chartStamp>=.20) {
        chartStamp=elapsed;
        scene.boatView.map($("chart"),boat);
      }
      if (marker && !$("aim-marker").hidden) {
        $("aim-marker").style.left = marker[0] + "px";
        $("aim-marker").style.top = marker[1] + "px";
      }
    }
    window.requestAnimationFrame(frame);
  }

  function startAction(source) {
    if (isBlocked() || recall || boatMode) return;
    audio.wake();
    if (phase === "strike") { hook(); return; }
    if (pressed) return;
    if (phase === "ready") {
      if(lostLures.size===lures.length){weighInWithoutTackle();return;}
      pressed = {source,kind:"cast"};
      castCharge = .12;
      showCastPower();
      $("charge").hidden = false;
    } else if (phase === "retrieve" || phase === "fight") {
      pressed = {source,kind:"reel"};
    } else return;
    $("action").classList.add("held");
  }

  function endAction(source, cancelled = false) {
    if (pressed?.source !== source) return;
    const kind = pressed.kind;
    pressed = null;
    $("charge").hidden = true;
    $("action").classList.remove("held");
    if (kind === "cast" && !cancelled && !isBlocked()) cast();
  }

  function syncDirection() {
    const list = [...directions.values()];
    $("left").classList.toggle("held",list.includes(-1));
    $("right").classList.toggle("held",list.includes(1));
    $("up").classList.toggle("held",[...throttles.values()].includes(1)||lineReleaseInputs.size>0||pressed?.kind==="cast");
    $("down").classList.toggle("held",[...throttles.values()].includes(-1)||pressed?.kind==="reel");
  }

  function clearInput() {
    directions.clear();
    throttles.clear();
    lineReleaseInputs.clear();
    pressed = null; swipe = null; aimDrag = null;
    $("action").classList.remove("held");
    $("charge").hidden = true;
    syncDirection();
  }

  function directionDown(source,direction) {
    if(directions.has(source))return;
    const alreadyHeld=[...directions.values()].includes(direction);
    directions.set(source,direction);
    syncDirection();
    if(boatMode || alreadyHeld)return;
    if(phase==="retrieve")twitch(direction);
    else if(phase==="snag")tugSnag(direction);
  }

  function bindDirection(id,direction) {
    const button = $(id);
    button.addEventListener("pointerdown",event => {
      if (event.button !== 0 || isBlocked()) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      directionDown(event.pointerId,direction);
    });
    for (const name of ["pointerup","pointercancel","lostpointercapture"]) {
      button.addEventListener(name,event => { directions.delete(event.pointerId); syncDirection(); });
    }
    button.addEventListener("click",event=>{
      if(event.detail!==0 || isBlocked())return;
      const source="direction-"+id;
      directionDown(source,direction);
      setTimeout(()=>{directions.delete(source);syncDirection();},175);
    });
  }

  $("action").addEventListener("pointerdown",event => {
    if (event.button !== 0 || isBlocked()) return;
    event.preventDefault();
    $("action").setPointerCapture(event.pointerId);
    startAction(event.pointerId);
  });
  $("action").addEventListener("pointerup",event => endAction(event.pointerId));
  $("action").addEventListener("pointercancel",event => endAction(event.pointerId,true));
  $("action").addEventListener("lostpointercapture",event => endAction(event.pointerId,true));
  $("action").addEventListener("click",event => {
    if (event.detail !== 0 || isBlocked()) return;
    if (phase === "strike") hook();
    else if (phase === "ready") {
      if(lostLures.size===lures.length)weighInWithoutTackle();
      else {castCharge=.58;cast();}
    }
    else {
      startAction("assistive");
      setTimeout(() => endAction("assistive"),440);
    }
  });
  bindDirection("left",-1);
  bindDirection("right",1);
  function verticalDown(source,direction) {
    if(boatMode)throttles.set(source,direction);
    else if(direction>0&&phase==="fight")lineReleaseInputs.add(source);
    else if(direction>0 ? phase==="ready" : ["retrieve","strike","fight"].includes(phase))startAction(source);
    syncDirection();
  }
  function verticalUp(source,cancelled=false) {
    throttles.delete(source);
    lineReleaseInputs.delete(source);
    endAction(source,cancelled);
    syncDirection();
  }
  function bindVertical(id,direction) {
    const button=$(id);
    button.addEventListener("pointerdown",event=>{
      if(event.button!==0||isBlocked())return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      verticalDown(event.pointerId,direction);
    });
    button.addEventListener("pointerup",event=>verticalUp(event.pointerId));
    for(const name of ["pointercancel","lostpointercapture"]) {
      button.addEventListener(name,event=>verticalUp(event.pointerId,true));
    }
    button.addEventListener("click",event=>{
      if(event.detail!==0||isBlocked())return;
      verticalDown("direction-"+id,direction);
      setTimeout(()=>verticalUp("direction-"+id),boatMode?520:175);
    });
  }
  bindVertical("up",1);
  bindVertical("down",-1);

  $("lake").addEventListener("pointerdown",event => {
    if (isBlocked()||boatMode) return;
    if (phase === "ready" && !aimDrag) {
      $("lake").setPointerCapture(event.pointerId);
      aimDrag = {id:event.pointerId};
      moveAim(event);
    } else if (phase === "strike" && !swipe) {
      $("lake").setPointerCapture(event.pointerId);
      swipe = {id:event.pointerId,y:event.clientY};
    }
  });
  function moveAim(event) {
    const rect=$("lake").getBoundingClientRect();
    if(event.clientY<rect.top+rect.height*.49) return;
    const spot=spots[selected], target=((event.clientX-rect.left)/rect.width-.53)*43;
    aim[0]=clamp(target,spot.x-4.1,spot.x+4.1);
  }
  $("lake").addEventListener("pointermove",event => {
    if (isBlocked()||boatMode) return;
    if (aimDrag?.id === event.pointerId && phase === "ready") moveAim(event);
    if (swipe?.id !== event.pointerId || event.clientY > swipe.y-28) return;
    swipe = null;
    if (phase === "strike") hook();
  });
  for (const name of ["pointerup","pointercancel","lostpointercapture"]) {
    $("lake").addEventListener(name,event => {
      if (swipe?.id === event.pointerId) swipe = null;
      if (aimDrag?.id === event.pointerId) aimDrag = null;
    });
  }

  const leftKeys = ["ArrowLeft","KeyA"], rightKeys = ["ArrowRight","KeyD"];
  window.addEventListener("keydown",event => {
    if (event.code === "Escape") {
      if (modal) dismissDialog();
      else if (mode === "game" && !document.fullscreenElement) pause();
      return;
    }
    if (isBlocked()) return;
    if (event.code==="ArrowUp"||event.code==="ArrowDown"||(boatMode&&["KeyW","KeyS"].includes(event.code))) {
      event.preventDefault();
      if(!event.repeat)verticalDown(event.code,["ArrowUp","KeyW"].includes(event.code)?1:-1);
      return;
    }
    if (event.code === "Space") {
      if (document.activeElement instanceof HTMLButtonElement && document.activeElement !== $("action")) return;
      event.preventDefault();
      if (!boatMode && !event.repeat) startAction(event.code);
    } else if (leftKeys.includes(event.code) || rightKeys.includes(event.code)) {
      event.preventDefault();
      if(!event.repeat)directionDown(event.code,leftKeys.includes(event.code) ? -1 : 1);
    } else if (!event.repeat && ["KeyW","KeyL","KeyP","KeyB","KeyV"].includes(event.code)) {
      event.preventDefault();
      if (event.code === "KeyL") switchLure();
      else if (event.code === "KeyP") pause();
      else if (event.code === "KeyB") bringIn();
      else if (event.code === "KeyV") switchView();
      else if(!boatMode)twitch();
    }
  });
  window.addEventListener("keyup",event => {
    if (event.code === "Space") endAction(event.code);
    if (["ArrowUp","ArrowDown","KeyW","KeyS"].includes(event.code))verticalUp(event.code);
    directions.delete(event.code);
    syncDirection();
  });
  window.addEventListener("blur",clearInput);
  document.addEventListener("visibilitychange",() => { clearInput(); wasPlaying = false; });
  window.addEventListener("resize",syncOrientation);
  document.addEventListener("fullscreenchange",syncFullscreen);
  screen.orientation?.addEventListener?.("change",syncOrientation);

  function switchLure() {
    if (isBlocked() || boatMode || phase !== "ready") return;
    if(lostLures.size>=lures.length-1)return;
    equipNextLure();
    syncLure();
    tip(lures[lureIndex].hint);
  }

  function openTackleBox() {
    if(isBlocked())return;
    const canEquip=phase==="ready";
    const count=lures.length-lostLures.size;
    const copy=count===0?"You’ve lost all your lures for this tournament.":
      canEquip?"Choose a lure to tie on.":"Bring your line in before switching lures.";
    showDialog("tackle","Tackle Box","<p>"+copy+"</p>");
    const list=document.createElement("ul");
    list.className="tackle-list";
    lures.forEach((item,index)=>{
      const slot=document.createElement("li");
      const button=document.createElement("button");
      const name=document.createElement("b");
      const description=document.createElement("small");
      const lost=lostLures.has(index);
      const equipped=!lost&&index===lureIndex;
      name.textContent=item.name;
      description.textContent=lost?"Lost for this tournament":item.hint;
      button.type="button";
      button.className="tackle-slot";
      button.disabled=lost||!canEquip;
      button.setAttribute("aria-pressed",String(equipped));
      button.append(name,description);
      if(equipped){
        const status=document.createElement("span");
        status.className="tackle-equipped";
        status.textContent="Equipped";
        button.append(status);
      }
      button.addEventListener("click",()=>{
        lureIndex=index;
        syncLure();
        dismissDialog();
        tip(item.hint);
      });
      slot.append(button);
      list.append(slot);
    });
    $("dialog-details").append(list);
    $("dialog-details").hidden=false;
    buttonInDialog("Close",dismissDialog,false);
    $("dialog-actions").firstElementChild.focus({preventScroll:true});
  }

  $("tacklebox").addEventListener("click",openTackleBox);
  $("secondary").addEventListener("click",twitch);
  $("recall").addEventListener("click",bringIn);
  $("start").addEventListener("click",startGame);
  $("event").addEventListener("change",showRecord);
  $("again").addEventListener("click",() => {
    if(tournament.session===3)startGame();
    else {tournament.next();startSession();}
  });
  $("view-switch").addEventListener("click",switchView);
  $("dock-guide").addEventListener("click",() => howToPlay(true));
  $("standings-open").addEventListener("click",showStandings);
  $("back-home").addEventListener("click",home);
  $("next-cast").addEventListener("click",() => { ready(); $("action").focus({preventScroll:true}); });
  $("pause").addEventListener("click",pause);
  $("how").addEventListener("click",() => howToPlay());
  $("sound").addEventListener("click",() => {
    audio.muted = !audio.muted;
    setStorage("frb.muted",audio.muted);
    audio.wake();
    syncVolume();
  });
  $("fullscreen").addEventListener("click",toggleFullscreen);
  $("rotate-fullscreen").addEventListener("click",toggleFullscreen);
  $("play-portrait").addEventListener("click",() => {
    portraitAllowed = true;
    syncOrientation();
    $("action").focus({preventScroll:true});
  });

  const install=$("install");
  if(install) {
    window.addEventListener("beforeinstallprompt",event => {
      event.preventDefault();
      installPrompt = event;
    });
    window.addEventListener("appinstalled",() => { install.hidden = true; installPrompt = undefined; });
    install.addEventListener("click",async () => {
      if (!installPrompt) { showInstallHelp(); return; }
      const prompt = installPrompt;
      installPrompt = undefined;
      try { await prompt.prompt(); } catch { showInstallHelp(); }
    });
    install.hidden = location.protocol === "file:" ||
      matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js").catch(error => console.warn("Offline install unavailable",error));
    }
  }

  syncVolume();
  showRecord();
  syncFullscreen();
  syncHud();
  window.requestAnimationFrame(frame);
})();
