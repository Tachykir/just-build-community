// ---- CANVAS PACK BACKGROUNDS, 2026-09-24 (Source Code, Ink and Brush,
// Iron Sentinel, Aurora Borealis, Lantern Festival) ----
//
// The drawing code is the one from the Source Code preview
// (Just_Build_-_Source_Code_Unique__11_new_packs.html) with its
// Effects slider fixed at 100%. It plugs into the runner in
// 31-pack-scenes.js (window.JBPackScenes), which owns the canvas, Image
// mode, Background Blur, reduced motion, the frame budget and the
// click mapping. Those scenes take dt in ms and a burst object; these
// take dt in seconds and click(x, y), so each one is wrapped below.
//
//   - Source Code (Unique, code only): a live editor. It types,
//     autocompletes, lints and debugs; each file keeps growing across
//     visits (localStorage, try/catch). No click effect.
//   - Ink and Brush: click = an ink drop blooms and leaves a seal.
//   - Iron Sentinel: click = brackets lock on, then a detonation.
//   - Aurora Borealis, Lantern Festival: no click effect (Epic).
(function(){
  'use strict';
  const api = window.JBPackScenes;
  if(!api) return;
  // Set from the runner's view before every init() and draw().
  let ctx = null, W = 0, H = 0;
  const FX = 1;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const SCENES = {};

  /* =======================================================
     UNIQUE: SOURCE CODE
     A full editor drawn in the canvas (Dark Modern colors):
     activity bar, explorer, tabs, breadcrumbs, code with
     gutter, minimap, terminal and status bar. The caret types
     lines with autocomplete; lint errors and debug sessions
     come and go. No click effect.
     ======================================================= */
  const FONT = 'Consolas, "JB Cascadia Mono", "Cascadia Mono", Inconsolata, monospace';
  const C = {
    bg: "#1f1f1f", side: "#181818", act: "#181818", tabs: "#181818", tabOn: "#1f1f1f", edge: "#2b2b2b",
    line: "#6e7681", lineOn: "#cccccc", text: "#cccccc", status: "#007acc", debug: "#cc6633",
    kw: "#569cd6", ctl: "#c586c0", str: "#ce9178", fn: "#dcdcaa", type: "#4ec9b0",
    num: "#b5cea8", cmt: "#6a9955", var: "#9cdcfe", punc: "#cccccc", brk: "#ffd700", err: "#f14c4c"
  };
  const KW = new Set(["import","from","export","function","const","let","var","return","new","class","implements","readonly","private","type","async","await","for","if","else","of","in","extends","this","true","false","null","undefined","interface","enum","as"]);
  const CTL = new Set(["return","if","else","for","await","import","from","export","while","break","continue"]);
  function tokenize(src){
    const out = []; let i = 0;
    const push = (t, s) => out.push([t, s]);
    while(i < src.length){
      const ch = src[i];
      if(src.startsWith("//", i)){ push("cmt", src.slice(i)); break; }
      if(ch === '"' || ch === "'" || ch === "`"){ let j = i + 1; while(j < src.length && src[j] !== ch) j++; push("str", src.slice(i, j + 1)); i = j + 1; continue; }
      if(/[0-9]/.test(ch)){ let j = i; while(j < src.length && /[0-9a-fx_.]/i.test(src[j])) j++; push("num", src.slice(i, j)); i = j; continue; }
      if(/[A-Za-z_$]/.test(ch)){
        let j = i; while(j < src.length && /[\w$]/.test(src[j])) j++;
        const w = src.slice(i, j);
        let t = "var";
        if(CTL.has(w)) t = "ctl";
        else if(KW.has(w)) t = "kw";
        else if(src[j] === "(") t = "fn";
        else if(/^[A-Z]/.test(w)) t = /^[A-Z_0-9]+$/.test(w) && w.length > 2 ? "var" : "type";
        push(t, w); i = j; continue;
      }
      if("{}()[]".includes(ch)){ push("brk", ch); i++; continue; }
      let j = i; while(j < src.length && !/[A-Za-z0-9_$"'`{}()\[\]]/.test(src[j]) && !src.startsWith("//", j)) j++;
      push("punc", src.slice(i, j)); i = j;
    }
    return out;
  }
  const CORPUS = [
    'import { COMBAT_BALANCE } from "./balance";',
    'import type { Loadout, Item, Fighter, Rarity } from "./types";',
    '',
    '// Sanguine: autos hit harder while Health stays above 85%',
    'export function vampireAutoDamageMult(p: Fighter): number {',
    '  const mastery = p.stats.vampireMastery ?? 0;',
    '  const amp = Math.min(2, mastery / COMBAT_BALANCE.vampireAutoMasteryScale);',
    '  if (p.hp / p.maxHp < 0.85) return 1 + amp;',
    '  return (1 + amp) * (1 + COMBAT_BALANCE.vampireSanguineAutoPct / 100);',
    '}',
    '',
    'export async function runBuildBenchmark(loadout: Loadout, depth = 1000) {',
    '  const rng = createSeededRng(0x5eed);',
    '  let damage = 0;',
    '  for (let round = 1; round <= 10; round++) {',
    '    const hit = performAttack(loadout, rng);',
    '    damage += hit.crit ? hit.value * 1.65 : hit.value;',
    '  }',
    '  return { damage, dps: Math.round(damage / 10) };',
    '}',
    '',
    'export class Bloodhunt implements Effect {',
    '  readonly id = "bloodhunt";',
    '  private preyMarks = 0;',
    '  onHit(target: Fighter) {',
    '    this.preyMarks = Math.min(this.preyMarks + 2, 20);',
    '    target.applyStatus("Prey Mark", { stacks: this.preyMarks });',
    '  }',
    '}',
    '',
    '// Score = drop depth + quality bonus (new drops only)',
    'export const gearDepth = (item: Item): number =>',
    '  Math.max(1, Math.round(item.dropDepth + (clamp(item.qualityPct, 70, 105) - 90) / 15 * 300));',
    '',
    'const shock = { rampBySource: new Map<string, number>(), cap: 70 };',
    'export function bumpShockRamp(source: string) {',
    '  const next = (shock.rampBySource.get(source) ?? 0) + 5.5;',
    '  shock.rampBySource.set(source, Math.min(next, shock.cap));',
    '}',
    ''
  ];
  const TYPED = [
    '  const build = equip(items.filter(i => i.rarity === "unique"));',
    '  await simulate(build, { depth: 5000, rounds: 10 });',
    '  player.name = "Biermann";',
    '  if (crit && inExecuteRange) damage *= 1.65;',
    '  loadout.push(new Item("Crimson Fang", Rarity.Legendary));',
    '  const reflect = Math.round(12 * (1 + ap / 100) * (1 + thorns / 100));',
    '  target.applyStatus("Ionize", { turns: 3, lightningTakenPct: 40 });',
    '  // TODO: Bleed auto amp caps at +200% now',
    '  const odds = getDepthLootOdds(depth, { lootQuality: 0 });',
    '  stats.attackSpeed = Math.min(stats.attackSpeed, ATTACK_SPEED_HARD_CAP);',
    '  for (const item of kit.legendaries) item.proc(ctx);',
    '  arena.qualityMult = q >= 100 ? 1 + 0.4 * (q - 100) / 5 : (q / 100) ** 3;'
  ];
  const SUGGEST = { filter: "method", rarity: "prop", name: "prop", push: "method", round: "method", min: "method", applyStatus: "method", attackSpeed: "prop", legendaries: "prop", proc: "method", qualityMult: "prop", Legendary: "enum", max: "method", get: "method", set: "method" };
  const POOL = ["filter", "find", "flatMap", "forEach", "rarity", "reduce", "name", "push", "pop", "round", "random", "min", "max", "applyStatus", "attackSpeed", "armor", "legendaries", "length", "proc", "qualityMult", "Legendary", "Mythic", "Unique"];
  const FILES = [["src", 0, "dir"], ["combat", 1, "dir"], ["engine.ts", 2, "ts"], ["status.ts", 2, "ts"], ["procs.ts", 2, "ts"], ["arena.ts", 2, "ts"], ["items", 1, "dir"], ["score.ts", 2, "ts"], ["balance.ts", 2, "ts"], ["test", 1, "dir"], ["affixes.test.ts", 2, "ts"], ["README.md", 0, "md"], ["package.json", 0, "json"]];
  const TERM = [
    ["#6a9955", "> just-build@3.0.0 sim --pack sourcecode"], ["#cccccc", "  compiling 2,436 modules..."], ["#89d185", "  \u2713 compiled in 812 ms"],
    ["#cccccc", "  [bench] Vampire x Execute, depth 5000"], ["#dcdcaa", "  [combat] Crimson Strike x2.25 (Sanguine)"], ["#dcdcaa", "  [combat] Prey Mark 14/14, tick 5.5% AP"],
    ["#9cdcfe", "  [arena] quality 103.2% -> power x1.26"], ["#89d185", "  \u2713 10 rounds, 4,812,330 dmg, 481,233 dps"], ["#cca700", "  warn: Static text says 2.25%, code 5.5"],
    ["#cccccc", "  watching for changes..."]
  ];
  const ITEM_POOL = ["Bone King's Crown", "Crown of Eternal Flame", "Helm of the First Hunter", "Miasma Crown", "Crown of Gore", "Helm of Sanctuary", "Bloodfeast Crown", "Briar Crown", "Crown of the Endless Winter", "Storm Mantle", "Blooddrinker Pauldrons", "Void Shoulders", "Aegis Mantle", "Spike Mantle", "Titan's Burden", "Hollow Plate of Silence", "Infernal Chestguard", "Frostwoven Robe", "Conductor's Plate", "Plagueheart Carapace", "Sanguine Plate", "Shroud of Ambush", "Sanguine Cuirass", "Heart of the Mountain", "Cuirass of the Bloodhunt", "Venom Wraps", "Execution Bindings", "Arcane Cuffs", "Timebinder Wraps", "Gloves of Embers", "Frozen Fingers", "Assassin Gloves", "Voltaic Gauntlets", "Bile-Tipped Gauntlets", "Gauntlets of Mercy", "Nightshackle Gauntlets", "Wardbreaker Gauntlets", "Vampiric Grasp", "Razorwire Gauntlets", "Hands of Infinity", "Girdle of the Bulwark", "Phantom Cord", "Warlord's Belt", "First Blood Cord", "Stormborn Legguards", "Gravewalker Leggings", "Flamestride Pants", "Shadowmarked Leggings", "Chrono Legguards", "Frostwalkers", "Ash Boots", "Silent Boots", "Crimson Greaves", "Bulwark Greaves", "Greaves of the Final Blow", "Bloodthrill Treads", "Ironbark Greaves", "Boots of Acceleration", "Stormborn Charm", "Ancient Charm", "Crimson Charm", "Beacon of Hope", "Veilwalk Charm", "Pendant of the Prey", "Living Briar", "Soul Prism", "Frozen Band", "Burning Ring", "Poison Ring", "Serrated Band", "Void Band", "Exsanguinate Band", "Ring of Eternity", "Vampire Band", "Holy Ring", "Thunder Ring", "Band of the Kill", "Ring of Chaos", "Iron Will Band", "Frozen Crystal", "Burning Ember", "Poison Idol", "Adrenaline Idol", "Consecrated Relic", "Eye of Creation", "Blood Relic", "Arcane Orb", "Storm Totem", "Relic of the Last Breath", "Orb of Destiny", "Crimson Sword of Frost", "Infernal Blade", "Venom Fang", "Stormbreaker Blade", "Bloodletter", "Headsman's Blade", "Crimson Fang", "Thornlance", "Worldbreaker", "Blade of the Apex", "Arcane Tome", "Ice Shield", "Blood Shield", "Mirror of Worlds"];
  const EFFECT_POOL = ["ABSOLUTE ZERO", "ADRENALINE", "AEGIS", "AFTERMATH", "AMBUSH", "ANNIHILATION", "APEX PREDATOR", "ARCANE ECHO", "ARCANE POWER", "BEACON", "BILE TOUCH", "BLOOD MAGIC", "BLOOD RUSH", "BLOODFEAST", "BLOODHUNT", "BLOODLUST", "BLOODTHRILL", "BRIARSKIN", "BULWARK", "CHAOS THEORY", "COLOSSUS", "COMBUSTION", "CONSECRATION", "COUP DE GRACE", "CRIMSON STRIKE", "DEADLY TOXIN", "DEATH MARK", "DECAY", "DEEP FREEZE", "DIVINE LIGHT", "ELEMENTAL ASCENSION", "EVASIVE FLOW", "EXECUTE", "EXSANGUINATE", "FATE", "FINISHER", "FIRST BLOOD", "FLURRY", "FRENZY", "FROZEN WALL", "GENESIS", "GLACIAL STEP", "HELLFIRE", "HEMORRHAGE", "HOT PURSUIT", "HUNT FOCUS", "ICE ARMOR", "ICE LANCE", "ICE NOVA", "IGNITE", "INFERNO", "INFINITE LOOP", "IRON WILL", "IRONBARK", "IRONBOUND", "LACERATE", "LAST STAND", "LAY ON HANDS", "LEECH", "LIVING BRIAR", "LIVING FIRE", "METEOR CORE", "MIASMA", "NECROTIC", "NIGHTFALL", "OPEN WOUNDS", "OVERCHARGE", "OVERKILL", "OVERLOAD", "PLAGUEHEART", "PRECISION", "RAZORWIRE", "REFLECTION", "RELENTLESS", "RETRIBUTION", "SANCTUARY", "SANGUINE FURY", "SCORCH", "SERRATED EDGE", "SHADOW ECHO", "SHADOWSTEP", "SHATTER", "SHATTER STRIKE", "SHOCK OVERCHARGE", "SPELL SURGE", "SPELLCHAIN", "SPIKE MANTLE", "STATIC", "STORMBLADE", "STORMHEART", "TEMPEST", "TEMPORAL LOOP", "THORNLANCE", "THORNS", "THUNDERCALL", "TIME DILATION", "TOXIC", "UNBREAKABLE", "VAMPIRIC TOUCH", "VEILWALK", "VENOM SURGE", "VOID STRIKE", "VOLTAIC TOUCH", "WARDBREAKER"];
  // ---- generated code: endless variations built from the game's own vocabulary ----
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const camel = s => s.toLowerCase().replace(/[^a-z0-9]+(.)/g, (m, c) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, "");
  const pascal = s => { const c = camel(s); return c.charAt(0).toUpperCase() + c.slice(1); };
  const title = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const STATS = ["attackPower", "spellPower", "critChance", "critDamage", "attackSpeed", "lifeSteal", "armor", "health", "dodgeChance", "blockChance", "resist", "vampireMastery", "thornsMastery", "executeMastery", "frostMastery", "burnMastery", "poisonMastery", "lightningMastery", "bleedMastery", "shadowMastery", "holyMastery"];
  const STATUSES = ["Burn", "Shock", "Poison", "Bleed", "Freeze", "Stun", "Dazed", "Ionize", "Umbra", "Prey Mark", "Sanguine", "Barrier"];
  const SCHOOLS = ["frost", "burn", "poison", "lightning", "bleed", "shadow", "holy", "execute", "vampire", "thorns", "crit"];
  const RARITIES = ["Common", "Rare", "Epic", "Legendary", "Mythic", "Unique"];
  const SLOTS = ["helmet", "shoulders", "chest", "bracers", "gloves", "waist", "legs", "boots", "necklace", "ring1", "ring2", "trinket1", "weapon", "offhand"];
  const VERBS = ["apply", "roll", "clamp", "scale", "resolve", "sync", "bump", "tick", "merge", "rank", "cache", "validate"];
  const NOUNS = ["Affixes", "Loadout", "Score", "Proc", "Ramp", "Barrier", "Kit", "Odds", "Quality", "Masteries", "Resists", "Drops"];
  const PLAYERS = ["Biermann", "Keld", "Nyx", "Ashveil", "Morrow", "Talon", "Vesper", "Quill"];
  const n = (a, b, d) => { const v = a + Math.random() * (b - a); return d ? v.toFixed(d) : String(Math.round(v)); };
  const num = () => pick([n(1, 20), n(20, 100), n(1, 3, 2), n(0.05, 0.9, 2), n(100, 5000), "0x" + Math.floor(Math.random() * 65535).toString(16)]);
  const BLOCKS = [
    () => { const e = pick(EFFECT_POOL), st = pick(STATUSES), s = pick(STATS);
      return ["export function " + camel(e) + "Proc(ctx: CombatCtx): number {",
        "  const bonus = ctx.stats." + s + " * " + n(0.05, 1.5, 2) + ";",
        "  if (ctx.target.hasStatus(\"" + st + "\")) ctx.damage *= " + n(1.05, 2.4, 2) + ";",
        "  ctx.log(\"" + title(e) + " procs for \" + Math.round(bonus));",
        "  return bonus;", "}"]; },
    () => { const it = pick(ITEM_POOL), r = pick(RARITIES.slice(3)), s1 = pick(STATS), s2 = pick(STATS);
      return ["const " + camel(it) + " = new Item(\"" + it + "\", Rarity." + r + ", {",
        "  " + s1 + ": " + n(40, 900) + ",", "  " + s2 + ": " + n(40, 900) + ",", "  quality: " + n(70, 105, 1) + ",", "});"]; },
    () => { const e = pick(EFFECT_POOL), a = n(5, 80), b = n(5, 80);
      return ["it(\"" + title(e) + " caps at " + a + "%\", () => {",
        "  const fx = createEffect(\"" + camel(e) + "\", { strength: " + n(1, 1.5, 1) + " });",
        "  expect(fx.ramp(" + b + ")).toBeLessThanOrEqual(" + a + ");", "});"]; },
    () => { const sc = pick(SCHOOLS);
      return ["switch (build.school) {",
        "  case \"" + sc + "\": return " + pick(["ICE_TEAL", "EMBER", "VENOM", "STORM", "CRIMSON", "VOID", "DAWN", "GOLD"]) + ";",
        "  case \"" + pick(SCHOOLS) + "\": return " + pick(["ICE_TEAL", "EMBER", "VENOM", "STORM", "CRIMSON", "VOID", "DAWN", "GOLD"]) + ";",
        "  default: return NEUTRAL;", "}"]; },
    () => { const sl = pick(SLOTS);
      return ["for (const item of loadout.slot(\"" + sl + "\")) {",
        "  if (item.rarity === Rarity." + pick(RARITIES) + ") continue;",
        "  total += item.stats." + pick(STATS) + " ?? 0;", "}"]; },
    () => ["const top = builds", "  .filter(b => b.score > " + n(1000, 20000) + ")", "  .sort((a, b) => b.score - a.score)", "  .slice(0, " + n(3, 25) + ");"],
    () => ["const res = await fetch(`/api/builds/${id}`);", "if (!res.ok) throw new Error(`build ${id}: ${res.status}`);", "const build: Build = await res.json();"],
    () => { const v = pick(VERBS), no = pick(NOUNS);
      return ["// " + pick(["keep in sync with the game", "values checked twice", "never guess a game number", "hotfix: capped in 688e", "rounds like the game (Math.round)", "caps do not scale with strength"]),
        "export const " + v + no + " = (" + camel(no) + ": " + no.replace(/s$/, "") + "[]) =>",
        "  " + camel(no) + ".map(x => ({ ...x, " + pick(STATS) + ": Math.min(x." + pick(STATS) + ", " + n(8, 100) + ") }));"]; },
    () => ["  " + pick(STATS) + "Cap: " + num() + ",", "  " + camel(pick(EFFECT_POOL)) + "Base: " + num() + ","],
    () => ["player.name = \"" + pick(PLAYERS) + "\";", "player.pack = \"sourcecode\";", "await save(player);"],
    () => { const st = pick(STATUSES);
      return ["target.applyStatus(\"" + st + "\", {", "  turns: " + n(2, 6) + ",", "  stacks: " + n(1, 14) + ",", "  source: \"" + camel(pick(EFFECT_POOL)) + "\",", "});"]; },
    () => ["interface " + pascal(pick(NOUNS)) + "Result {", "  " + pick(STATS) + ": number;", "  " + pick(STATS) + "?: number;", "  rarity: Rarity;", "}"],
    () => ["if (crit && inExecuteRange) damage *= " + n(1.2, 1.8, 2) + ";", "else if (" + pick(["dazed", "sanguine", "hasBarrier", "stunned"]) + ") damage *= " + n(1.1, 1.8, 2) + ";"],
    () => ["const odds = getDepthLootOdds(" + n(1, 9999) + ", { lootQuality: " + n(0, 50) + " });", "console.log(odds." + pick(["legendary", "mythic", "epic"]) + ".toFixed(" + n(2, 4) + "));"]
  ];
  function genBlock(){ const b = pick(BLOCKS)(); const indent = Math.random() < .35 ? "  " : ""; return b.map(l => indent + l).concat(Math.random() < .6 ? [""] : []); }
  function genTerm(){
    return pick([
      ["#cccccc", "  [bench] " + title(pick(SCHOOLS)) + " x " + title(pick(SCHOOLS)) + ", depth " + n(100, 9999)],
      ["#dcdcaa", "  [combat] " + title(pick(EFFECT_POOL)) + " x" + n(1.1, 2.6, 2)],
      ["#dcdcaa", "  [combat] " + pick(STATUSES) + " " + n(1, 14) + " stacks, tick " + n(2, 9, 1) + "%"],
      ["#9cdcfe", "  [arena] quality " + n(90, 105, 1) + "% -> power x" + n(0.73, 1.4, 2)],
      ["#89d185", "  \u2713 " + n(5, 20) + " rounds, " + Number(n(100000, 9000000)).toLocaleString("en-US") + " dmg"],
      ["#89d185", "  \u2713 compiled " + n(1800, 2600) + " modules in " + n(400, 1400) + " ms"],
      ["#cca700", "  warn: " + pick(["patch notes say", "item text says", "glossary says"]) + " " + n(2, 30) + ", code " + n(2, 30)],
      ["#cccccc", "  loot: " + pick(ITEM_POOL) + " (" + pick(["Legendary", "Mythic"]) + ", q " + n(70, 105) + "%)"],
      ["#6a9955", "> just-build@3.0.0 " + pick(["sim", "test", "lint", "build"]) + " --pack sourcecode"]
    ]);
  }
  const ERR_MSGS = [
    w => "Property '" + w + "' does not exist on type 'Stats'. ts(2339)",
    w => "Cannot find name '" + w + "'. Did you mean '" + w.slice(0, -1) + "s'? ts(2552)",
    w => "'" + w + "' is possibly 'undefined'. ts(18048)",
    w => "Type 'string' is not assignable to type 'number'. ts(2322)",
    w => "'" + w + "' is declared but its value is never read. ts(6133)"
  ];
  const FILE_TABS = ["engine.ts", "status.ts", "score.ts", "arena.ts", "procs.ts", "balance.ts", "affixes.test.ts"];
  const CRUMB_FN = ["performAttack", "tickStatuses", "effectiveItemGearDepth", "runArenaV2Fight", "triggerEffect", "COMBAT_BALANCE", "describe"];

  SCENES.code = (function(){
    let lines, scroll, scrollT, typing, errEv, dbgEv, problems, bursts, tokens, toast, build, termRows, termT, blink, queue, fileIdx, fade;
    const LH = 18;
    const F = (px, w) => (w ? w + " " : "") + px + "px " + FONT;
    function mk(src){ return { src, toks: tokenize(src), git: 0 }; }
    function layout(){
      const mobile = W < 700;
      const act = mobile ? 34 : 48;
      const side = W >= 1100 ? 210 : 0;
      const status = 22, tabsH = 35, crumbs = 22;
      const term = H > 620 ? Math.round(H * .22) : 0;
      const mini = mobile ? 40 : 70;
      const ex = act + side, ey = tabsH + crumbs;
      return { mobile, act, side, status, tabsH, crumbs, term, mini, ex, ey, ew: W - ex, eh: H - ey - status - term, gut: mobile ? 44 : 62 };
    }
    let L;
    // Every file keeps growing instead of looping: each tab has its own
    // buffer, lines are never trimmed, and the editor stays on one file
    // (no switching tabs on a timer, which read as the code resetting)
    // until it reaches MAX_LINES. Buffers are kept in localStorage (try/catch; a
    // viewer without storage just starts fresh), so the code keeps
    // building across visits.
    const MAX_LINES = 10000;
    const STORE_KEY = "jb-sourcecode-code-v1";
    let files, saveT = 10;
    function newFile(i){
      if(i === 0) return CORPUS.map(mk);
      const imp = ['import { COMBAT_BALANCE } from "./balance";', 'import type { ' + pick(["Loadout", "Item", "Fighter", "Build"]) + ", " + pick(["Rarity", "Stats", "CombatCtx"]) + ' } from "./types";', ""];
      let body = []; while(body.length < 34) body = body.concat(genBlock());
      const ls = imp.concat(body).map(mk);
      ls.forEach(l => { if(Math.random() < .08) l.git = Math.random() < .7 ? 1 : 2; });
      return ls;
    }
    function load(){
      try{
        const raw = localStorage.getItem(STORE_KEY); if(!raw) return false;
        const d = JSON.parse(raw);
        if(!d || !Array.isArray(d.files) || d.files.length !== FILE_TABS.length) return false;
        files = d.files.map(f => Array.isArray(f) ? f.map(src => mk(String(src))) : null);
        fileIdx = Number.isInteger(d.fileIdx) && files[d.fileIdx] ? d.fileIdx : 0;
        return !!files[fileIdx];
      }catch(e){ return false; }
    }
    function save(){
      try{
        files[fileIdx] = lines;
        localStorage.setItem(STORE_KEY, JSON.stringify({ fileIdx, files: files.map(f => f ? f.map(l => l.src) : null) }));
      }catch(e){ /* storage full or blocked: keep going in memory */ }
    }
    function init(){
      L = layout();
      if(!lines){
        typing = { line: null, idx: 0, text: "", next: 0, wait: 0.8, pop: null };
        errEv = { t: 5, on: null }; dbgEv = { t: 11, on: null };
        bursts = []; tokens = []; toast = null; build = null; termRows = TERM.slice(0, 4); termT = 1.2; blink = 0; queue = []; fade = 0; problems = 1;
        if(!load()){ files = FILE_TABS.map(() => null); fileIdx = 0; files[0] = newFile(0); files[0][6].git = 2; files[0][7].git = 1; }
        lines = files[fileIdx];
        scroll = scrollT = Math.max(0, lines.length * LH - L.eh * .58);
      }
    }
    // Switch tabs: the file we leave keeps its lines; the one we open
    // continues where it stopped (or starts, the first time).
    function openFile(i){
      files[fileIdx] = lines;
      if(typing.line !== null){ const ln = lines[typing.line]; if(ln && !ln.src.trim()) lines.splice(typing.line, 1); }
      fileIdx = i;
      if(!files[i]) files[i] = newFile(i);
      lines = files[i];
      scroll = scrollT = Math.max(0, lines.length * LH - L.eh * .58);
      typing.line = null; typing.pop = null; typing.wait = .6; queue = [];
      errEv.on = null; dbgEv.on = null; fade = 1;
    }
    function startLine(){
      if(lines.length >= MAX_LINES){
        // this file is done: open the next one that still has room
        let next = -1;
        for(let k = 1; k <= FILE_TABS.length; k++){ const j = (fileIdx + k) % FILE_TABS.length; if(!files[j] || files[j].length < MAX_LINES){ next = j; break; } }
        if(next < 0){ files = FILE_TABS.map(() => null); next = 0; }
        toast = { t: 0, msg: FILE_TABS[fileIdx] + ": " + MAX_LINES.toLocaleString("en-US") + " lines" };
        openFile(next); return;
      }
      if(!queue.length) queue = genBlock();
      const src = queue.shift();
      lines.push(mk("")); lines[lines.length - 1].git = 1;
      typing.line = lines.length - 1; typing.text = src; typing.idx = 0; typing.wait = 0;
    }
    function update(dt){
      blink += dt;
      saveT -= dt; if(saveT <= 0){ save(); saveT = 10; }
      if(fade) fade = Math.max(0, fade - dt * 2.5);
      if(typing.line === null){ typing.wait -= dt; if(typing.wait <= 0) startLine(); }
      else if(typing.pop){
        const p = typing.pop; p.t += dt;
        p.cur = Math.min(p.sel, Math.max(0, Math.floor((p.t - 0.3) / 0.16) + 1));
        if(p.t > 0.3 + p.sel * 0.16 + 0.3){
          typing.idx += p.word.length; typing.pop = null; typing.flash = 0.25;
          const ln = lines[typing.line]; ln.src = typing.text.slice(0, typing.idx); ln.toks = tokenize(ln.src);
        }
      } else {
        typing.wait -= dt;
        if(typing.wait <= 0){
          if(!typing.text.length){ typing.line = null; typing.wait = rnd(.2, .5); return; }
          const ch = typing.text[typing.idx];
          typing.idx++;
          const ln = lines[typing.line]; ln.src = typing.text.slice(0, typing.idx); ln.toks = tokenize(ln.src);
          typing.wait = ch === " " ? rnd(.03, .08) : rnd(.035, .11);
          if(Math.random() < .03) typing.wait += rnd(.2, .5);
          if(ch === "."){
            const m = /^[A-Za-z]+/.exec(typing.text.slice(typing.idx));
            if(m && m[0].length > 2){
              const word = m[0];
              const opts = POOL.filter(w => w !== word).sort(() => Math.random() - .5).slice(0, 5);
              const sel = 1 + Math.floor(Math.random() * 3);
              opts.splice(sel, 0, word);
              typing.pop = { word, opts: opts.slice(0, 6), sel, cur: 0, t: 0 };
            }
          }
          if(typing.idx >= typing.text.length){ typing.line = null; typing.wait = queue.length ? rnd(.15, .4) : rnd(.6, 1.6); }
        }
      }
      if(typing.flash) typing.flash = Math.max(0, typing.flash - dt);
      const caretLine = typing.line !== null ? typing.line : lines.length - 1;
      scrollT = Math.max(0, caretLine * LH - L.eh * .58);
      scroll += (scrollT - scroll) * Math.min(1, dt * 3);
      errEv.t -= dt;
      if(!errEv.on && errEv.t <= 0){
        const first = Math.floor(scroll / LH), last = first + Math.floor(L.eh / LH) - 2;
        for(let tries = 0; tries < 20; tries++){
          const li = Math.floor(rnd(first + 1, last));
          const ln = lines[li];
          if(!ln || li === typing.line) continue;
          const k = ln.toks.findIndex(t => t[0] === "var" && t[1].length > 3);
          if(k >= 0){ errEv.on = { li, k, t: 0, word: ln.toks[k][1], msg: pick(ERR_MSGS) }; problems = 1; break; }
        }
        errEv.t = rnd(10, 15);
      }
      if(errEv.on){ errEv.on.t += dt; if(errEv.on.t > 4.2){ errEv.on = null; problems = 0; } }
      dbgEv.t -= dt;
      if(!dbgEv.on && dbgEv.t <= 0){
        const first = Math.floor(scroll / LH) + 2;
        dbgEv.on = { li: first + Math.floor(rnd(1, 5)), bp: 0, step: 0, t: 0, steps: 5 + Math.floor(rnd(0, 4)) };
        dbgEv.on.bp = dbgEv.on.li;
        dbgEv.t = rnd(16, 22);
      }
      if(dbgEv.on){ const d = dbgEv.on; d.t += dt; if(d.t > .75){ d.t = 0; d.step++; d.li++; if(d.step > d.steps) dbgEv.on = null; } }
      termT -= dt;
      if(termT <= 0){ termRows.push(Math.random() < .3 ? TERM[termRows.length % TERM.length] : genTerm()); if(termRows.length > 40) termRows.splice(0, 10); termT = rnd(1.4, 3.2); }
      tokens = tokens.filter(p => (p.life -= dt) > 0);
      tokens.forEach(p => { p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; });
      bursts = bursts.filter(b => (b.t += dt) < 1.4);
      if(build){ build.t += dt; if(build.t > 1.1 && !toast){ toast = { t: 0 }; } if(build.t > 1.6) build = null; }
      if(toast){ toast.t += dt; if(toast.t > 3.4) toast = null; }
    }
    function drawCode(){
      const { ex, ey, ew, eh, gut, mini } = L;
      const codeFont = F(L.mobile ? 11 : 13.5);
      ctx.save();
      ctx.beginPath(); ctx.rect(ex, ey, ew, eh); ctx.clip();
      ctx.fillStyle = C.bg; ctx.fillRect(ex, ey, ew, eh);
      const first = Math.max(0, Math.floor(scroll / LH));
      const off = scroll - first * LH;
      const rows = Math.ceil(eh / LH) + 1;
      ctx.font = codeFont; ctx.textBaseline = "middle";
      const cw = ctx.measureText("M").width;
      const caretLine = typing.line !== null ? typing.line : -1;
      for(let r = 0; r < rows; r++){
        const li = first + r; const ln = lines[li]; if(!ln) break;
        const y = ey + r * LH - off; const cy = y + LH / 2 + 1;
        if(li === caretLine){ ctx.fillStyle = "rgba(255,255,255,.035)"; ctx.fillRect(ex + gut, y, ew - gut - mini, LH); ctx.strokeStyle = "#282828"; ctx.strokeRect(ex + gut + .5, y + .5, ew - gut - mini - 1, LH - 1); }
        if(dbgEv.on && li === dbgEv.on.li){ ctx.fillStyle = "rgba(255,213,0,.14)"; ctx.fillRect(ex + gut, y, ew - gut - mini, LH); }
        ctx.fillStyle = li === caretLine ? C.lineOn : C.line;
        ctx.textAlign = "right"; ctx.font = F(L.mobile ? 10 : 12.5);
        ctx.fillText(String(li + 1), ex + gut - 14, cy);
        if(ln.git){ ctx.fillStyle = ln.git === 1 ? "#2ea043" : "#0078d4"; ctx.fillRect(ex + gut - 9, y, 3, LH); }
        if(dbgEv.on && li === dbgEv.on.bp){ ctx.fillStyle = "#e51400"; ctx.beginPath(); ctx.arc(ex + 9, cy, 5, 0, 7); ctx.fill(); }
        if(dbgEv.on && li === dbgEv.on.li){ ctx.fillStyle = "#ffcc00"; ctx.beginPath(); ctx.moveTo(ex + 4, cy - 5); ctx.lineTo(ex + 12, cy); ctx.lineTo(ex + 4, cy + 5); ctx.fill(); }
        if(errEv.on && li === errEv.on.li && errEv.on.t < 3.4){ ctx.font = "12px sans-serif"; ctx.textAlign = "left"; ctx.fillText("\uD83D\uDCA1", ex + 2, cy); }
        ctx.textAlign = "left"; ctx.font = codeFont;
        let x = ex + gut + 4;
        const indent = (ln.src.match(/^ */) || [""])[0].length;
        for(let g = 2; g <= indent; g += 2){ ctx.fillStyle = "#333333"; ctx.fillRect(ex + gut + 4 + (g - 2) * cw, y, 1, LH); }
        ln.toks.forEach((t, k) => {
          ctx.fillStyle = C[t[0]] || C.text;
          ctx.fillText(t[1], x, cy);
          const w = ctx.measureText(t[1]).width;
          if(errEv.on && li === errEv.on.li && k === errEv.on.k && errEv.on.t < 3.4){
            ctx.strokeStyle = C.err; ctx.lineWidth = 1; ctx.beginPath();
            for(let sx = 0; sx <= w; sx += 2){ ctx.lineTo(x + sx, cy + 8 + (sx % 4 ? 1.5 : -1)); }
            ctx.stroke();
            if(errEv.on.t > .6 && errEv.on.t < 3.2){
              const msg = errEv.on.msg(errEv.on.word);
              ctx.font = F(11.5);
              const mw = ctx.measureText(msg).width + 16;
              const bx = Math.min(x, ex + ew - mini - mw - 8), by = y - 30;
              ctx.fillStyle = "#202020"; ctx.fillRect(bx, by, mw, 24); ctx.strokeStyle = "#454545"; ctx.strokeRect(bx + .5, by + .5, mw - 1, 23);
              ctx.fillStyle = "#cccccc"; ctx.fillText(msg, bx + 8, by + 12);
              ctx.font = codeFont;
            }
          }
          x += w;
        });
        if(li === caretLine){
          if(typing.flash){ ctx.fillStyle = "rgba(0,120,212," + (typing.flash * 1.6) + ")"; ctx.fillRect(ex + gut, y, ew - gut - mini, LH); }
          if((blink % 1.06) < .6 || typing.wait < .2){ ctx.fillStyle = "#aeafad"; ctx.fillRect(x + 1, y + 2, 2, LH - 4); }
          if(typing.pop){
            const p = typing.pop; const pw = 250, ph = p.opts.length * 20 + 4;
            const px = Math.min(x, ex + ew - mini - pw - 6), py = y + LH + 2;
            ctx.fillStyle = "#202020"; ctx.fillRect(px, py, pw, ph); ctx.strokeStyle = "#454545"; ctx.strokeRect(px + .5, py + .5, pw - 1, ph - 1);
            p.opts.forEach((w, i) => {
              const ry = py + 2 + i * 20;
              if(i === p.cur){ ctx.fillStyle = "#04395e"; ctx.fillRect(px + 1, ry, pw - 2, 20); ctx.strokeStyle = "#0078d4"; ctx.strokeRect(px + 1.5, ry + .5, pw - 3, 19); }
              const kind = SUGGEST[w] || (/^[A-Z]/.test(w) ? "enum" : (w.length % 2 ? "method" : "prop"));
              ctx.fillStyle = kind === "method" ? "#b180d7" : kind === "enum" ? "#ee9d28" : "#75beff";
              ctx.fillRect(px + 8, ry + 6, 8, 8);
              ctx.fillStyle = "#cccccc"; ctx.font = F(12.5);
              ctx.fillText(w, px + 24, ry + 11);
              if(i === p.cur){ ctx.fillStyle = "#8b8b8b"; ctx.textAlign = "right"; ctx.fillText(kind === "method" ? "(method)" : kind === "enum" ? "(enum member)" : "(property)", px + pw - 8, ry + 11); ctx.textAlign = "left"; }
            });
            ctx.font = codeFont;
          }
        }
      }
      const mx = ex + ew - mini;
      ctx.fillStyle = C.bg; ctx.fillRect(mx, ey, mini, eh);
      ctx.fillStyle = "rgba(121,121,121,.08)";
      const mScale = 3; const mFirst = Math.max(0, first - 40);
      ctx.fillRect(mx, ey + (first - mFirst) * mScale, mini, (eh / LH) * mScale);
      for(let li = mFirst; li < Math.min(lines.length, mFirst + Math.floor(eh / mScale)); li++){
        let x = mx + 4; const y = ey + (li - mFirst) * mScale;
        lines[li].toks.forEach(t => { const w = t[1].length * 1.1; ctx.fillStyle = C[t[0]] || C.text; ctx.globalAlpha = .5; if(t[1].trim()) ctx.fillRect(x, y, Math.min(w, mx + mini - x - 4), 2); x += w; });
        ctx.globalAlpha = 1;
        if(errEv.on && li === errEv.on.li){ ctx.fillStyle = C.err; ctx.fillRect(mx + mini - 4, y - 1, 4, 4); }
      }
      ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(mx, ey, 1, eh);
      // scrollbar: the thumb shrinks as the file grows toward 10,000 lines
      const total = Math.max(eh, lines.length * LH + eh * .42);
      const th = Math.max(18, eh * eh / total), tyy = ey + (scroll / total) * eh;
      ctx.fillStyle = "rgba(121,121,121,.28)"; ctx.fillRect(ex + ew - 10, tyy, 10, th);
      if(fade){ ctx.fillStyle = "rgba(31,31,31," + fade + ")"; ctx.fillRect(ex, ey, ew, eh); }
      ctx.restore();
    }
    function drawChrome(){
      const { act, side, status, tabsH, crumbs, ex, ew, term, mobile } = L;
      ctx.fillStyle = C.act; ctx.fillRect(0, 0, act, H - status);
      ctx.fillStyle = C.edge; ctx.fillRect(act - 1, 0, 1, H - status);
      ["files", "search", "git", "debug", "ext"].forEach((n, i) => {
        const cx = act / 2, cy = 26 + i * (mobile ? 40 : 48);
        ctx.strokeStyle = i === 0 ? "#d7d7d7" : "#868686"; ctx.lineWidth = 1.6;
        if(i === 0){ ctx.fillStyle = "#0078d4"; ctx.fillRect(0, cy - 14, 2, 28); }
        ctx.beginPath();
        if(n === "files"){ ctx.rect(cx - 7, cy - 9, 12, 16); ctx.moveTo(cx - 3, cy - 12); ctx.lineTo(cx + 9, cy - 12); ctx.lineTo(cx + 9, cy + 4); }
        if(n === "search"){ ctx.arc(cx - 2, cy - 2, 6, 0, 7); ctx.moveTo(cx + 2, cy + 2); ctx.lineTo(cx + 8, cy + 8); }
        if(n === "git"){ ctx.arc(cx - 5, cy - 7, 2.5, 0, 7); ctx.moveTo(cx - 5, cy - 4.5); ctx.lineTo(cx - 5, cy + 5); ctx.moveTo(cx + 5.5, cy - 4); ctx.arc(cx + 5, cy - 4, 2.5, 0, 7); ctx.moveTo(cx + 5, cy - 1.5); ctx.quadraticCurveTo(cx + 5, cy + 3, cx - 5, cy + 3); }
        if(n === "debug"){ ctx.moveTo(cx - 6, cy - 8); ctx.lineTo(cx + 7, cy); ctx.lineTo(cx - 6, cy + 8); ctx.closePath(); }
        if(n === "ext"){ ctx.rect(cx - 8, cy - 2, 7, 7); ctx.rect(cx + 1, cy - 2, 7, 7); ctx.rect(cx - 8, cy - 9, 7, 7); ctx.rect(cx + 3, cy - 12, 7, 7); }
        ctx.stroke();
        if(n === "git"){ ctx.fillStyle = "#0078d4"; ctx.beginPath(); ctx.arc(cx + 9, cy + 9, 7, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(lines.filter(l => l.git).length % 10), cx + 9, cy + 9.5); }
      });
      if(side){
        ctx.fillStyle = C.side; ctx.fillRect(act, 0, side, H - status);
        ctx.fillStyle = C.edge; ctx.fillRect(act + side - 1, 0, 1, H - status);
        ctx.font = F(11); ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#9d9d9d"; ctx.fillText("EXPLORER", act + 18, 18);
        ctx.fillStyle = "#cccccc"; ctx.font = F(11, "bold"); ctx.fillText("\u2304 JUST-BUILD", act + 8, 44);
        ctx.font = F(12.5);
        FILES.forEach(([n, d, k], i) => {
          const y = 66 + i * 22;
          if(n === FILE_TABS[fileIdx]){ ctx.fillStyle = "#2a2d2e"; ctx.fillRect(act, y - 11, side - 1, 22); ctx.strokeStyle = "#0078d4"; ctx.strokeRect(act + .5, y - 10.5, side - 2, 21); }
          const x = act + 14 + d * 12;
          ctx.fillStyle = k === "dir" ? "#c5c5c5" : k === "ts" ? "#519aba" : k === "json" ? "#cbcb41" : "#519aba";
          ctx.fillText(k === "dir" ? "\u203A" : k === "ts" ? "TS" : k === "json" ? "{}" : "M\u2193", x, y);
          ctx.fillStyle = n === FILE_TABS[fileIdx] ? "#ffffff" : (n === "arena.ts" || n === "score.ts") && n !== FILE_TABS[fileIdx] ? "#e2c08d" : "#cccccc";
          ctx.fillText(n, x + 22, y);
          if((n === "arena.ts" || n === "score.ts") && n !== FILE_TABS[fileIdx]){ ctx.fillStyle = "#e2c08d"; ctx.textAlign = "right"; ctx.fillText("M", act + side - 12, y); ctx.textAlign = "left"; }
        });
      }
      ctx.fillStyle = C.tabs; ctx.fillRect(ex, 0, ew, tabsH);
      ctx.fillStyle = C.edge; ctx.fillRect(ex, tabsH - 1, ew, 1);
      const tabs = [0, 1, 2, 3].map(k => FILE_TABS[(fileIdx + k) % FILE_TABS.length]);
      let tx = ex; ctx.font = F(12.5); ctx.textBaseline = "middle";
      tabs.forEach((t, i) => {
        const w = ctx.measureText(t).width + 58;
        ctx.fillStyle = i === 0 ? C.tabOn : C.tabs; ctx.fillRect(tx, 0, w, tabsH);
        if(i === 0){ ctx.fillStyle = "#0078d4"; ctx.fillRect(tx, 0, w, 2); }
        ctx.fillStyle = t.endsWith("json") ? "#cbcb41" : "#519aba"; ctx.textAlign = "left"; ctx.fillText(t.endsWith("json") ? "{}" : "TS", tx + 10, tabsH / 2);
        ctx.fillStyle = i === 0 ? "#ffffff" : "#9d9d9d"; ctx.fillText(t, tx + 30, tabsH / 2);
        ctx.fillStyle = i === 0 ? "#cccccc" : (i === 2 ? "#c5c5c5" : "transparent"); ctx.fillText(i === 2 ? "\u25CF" : "\u00D7", tx + w - 20, tabsH / 2);
        ctx.fillStyle = C.edge; ctx.fillRect(tx + w - 1, 0, 1, tabsH);
        tx += w;
      });
      ctx.fillStyle = C.bg; ctx.fillRect(ex, tabsH, ew, crumbs);
      ctx.fillStyle = "#a9a9a9"; ctx.font = F(12);
      ctx.fillText("src \u203A combat \u203A " + FILE_TABS[fileIdx] + " \u203A \u0192 " + CRUMB_FN[fileIdx], ex + 14, tabsH + crumbs / 2);
      if(term){
        const ty = H - status - term;
        ctx.fillStyle = C.side; ctx.fillRect(ex, ty, ew, term); ctx.fillStyle = C.edge; ctx.fillRect(ex, ty, ew, 1);
        ctx.font = F(11); ctx.fillStyle = "#e7e7e7"; ctx.fillText("TERMINAL", ex + 14, ty + 16);
        ctx.fillStyle = "#0078d4"; ctx.fillRect(ex + 14, ty + 26, ctx.measureText("TERMINAL").width, 1);
        ctx.fillStyle = "#9d9d9d"; ctx.fillText("PROBLEMS   OUTPUT   DEBUG CONSOLE", ex + 100, ty + 16);
        ctx.font = F(12.5);
        const vis = Math.floor((term - 40) / 17);
        const rows = termRows.slice(-vis);
        rows.forEach((r, i) => { ctx.fillStyle = r[0]; ctx.fillText(r[1], ex + 14, ty + 44 + i * 17); });
        if((blink % 1.06) < .6){ ctx.fillStyle = "#cccccc"; ctx.fillRect(ex + 14, ty + 44 + rows.length * 17 - 7, 7, 14); }
      }
      const sy = H - status;
      const debugging = !!dbgEv.on;
      let sc = debugging ? C.debug : C.status;
      if(build){ sc = build.t < 1.1 ? "#16825d" : C.status; }
      ctx.fillStyle = sc; ctx.fillRect(0, sy, W, status);
      ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(0, sy, 34, status);
      ctx.fillStyle = "#ffffff"; ctx.font = F(12); ctx.textBaseline = "middle"; ctx.textAlign = "left";
      ctx.fillText("><", 10, sy + status / 2);
      let left = "\u2387 main*   \u21BB   \u2297 0  \u26A0 " + problems;
      if(debugging) left += "   \u25B6 Debugging: bench (just-build)";
      if(build) left += build.t < 1.1 ? "   Building... " + Math.min(100, Math.round(build.t / 1.1 * 100)) + "%" : "   \u2713 Build succeeded";
      ctx.fillText(left, 44, sy + status / 2);
      if(!mobile){
        ctx.textAlign = "right";
        const caretLine = typing.line !== null ? typing.line : lines.length - 1;
        ctx.fillText("Ln " + (caretLine + 1).toLocaleString("en-US") + " / " + MAX_LINES.toLocaleString("en-US") + ", Col " + (typing.idx + 1) + "   Spaces: 2   UTF-8   LF   { } TypeScript React   \u2713 Unique", W - 12, sy + status / 2);
      }
      if(build && build.t < 1.1){ ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(0, sy, W * Math.min(1, build.t / 1.1), 2); }
    }
    function drawClick(){
      bursts.forEach(b => {
        const t = b.t; const a = 1 - ease(t / 1.2);
        ctx.fillStyle = "rgba(38,79,120," + (a * .8) + ")";
        ctx.fillRect(b.x - 4, b.y - 10, 30 + ease(t / .35) * 150, 20);
        if(t < 1.1 && (t % .5) < .3){ ctx.fillStyle = "#ffffff"; ctx.fillRect(b.x - 4, b.y - 11, 2, 22); }
        const R = ease(t / 1.1) * 220;
        ctx.font = F(12, "bold"); ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for(let k = 0; k < 36; k++){
          const an = k / 36 * Math.PI * 2 + b.spin;
          ctx.fillStyle = "rgba(78,201,176," + (a * .9) + ")";
          ctx.fillText((k + b.seed) % 3 ? "1" : "0", b.x + Math.cos(an) * R, b.y + Math.sin(an) * R * .7);
        }
        if(t < 1.2){
          const opts = [["Unique", "#ee9d28"], ["Mythic", "#ee9d28"], ["Legendary", "#ee9d28"], ["rollAffixes()", "#b180d7"]];
          const px = b.x + 8, py = b.y + 14;
          ctx.globalAlpha = a;
          ctx.fillStyle = "#202020"; ctx.fillRect(px, py, 170, 84); ctx.strokeStyle = "#454545"; ctx.strokeRect(px + .5, py + .5, 169, 83);
          opts.forEach((o, i) => {
            if(i === Math.min(3, Math.floor(t * 5))){ ctx.fillStyle = "#04395e"; ctx.fillRect(px + 1, py + 2 + i * 20, 168, 20); }
            ctx.fillStyle = o[1]; ctx.fillRect(px + 8, py + 8 + i * 20, 8, 8);
            ctx.fillStyle = "#cccccc"; ctx.textAlign = "left"; ctx.font = F(12.5); ctx.fillText(o[0], px + 24, py + 13 + i * 20);
          });
          ctx.globalAlpha = 1;
        }
      });
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      tokens.forEach(p => {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
        ctx.font = F(p.s, "bold");
        ctx.shadowColor = p.c; ctx.shadowBlur = 10 * FX;
        ctx.fillStyle = p.c; ctx.fillText(p.t, 0, 0);
        ctx.restore();
      });
      if(toast){
        const t = toast.t; const tw = 330, th = 64;
        const slide = t < .3 ? ease(t / .3) : t > 3 ? 1 - ease((t - 3) / .4) : 1;
        const x = W - (tw + 16) * slide, y = H - L.status - th - 14;
        ctx.globalAlpha = slide;
        ctx.fillStyle = "#202020"; ctx.fillRect(x, y, tw, th); ctx.strokeStyle = "#3c3c3c"; ctx.strokeRect(x + .5, y + .5, tw - 1, th - 1);
        ctx.fillStyle = "#89d185"; ctx.font = "bold 18px sans-serif"; ctx.textAlign = "left"; ctx.fillText("\u2713", x + 14, y + 22);
        ctx.fillStyle = "#cccccc"; ctx.font = F(13); ctx.fillText(toast.msg ? "File complete: " + toast.msg : "Build succeeded: 0 errors, 0 warnings", x + 38, y + 22);
        ctx.fillStyle = "#8b8b8b"; ctx.font = F(12); ctx.fillText("Source: Just Build   Unique pack applied", x + 38, y + 44);
        ctx.fillStyle = "#0078d4"; ctx.fillRect(x + tw - 72, y + 34, 58, 20); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.fillText("Run", x + tw - 43, y + 44);
        ctx.globalAlpha = 1;
      }
    }
    document.addEventListener("visibilitychange", () => { if(document.hidden && lines) save(); });
    return {
      init,
      draw(dt){
        update(dt);
        ctx.clearRect(0, 0, W, H);
        drawCode(); drawChrome();
        // dim the editor a little under the page so the panels stay the focus
        ctx.fillStyle = "rgba(10,10,10," + (0.28 - 0.12 * Math.min(1, FX)) + ")"; ctx.fillRect(0, 0, W, H);
        drawClick();
      },
    };
  })();

  /* =======================================================
     EPIC: AURORA
     ======================================================= */
  SCENES.aurora = (function(){
    let stars, ridge, trees, t = 0;
    function init(){
      stars = Array.from({ length: Math.round(W * H / 5200) }, () => ({ x: rnd(0, W), y: rnd(0, H * .75), r: rnd(.3, 1.3), p: rnd(0, 6), s: rnd(.6, 2) }));
      ridge = []; let y = H * .82;
      for(let x = 0; x <= W + 20; x += 20){ y += rnd(-10, 10); y = clamp(y, H * .74, H * .9); ridge.push([x, y]); }
      trees = Array.from({ length: Math.round(W / 26) }, (_, i) => { const x = i * 26 + rnd(-8, 8); const base = ridge[Math.min(ridge.length - 1, Math.round(x / 20))][1]; return { x, base, h: rnd(18, 46) }; });
    }
    function ribbon(yBase, amp, hue1, hue2, speed, phase, height){
      const step = coarse ? 10 : 6;
      for(let x = -10; x < W + 10; x += step){
        const k = x / W;
        const y = yBase + Math.sin(k * 5.2 + t * speed + phase) * amp + Math.sin(k * 11.7 - t * speed * 1.7 + phase * 2) * amp * .35;
        const h = height * (.55 + .45 * Math.sin(k * 9 + t * .9 + phase)) * (.7 + .3 * Math.sin(t * .5 + k * 3));
        const g = ctx.createLinearGradient(0, y - h, 0, y + 6);
        const a = .22 * (.6 + .4 * Math.sin(k * 14 + t * 1.3 + phase)) * Math.min(1.4, FX);
        g.addColorStop(0, "rgba(" + hue2 + ",0)");
        g.addColorStop(.55, "rgba(" + hue2 + "," + (a * .6) + ")");
        g.addColorStop(.92, "rgba(" + hue1 + "," + a + ")");
        g.addColorStop(1, "rgba(" + hue1 + ",0)");
        ctx.fillStyle = g; ctx.fillRect(x, y - h, step + 1, h + 6);
      }
    }
    return {
      init,
      draw(dt){
        t += dt;
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, "#02040c"); sky.addColorStop(.6, "#061428"); sky.addColorStop(1, "#0b1f33");
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        stars.forEach(s => { ctx.globalAlpha = .35 + .5 * Math.abs(Math.sin(t * s.s + s.p)); ctx.fillStyle = "#e8f4ff"; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); });
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "lighter";
        ribbon(H * .42, H * .08, "70,255,190", "60,160,255", .22, 0, H * .32);
        ribbon(H * .34, H * .06, "90,255,170", "150,110,255", .17, 2.1, H * .26);
        ribbon(H * .5, H * .05, "60,230,210", "190,90,255", .28, 4.2, H * .2);
        ctx.globalCompositeOperation = "source-over";
        // snowy ridge with pines
        ctx.fillStyle = "#0a1626"; ctx.beginPath(); ctx.moveTo(0, H);
        ridge.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(W, H); ctx.fill();
        ctx.strokeStyle = "rgba(160,220,255,.25)"; ctx.lineWidth = 1.2; ctx.beginPath(); ridge.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.fillStyle = "#050c16";
        trees.forEach(tr => { ctx.beginPath(); ctx.moveTo(tr.x, tr.base - tr.h); ctx.lineTo(tr.x + tr.h * .28, tr.base + 2); ctx.lineTo(tr.x - tr.h * .28, tr.base + 2); ctx.fill(); });
      }
    };
  })();

  /* =======================================================
     EPIC: LANTERN FESTIVAL
     ======================================================= */
  SCENES.lantern = (function(){
    let lan, floaters, t = 0, water, hills;
    function mkL(anyY){ const s = rnd(.5, 1.25); return { x: rnd(0, W), y: anyY ? rnd(-40, water) : water + rnd(0, 20), s, v: rnd(10, 26) * s, sw: rnd(0, 6), f: rnd(0, 6), hue: rnd(0, 1) }; }
    function init(){
      water = H * .76;
      hills = []; let y = water - 30;
      for(let x = 0; x <= W + 30; x += 30){ y += rnd(-14, 14); y = clamp(y, water - 90, water - 10); hills.push([x, y]); }
      lan = Array.from({ length: Math.round(clamp(W / 38, 18, 46)) }, () => mkL(true));
      floaters = Array.from({ length: Math.round(W / 120) }, () => ({ x: rnd(0, W), y: rnd(water + 20, H - 10), s: rnd(.4, .7), p: rnd(0, 6) }));
    }
    function drawLantern(x, y, s, fl, alpha){
      const w = 16 * s, h = 22 * s;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 60 * s);
      glow.addColorStop(0, "rgba(255,170,70," + (.35 * alpha * fl) + ")"); glow.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = glow; ctx.fillRect(x - 60 * s, y - 60 * s, 120 * s, 120 * s);
      const body = ctx.createLinearGradient(x, y - h / 2, x, y + h / 2);
      body.addColorStop(0, "rgba(255,196,110," + alpha + ")"); body.addColorStop(.7, "rgba(255,140,50," + alpha + ")"); body.addColorStop(1, "rgba(200,70,30," + alpha + ")");
      ctx.fillStyle = body; ctx.beginPath();
      ctx.moveTo(x - w * .38, y - h / 2); ctx.lineTo(x + w * .38, y - h / 2); ctx.lineTo(x + w / 2, y + h / 2); ctx.lineTo(x - w / 2, y + h / 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,240,200," + (alpha * .8 * fl) + ")"; ctx.beginPath(); ctx.ellipse(x, y + h * .3, w * .22, h * .12, 0, 0, 7); ctx.fill();
    }
    return {
      init,
      draw(dt){
        t += dt;
        const sky = ctx.createLinearGradient(0, 0, 0, water);
        sky.addColorStop(0, "#050818"); sky.addColorStop(.7, "#15133a"); sky.addColorStop(1, "#2e1a34");
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, water);
        ctx.fillStyle = "#0b0b1d"; ctx.beginPath(); ctx.moveTo(0, water); hills.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(W, water); ctx.fill();
        const wg = ctx.createLinearGradient(0, water, 0, H); wg.addColorStop(0, "#120f26"); wg.addColorStop(1, "#05060f");
        ctx.fillStyle = wg; ctx.fillRect(0, water, W, H - water);
        lan.forEach(l => {
          l.y -= l.v * dt * (0.5 + 0.5 * FX);
          l.x += Math.sin(t * .6 + l.sw) * 6 * dt;
          if(l.y < -60){ Object.assign(l, mkL(false)); }
          const fl = .8 + .2 * Math.sin(t * 7 + l.f) * Math.sin(t * 3.3 + l.f * 2);
          const a = clamp((l.y + 40) / (H * .35), 0, 1);
          drawLantern(l.x, l.y, l.s, fl, a);
          // reflection in the river
          if(l.y < water){
            const ry = water + (water - l.y) * .35;
            if(ry < H){ const g = ctx.createLinearGradient(0, ry - 6, 0, ry + 26 * l.s); g.addColorStop(0, "rgba(255,160,70," + (.25 * a * fl) + ")"); g.addColorStop(1, "rgba(255,160,70,0)");
              ctx.fillStyle = g; ctx.fillRect(l.x - 5 * l.s + Math.sin(t * 3 + l.f) * 2, ry - 6, 10 * l.s, 30 * l.s); }
          }
        });
        floaters.forEach(f => { drawLantern(f.x + Math.sin(t * .4 + f.p) * 6, f.y + Math.sin(t * 1.4 + f.p) * 2, f.s, .9 + .1 * Math.sin(t * 5 + f.p), .9); f.x += 4 * dt; if(f.x > W + 20) f.x = -20; });
        ctx.strokeStyle = "rgba(255,180,110,.06)"; ctx.lineWidth = 1;
        for(let i = 0; i < 9; i++){ const y = water + 8 + i * (H - water) / 9; ctx.beginPath(); ctx.moveTo(0, y + Math.sin(t + i) * 2); ctx.lineTo(W, y + Math.sin(t + i + 2) * 2); ctx.stroke(); }
      }
    };
  })();

  /* =======================================================
     LEGENDARY: INK AND BRUSH
     ======================================================= */
  SCENES.ink = (function(){
    let layers, fog, birds, leaves, drops, seals, t = 0, sun;
    // Soft peaks: a few random bell-shaped mountains summed, then a
    // little noise, so ridges read as brushed hills, not a chart.
    function ridgeLine(yb, rough, seed){
      const n = 90; const pts = [];
      const peaks = Array.from({ length: 3 + Math.floor(rnd(0, 3)) }, () => ({ c: rnd(-.1, 1.1), w: rnd(.08, .22), h: rnd(1.5, 4.2) * rough }));
      let nz = 0;
      for(let i = 0; i <= n; i++){
        const k = i / n; nz += (Math.random() - .5) * rough * .18; nz *= .92;
        let h = 0; peaks.forEach(p => { h = Math.max(h, p.h * Math.exp(-Math.pow((k - p.c) / p.w, 2))); });
        pts.push([k * W, yb - h + nz + Math.sin(k * 20 + seed) * rough * .08]);
      }
      return pts;
    }
    function init(){
      layers = [
        { pts: ridgeLine(H * .5, 26, .3), a: .16, d: 90 },
        { pts: ridgeLine(H * .62, 32, 1.1), a: .24, d: 110 },
        { pts: ridgeLine(H * .78, 40, .7), a: .34, d: 140 }
      ];
      fog = Array.from({ length: 5 }, (_, i) => ({ y: H * (.48 + i * .08), x: rnd(0, W), w: rnd(W * .4, W * .9), v: rnd(6, 16) * (i % 2 ? 1 : -1) }));
      birds = []; leaves = Array.from({ length: 7 }, () => ({ x: rnd(0, W), y: rnd(-H, 0), r: rnd(0, 6), v: rnd(18, 34), sw: rnd(0, 6) }));
      drops = []; seals = [];
      sun = { x: W * .74, y: H * .24, r: Math.min(W, H) * .07 };
    }
    function ridge(L){
      const g = ctx.createLinearGradient(0, Math.min(...L.pts.map(p => p[1])), 0, Math.min(...L.pts.map(p => p[1])) + L.d * 2.2);
      g.addColorStop(0, "rgba(226,219,204," + L.a + ")"); g.addColorStop(.35, "rgba(226,219,204," + (L.a * .35) + ")"); g.addColorStop(1, "rgba(226,219,204,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, H);
      L.pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(W, H); ctx.fill();
      // dry-brush ridge: a few offset strokes of varying width
      for(let s = 0; s < 3; s++){
        ctx.strokeStyle = "rgba(236,230,216," + (L.a * (1.3 - s * .35)) + ")"; ctx.lineWidth = 2.2 - s * .6; ctx.beginPath();
        L.pts.forEach(([x, y], i) => { const yy = y + s * 1.5 + Math.sin(i * 1.7 + s) * .8; i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); }); ctx.stroke();
      }
    }
    function blob(x, y, r, wob, seed){
      ctx.beginPath();
      for(let i = 0; i <= 48; i++){
        const a = i / 48 * Math.PI * 2;
        const k = 1 + wob * (Math.sin(a * 3 + seed) * .5 + Math.sin(a * 7 + seed * 2) * .3 + Math.sin(a * 13 + seed * 3) * .2);
        const px = x + Math.cos(a) * r * k, py = y + Math.sin(a) * r * k;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
    }
    return {
      init,
      draw(dt){
        t += dt;
        const bg = ctx.createRadialGradient(W * .5, H * .4, 0, W * .5, H * .4, Math.max(W, H) * .8);
        bg.addColorStop(0, "#1a1814"); bg.addColorStop(1, "#0a0908");
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        // vermilion sun
        ctx.fillStyle = "rgba(214,62,50,.85)"; blob(sun.x, sun.y, sun.r, .02, 1); ctx.fill();
        ctx.fillStyle = "rgba(255,120,100,.08)"; ctx.beginPath(); ctx.arc(sun.x, sun.y, sun.r * 1.8, 0, 7); ctx.fill();
        layers.forEach((L, i) => {
          ridge(L);
          const f = fog[i]; if(f){ f.x += f.v * dt * FX; if(f.x > W + f.w) f.x = -f.w; if(f.x < -f.w) f.x = W + f.w;
            const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.w * .5); g.addColorStop(0, "rgba(200,194,182,.10)"); g.addColorStop(1, "rgba(200,194,182,0)");
            ctx.save(); ctx.scale(1, .18); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y / .18, f.w * .5, 0, 7); ctx.fill(); ctx.restore(); }
        });
        // birds
        if(Math.random() < dt * .12 && birds.length < 6){ const y = rnd(H * .15, H * .4); for(let k = 0; k < 3 + Math.floor(rnd(0, 3)); k++) birds.push({ x: -20 - k * 22, y: y + k * 10 * (k % 2 ? 1 : -1), v: rnd(40, 60), p: rnd(0, 6) }); }
        ctx.strokeStyle = "rgba(230,224,210,.7)"; ctx.lineWidth = 1.4;
        birds = birds.filter(b => (b.x += b.v * dt) < W + 30);
        birds.forEach(b => { const f = Math.sin(t * 8 + b.p) * 4; ctx.beginPath(); ctx.moveTo(b.x - 7, b.y - f); ctx.quadraticCurveTo(b.x - 3, b.y - 2, b.x, b.y); ctx.quadraticCurveTo(b.x + 3, b.y - 2, b.x + 7, b.y - f); ctx.stroke(); });
        // falling bamboo leaves
        leaves.forEach(l => {
          l.y += l.v * dt; l.x += Math.sin(t * 1.2 + l.sw) * 20 * dt; l.r += Math.sin(t + l.sw) * dt;
          if(l.y > H + 20){ l.y = -20; l.x = rnd(0, W); }
          ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.r);
          ctx.fillStyle = "rgba(226,219,204,.45)"; ctx.beginPath(); ctx.ellipse(0, 0, 14, 3.2, 0, 0, 7); ctx.fill(); ctx.restore();
        });
        // click: ink bloom with tendrils, splatter, seal
        drops = drops.filter(d => (d.t += dt) < 3.2);
        drops.forEach(d => {
          const g = ease(d.t / 1.1); const fade = d.t > 1.8 ? 1 - (d.t - 1.8) / 1.4 : 1;
          ctx.fillStyle = "rgba(232,226,212," + (.16 * fade) + ")"; blob(d.x, d.y, d.R * g * 1.25, .22, d.seed); ctx.fill();
          ctx.fillStyle = "rgba(240,235,222," + (.5 * fade) + ")"; blob(d.x, d.y, d.R * g * .55, .3, d.seed + 1); ctx.fill();
          ctx.strokeStyle = "rgba(240,235,222," + (.35 * fade) + ")"; ctx.lineWidth = 1.2;
          d.tendrils.forEach(tr => {
            ctx.beginPath(); ctx.moveTo(d.x, d.y);
            const len = tr.l * g;
            for(let s = 0; s <= 1.001; s += .1){ const a = tr.a + Math.sin(s * 5 + tr.k) * .25; ctx.lineTo(d.x + Math.cos(a) * len * s, d.y + Math.sin(a) * len * s); }
            ctx.stroke();
          });
          d.spl.forEach(s => { ctx.fillStyle = "rgba(240,235,222," + (.6 * fade) + ")"; ctx.beginPath(); ctx.arc(d.x + Math.cos(s.a) * s.d * g, d.y + Math.sin(s.a) * s.d * g, s.r, 0, 7); ctx.fill(); });
        });
        seals = seals.filter(s => (s.t += dt) < 2.6);
        seals.forEach(s => {
          const sc = s.t < .18 ? 1.6 - ease(s.t / .18) * .6 : 1; const a = s.t > 1.8 ? 1 - (s.t - 1.8) / .8 : 1;
          ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(-.06); ctx.scale(sc, sc); ctx.globalAlpha = a;
          ctx.fillStyle = "#d63e32"; ctx.fillRect(-16, -16, 32, 32);
          ctx.strokeStyle = "#f6e6dc"; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(9, -9); ctx.moveTo(0, -9); ctx.lineTo(0, 10); ctx.moveTo(-9, 1); ctx.lineTo(9, 1); ctx.moveTo(-7, 10); ctx.lineTo(7, 10); ctx.stroke();
          ctx.restore(); ctx.globalAlpha = 1;
        });
      },
      click(x, y){
        const R = rnd(60, 95) * Math.max(.5, FX);
        drops.push({ x, y, t: 0, R, seed: rnd(0, 6),
          tendrils: Array.from({ length: 9 }, () => ({ a: rnd(0, 6.3), l: R * rnd(1.4, 2.6), k: rnd(0, 6) })),
          spl: Array.from({ length: 18 }, () => ({ a: rnd(0, 6.3), d: R * rnd(1.2, 2.8), r: rnd(1, 3.6) })) });
        seals.push({ x: x + R * .9, y: y - R * .7, t: -0.35 });
      }
    };
  })();

  /* =======================================================
     LEGENDARY: IRON SENTINEL
     ======================================================= */
  SCENES.hud = (function(){
    let t = 0, blips, targets, locks, shards, readT, readouts;
    const A = (a) => "rgba(255,176,0," + a + ")";
    function init(){ blips = []; targets = []; locks = []; shards = []; readT = 0; readouts = gen(); }
    function gen(){ return ["ALT " + Math.round(rnd(1180, 1240)) + " m   SPD " + Math.round(rnd(84, 92)) + " km/h", "PWR " + Math.round(rnd(94, 99)) + "%   HEAT " + Math.round(rnd(38, 47)) + "%", "HULL 100%   SHD " + Math.round(rnd(80, 100)) + "%", "AMMO 1,204   TGT " + targets.length]; }
    function brackets(x, y, s, a, lw){
      ctx.strokeStyle = A(a); ctx.lineWidth = lw || 2; const k = s * .35;
      ctx.beginPath();
      ctx.moveTo(x - s, y - s + k); ctx.lineTo(x - s, y - s); ctx.lineTo(x - s + k, y - s);
      ctx.moveTo(x + s - k, y - s); ctx.lineTo(x + s, y - s); ctx.lineTo(x + s, y - s + k);
      ctx.moveTo(x - s, y + s - k); ctx.lineTo(x - s, y + s); ctx.lineTo(x - s + k, y + s);
      ctx.moveTo(x + s - k, y + s); ctx.lineTo(x + s, y + s); ctx.lineTo(x + s, y + s - k);
      ctx.stroke();
    }
    return {
      init,
      draw(dt){
        t += dt;
        ctx.fillStyle = "#060808"; ctx.fillRect(0, 0, W, H);
        // perspective floor
        const hz = H * .62, vx = W * .5;
        const fg = ctx.createLinearGradient(0, hz, 0, H); fg.addColorStop(0, "rgba(255,176,0,.10)"); fg.addColorStop(1, "rgba(255,176,0,0)");
        ctx.fillStyle = fg; ctx.fillRect(0, hz, W, H - hz);
        ctx.strokeStyle = A(.18); ctx.lineWidth = 1;
        for(let i = -14; i <= 14; i++){ ctx.beginPath(); ctx.moveTo(vx + i * 12, hz); ctx.lineTo(vx + i * W * .16, H); ctx.stroke(); }
        const sp = (t * .5 * (0.5 + FX * .5)) % 1;
        for(let i = 0; i < 12; i++){ const z = (i + sp) / 12; const y = hz + Math.pow(z, 2.2) * (H - hz); ctx.strokeStyle = A(.05 + z * .25); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        ctx.strokeStyle = A(.6); ctx.beginPath(); ctx.moveTo(0, hz); ctx.lineTo(W, hz); ctx.stroke();
        // heading tape
        const hd = (t * 6) % 360; ctx.font = '11px "Chakra Petch", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for(let d = -60; d <= 60; d += 5){
          const val = Math.round((hd + d + 360) % 360 / 5) * 5; const x = W / 2 + (d - (hd % 5)) * 6;
          ctx.fillStyle = A(.5); ctx.fillRect(x, 24, 1, val % 15 === 0 ? 10 : 5);
          if(val % 15 === 0){ ctx.fillStyle = A(.75); ctx.fillText(String(val).padStart(3, "0"), x, 44); }
        }
        ctx.fillStyle = A(1); ctx.beginPath(); ctx.moveTo(W / 2 - 5, 16); ctx.lineTo(W / 2 + 5, 16); ctx.lineTo(W / 2, 23); ctx.fill();
        // radar
        const rx = 90, ry = H - 110, rr = 70;
        ctx.strokeStyle = A(.35); for(let k = 1; k <= 3; k++){ ctx.beginPath(); ctx.arc(rx, ry, rr * k / 3, 0, 7); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(rx - rr, ry); ctx.lineTo(rx + rr, ry); ctx.moveTo(rx, ry - rr); ctx.lineTo(rx, ry + rr); ctx.stroke();
        const sw = t * 1.6;
        for(let k = 0; k < 20; k++){ ctx.fillStyle = A(.18 * (1 - k / 20)); ctx.beginPath(); ctx.moveTo(rx, ry); ctx.arc(rx, ry, rr, sw - (k + 1) * .05, sw - k * .05); ctx.fill(); }
        if(Math.random() < dt * 1.4){ const a = sw + rnd(-.1, .05), d = rnd(.2, .95) * rr; blips.push({ x: rx + Math.cos(a) * d, y: ry + Math.sin(a) * d, t: 0 }); }
        blips = blips.filter(b => (b.t += dt) < 3);
        blips.forEach(b => { ctx.fillStyle = A(1 - b.t / 3); ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, 7); ctx.fill(); });
        // big reticle
        const cx = W * .8, cy = H * .42, R = Math.min(W, H) * .16;
        ctx.save(); ctx.translate(cx, cy);
        ctx.strokeStyle = A(.35); ctx.lineWidth = 1.5;
        ctx.rotate(t * .25); for(let k = 0; k < 6; k++){ ctx.beginPath(); ctx.arc(0, 0, R, k * Math.PI / 3 + .1, k * Math.PI / 3 + .8); ctx.stroke(); }
        ctx.rotate(-t * .6); ctx.strokeStyle = A(.22); for(let k = 0; k < 60; k++){ ctx.save(); ctx.rotate(k * Math.PI / 30); ctx.beginPath(); ctx.moveTo(R * .78, 0); ctx.lineTo(R * (k % 5 ? .82 : .86), 0); ctx.stroke(); ctx.restore(); }
        ctx.restore();
        ctx.strokeStyle = A(.5); ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 4, cy); ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 12, cy); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - 4); ctx.moveTo(cx, cy + 4); ctx.lineTo(cx, cy + 12); ctx.stroke();
        // readouts
        readT -= dt; if(readT <= 0){ readouts = gen(); readT = .5; }
        ctx.textAlign = "left"; ctx.font = '12px "Chakra Petch", sans-serif';
        readouts.forEach((r, i) => { ctx.fillStyle = A(.7); ctx.fillText(r, 18, 80 + i * 18); });
        // tracked targets
        if(Math.random() < dt * .7 && targets.length < 4) targets.push({ x: rnd(W * .1, W * .9), y: rnd(H * .15, hz - 20), vx: rnd(-30, 30), t: 0, id: Math.floor(rnd(10, 99)), d: rnd(.4, 3.2).toFixed(1) });
        targets = targets.filter(g => (g.t += dt) < 4.5);
        targets.forEach(g => {
          g.x += g.vx * dt; const s = g.t < .6 ? 40 - ease(g.t / .6) * 26 : 14; const a = g.t > 3.8 ? (4.5 - g.t) / .7 : 1;
          brackets(g.x, g.y, s, .8 * a, 1.5);
          ctx.fillStyle = A(.8 * a); ctx.font = '11px "Chakra Petch", sans-serif'; ctx.fillText("TGT-" + g.id + "  " + g.d + " km", g.x + 20, g.y - 14);
          ctx.fillStyle = A(.5 * a); ctx.fillText(g.t > .6 ? "TRACK" : "ACQ...", g.x + 20, g.y);
        });
        // click: lock-on then detonation
        locks = locks.filter(l => (l.t += dt) < 2.2);
        locks.forEach(l => {
          const k = ease(l.t / .4);
          const corners = [[0, 0], [W, 0], [0, H], [W, H]];
          if(l.t < .5){ corners.forEach(([sx, sy]) => { const x = sx + (l.x - sx) * k, y = sy + (l.y - sy) * k; brackets(x, y, 26, .9, 2); }); }
          else {
            const lt = l.t - .5;
            brackets(l.x, l.y, 26 - Math.min(1, lt * 4) * 8, 1, 2.5);
            ctx.strokeStyle = A(Math.max(0, .9 - lt)); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(l.x, l.y, 10 + lt * 180, 0, 7); ctx.stroke();
            ctx.beginPath(); ctx.arc(l.x, l.y, 10 + lt * 110, 0, 7); ctx.stroke();
            ctx.fillStyle = A(1); ctx.font = 'bold 13px "Chakra Petch", sans-serif'; ctx.textAlign = "left";
            if(lt < 1.2) ctx.fillText("LOCKED \u25B8 TGT-" + l.id, l.x + 30, l.y - 26);
            if(!l.boom && lt > .15){ l.boom = true; for(let i = 0; i < Math.round(26 * Math.max(.4, FX)); i++){ const a = rnd(0, 6.3), v = rnd(120, 420); shards.push({ x: l.x, y: l.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, r: rnd(0, 6), s: rnd(3, 8) }); } }
            if(lt < .25){ const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, 120); g.addColorStop(0, "rgba(255,230,160," + (.8 - lt * 3) + ")"); g.addColorStop(1, "rgba(255,140,0,0)"); ctx.fillStyle = g; ctx.fillRect(l.x - 120, l.y - 120, 240, 240); }
          }
        });
        shards = shards.filter(s => (s.t += dt) < 1.1);
        shards.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= .96; s.vy *= .96; s.r += dt * 8;
          ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.r); ctx.strokeStyle = A(1 - s.t / 1.1); ctx.lineWidth = 1.5;
          ctx.beginPath(); for(let k = 0; k < 6; k++){ const a = k * Math.PI / 3; k ? ctx.lineTo(Math.cos(a) * s.s, Math.sin(a) * s.s) : ctx.moveTo(Math.cos(a) * s.s, Math.sin(a) * s.s); } ctx.closePath(); ctx.stroke(); ctx.restore(); });
        // scanlines + vignette
        ctx.fillStyle = "rgba(0,0,0,.18)"; for(let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
      },
      click(x, y){ locks.push({ x, y, t: 0, id: Math.floor(rnd(10, 99)) }); }
    };
  })();


  // App key -> preview scene, and the web font each one draws with
  // (a canvas can't wait for a font the page never used).
  // A third entry, fit: the scene is laid out for the visible screen,
  // not the canvas (which is 20 px bigger on every side for the blur
  // edge) - the editor's tabs, status bar and terminal would otherwise
  // sit partly off screen. The margin is filled with the editor colour.
  const MAP = {
    sourcecode: ['code', '13px "JB Cascadia Mono"', '#181818'],
    inkbrush: ['ink', null],
    ironsentinel: ['hud', '12px "Chakra Petch"'],
    borealis: ['aurora', null],
    lanternfest: ['lantern', null]
  };
  let ox = 0, oy = 0;
  function bind(v, fit){
    ctx = v.ctx;
    ox = fit ? v.ox : 0; oy = fit ? v.oy : 0;
    W = Math.max(1, v.W - 2 * ox); H = Math.max(1, v.H - 2 * oy);
  }
  Object.keys(MAP).forEach(key => {
    const [id, font, fit] = MAP[key];
    const sc = SCENES[id];
    api.add(key, {
      init(v){
        bind(v, fit);
        sc.init();
        if(font && document.fonts && document.fonts.load) document.fonts.load(font).catch(() => {});
      },
      draw(t, dtMs, v){
        bind(v, fit);
        if(!fit){ sc.draw(dtMs / 1000); return; }
        ctx.fillStyle = fit; ctx.fillRect(0, 0, v.W, v.H);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
        sc.draw(dtMs / 1000);
        ctx.restore();
      },
      click: sc.click ? (x, y) => sc.click(x - (fit ? ox : 0), y - (fit ? oy : 0)) : null
    });
  });
})();
