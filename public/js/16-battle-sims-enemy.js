  // =========================================================
  // BATTLE SIMULATIONS - ENEMY SETUP
  // =========================================================
  // Generates the opponent shown in the Enemy Setup box above the
  // Combat Log (see views/partials/view-battle-simulations.html).
  // Three modes, mutually exclusive:
  //   - Depth  (default): typing a depth number computes a fully
  //     deterministic enemy - either a plain mob ("Enemy Depth N") or,
  //     every 100 levels, a depth boss with a name + elemental/physical
  //     resist trait. No RNG anywhere; same depth always produces the
  //     same enemy.
  //   - Dummy: the fixed TRAINING_DUMMY stat block (see below).
  //   - PvP: pick another player's build (own Local Builds, or a
  //     published Community Build) as the opponent. Selection only for
  //     now - no stat conversion or actual PvP simulation logic yet
  //     (that's a later step, same as Combat Log / Damage Breakdown).
  //
  // This module ONLY computes and displays the enemy - see the
  // Enemy panel comment atop view-battle-simulations.html. It does not
  // feed into Combat Log or Damage Breakdown yet.
  //
  // scaleEnemyStat() and the boss trait/name selection below are a
  // direct, unmodified port of the formulas in the attached
  // "Skalowanie przeciwników" doc (scaleEnemyStat, isDepthBoss,
  // DEPTH_BOSS_STAT_MULT, BOSS_TRAITS) - every constant name and value
  // matches that doc 1:1 so it can be diffed against it later if the
  // game's own formulas ever change.

  // ---- Constants (section 9 of the doc) ----
  const GEAR_TRACK_DEPTH = 50;
  const GEAR_DIFFICULTY_EXPONENT = 1.15;
  const MID_GAME_DEPTH_START = 500;
  const MID_GAME_DIFFICULTY_EXPONENT = 1.36;
  const LATE_GAME_DEPTH_START = 2500;
  const ENEMY_ATTACK_GEAR_EXPONENT = 1.05;
  const ENEMY_ATTACK_RAMP_END_DEPTH = 5500;
  const ENEMY_ATTACK_MAX_MULT = 3;
  const ENEMY_ATTACK_MULTIPLIER = 3;
  const DEEP_ENEMY_SOFTCAP_START = 3200;
  const DEEP_ENEMY_SOFTCAP_SPAN = 10800;
  const DEEP_ENEMY_HP_SOFTCAP_FLOOR = 0.16;
  const DEEP_ENEMY_ATK_SOFTCAP_FLOOR = 0.26;
  const DEEP_ENEMY_DEF_SOFTCAP_FLOOR = 0.32;
  const GEAR_PUSH_HEADROOM = 55;
  const AHEAD_PENALTY_PER_DEPTH = 1.0075;

  // ---- Section 2: base stats ----
  const BASE_STAT_EXCEPTIONS = {
    1: { health: 20, attack: 5, defense: 0, speed: 7 },
    2: { health: 26, attack: 7, defense: 1, speed: 8 },
    3: { health: 34, attack: 9, defense: 2, speed: 9 }
  };

  function baseStats(depth){
    if(BASE_STAT_EXCEPTIONS[depth]) return BASE_STAT_EXCEPTIONS[depth];
    const x = depth - 3;
    return {
      health:  Math.round(40 + 10 * x + 4.8 * Math.pow(x, 1.48)),
      attack:  Math.round(9 + 3 * x + 2.7 * Math.pow(x, 1.40)),
      defense: Math.round(2 + 0.9 * x + 1.2 * Math.pow(x, 1.17)),
      speed:   Math.round(9 + 0.55 * x + 0.45 * Math.pow(x, 1.17))
    };
  }

  // ---- Section 3: gearDifficultyMult ----
  function lootBudget(d){
    return Math.max(1, Math.round(d * 2));
  }

  function gearDifficultyMult(depth, exponent){
    if(depth <= GEAR_TRACK_DEPTH) return 1;
    const ratio = lootBudget(depth) / lootBudget(GEAR_TRACK_DEPTH);
    let exp;
    if(exponent === undefined || exponent === null){
      if(depth <= MID_GAME_DEPTH_START){
        exp = GEAR_DIFFICULTY_EXPONENT;
      } else if(depth < LATE_GAME_DEPTH_START){
        exp = GEAR_DIFFICULTY_EXPONENT + ((depth - MID_GAME_DEPTH_START) / 2000) * 0.21;
      } else {
        exp = MID_GAME_DIFFICULTY_EXPONENT;
      }
    } else {
      exp = exponent;
    }
    return Math.pow(ratio, exp);
  }

  // ---- Section 4: frontierEnemyMult ----
  function frontierEnemyMult(depth, gearDepth){
    const ahead = Math.max(0, depth - Math.max(1, gearDepth) - GEAR_PUSH_HEADROOM);
    if(ahead <= 0) return 1;
    return Math.pow(AHEAD_PENALTY_PER_DEPTH, ahead);
  }

  // ---- Section 5: deepEnemySoftcapMult ----
  function deepEnemySoftcapMult(depth, floor){
    if(depth <= DEEP_ENEMY_SOFTCAP_START) return 1;
    const t = Math.min(1, (depth - DEEP_ENEMY_SOFTCAP_START) / DEEP_ENEMY_SOFTCAP_SPAN);
    const smooth = t * t * (3 - 2 * t);
    return 1 - smooth * (1 - floor);
  }

  // ---- Section 6: enemyAttackMult ----
  function enemyAttackMult(depth){
    const d = Math.max(1, depth);
    const M = ENEMY_ATTACK_MULTIPLIER;
    if(d < GEAR_TRACK_DEPTH){
      return 1 + ((d - 1) / (GEAR_TRACK_DEPTH - 1)) * (M - 1);
    }
    if(d <= MID_GAME_DEPTH_START) return M;
    if(d >= ENEMY_ATTACK_RAMP_END_DEPTH) return ENEMY_ATTACK_MAX_MULT;
    return M + ((d - MID_GAME_DEPTH_START) / 5000) * (ENEMY_ATTACK_MAX_MULT - M);
  }

  // ---- Section 7: enemySpeedMult ----
  function enemySpeedMult(depth, gearMult){
    if(depth <= MID_GAME_DEPTH_START) return 1;
    return Math.pow(gearMult, 0.3);
  }

  // ---- Section 8: scaleEnemyStat - composes everything above ----
  function scaleEnemyStat(depth, gearDepth){
    if(gearDepth === undefined || gearDepth === null) gearDepth = depth;
    const d = Math.max(1, depth);

    const base = baseStats(d);
    const gm = gearDifficultyMult(d);
    const gmAtk = gearDifficultyMult(d, ENEMY_ATTACK_GEAR_EXPONENT);
    const fm = frontierEnemyMult(d, gearDepth);
    const atkRamp = enemyAttackMult(d);

    const hpSoft = deepEnemySoftcapMult(d, DEEP_ENEMY_HP_SOFTCAP_FLOOR);
    const atkSoft = deepEnemySoftcapMult(d, DEEP_ENEMY_ATK_SOFTCAP_FLOOR);
    const defSoft = deepEnemySoftcapMult(d, DEEP_ENEMY_DEF_SOFTCAP_FLOOR);
    const spdMult = enemySpeedMult(d, gm);

    return {
      health:  Math.round(base.health * gm * fm * hpSoft),
      attack:  Math.round(base.attack * gmAtk * atkRamp * fm * atkSoft),
      defense: Math.round(base.defense * gm * fm * defSoft),
      speed:   Math.round(base.speed * spdMult)
    };
  }

  // ---- Section 13: depth bosses ----
  const DEPTH_BOSS_INTERVAL = 100;
  const BOSS_TRAIT_MIN_DEPTH = 100;

  const DEPTH_BOSS_STAT_MULT = { health: 1.4, attack: 1.25, defense: 1.2 }; // speed unchanged

  function isDepthBoss(depth){
    return depth > 0 && depth % DEPTH_BOSS_INTERVAL === 0;
  }

  function applyDepthBossStatMult(stats){
    return {
      health:  Math.round(stats.health * DEPTH_BOSS_STAT_MULT.health),
      attack:  Math.round(stats.attack * DEPTH_BOSS_STAT_MULT.attack),
      defense: Math.round(stats.defense * DEPTH_BOSS_STAT_MULT.defense),
      speed:   stats.speed
    };
  }

  // Cycle order is fixed: bleedproof -> poisonhide -> cinderWard ->
  // stormWard -> frozenCore -> consecrated -> (repeat every 6 bosses,
  // i.e. every 600 depth levels). 5 names per trait; the name index
  // advances by 1 every full cycle through all 6 traits (see
  // nameIndex below), so depth=100 and depth=700 share a trait but
  // never a name.
  const BOSS_TRAITS = [
    {
      id: 'bleedproof', name: 'Bleedproof', color: '#E11D48', resistKey: 'bleed', resistPct: 85,
      names: ['Crimson Seal', 'Bloodless Colossus', 'Veinless Tyrant', 'Scarless Archon', 'Clot Sovereign']
    },
    {
      id: 'poisonhide', name: 'Poisonhide', color: '#22C55E', resistKey: 'poison', resistPct: 85,
      names: ['Venomhide Matriarch', 'Toxin Warden', 'Blightproof Hierophant', 'Ichorless King', 'Antivenom Colossus']
    },
    {
      id: 'cinderWard', name: 'Cinder Ward', color: '#F97316', resistKey: 'fire', resistPct: 85,
      names: ['Ashen Wardlord', 'Cinderproof Tyrant', 'Emberglass Sovereign', 'Pyre Warden', 'Flameward Colossus']
    },
    {
      id: 'stormWard', name: 'Storm Ward', color: '#EAB308', resistKey: 'lightning', resistPct: 85,
      names: ['Stormward Archon', 'Thunderseal Colossus', 'Static Hierarch', 'Voltproof Tyrant', 'Tempest Anchor']
    },
    {
      id: 'frozenCore', name: 'Frozen Core', color: '#38BDF8', resistKey: 'cold', resistPct: 85,
      names: ['Frostcore Monarch', 'Rimeheart Titan', 'Glacial Seal', 'Permafrost Archon', 'Winterbound Colossus']
    },
    {
      id: 'consecrated', name: 'Consecrated', color: '#F5E6A3', resistKey: 'physicalHitResistPct', resistPct: 75,
      names: ['Consecrated Reliquary', 'Hallowed Colossus', 'Sacred Seal', 'Radiant Hierophant', 'Sanctified Tyrant']
    }
  ];

  // Returns null for non-boss depths / depths below BOSS_TRAIT_MIN_DEPTH.
  function getDepthBossTrait(depth){
    if(depth < BOSS_TRAIT_MIN_DEPTH) return null;
    const bossIndex = Math.floor(depth / DEPTH_BOSS_INTERVAL) - 1;
    if(bossIndex < 0) return null;
    const trait = BOSS_TRAITS[bossIndex % 6];
    const nameIndex = Math.floor(bossIndex / 6) % trait.names.length;
    return { ...trait, bossName: trait.names[nameIndex] };
  }

  // ---- Dummy (fixed stat block, confirmed in-code as TRAINING_DUMMY) ----
  // Pure DPS-test target: 1e15 HP, 0 ATK/DEF/SPD, and flagged
  // invulnerable in the real game (blocks death AND Execute - see the
  // Execute section of the attached doc). This simulator doesn't model
  // "invulnerable" as a separate flag, so a fight against the Dummy
  // will simply never end within any fixed round count - that's
  // expected, not a bug, and is exactly what a pure DPS-output read
  // should look like.
  const TRAINING_DUMMY = {
    name: 'Training Dummy',
    health: 1000000000000000, // 1e15
    attack: 0,
    defense: 0,
    speed: 0,
    invulnerable: true
  };

  // ---- Formatting ----
  // Compact K/M/B/T notation (1.500 -> "1.5K", 21316387476 -> "21.32B"),
  // falling back to scientific notation past Trillion (10^15+) where
  // even a 4-letter suffix stops being readable at a glance. Applies
  // everywhere in this file that shows a raw stat number (enemy HP/ATK,
  // Gear Depth) - the old period-separated-thousands style
  // ("21.316.387.476") got unreadable fast once boss/deep-depth HP
  // started running into the billions/trillions.
  const COMPACT_NUMBER_UNITS = [
    { value: 1e12, suffix: 'T' },
    { value: 1e9,  suffix: 'B' },
    { value: 1e6,  suffix: 'M' },
    { value: 1e3,  suffix: 'K' }
  ];

  function formatEnemyNumber(n){
    if(n === undefined || n === null || isNaN(n)) return '0';
    const num = Math.round(n);
    const abs = Math.abs(num);

    if(abs >= 1e15){
      // toExponential(2) -> "4.63e+15"; strip the "+" so it reads as
      // "4.63e15", a hair more compact and consistent with how the
      // Enemy Scaling doc itself writes these (e.g. "≈ 2 316 249 187"
      // style call-outs use plain "e" without a plus sign).
      return num.toExponential(2).replace('e+', 'e');
    }

    for(let i = 0; i < COMPACT_NUMBER_UNITS.length; i++){
      const { value, suffix } = COMPACT_NUMBER_UNITS[i];
      if(abs >= value){
        const scaled = num / value;
        // 1 decimal place, but don't print a pointless ".0" (e.g. "50K"
        // instead of "50.0K") - only keep the decimal when it's non-zero.
        const rounded = Math.round(scaled * 10) / 10;
        // Rounding can push a value like 999,999 (999.999K) up to a
        // display of "1000K" right at the boundary - re-run through the
        // NEXT unit up (index i-1, since the array is sorted largest
        // first) instead of ever showing a 4-digit mantissa. Values
        // already in the largest unit (T) or below 1000 have no unit
        // above them to bump to, so they just keep their rounded value.
        if(Math.abs(rounded) >= 1000 && i > 0){
          const bigger = COMPACT_NUMBER_UNITS[i - 1];
          const biggerScaled = Math.round((num / bigger.value) * 10) / 10;
          return (Number.isInteger(biggerScaled) ? biggerScaled.toString() : biggerScaled.toFixed(1)) + bigger.suffix;
        }
        return (Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1)) + suffix;
      }
    }

    return num.toLocaleString('en-US');
  }

  // ---- DOM wiring ----
  const enemyDepthInput = document.getElementById('battle-sims-depth-input');
  const modeDepthBtn = document.getElementById('battle-sims-mode-depth-btn');
  const modeDummyBtn = document.getElementById('battle-sims-mode-dummy-btn');
  const modePvpBtn = document.getElementById('battle-sims-mode-pvp-btn');
  const modeDungeonBtn = document.getElementById('battle-sims-mode-dungeon-btn');
  const subrowDungeon = document.getElementById('battle-sims-subrow-dungeon');
  const subrowDepth = document.getElementById('battle-sims-subrow-depth');
  const subrowDummy = document.getElementById('battle-sims-subrow-dummy');
  const subrowPvp = document.getElementById('battle-sims-subrow-pvp');
  const fightDepthBtn = document.getElementById('battle-sims-fight-depth-btn');
  const fightDummyBtn = document.getElementById('battle-sims-fight-dummy-btn');
  const fightPvpBtn = document.getElementById('battle-sims-fight-pvp-btn');
  const chooseEnemyBtn = document.getElementById('battle-sims-choose-enemy-btn');
  const enemyNameEl = document.getElementById('battle-sims-enemy-name');
  const enemyTraitEl = document.getElementById('battle-sims-enemy-trait');
  const enemyStatsEl = document.getElementById('battle-sims-enemy-stats');
  const logBodyEl = document.getElementById('battle-sims-log-body');
  const enemyGearDepthEl = document.getElementById('battle-sims-enemy-gear-depth');
  const benchmarkBtn = document.getElementById('battle-sims-benchmark-btn');
  const roundBtns = document.querySelectorAll('.combat-log-round-btn');
  const breakdownPanel = document.getElementById('battle-sims-breakdown-panel');
  const breakdownPlusGateBtn = document.getElementById('battle-sims-breakdown-plus-gate');

  // PvP picker modal (see views/partials/modal-pvp-build-picker.html)
  const pvpOverlay = document.getElementById('pvp-picker-overlay');
  const pvpClose = document.getElementById('pvp-picker-close');
  const pvpTabs = document.querySelectorAll('#pvp-picker-tabs .enemy-pvp-tab');
  const pvpList = document.getElementById('pvp-picker-list');
  const pvpLoading = document.getElementById('pvp-picker-loading');
  const pvpErrorEl = document.getElementById('pvp-picker-error');
  const pvpErrorDetail = document.getElementById('pvp-picker-error-detail');
  const pvpNoneEl = document.getElementById('pvp-picker-none');
  const pvpNoneTitle = document.getElementById('pvp-picker-none-title');
  const pvpNoneSub = document.getElementById('pvp-picker-none-sub');
  const pvpRowTemplate = document.getElementById('pvp-picker-row-template');

  let enemyMode = 'depth'; // 'depth' | 'dummy' | 'pvp'
  let pvpSource = 'local'; // 'local' | 'public'
  let communityBuildsCache = null; // lazy-loaded, refetched on tab switch
  let selectedPvpBuildName = null; // set once a card in the modal is picked
  let selectedPvpBuildRaw = null; // the full Local/Community Build object behind that name
  // Opponent is a PvP lineup (46-equipment-lineup.js): 'series' = your
  // lineup vs theirs (an Arena 3v3 fight, as ranked Arena is since Season
  // 2), 0 / 1 / 2 = a 1v1 against that kit. null otherwise.
  let pvpLineupChoice = null;
  // 3 | 6 | 10 | 20 - the round-count row's own choice, only used for
  // Calculate DPR (Dummy mode). Depth and PvP always run to their own
  // fixed length (DEPTH_ROUNDS / PVP_ROUNDS below) regardless of this
  // see runFight()/roundsForMode().
  let selectedRounds = 10;
  const DEPTH_ROUNDS = 20; // matches the engine's own MAX_ROUNDS in 18-battle-sims-combat.js
  const PVP_ROUNDS = 40;   // matches DOT.ARENA_V2_MAX_ROUNDS in 17-battle-sims-engine.js
  const combatLogRoundsRow = document.getElementById('combat-log-rounds-row');
  // How many rounds THIS mode's Fight/Calculate DPR run actually plays
  // Depth/PvP ignore the picker entirely and always go the full length.
  function roundsForMode(){
    if(enemyMode === 'depth') return DEPTH_ROUNDS;
    if(enemyMode === 'pvp') return PVP_ROUNDS;
    return selectedRounds; // dummy
  }

  // Combat Log reveal pacing: how long to wait between showing each
  // round's block of log lines (see renderCombatLog below). Admin-
  // configurable (Admin Panel -> Site tab -> Combat Log Timing), same
  // pattern as the Cyber Glitch burst timing in 01-ui-core.js. 150ms
  // default matches what was previously hardcoded before this became
  // configurable. Fetched once on load; a failed/slow fetch just keeps
  // the default for that page view.
  let combatLogRoundDelayMs = 150;
  fetch('/api/site-settings')
    .then(res => res.ok ? res.json() : null)
    .then(data => {
      if(!data) return;
      const ms = Number(data.combatLogRoundDelayMs);
      if(Number.isFinite(ms) && ms >= 0) combatLogRoundDelayMs = ms;
    })
    .catch(() => {}); // keep default

  // Current enemy stat block, kept in sync by every renderXEnemy() call
  // below. This is what the actual simulation engine (17-battle-sims-
  // engine.js, loaded right after this file) reads to know who the
  // player is fighting - renderDepthEnemy/renderDummyEnemy/renderPvpEnemy
  // only display the numbers, this is the single source of truth for
  // "what enemy is currently selected" that Fight/Calculate DPR use.
  // null when nothing valid is selected yet (e.g. empty Depth field, or
  // PvP mode before a build has been chosen) - the engine treats that
  // as "can't fight yet" and shows a message instead of running.
  window.__battleSimsCurrentEnemy = null;
  window.__battleSimsEnemyMode = enemyMode;

  const combatLogClsMap = { crit: 'cl-crit', miss: 'cl-dim', round: null, win: 'cl-crit', lose: 'cl-dim', exec: 'cl-crit' };
  function combatLogEntryHtml(entry){
    if(entry.cls === 'round'){
      return `<p class="cl-round-header">${escapeHtml(entry.msg)}</p>`;
    }
    const cssCls = combatLogClsMap[entry.cls] || null;
    const spanOpen = cssCls ? `<span class="${cssCls}">` : '';
    const spanClose = cssCls ? '</span>' : '';
    // entry.msg may contain <b> tags from the engine for damage numbers,
    // so it is passed through as markup. That is only safe because every
    // user-typed string that reaches the engine is escaped before it
    // goes in: in PvP the opponent is someone's build, its name is
    // chosen by whoever published it, and it appears in lines like
    // "VICTORY - you defeat <name>". See pvpOpponentLogName below.
    return `<p class="cl-line">${spanOpen}${entry.msg}${spanClose}</p>`;
  }

  // The opponent's name as the combat engine should see it: already
  // HTML-escaped, because the engine writes it into log lines that are
  // rendered as markup (combatLogEntryHtml above). The raw name stays in
  // selectedPvpBuildName for anything that sets textContent.
  function pvpOpponentLogName(){
    return escapeHtml(pvpOpponentName());
  }
  function pvpOpponentName(){
    const kit = pvpOpponentKit();
    if(kit) return `${selectedPvpBuildName || 'Opponent'} · ${kit.mastery || 'Kit ' + (pvpLineupChoice + 1)}`;
    return selectedPvpBuildName || 'Opponent';
  }

  // ---- PvP lineup opponent ----
  const kitFilled = (k) => !!(k && Array.isArray(k.equipment) && k.equipment.length);
  function lineupKitsOf(build){
    const l = build && build.lineup;
    return l && Array.isArray(l.kits) ? l.kits.slice(0, 3) : [];
  }
  function pvpOpponentKit(){
    if(typeof pvpLineupChoice !== 'number') return null;
    return lineupKitsOf(selectedPvpBuildRaw)[pvpLineupChoice] || null;
  }
  // The build a 1v1 actually fights: the chosen kit, or the build itself.
  function pvpOpponentBuild(){
    return pvpOpponentKit() || selectedPvpBuildRaw;
  }
  function myLineupKits(){
    if(typeof window.__isLineupMode !== 'function' || !window.__isLineupMode() || typeof window.__getLineupSnapshot !== 'function') return [];
    return window.__getLineupSnapshot().kits;
  }
  const pvpLineupChoiceEl = document.getElementById('battle-sims-pvp-lineup-choice');
  const pvpSeriesEl = document.getElementById('battle-sims-pvp-series');
  function renderPvpLineupChoice(){
    if(!pvpLineupChoiceEl) return;
    const kits = lineupKitsOf(selectedPvpBuildRaw);
    if(enemyMode !== 'pvp' || pvpLineupChoice === null || !kits.length){
      pvpLineupChoiceEl.hidden = true;
      pvpLineupChoiceEl.innerHTML = '';
      return;
    }
    const opt = (value, label, sub, color, disabled) => {
      const on = pvpLineupChoice === value;
      return `<button type="button" class="pvp-lineup-opt${on ? ' is-active' : ''}" role="radio" aria-checked="${on}" data-choice="${value}"${disabled ? ' disabled' : ''}${color ? ` style="--kit-color:${escapeHtml(color)}"` : ''}>
        <span class="pvp-lineup-opt-label">${escapeHtml(label)}</span><span class="pvp-lineup-opt-sub">${escapeHtml(sub)}</span></button>`;
    };
    pvpLineupChoiceEl.innerHTML = opt('series', 'Lineup vs Lineup', 'Arena 3v3 · one fight') +
      kits.map((k, i) => opt(i, `1v1 · Kit ${i + 1}`, kitFilled(k) ? (k.mastery || 'Kit') : 'Empty', k.masteryColor, !kitFilled(k))).join('');
    pvpLineupChoiceEl.hidden = false;
  }
  if(pvpLineupChoiceEl){
    pvpLineupChoiceEl.addEventListener('click', (e) => {
      const b = e.target.closest('.pvp-lineup-opt');
      if(!b || b.disabled) return;
      pvpLineupChoice = b.dataset.choice === 'series' ? 'series' : Number(b.dataset.choice);
      renderPvpLineupChoice();
      renderPvpMyKit();
      refreshEnemyDisplay();
    });
  }
  // "Your kit": which of your lineup's kits fights a 1v1. Picking one
  // switches the Equipment tab to that kit, so Your Fighter, the stats
  // and the fight all use it.
  const pvpMyKitEl = document.getElementById('battle-sims-pvp-my-kit');
  function renderPvpMyKit(){
    if(!pvpMyKitEl) return;
    const kits = myLineupKits();
    const show = enemyMode === 'pvp' && pvpLineupChoice !== 'series' && kits.filter(kitFilled).length > 0;
    if(!show){ pvpMyKitEl.hidden = true; pvpMyKitEl.innerHTML = ''; return; }
    const active = typeof window.__getLineupActiveKit === 'function' ? window.__getLineupActiveKit() : 0;
    pvpMyKitEl.innerHTML = `<span class="pvp-my-kit-label">Your kit</span>` + kits.map((k, i) => {
      const on = i === active;
      const filled = kitFilled(k);
      return `<button type="button" class="pvp-lineup-opt${on ? ' is-active' : ''}" role="radio" aria-checked="${on}" data-kit="${i}"${filled || on ? '' : ' disabled'}${k.masteryColor && filled ? ` style="--kit-color:${escapeHtml(k.masteryColor)}"` : ''}>
        <span class="pvp-lineup-opt-label">Kit ${i + 1}</span><span class="pvp-lineup-opt-sub">${escapeHtml(filled ? (k.mastery || 'Kit') : 'Empty')}</span></button>`;
    }).join('');
    pvpMyKitEl.hidden = false;
  }
  if(pvpMyKitEl){
    pvpMyKitEl.addEventListener('click', (e) => {
      const b = e.target.closest('.pvp-lineup-opt');
      if(!b || b.disabled || typeof window.__switchLineupKit !== 'function') return;
      window.__switchLineupKit(Number(b.dataset.kit));
      renderPvpMyKit();
    });
  }
  document.addEventListener('jb:lineup-change', () => { if(enemyMode === 'pvp') renderPvpMyKit(); });

  function hidePvpSeries(){
    if(pvpSeriesEl){ pvpSeriesEl.hidden = true; pvpSeriesEl.innerHTML = ''; }
  }

  // Lineup vs lineup as ranked Arena is since Season 2 (the game's
  // ARENA_V2_RANKED_TEAM_LIVE): one Arena 3v3 fight - three kits a side in
  // their order (kit 1 FRONT, kit 2 MID, kit 3 BACK), everyone hits the
  // other team's front kit, the next steps up when it falls; a win with all
  // three standing is a 3:0. Played with the Dungeons player
  // (44-battle-dungeons.js window.__playArenaTeamFight).
  async function runPvpSeries(){
    const mine = myLineupKits().slice(0, 3);
    const theirs = lineupKitsOf(selectedPvpBuildRaw).slice(0, 3);
    if(mine.filter(kitFilled).length < 3){ showSimError('Arena 3v3 needs your three kits with gear - build them in Equipment (PvP lineup): kit 1 FRONT, kit 2 MID, kit 3 BACK.'); return; }
    if(theirs.filter(kitFilled).length < 3){ showSimError('Arena 3v3 needs three kits with gear on their side - that lineup has fewer.'); return; }
    const enemyName = selectedPvpBuildName || 'Opponent';
    simInFlight = true;
    hidePvpSeries();
    showSimBusy('Arena 3v3…');
    try{
      const side = (list) => list.map((k, i) => ({ name: k.mastery || k.name || `Kit ${i + 1}`, slots: slotsFromBuild(k), pet: k.pet || null }));
      const res = await fetch('/api/battle-sim/arena3', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ team: side(mine), opponent: side(theirs) })
      });
      let data = null;
      try{ data = await res.json(); } catch(e){ data = null; }
      if(!res.ok || !data || data.error){ const err = new Error((data && data.error) || 'The simulator is unavailable right now - try again in a moment.'); err.userFacing = !!(data && data.error); throw err; }
      data.opponentName = enemyName;
      if(typeof window.__playArenaTeamFight !== 'function') throw new Error('The fight player did not load - reload the page.');
      window.__playArenaTeamFight(data, { again: runPvpSeries });
    } catch(err){
      showSimError(err.userFacing ? err.message : 'The simulator is unavailable right now - try again in a moment.');
    } finally {
      simInFlight = false;
    }
  }
  // Splits the flat log into one group per round: every entry up to
  // (and not including) the next 'round'-tagged entry belongs to the
  // round header that preceded it. The very first group is the
  // "Fight start —" line, which is also tagged 'round' by the engine
  // (see logEntry(..., 'round') calls in 18-battle-sims-combat.js), so
  // it naturally becomes its own opening group.
  function groupCombatLogByRound(logEntries){
    const groups = [];
    let current = null;
    logEntries.forEach(entry => {
      if(entry.cls === 'round' || !current){
        current = [];
        groups.push(current);
      }
      current.push(entry);
    });
    return groups;
  }

  // Bumped on every call so an in-flight animation from a previous
  // Fight click stops appending once a new one starts (instead of two
  // reveals racing into the same log).
  let combatLogRenderToken = 0;
  // Dungeons (44-battle-dungeons.js) plays its run in the same Log panel
  // and stops any fight playback still running here first.
  window.__stopBattleSimsPlayback = function(){
    combatLogRenderToken++;
    const stage = document.querySelector('.fight-stage');
    if(stage) stage.hidden = true;
  };

  // Fight / Calculate DPR are now wired to the real engine
  // (17-battle-sims-engine.js + 18-battle-sims-combat.js, loaded right
  // after this file). This function turns the engine's plain {msg, cls}
  // log entries into the styled markup view-battle-simulations.html's
  // CSS expects (cl-line / cl-crit / cl-dim / element-colored numbers).
  // The engine doesn't know about DOM/CSS at all - keeps it testable in
  // isolation (see the Node test harness used to verify the engine).
  //
  // Reveals the log one round at a time (combatLogRoundDelayMs between
  // each - admin-configurable, see the fetch above) instead of dumping
  // the whole fight in at once, so multi-round fights read like a
  // replay. The result/header/damage-breakdown panels are still
  // updated immediately by the caller (runFight) - only the log body
  // itself animates in.
  // Reveals the log one round at a time (combatLogRoundDelayMs between
  // each - admin-configurable, see the fetch above) instead of dumping
  // the whole fight in at once, so multi-round fights read like a
  // replay. Both side panels now fill in progressively alongside it,
  // round by round, instead of jumping straight to the final numbers:
  // - Damage Breakdown, via result.roundStats[roundIndex]
  // - the Combat Log header's DMG / DMG-per-round figures, computed
  //   from that same snapshot (title/winner and the "Round X / Y"
  //   indicator stay final-result-only - those only make sense once
  //   the fight is actually over/fully revealed, see updateLogHeader).
  // groupCombatLogByRound's first group is the "Fight start —" line
  // (not a real combat round), so group index 0 has no roundStats
  // entry - group index N (N>=1) corresponds to roundStats[N-1].
  //
  // Used for single Fight runs only (Depth/Dummy/PvP) - Calculate DPR
  // has its own instant, non-animated path in runCalculateDpr() since
  // it reports a 100-run average rather than any one fight's replay.
  function renderCombatLog(result){
    if(!logBodyEl) return;
    const logEntries = result.log;
    const roundStats = result.roundStats || [];
    const totalDmgEl = document.getElementById('battle-sims-log-total-dmg');
    const dmgPerRoundEl = document.getElementById('battle-sims-log-dmg-per-round');
    const token = ++combatLogRenderToken;
    logBodyEl.innerHTML = '';
    // The offline engine's log has no per-hit visuals: no fight stage.
    if(fightStage) fightStage.el.hidden = true;
    const groups = groupCombatLogByRound(logEntries);
    let i = 0;
    function revealNextGroup(){
      if(token !== combatLogRenderToken) return; // superseded by a newer Fight click
      if(i >= groups.length) return;
      const groupHtml = groups[i].map(combatLogEntryHtml).join('');
      logBodyEl.insertAdjacentHTML('beforeend', groupHtml);
      logBodyEl.scrollTop = logBodyEl.scrollHeight;
      const roundNum = i; // group index N (N>=1) = round N
      const snapshot = roundStats[roundNum-1];
      if(snapshot){
        renderDamageBreakdown({ stats: snapshot, rounds: roundNum });
        if(totalDmgEl) totalDmgEl.textContent = formatEnemyNumber(snapshot.totalDmg);
        if(dmgPerRoundEl) dmgPerRoundEl.textContent = formatEnemyNumber(roundNum>0 ? Math.round(snapshot.totalDmg/roundNum) : snapshot.totalDmg);
      }
      i++;
      if(i < groups.length) setTimeout(revealNextGroup, combatLogRoundDelayMs);
    }
    revealNextGroup();
  }
  // escapeHtml lives in 01-ui-core.js (one shared definition).

  function renderDamageBreakdown(result){
    const totalEl = document.getElementById('battle-sims-breakdown-total');
    const dprEl = document.getElementById('battle-sims-breakdown-dpr');
    const barrierEl = document.getElementById('battle-sims-breakdown-barrier');
    const inner = document.getElementById('battle-sims-breakdown-inner');
    if(!inner) return;
    const emptyHint = document.getElementById('battle-sims-breakdown-empty');
    if(emptyHint) emptyHint.remove();
    const stats = result.stats;
    const total = stats.totalDmg;
    const dpr = result.rounds>0 ? Math.round(total/result.rounds) : total;
    if(totalEl) totalEl.textContent = formatEnemyNumber(total);
    if(dprEl) dprEl.textContent = `${formatEnemyNumber(dpr)} DMG/ROUND`;
    if(barrierEl) barrierEl.textContent = `${formatEnemyNumber(stats.byCategory['Barrier']||0)} BARRIER`;

    const rows = Object.entries(stats.byCategory)
      .filter(([cat]) => cat !== 'Barrier')
      .sort((a,b) => b[1]-a[1])
      .map(([cat, amount]) => {
        const pct = total>0 ? Math.round(amount/total*100) : 0;
        const fillCls = cat === 'Attack' ? 'dmg-bar-fill' : 'dmg-bar-fill dmg-bar-fill-proc';
        return `<div class="dmg-row" data-pct="${pct}">
          <div class="dmg-row-head"><span>${escapeHtml(cat)}</span><span>${formatEnemyNumber(amount)} (${pct}%)</span></div>
          <div class="dmg-bar-track"><div class="${fillCls}" style="width:${max(1,pct)}%;"></div></div>
        </div>`;
      }).join('');
    // Keep the total/dpr/barrier lines (already in the template, updated
    // above) and the divider; only add/replace the rows section.
    let rowsContainer = document.getElementById('battle-sims-breakdown-rows');
    if(!rowsContainer){
      rowsContainer = document.createElement('div');
      rowsContainer.id = 'battle-sims-breakdown-rows';
      rowsContainer.className = 'dmg-breakdown-section';
      inner.appendChild(rowsContainer);
    }
    rowsContainer.innerHTML = `<h3 class="dmg-section-label">Damage by Type</h3>${rows}`;

    // ---- Status Breakdown: how many times each status effect (Freeze,
    // Stun, Burn, Poison, Bleed, Shock, Dazed, Brittle...) was actually
    // applied over the fight/average - see trackStatus() call sites in
    // 18-battle-sims-combat.js. Purely a count, not damage, so it's its
    // own section below Damage by Type rather than mixed into it. ----
    const statusCounts = stats.statusCounts || {};
    const statusEntries = Object.entries(statusCounts).filter(([,n]) => n>0).sort((a,b) => b[1]-a[1]);
    let statusContainer = document.getElementById('battle-sims-breakdown-status');
    if(!statusContainer){
      statusContainer = document.createElement('div');
      statusContainer.id = 'battle-sims-breakdown-status';
      statusContainer.className = 'dmg-breakdown-section';
      inner.appendChild(statusContainer);
    }
    if(statusEntries.length){
      const statusRows = statusEntries.map(([name, count]) => `
        <div class="dmg-row">
          <div class="dmg-row-head"><span>${escapeHtml(name)}</span><span>${count}×</span></div>
        </div>`).join('');
      statusContainer.innerHTML = `<h3 class="dmg-section-label">Status Breakdown</h3>${statusRows}`;
    } else {
      statusContainer.innerHTML = `<h3 class="dmg-section-label">Status Breakdown</h3><p class="db-hint">No status effects applied.</p>`;
    }

    // ---- Defense Breakdown: how the player's own incoming hits (PvE)
    // or this run's tracked side's incoming hits (PvP) resolved
    // Dodged / Blocked / Hit - see trackDefense() call sites in
    // resolveDefendedHit() (18-battle-sims-combat.js). ----
    const defenseCounts = stats.defenseCounts || {};
    const dCounts = { dodged: defenseCounts.dodged||0, blocked: defenseCounts.blocked||0, hit: defenseCounts.hit||0 };
    const dTotal = dCounts.dodged + dCounts.blocked + dCounts.hit;
    let defenseContainer = document.getElementById('battle-sims-breakdown-defense');
    if(!defenseContainer){
      defenseContainer = document.createElement('div');
      defenseContainer.id = 'battle-sims-breakdown-defense';
      defenseContainer.className = 'dmg-breakdown-section';
      inner.appendChild(defenseContainer);
    }
    if(dTotal>0){
      const defenseLabels = [['dodged','Dodged'], ['blocked','Blocked'], ['hit','Hit']];
      const defenseRows = defenseLabels.map(([key, label]) => {
        const count = dCounts[key];
        const pct = dTotal>0 ? Math.round(count/dTotal*100) : 0;
        const fillCls = key === 'hit' ? 'dmg-bar-fill' : 'dmg-bar-fill dmg-bar-fill-proc';
        return `<div class="dmg-row" data-pct="${pct}">
          <div class="dmg-row-head"><span>${label}</span><span>${count} (${pct}%)</span></div>
          <div class="dmg-bar-track"><div class="${fillCls}" style="width:${max(1,pct)}%;"></div></div>
        </div>`;
      }).join('');
      defenseContainer.innerHTML = `<h3 class="dmg-section-label">Defense Breakdown</h3>${defenseRows}`;
    } else {
      defenseContainer.innerHTML = `<h3 class="dmg-section-label">Defense Breakdown</h3><p class="db-hint">No incoming attacks yet.</p>`;
    }
  }
  function max(a,b){ return a>b?a:b; }

  // title/winner + the "Round X / Y" indicator only make sense once the
  // fight's outcome is known - DMG / DMG-per-round are handled
  // progressively inside renderCombatLog() instead (updated as each
  // round is revealed), so this only touches the other two fields.
  function updateLogHeader(result){
    const titleEl = document.getElementById('battle-sims-log-title');
    const roundEl = document.getElementById('battle-sims-log-round-indicator');
    if(titleEl) titleEl.textContent = result.winner === 'player' ? 'VICTORY' : (result.winner === 'enemy' ? 'DEFEAT' : 'UNRESOLVED');
    if(roundEl) roundEl.textContent = `Round ${result.rounds} / ${roundsForMode()}`;
  }

  // =========================================================
  // SERVER BATTLE SIMULATION (original game combat code)
  // =========================================================
  // Fight / Calculate DPR are computed server-side by the original Just
  // Loot combat code (server/battle-sim/, POST /api/battle-sim/fight and
  // /dpr). The response carries the game's own combat log (already
  // classified + colour-styled with the game's rules), the Damage Meter
  // sections and the game's playback pacing. The in-browser engine
  // (17/18-battle-sims-*.js) is kept only as an offline fallback
  // runFightLocal()/runCalculateDprLocal() below.

  // Game style -> this app's colour classes (see .cl-* in style.css).
  const GAME_STYLE_CLASS = {
    frost: 'cl-frost', fire: 'cl-fire', lightning: 'cl-lightning', poison: 'cl-poison',
    bleed: 'cl-bleed', shadow: 'cl-shadow', execute: 'cl-execute', thorns: 'cl-thorns',
    holy: 'cl-holy', heal: 'cl-heal', barrier: 'cl-barrier', crit: 'cl-crit'
  };
  const GAME_STYLE_NUM_CLASS = {
    frost: 'cl-num-frost', fire: 'cl-num-fire', lightning: 'cl-num-lightning', poison: 'cl-num-poison',
    bleed: 'cl-num-bleed', shadow: 'cl-num-shadow', execute: 'cl-num-execute', thorns: 'cl-num-thorns',
    holy: 'cl-num-holy', heal: 'cl-num-heal', barrier: 'cl-num-barrier', crit: 'cl-num-gold'
  };

  // formatCompactNumber() from the game: 999 · 1.2k · 504k · 1.1M · 12M · 9.7B · 417.1B
  function gameCompactNumber(n){
    const v = Math.round(Number(n) || 0);
    const a = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    const fmt = (x, dec) => {
      const f = Math.round(x * Math.pow(10, dec)) / Math.pow(10, dec);
      return String(f);
    };
    if(a < 1000) return String(v);
    if(a < 1e6){ const x = a / 1e3; return sign + (x < 10 ? fmt(x, 1) : fmt(x, 0)) + 'k'; }
    if(a < 1e9){ const x = a / 1e6; return sign + (x < 10 ? fmt(x, 1) : fmt(x, 0)) + 'M'; }
    return sign + fmt(a / 1e9, 1) + 'B';
  }

  // Full number with the app's thousands grouping (Damage Meter style).
  function fullNumber(n){
    return Math.round(Number(n) || 0).toLocaleString('de-DE');
  }

  function gatherEquippedSlots(){
    const slots = {};
    if(typeof equippedBySlot === 'undefined' || typeof itemsRegistry === 'undefined') return slots;
    equippedBySlot.forEach((itemId, slotKey) => {
      const entry = itemsRegistry.get(itemId);
      if(entry && entry.data) slots[slotKey] = entry.data;
    });
    return slots;
  }

  function slotsFromBuild(build){
    const slots = {};
    if(!build || !Array.isArray(build.equipment)) return slots;
    const byId = Array.isArray(build.items) ? new Map(build.items.map(it => [it.id, it.data])) : new Map();
    build.equipment.forEach(eq => {
      if(!eq || !eq.slotKey) return;
      const item = eq.item || byId.get(eq.itemId);
      if(item) slots[eq.slotKey] = item;
    });
    return slots;
  }

  function currentPet(){
    return typeof window.__getBattlePet === 'function' ? window.__getBattlePet() : null;
  }

  async function callBattleSim(endpoint, payload){
    const res = await fetch('/api/battle-sim/' + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    let data = null;
    try{ data = await res.json(); } catch(e){ data = null; }
    if(!res.ok){
      const err = new Error((data && data.error) || ('HTTP ' + res.status));
      err.status = res.status;
      err.userFacing = res.status === 400 || res.status === 429;
      throw err;
    }
    return data;
  }

  // One log line -> markup. Numbers >= 1000 are compacted + bolded like
  // the game's CombatLogLineRow; colours use this app's element classes.
  function serverLineHtml(line){
    if(line.cat === 'spacer' || (!line.text && line.type !== 'round')) return '<div class="cl-spacer"></div>';
    if(line.type === 'round' || line.cat === 'round'){
      return `<p class="cl-round-header">${escapeHtml(line.text)}</p>`;
    }
    let cls = 'cl-line';
    if(line.type === 'outcome' || line.cat === 'outcome') cls += ' cl-outcome';
    const styleCls = GAME_STYLE_CLASS[line.style];
    const numCls = GAME_STYLE_NUM_CLASS[line.style] || 'cl-num-plain';
    const parts = String(line.text).split(/(\d[\d,]*(?:\.\d+)?)/);
    const body = parts.map((part, i) => {
      if(i % 2 === 0) return escapeHtml(part);
      const value = Number(part.replace(/,/g, ''));
      if(!Number.isFinite(value) || value < 1000) return escapeHtml(part);
      return `<b class="cl-num ${numCls}">${gameCompactNumber(value)}</b>`;
    }).join('');
    return `<p class="${cls}">${styleCls ? `<span class="${styleCls}">${body}</span>` : body}</p>`;
  }

  function setLogHeader(result, shownRound, shownDamage){
    const titleEl = document.getElementById('battle-sims-log-title');
    const roundEl = document.getElementById('battle-sims-log-round-indicator');
    const totalDmgEl = document.getElementById('battle-sims-log-total-dmg');
    const dmgPerRoundEl = document.getElementById('battle-sims-log-dmg-per-round');
    if(titleEl) titleEl.textContent = result.identity || (result.mode === 'pvp' ? 'ARENA' : 'BUILD TEST');
    if(roundEl) roundEl.textContent = `Round ${shownRound} / ${result.maxRounds || result.rounds}`;
    if(totalDmgEl) totalDmgEl.textContent = fullNumber(shownDamage);
    if(dmgPerRoundEl) dmgPerRoundEl.textContent = fullNumber(shownRound > 0 ? shownDamage / shownRound : shownDamage);
  }

  function outcomeLabel(result){
    if(result.mode === 'dummy' || result.mode === 'dpr') return null;
    return result.victory ? 'VICTORY' : 'DEFEAT';
  }

  // Progressive reveal with the game's own pacing: every tickMs the
  // playback clock advances; once lineDelayMs has accumulated the next
  // batchSize lines are appended (see BuildBenchmarkFightView in-game).
  // ---- live Damage Breakdown during playback ----
  // result.roundSnapshots[k] = the game's combat tracker at the start of
  // round k (see withRoundSnapshots in server/battle-sim/engine.js).
  // Inside a round the values are interpolated along the log's
  // cumulative enemy damage, so the meter fills in step with the log.
  function finalMeterRaw(result){
    const raw = { damageBreakdown: {}, healingBreakdown: {}, legendaryDamageByEffect: {}, contributions: [] };
    (result.damageByType || []).forEach(r => { raw.damageBreakdown[r.key] = r.amount; });
    (result.healingByType || []).forEach(r => { raw.healingBreakdown[r.key] = r.amount; });
    (result.legendary || []).forEach(r => { raw.legendaryDamageByEffect[r.name] = r.amount; });
    raw.contributions = (result.contributors || []).map(c => ({ itemName: c.itemName, label: c.label, amount: c.amount }));
    return raw;
  }

  function buildLiveBreakdown(result, prepared, lineIndex){
    const lines = result.lines || [];
    const line = lines[Math.min(lineIndex, lines.length - 1)];
    if(!line) return null;
    const round = Math.max(1, line.round || 1);
    const snaps = prepared.snaps;
    const k = snaps.findIndex(sn => sn.round === round);
    if(k < 0) return null;
    const a = snaps[k];
    const b = snaps[k + 1] || prepared.final;
    const cs = prepared.cumAtRound[round] !== undefined ? prepared.cumAtRound[round] : 0;
    const ce = prepared.cumAtRound[round + 1] !== undefined ? prepared.cumAtRound[round + 1] : prepared.finalCum;
    const f = ce > cs ? Math.max(0, Math.min(1, ((line.cum || 0) - cs) / (ce - cs))) : 0;
    const mix = (x, y) => (Number(x) || 0) + ((Number(y) || 0) - (Number(x) || 0)) * f;
    const mixMap = (ma, mb) => {
      const out = {};
      new Set(Object.keys(ma || {}).concat(Object.keys(mb || {}))).forEach(key => { out[key] = Math.round(mix((ma || {})[key], (mb || {})[key])); });
      return out;
    };
    const damage = Math.round(mix(a.totals.damage, b.totals.damage));
    const pctOf = (v, tot) => tot > 0 ? Math.round(v / tot * 100) : 0;
    const typeLabels = {};
    (result.damageByType || []).forEach(r => { typeLabels[r.key] = r.label; });
    (a.damageByType || []).forEach(r => { typeLabels[r.key] = r.label; });
    const byTypeMap = mixMap(a.raw.damageBreakdown, b.raw.damageBreakdown);
    const typeOrder = (result.damageByType || []).map(r => r.key);
    const damageByType = Object.keys(byTypeMap).filter(key => byTypeMap[key] > 0)
      .sort((x, y) => (typeOrder.indexOf(x) + 1 || 99) - (typeOrder.indexOf(y) + 1 || 99))
      .map(key => ({ key, label: typeLabels[key] || key, amount: byTypeMap[key], pct: pctOf(byTypeMap[key], damage) }));
    const healMap = mixMap(a.raw.healingBreakdown, b.raw.healingBreakdown);
    const healTotal = Math.round(mix(a.totals.healing, b.totals.healing));
    const healLabels = {};
    (result.healingByType || []).forEach(r => { healLabels[r.key] = r.label; });
    const healingByType = Object.keys(healMap).filter(key => healMap[key] > 0)
      .map(key => ({ key, label: healLabels[key] || key, amount: healMap[key], pct: pctOf(healMap[key], healTotal) }));
    const legMap = mixMap(a.raw.legendaryDamageByEffect, b.raw.legendaryDamageByEffect);
    const legendary = Object.keys(legMap).filter(key => legMap[key] > 0)
      .sort((x, y) => legMap[y] - legMap[x])
      .map(name => ({ name, amount: legMap[name], pct: pctOf(legMap[name], damage) }));
    const contribKey = (c) => c.itemName + '\u0000' + c.label;
    const ca = {}, cb = {};
    (a.raw.contributions || []).forEach(c => { ca[contribKey(c)] = (ca[contribKey(c)] || 0) + c.amount; });
    (b.raw.contributions || []).forEach(c => { cb[contribKey(c)] = (cb[contribKey(c)] || 0) + c.amount; });
    const cm = mixMap(ca, cb);
    const contributors = Object.keys(cm).filter(key => cm[key] > 0)
      .sort((x, y) => cm[y] - cm[x])
      .map(key => { const [itemName, label] = key.split('\u0000'); return { itemName, label, amount: cm[key], pct: pctOf(cm[key], damage) }; });
    const telemetry = {};
    new Set(Object.keys(a.telemetry || {}).concat(Object.keys(b.telemetry || {}))).forEach(key => {
      telemetry[key] = Math.floor(mix((a.telemetry || {})[key], (b.telemetry || {})[key]));
    });
    const doneRounds = round - 1 + f;
    return Object.assign({}, result, {
      rounds: round,
      totals: {
        damage,
        damagePerRound: doneRounds > 0 ? Math.round(damage / doneRounds) : 0,
        taken: Math.round(mix(a.totals.taken, b.totals.taken)),
        healing: healTotal,
        barrier: Math.round(mix(a.totals.barrier, b.totals.barrier))
      },
      damageByType, healingByType, legendary, contributors, telemetry
    });
  }

  function prepareLiveBreakdown(result){
    const snaps = Array.isArray(result.roundSnapshots) ? result.roundSnapshots : [];
    if(!snaps.length) return null;
    const cumAtRound = {};
    let finalCum = 0;
    (result.lines || []).forEach(l => {
      if(l.round && cumAtRound[l.round] === undefined) cumAtRound[l.round] = l.cum || 0;
      finalCum = Math.max(finalCum, l.cum || 0);
    });
    const t = result.totals || {};
    return {
      snaps,
      cumAtRound,
      finalCum,
      final: {
        totals: { damage: t.damage || 0, taken: t.taken || 0, healing: t.healing || 0, barrier: t.barrier || 0 },
        telemetry: result.telemetry || {},
        raw: finalMeterRaw(result)
      }
    };
  }

  // ---- FIGHT STAGE: floating damage numbers + HP bars ----
  // Like the in-game fight view: every log line that carries a visual
  // (server/battle-sim/engine.js shapeLines -> line.visual, straight
  // from the game's log) pops a number over the side that took it, in
  // the game's colour and size for that damage style (COMBAT_DAMAGE_
  // STYLES, font sizes halved for this panel), and the HP bars follow.
  // Timings are the game's combatPlayback (fade in 80 ms, float 240 ms,
  // fade out 140 ms), stretched a little so a number can be read.
  const FLOAT_STYLES = {
    normal: { color: '#E8E6E3', size: 34 }, crit: { color: '#F59E0B', size: 48 },
    fire: { color: '#EF4444', size: 34 }, frost: { color: '#38BDF8', size: 34 },
    lightning: { color: '#FDE047', size: 34 }, poison: { color: '#84CC16', size: 34 },
    bleed: { color: '#DC2626', size: 34 }, heal: { color: '#4ADE80', size: 34 },
    execute: { color: '#A855F7', size: 42 }, thorns: { color: '#9D9D9D', size: 28 },
    shadow: { color: '#A78BFA', size: 34 }, holy: { color: '#FDE68A', size: 34 },
    barrier: { color: '#7DD3FC', size: 30 }
  };
  const FLOAT_MS = 700;
  const FLOAT_MAX_PER_SIDE = 10;
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  let fightStage = null;

  function ensureFightStage(){
    if(fightStage) return fightStage;
    if(!logBodyEl) return null;
    const el = document.createElement('div');
    el.className = 'fight-stage';
    el.hidden = true;
    el.innerHTML = ['player', 'enemy'].map(side => `
      <div class="fight-stage-side" data-side="${side}">
        <div class="fight-stage-name"></div>
        <div class="fight-stage-hp"><div class="fight-stage-hp-fill"></div><div class="fight-stage-hp-lag"></div><div class="fight-stage-hp-barrier"></div></div>
        <div class="fight-stage-hp-text"></div>
        <div class="fight-stage-debuffs"></div>
        <div class="fight-stage-floats" aria-hidden="true"></div>
      </div>`).join('<div class="fight-stage-vs" aria-hidden="true">VS</div>')
      // the player's live buff row, a full-width row under both bars
      + '<div class="fight-stage-buffs"></div>';
    logBodyEl.parentNode.insertBefore(el, logBodyEl);
    const side = key => {
      const root = el.querySelector(`[data-side="${key}"]`);
      return {
        root,
        name: root.querySelector('.fight-stage-name'),
        fill: root.querySelector('.fight-stage-hp-fill'),
        lag: root.querySelector('.fight-stage-hp-lag'),
        text: root.querySelector('.fight-stage-hp-text'),
        barrierEl: root.querySelector('.fight-stage-hp-barrier'),
        debuffs: root.querySelector('.fight-stage-debuffs'),
        barrier: 0,
        floats: root.querySelector('.fight-stage-floats'),
        buffs: key === 'player' ? el.querySelector('.fight-stage-buffs') : null,
        max: 0, hp: 0
      };
    };
    fightStage = { el, player: side('player'), enemy: side('enemy') };
    return fightStage;
  }

  // The game's live buff row under the player's bar (buffs from
  // snapshotPlayerCombatBuffs, see shapeLines in server/battle-sim/
  // engine.js): the number bright, the label or "/cap" part dim.
  function setStageBuffs(sd, buffs){
    if(!sd || !sd.buffs) return;
    const list = Array.isArray(buffs) ? buffs : [];
    sd.buffs.innerHTML = list.map(b => {
      if(b.value === undefined) return `<span class="fight-buff"><b>${escapeHtml(b.text)}</b></span>`;
      return `<span class="fight-buff">${b.label ? `<i>${escapeHtml(b.label)}</i>` : ''}<b>${escapeHtml(b.value)}</b>${b.suffix ? `<i>${escapeHtml(b.suffix)}</i>` : ''}</span>`;
    }).join('');
  }

  function setStageHp(sd, hp){
    if(!(sd.max > 0)){
      sd.fill.style.width = '100%';
      sd.lag.style.width = '100%';
      sd.text.textContent = '';
      if(sd.barrierEl) sd.barrierEl.style.width = '0';
      return;
    }
    sd.hp = Math.max(0, Math.min(sd.max, hp));
    const pct = (sd.hp / sd.max * 100).toFixed(2) + '%';
    sd.fill.style.width = pct;
    sd.lag.style.width = pct;
    sd.text.textContent = `${gameCompactNumber(sd.hp)} / ${gameCompactNumber(sd.max)}` +
      (sd.barrier > 0 ? ` +${gameCompactNumber(sd.barrier)} barrier` : '');
    if(sd.barrierEl) sd.barrierEl.style.width = (sd.barrier > 0 ? Math.min(100, sd.barrier / sd.max * 100) : 0).toFixed(2) + '%';
  }

  // Debuff dots under a bar, as the game draws them (CombatDebuffIcons):
  // one dot per status in its school's color, stacks written inside.
  const DEBUFF_DOTS = [
    ['frozen', 'frost'], ['brittle', 'frost'], ['stunned', 'shadow'], ['dazed', 'shadow'],
    ['poison', 'poison'], ['burn', 'fire'], ['bleed', 'bleed'], ['shock', 'lightning'],
    ['ionize', 'lightning'], ['umbra', 'shadow']
  ];
  function setStageDebuffs(sd, deb){
    if(!sd || !sd.debuffs) return;
    const d = deb || {};
    sd.debuffs.innerHTML = DEBUFF_DOTS.filter(([k]) => d[k] !== undefined && d[k] !== false && d[k] !== null).map(([k, style]) => {
      const n = typeof d[k] === 'number' && d[k] > 0 ? d[k] : '';
      const color = (FLOAT_STYLES[style] || FLOAT_STYLES.normal).color;
      return `<span class="fight-debuff${n === '' ? '' : ' has-stacks'}" style="background:${color}" title="${k}${n === '' ? '' : ' ' + n}">${n}</span>`;
    }).join('');
  }

  function resetFightStage(result){
    const st = ensureFightStage();
    if(!st) return;
    const hasLines = Array.isArray(result.lines) && result.lines.some(l => l.visual);
    st.el.hidden = !hasLines;
    if(!hasLines) return;
    st.player.name.textContent = result.mode === 'pvp' ? 'YOU' : (result.identity || 'YOU');
    st.enemy.name.textContent = (result.enemy && result.enemy.name) || (result.mode === 'pvp' ? 'OPPONENT' : 'ENEMY');
    st.player.max = Number(result.player && result.player.maxHp) || 0;
    // The training dummy's HP is effectively endless: no numbers, a
    // bar that stays full.
    st.enemy.max = result.mode === 'dummy' ? 0 : (Number(result.enemy && result.enemy.maxHp) || 0);
    [st.player, st.enemy].forEach(sd => {
      sd.floats.innerHTML = '';
      sd.root.classList.remove('is-dead', 'is-hit');
      sd.barrier = 0;
      setStageHp(sd, sd.max);
      setStageDebuffs(sd, {});
    });
    setStageBuffs(st.player, []);
    // Exact HP per line from the game (line.hp) when the server sends it;
    // otherwise the bars follow the damage / heal numbers.
    st.exactHp = result.lines.some(l => l.hp);
  }

  function spawnFloat(sd, text, style, big){
    if(reduceMotion.matches) return;
    const box = sd.floats;
    while(box.childElementCount >= FLOAT_MAX_PER_SIDE) box.firstElementChild.remove();
    const def = FLOAT_STYLES[style] || FLOAT_STYLES.normal;
    const n = document.createElement('span');
    n.className = 'fight-float' + (big ? ' is-big' : '');
    n.textContent = text;
    n.style.color = def.color;
    n.style.fontSize = `calc(${Math.round(def.size / 2)}px * var(--font-scale, 1))`;
    // A little horizontal scatter so numbers landing together stay readable.
    n.style.setProperty('--fx', `${Math.round((Math.random() - 0.5) * 70)}px`);
    n.style.animationDuration = FLOAT_MS + 'ms';
    // Removed on a timer as well: animationend never fires where
    // animations are switched off, and the node would stay forever.
    n.addEventListener('animationend', () => n.remove(), { once: true });
    setTimeout(() => n.remove(), FLOAT_MS + 100);
    box.appendChild(n);
  }

  function stageLines(chunk){
    const st = fightStage;
    if(!st || st.el.hidden) return;
    chunk.forEach(line => {
      if(line.buffs) setStageBuffs(st.player, line.buffs);
      if(line.deb){ setStageDebuffs(st.player, line.deb.p); setStageDebuffs(st.enemy, line.deb.e); }
      if(line.bar){
        st.player.barrier = line.bar[0] || 0; st.enemy.barrier = line.bar[1] || 0;
        if(!line.hp){ setStageHp(st.player, st.player.hp); setStageHp(st.enemy, st.enemy.hp); }
      }
      if(line.hp){ setStageHp(st.player, line.hp[0]); setStageHp(st.enemy, line.hp[1]); }
      const v = line.visual;
      if(!v) return;
      const sd = v.target === 'player' ? st.player : st.enemy;
      if(v.kind === 'damage' && v.amount > 0){
        spawnFloat(sd, gameCompactNumber(v.amount), v.style, v.style === 'crit' || v.style === 'execute');
        if(!st.exactHp) setStageHp(sd, sd.hp - v.amount);
        sd.root.classList.remove('is-hit');
        void sd.root.offsetWidth; // restart the shake
        sd.root.classList.add('is-hit');
      } else if(v.kind === 'heal' && v.amount > 0){
        spawnFloat(sd, '+' + gameCompactNumber(v.amount), 'heal');
        if(!st.exactHp) setStageHp(sd, sd.hp + v.amount);
      } else if(v.kind === 'barrier' && v.amount > 0){
        spawnFloat(sd, '+' + gameCompactNumber(v.amount), 'barrier');
      } else if(v.kind === 'critAnnounce'){
        // The game announces a crit over the attacker.
        spawnFloat(v.target === 'player' ? st.enemy : st.player, 'CRIT!', 'crit');
      } else if(v.kind === 'block' || v.kind === 'dodge' || v.kind === 'miss'){
        spawnFloat(sd, v.kind.toUpperCase(), v.style === 'thorns' ? 'thorns' : 'normal');
      }
    });
  }

  function finishFightStage(result){
    const st = fightStage;
    if(!st || st.el.hidden) return;
    const pf = Number(result.player && result.player.finalHp);
    const ef = Number(result.enemy && result.enemy.finalHp);
    if(Number.isFinite(pf)) setStageHp(st.player, pf);
    if(Number.isFinite(ef)) setStageHp(st.enemy, ef);
    st.player.root.classList.toggle('is-dead', st.player.max > 0 && st.player.hp <= 0);
    st.enemy.root.classList.toggle('is-dead', st.enemy.max > 0 && st.enemy.hp <= 0);
  }

  function renderServerCombatLog(result){
    if(!logBodyEl) return;
    const token = ++combatLogRenderToken;
    const lines = result.lines || [];
    const pb = result.playback || { tickMs: 48, lineDelayMs: 70, batchSize: 2 };
    const tick = Math.max(16, pb.tickMs || 48);
    const delay = Math.max(tick, pb.lineDelayMs || tick);
    const batch = Math.max(1, pb.batchSize || 1);
    logBodyEl.innerHTML = '';
    if(Array.isArray(result.warnings) && result.warnings.length){
      logBodyEl.insertAdjacentHTML('beforeend', result.warnings.map(w => `<p class="cl-line cl-dim">⚠ ${escapeHtml(w)}</p>`).join(''));
    }
    setLogHeader(result, 0, 0);
    resetFightStage(result);
    const live = prepareLiveBreakdown(result);
    let i = 0;
    let acc = 0;
    function finish(){
      setLogHeader(result, result.rounds, result.totals.damage);
      finishFightStage(result);
      const label = outcomeLabel(result);
      const titleEl = document.getElementById('battle-sims-log-title');
      if(label && titleEl) titleEl.textContent = `${result.identity || 'BUILD'} · ${label}`;
      renderServerBreakdown(result);
    }
    const timer = setInterval(() => {
      if(token !== combatLogRenderToken){ clearInterval(timer); return; }
      acc += tick;
      if(acc < delay) return;
      acc = 0;
      const chunk = lines.slice(i, i + batch);
      i += chunk.length;
      logBodyEl.insertAdjacentHTML('beforeend', chunk.map(serverLineHtml).join(''));
      logBodyEl.scrollTop = logBodyEl.scrollHeight;
      stageLines(chunk);
      const last = chunk[chunk.length - 1];
      if(last) setLogHeader(result, last.round || 0, last.cum || 0);
      if(live && last){
        try{
          const partial = buildLiveBreakdown(result, live, i - 1);
          if(partial) renderServerBreakdown(partial);
        } catch(e){ /* live meter is cosmetic - the final render below always runs */ }
      }
      if(i >= lines.length){
        clearInterval(timer);
        setTimeout(() => { if(token === combatLogRenderToken) finish(); }, pb.completeDelayMs || 0);
      }
    }, tick);
  }

  function meterRow(label, amount, pct, fillCls, valueText){
    return `<div class="dmg-row" data-pct="${pct}">
      <div class="dmg-row-head"><span>${escapeHtml(label)}</span><span>${valueText !== undefined ? valueText : `${fullNumber(amount)} (${pct}%)`}</span></div>
      <div class="dmg-bar-track"><div class="${fillCls}" style="width:${max(1, pct)}%;"></div></div>
    </div>`;
  }

  function ensureBreakdownSection(inner, id){
    let el = document.getElementById(id);
    if(!el){
      el = document.createElement('div');
      el.id = id;
      el.className = 'dmg-breakdown-section';
      inner.appendChild(el);
    }
    return el;
  }

  // Damage Meter - same sections and order as the in-game breakdown.
  function renderServerBreakdown(result){
    const inner = document.getElementById('battle-sims-breakdown-inner');
    if(!inner) return;
    const emptyHint = document.getElementById('battle-sims-breakdown-empty');
    if(emptyHint) emptyHint.remove();
    const t = result.totals || {};
    const totalEl = document.getElementById('battle-sims-breakdown-total');
    const dprEl = document.getElementById('battle-sims-breakdown-dpr');
    const barrierEl = document.getElementById('battle-sims-breakdown-barrier');
    if(totalEl) totalEl.textContent = fullNumber(t.damage);
    if(dprEl) dprEl.textContent = `${fullNumber(t.damagePerRound)} DMG/ROUND`;
    if(barrierEl) barrierEl.textContent = `${fullNumber(t.barrier)} BARRIER`;

    // Header lines (DAMAGE METER · build · rounds · mythic · healed)
    const head = ensureBreakdownSection(inner, 'battle-sims-breakdown-meter-head');
    const roundsText = result.mode === 'dpr' && result.dpr
      ? `${result.dpr.rounds} Rounds · avg of ${result.dpr.runs} runs`
      : `${result.rounds} Rounds`;
    const mythic = result.mythic && result.mythic.item ? `<p class="dmg-meter-sub">Mythic: ${escapeHtml(result.mythic.item)}</p>` : '';
    const pet = result.pet ? `<p class="dmg-meter-sub">Pet: ${escapeHtml(result.pet.name)} · ${escapeHtml(result.pet.rarity.charAt(0).toUpperCase() + result.pet.rarity.slice(1))} L${result.pet.level}${result.pet.carry ? ` · carrying ${escapeHtml(result.pet.carry.effect)} (${Math.round(result.pet.carry.strength * 100)}%)` : ''}</p>` : '';
    const dprSpread = result.mode === 'dpr' && result.dpr
      ? `<p class="dmg-meter-sub">p10 ${gameCompactNumber(result.dpr.p10)} · median ${gameCompactNumber(result.dpr.p50)} · p90 ${gameCompactNumber(result.dpr.p90)}</p>` : '';
    head.innerHTML = `<p class="dmg-meter-title">DAMAGE METER</p>
      <p class="dmg-meter-sub">${escapeHtml(result.identity || 'BUILD')} · ${escapeHtml(roundsText)}</p>${mythic}${pet}${dprSpread}
      <p class="dmg-breakdown-subline dmg-meter-healed">${fullNumber(t.healing)} HEALED</p>`;
    if(head !== inner.querySelector('.dmg-breakdown-section')){
      // keep the meter header as the first section, right after the divider
      const divider = inner.querySelector('.dmg-breakdown-divider');
      if(divider) divider.after(head);
    }

    if(result.breakdownLocked){
      ['battle-sims-breakdown-rows', 'battle-sims-breakdown-healing', 'battle-sims-breakdown-barrier-gained',
       'battle-sims-breakdown-procs', 'battle-sims-breakdown-contributors'].forEach(id => {
        const el = document.getElementById(id); if(el) el.innerHTML = '';
      });
    } else {
      const byType = ensureBreakdownSection(inner, 'battle-sims-breakdown-rows');
      byType.innerHTML = `<h3 class="dmg-section-label">Damage by Type</h3>` + ((result.damageByType || []).map(r =>
        meterRow(r.label, r.amount, r.pct, r.key === 'attack' ? 'dmg-bar-fill' : 'dmg-bar-fill dmg-bar-fill-proc')).join('') || '<p class="db-hint">No damage dealt.</p>');

      const healing = ensureBreakdownSection(inner, 'battle-sims-breakdown-healing');
      healing.innerHTML = `<h3 class="dmg-section-label">Healing Gained</h3>` + ((result.healingByType || []).map(r =>
        meterRow(r.label, r.amount, r.pct, 'dmg-bar-fill dmg-bar-fill-heal')).join('') || '<p class="db-hint">No healing.</p>');

      const barrier = ensureBreakdownSection(inner, 'battle-sims-breakdown-barrier-gained');
      barrier.innerHTML = `<h3 class="dmg-section-label">Barrier Gained</h3>` + (t.barrier > 0
        ? meterRow('Total Barrier', t.barrier, 100, 'dmg-bar-fill dmg-bar-fill-barrier', fullNumber(t.barrier))
        : '<p class="db-hint">No barrier.</p>');

      const procs = ensureBreakdownSection(inner, 'battle-sims-breakdown-procs');
      procs.innerHTML = `<h3 class="dmg-section-label">Legendary Procs</h3>` + ((result.legendary || []).map(r =>
        meterRow(r.name, r.amount, r.pct, 'dmg-bar-fill dmg-bar-fill-proc')).join('') || '<p class="db-hint">No legendary damage.</p>');

      const contrib = ensureBreakdownSection(inner, 'battle-sims-breakdown-contributors');
      contrib.innerHTML = `<h3 class="dmg-section-label">Contributors</h3>` + ((result.contributors || []).map(c => `
        <div class="dmg-contributor-row">
          <div class="dmg-contributor-label">
            <span class="dmg-contributor-name">${escapeHtml(c.itemName)}</span>
            <span class="dmg-contributor-sub">${escapeHtml(c.label)}</span>
          </div>
          <span class="dmg-contributor-value">${fullNumber(c.amount)} (${c.pct}%)</span>
        </div>`).join('') || '<p class="db-hint">No contributors.</p>');
    }

    // App extras kept from the previous version: status + defense counts,
    // now fed by the game's own combat telemetry.
    const tel = result.telemetry || {};
    const statusEl = ensureBreakdownSection(inner, 'battle-sims-breakdown-status');
    const statusRows = [['Critical Hits', tel.crits], ['Freezes Applied', tel.freezesApplied], ['Barriers Created', tel.barriersCreated]]
      .filter(([, n]) => n > 0)
      .map(([name, n]) => `<div class="dmg-row"><div class="dmg-row-head"><span>${name}</span><span>${n}×</span></div></div>`).join('');
    const perRuns = result.mode === 'dpr' && result.dpr ? ` <span class="dmg-section-note">(total over ${result.dpr.runs} runs)</span>` : '';
    statusEl.innerHTML = `<h3 class="dmg-section-label">Status Breakdown${perRuns}</h3>` + (statusRows || '<p class="db-hint">No status effects applied.</p>');
    const defenseEl = ensureBreakdownSection(inner, 'battle-sims-breakdown-defense');
    const dodges = tel.dodges || 0;
    defenseEl.innerHTML = `<h3 class="dmg-section-label">Defense Breakdown${perRuns}</h3>` + (dodges > 0 || t.taken > 0
      ? `<div class="dmg-row"><div class="dmg-row-head"><span>Dodged</span><span>${dodges}×</span></div></div>
         <div class="dmg-row"><div class="dmg-row-head"><span>Damage Taken</span><span>${fullNumber(t.taken)}</span></div></div>`
      : '<p class="db-hint">No incoming attacks yet.</p>');

    // keep a stable order regardless of which sections existed before
    ['battle-sims-breakdown-meter-head', 'battle-sims-breakdown-rows', 'battle-sims-breakdown-healing',
     'battle-sims-breakdown-barrier-gained', 'battle-sims-breakdown-procs', 'battle-sims-breakdown-contributors',
     'battle-sims-breakdown-status', 'battle-sims-breakdown-defense'].forEach(id => {
      const el = document.getElementById(id); if(el) inner.appendChild(el);
    });
  }

  function showSimError(message){
    combatLogRenderToken++;
    if(logBodyEl) logBodyEl.innerHTML = `<p class="cl-line cl-dim">${escapeHtml(message)}</p>`;
  }

  function showSimBusy(message){
    combatLogRenderToken++;
    if(logBodyEl) logBodyEl.innerHTML = `<p class="cl-line cl-dim">${escapeHtml(message)}</p>`;
  }

  function updateEnemyFromResult(result){
    if(!result || !result.enemy || result.mode !== 'depth') return;
    if(enemyNameEl) enemyNameEl.textContent = result.enemy.name + (result.enemy.isBoss ? ' (Boss)' : '');
    if(enemyTraitEl){
      if(result.enemy.bossTrait){ enemyTraitEl.textContent = result.enemy.bossTrait; enemyTraitEl.style.display = ''; }
      else enemyTraitEl.style.display = 'none';
    }
    if(enemyStatsEl) enemyStatsEl.textContent = `HP ${formatEnemyNumber(result.enemy.maxHp)}${result.enemy.element ? ` · ${result.enemy.element}` : ''} (from the fight)`;
    const prevRows = enemyStatsGridEl ? Array.from(enemyStatsGridEl.querySelectorAll('.enemy-stats-tile')).map(t => [
      t.querySelector('.stat-name').textContent, t.querySelector('.stat-value').textContent]) : [];
    const rows = prevRows.filter(r => r[0] !== 'Health' && r[0] !== 'Element');
    rows.unshift(['Health', formatEnemyNumber(result.enemy.maxHp), 'is-live']);
    if(result.enemy.element) rows.push(['Element', result.enemy.element]);
    renderEnemyStatsCard(result.enemy.name + (result.enemy.isBoss ? ' (Boss)' : ''),
      `From the fight${result.enemy.bossTrait ? ' · ' + result.enemy.bossTrait : ''} · Depth ${Number(result.depth || 0).toLocaleString('en-US')}`, rows);
    renderEnemyRegion(result.region);
  }

  let simInFlight = false;

  // Current Battle Simulations setup, for the Calculations tab
  // (19-battle-sims-calcs.js → POST /api/battle-sim/calcs).
  window.__battleSimsCalcRequest = function(){
    const req = { mode: enemyMode, slots: gatherEquippedSlots(), pet: currentPet() };
    const depth = enemyDepthInput ? parseInt(enemyDepthInput.value, 10) : NaN;
    if(Number.isFinite(depth) && depth > 0) req.depth = depth;
    if(enemyMode === 'pvp' && selectedPvpBuildRaw && pvpLineupChoice !== 'series'){
      const opp = pvpOpponentBuild();
      req.opponent = { name: pvpOpponentLogName(), slots: slotsFromBuild(opp), pet: opp.pet || null };
    }
    return req;
  };

  async function runFight(){
    if(simInFlight) return;
    const slots = gatherEquippedSlots();
    if(!Object.keys(slots).length){ showSimError('Equip some items first.'); return; }
    const payload = { mode: enemyMode, slots, pet: currentPet(), rounds: roundsForMode() };
    if(enemyMode !== 'pvp' || pvpLineupChoice !== 'series') hidePvpSeries();
    if(enemyMode === 'pvp'){
      if(!selectedPvpBuildRaw){
        renderNoEnemy('Pick an opponent build first (click "Choose an Enemy").');
        return;
      }
      if(pvpLineupChoice === 'series'){ await runPvpSeries(); return; }
      const opp = pvpOpponentBuild();
      payload.opponent = { name: pvpOpponentLogName(), slots: slotsFromBuild(opp), pet: opp.pet || null };
    } else if(enemyMode === 'depth'){
      const depth = enemyDepthInput ? parseInt(enemyDepthInput.value, 10) : NaN;
      if(!Number.isFinite(depth) || depth < 1){
        if(enemyStatsEl) enemyStatsEl.textContent = 'Enter a depth first.';
        return;
      }
      payload.depth = depth;
    } else {
      // Dummy: the in-game Loadout Test uses your peak depth - the Depth
      // field if filled in, otherwise your gear depth (Score).
      const depth = enemyDepthInput ? parseInt(enemyDepthInput.value, 10) : NaN;
      if(Number.isFinite(depth) && depth > 0) payload.depth = depth;
    }
    simInFlight = true;
    showSimBusy('Simulating…');
    try{
      const result = await callBattleSim('fight', payload);
      result.mode = result.mode || enemyMode;
      updateEnemyFromResult(result);
      renderServerCombatLog(result);
    } catch(err){
      if(err.userFacing){ showSimError(err.message); }
      else {
        console.warn('[battle-sims] server simulation unavailable, using local engine:', err.message);
        runFightLocal();
        if(logBodyEl) logBodyEl.insertAdjacentHTML('afterbegin', '<p class="cl-line cl-dim">⚠ Server simulator unavailable - showing the approximate in-browser engine.</p>');
      }
    } finally {
      simInFlight = false;
    }
  }

  async function runCalculateDpr(){
    if(simInFlight) return;
    const slots = gatherEquippedSlots();
    if(!Object.keys(slots).length){ showSimError('Equip some items first.'); return; }
    const payload = { slots, pet: currentPet(), rounds: selectedRounds };
    const depth = enemyDepthInput ? parseInt(enemyDepthInput.value, 10) : NaN;
    if(Number.isFinite(depth) && depth > 0) payload.depth = depth;
    simInFlight = true;
    showSimBusy('Running 100 fights against the Training Dummy…');
    try{
      const result = await callBattleSim('dpr', payload);
      result.mode = 'dpr';
      if(!payload.depth && result.totals && typeof window.__recordBuildDpr === 'function'){
        window.__recordBuildDpr(result.totals.damagePerRound, (result.dpr && result.dpr.rounds) || payload.rounds);
      }
      combatLogRenderToken++;
      if(logBodyEl){
        const d = result.dpr || {};
        logBodyEl.innerHTML = `<p class="cl-line cl-dim">Calculate DPR ran ${d.runs || 100} full ${d.rounds || selectedRounds}-round fights against the Training Dummy and averaged the results.</p>
          <p class="cl-line">Average <b class="cl-num cl-num-gold">${gameCompactNumber(d.mean)}</b> · median <b class="cl-num cl-num-plain">${gameCompactNumber(d.p50)}</b> · p10 <b class="cl-num cl-num-plain">${gameCompactNumber(d.p10)}</b> · p90 <b class="cl-num cl-num-plain">${gameCompactNumber(d.p90)}</b></p>
          <p class="cl-line cl-dim">min ${gameCompactNumber(d.min)} · max ${gameCompactNumber(d.max)}</p>` +
          (result.warnings || []).map(w => `<p class="cl-line cl-dim">⚠ ${escapeHtml(w)}</p>`).join('');
      }
      const titleEl = document.getElementById('battle-sims-log-title');
      const roundEl = document.getElementById('battle-sims-log-round-indicator');
      const totalDmgEl = document.getElementById('battle-sims-log-total-dmg');
      const dmgPerRoundEl = document.getElementById('battle-sims-log-dmg-per-round');
      if(titleEl) titleEl.textContent = `${result.identity || 'DPR'} · ${(result.dpr && result.dpr.runs) || 100}-run avg`;
      if(roundEl) roundEl.textContent = `${(result.dpr && result.dpr.rounds) || selectedRounds} rounds`;
      if(totalDmgEl) totalDmgEl.textContent = fullNumber(result.totals.damage);
      if(dmgPerRoundEl) dmgPerRoundEl.textContent = fullNumber(result.totals.damagePerRound);
      renderServerBreakdown(result);
    } catch(err){
      if(err.userFacing){ showSimError(err.message); }
      else {
        console.warn('[battle-sims] server simulation unavailable, using local engine:', err.message);
        runCalculateDprLocal();
      }
    } finally {
      simInFlight = false;
    }
  }

  function runFightLocal(){
    if(enemyMode === 'pvp'){
      if(!selectedPvpBuildRaw){
        renderNoEnemy('Pick an opponent build first (click "Choose an Enemy").');
        return;
      }
      if(typeof window.__battleSimsCombat === 'undefined'){
        console.error('[battle-sims] Combat engine not loaded.');
        return;
      }
      const opponentItems = extractEquippedItemsFromBuild(pvpOpponentBuild());
      const result = window.__battleSimsCombat.runPvpFight(opponentItems, pvpOpponentLogName(), roundsForMode());
      if(result.error){ return; }
      renderCombatLog(result);
      updateLogHeader(result);
      return;
    }
    if(!window.__battleSimsCurrentEnemy){
      if(enemyStatsEl) enemyStatsEl.textContent = 'Pick an enemy first (enter a depth or choose Dummy).';
      return;
    }
    if(typeof window.__battleSimsCombat === 'undefined'){
      console.error('[battle-sims] Combat engine not loaded.');
      return;
    }
    const result = window.__battleSimsCombat.runFullFight(roundsForMode());
    if(result.error){ return; }
    renderCombatLog(result);
    updateLogHeader(result);
  }

  // Calculate DPR: runs the fight 100 times against the Training Dummy
  // (invulnerable - the fight always goes the full round count) and
  // averages total damage per round across all runs. Ignores whatever
  // enemy is currently selected in the Enemy panel, same as the
  // original Fight/Calculate DPR button copy already implies
  // ("100-run average vs the Training Dummy"). All 100 runs happen
  // synchronously and instantly - no per-round Combat Log replay here
  // (that's a single-fight feature); the Log/Breakdown panels are
  // filled straight in with the averaged numbers.
  function runCalculateDprLocal(){
    if(typeof window.__battleSimsCombat === 'undefined'){
      console.error('[battle-sims] Combat engine not loaded.');
      return;
    }
    const savedEnemy = window.__battleSimsCurrentEnemy;
    const savedMode = window.__battleSimsEnemyMode;
    window.__battleSimsCurrentEnemy = {
      name: TRAINING_DUMMY.name, health: TRAINING_DUMMY.health, attack: TRAINING_DUMMY.attack,
      defense: TRAINING_DUMMY.defense, speed: TRAINING_DUMMY.speed, invulnerable: true, boss: null
    };
    window.__battleSimsEnemyMode = 'dummy';

    let totalDmgSum = 0, roundsSum = 0;
    const categorySum = {};
    const statusSum = {};
    const defenseSum = { dodged: 0, blocked: 0, hit: 0 };
    const RUNS = 100;
    for(let i=0; i<RUNS; i++){
      const r = window.__battleSimsCombat.runFullFight(selectedRounds);
      totalDmgSum += r.stats.totalDmg;
      roundsSum += r.rounds;
      Object.entries(r.stats.byCategory).forEach(([cat, amount]) => {
        categorySum[cat] = (categorySum[cat]||0) + amount;
      });
      Object.entries(r.stats.statusCounts || {}).forEach(([name, count]) => {
        statusSum[name] = (statusSum[name]||0) + count;
      });
      const dc = r.stats.defenseCounts || {};
      defenseSum.dodged += dc.dodged||0;
      defenseSum.blocked += dc.blocked||0;
      defenseSum.hit += dc.hit||0;
    }
    window.__battleSimsCurrentEnemy = savedEnemy;
    window.__battleSimsEnemyMode = savedMode;

    const avgDpr = roundsSum>0 ? Math.round(totalDmgSum/roundsSum) : 0;
    const avgTotal = Math.round(totalDmgSum/RUNS);
    const avgByCategory = {};
    Object.entries(categorySum).forEach(([cat, sum]) => { avgByCategory[cat] = Math.round(sum/RUNS); });
    // Status/Defense counts are shown as TOTALS across all 100 runs
    // (not averaged per-run) - "applied 137 times over 100 runs" reads
    // more naturally than a fractional per-run count, and the Damage
    // Breakdown labels below make clear these are the raw 100-run
    // totals.

    combatLogRenderToken++; // cancel any in-flight single-fight log reveal
    if(logBodyEl) logBodyEl.innerHTML = `<p class="cl-line cl-dim">Calculate DPR ran ${RUNS} full fights against the Training Dummy instantly and averaged the results below.</p>`;

    const titleEl = document.getElementById('battle-sims-log-title');
    const roundEl = document.getElementById('battle-sims-log-round-indicator');
    const totalDmgEl = document.getElementById('battle-sims-log-total-dmg');
    const dmgPerRoundEl = document.getElementById('battle-sims-log-dmg-per-round');
    if(titleEl) titleEl.textContent = `DPR (${RUNS}-run avg vs Dummy)`;
    if(roundEl) roundEl.textContent = `${RUNS} runs`;
    if(totalDmgEl) totalDmgEl.textContent = formatEnemyNumber(avgTotal);
    if(dmgPerRoundEl) dmgPerRoundEl.textContent = formatEnemyNumber(avgDpr);

    renderDamageBreakdown({ stats: { totalDmg: avgTotal, byCategory: avgByCategory, statusCounts: statusSum, defenseCounts: defenseSum }, rounds: roundsSum>0 ? Math.round(roundsSum/RUNS) : 0 });
  }

  if(fightDepthBtn) fightDepthBtn.addEventListener('click', runFight);
  if(fightDummyBtn) fightDummyBtn.addEventListener('click', runFight);
  if(fightPvpBtn) fightPvpBtn.addEventListener('click', runFight);
  if(benchmarkBtn) benchmarkBtn.addEventListener('click', runCalculateDpr);

  // Shows the sub-row (Depth field+Fight / Calculate DPR+Fight / Choose
  // an Enemy+Fight) matching the active mode and hides the other two
  // see setEnemyMode() below, which is the only thing that calls this.
  // Also shows/hides the Rounds picker itself: it only affects Dummy
  // mode (Calculate DPR), so it's hidden entirely for Depth/PvP, which
  // always fight their own fixed length (see roundsForMode() above).
  function updateModeSubrowVisibility(){
    if(subrowDepth) subrowDepth.style.display = enemyMode === 'depth' ? '' : 'none';
    if(subrowDummy) subrowDummy.style.display = enemyMode === 'dummy' ? '' : 'none';
    if(subrowPvp) subrowPvp.style.display = enemyMode === 'pvp' ? '' : 'none';
    if(subrowDungeon) subrowDungeon.style.display = enemyMode === 'dungeon' ? '' : 'none';
    if(combatLogRoundsRow) combatLogRoundsRow.style.display = enemyMode === 'dummy' ? '' : 'none';
  }

  // 3 / 6 / 20 rounds, the whole Damage Breakdown panel, AND the Calcs
  // sub-tab (19-battle-sims-calcs.js) all require hasBattleSims (i.e.
  // the account redeemed a PLUS-XXXXXX code) - 10 rounds and everything
  // else in the tab (Main/Secondary Stats, Enemy Setup, Combat Log
  // itself, the Simulator sub-tab) are free for every visitor. Re-run
  // whenever session state can change: once on load, and live on
  // redeem via applyGrantToSession() in 01-ui-core.js.
  const FREE_ROUND_OPTIONS = new Set([10]);

  function hasPlusUnlock(){
    return !!(window.__SESSION__ && window.__SESSION__.hasBattleSims);
  }

  // Opens the Redeem Code modal and focuses its code field, rather than
  // building a separate one-off prompt for this tab. Guarded lookups
  // since this only needs to work when the user actually clicks a
  // locked element.
  // A logged-out visitor can't redeem a code (the server needs an
  // account), so every locked element sends them to Discord login first.
  function isLoggedInForPlus(){
    return !!(window.__SESSION__ && window.__SESSION__.loggedIn);
  }
  const DISCORD_LOGIN_URL = '/api/auth/discord/login';
  const DISCORD_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.3 5.34a17.5 17.5 0 0 0-4.4-1.36 12.9 12.9 0 0 0-.57 1.17 16.3 16.3 0 0 0-4.87 0 12.9 12.9 0 0 0-.57-1.17 17.4 17.4 0 0 0-4.4 1.36C2.6 9.2 1.86 12.96 2.2 16.66a17.6 17.6 0 0 0 5.35 2.7c.43-.59.82-1.22 1.15-1.88a11.4 11.4 0 0 1-1.81-.87c.15-.11.3-.23.44-.34a12.5 12.5 0 0 0 10.6 0c.15.12.29.23.44.34-.58.34-1.19.63-1.82.87.34.66.72 1.29 1.15 1.88a17.5 17.5 0 0 0 5.36-2.7c.4-4.3-.68-8.02-2.76-11.32ZM9.36 14.4c-.9 0-1.63-.83-1.63-1.85s.72-1.85 1.63-1.85 1.65.84 1.63 1.85c0 1.02-.72 1.85-1.63 1.85Zm5.28 0c-.9 0-1.63-.83-1.63-1.85s.72-1.85 1.63-1.85 1.65.84 1.63 1.85c0 1.02-.72 1.85-1.63 1.85Z"/></svg>';

  // The two gate overlays: PLUS prompt when logged in, Discord login
  // when not (the original label is kept in data-plus-label).
  function applyGateOverlayMode(btn){
    if(!btn) return;
    const badge = btn.querySelector('.plus-gate-badge');
    const label = btn.querySelector('.plus-gate-label');
    if(label && !label.dataset.plusLabel) label.dataset.plusLabel = label.textContent;
    const login = !isLoggedInForPlus();
    btn.classList.toggle('login-gate', login);
    if(badge) badge.innerHTML = login ? DISCORD_ICON_SVG : '+';
    if(label) label.textContent = login ? 'Login with Discord to access' : label.dataset.plusLabel;
  }

  function openPlusRedeemPrompt(){
    if(!isLoggedInForPlus()){
      window.location.href = DISCORD_LOGIN_URL;
      return;
    }
    const overlay = document.getElementById('redeem-overlay');
    if(overlay) overlay.classList.add('open');
    const redeemInput = document.getElementById('redeem-input');
    if(redeemInput) redeemInput.focus();
  }

  function applyPlusGateState(){
    const unlocked = hasPlusUnlock();

    roundBtns.forEach(btn => {
      const rounds = parseInt(btn.dataset.rounds, 10);
      const locked = !FREE_ROUND_OPTIONS.has(rounds) && !unlocked;
      btn.classList.toggle('locked', locked);
      btn.title = !locked ? '' : isLoggedInForPlus()
        ? 'Redeem a PLUS-XXXXXX code to unlock this round count.'
        : 'Login with Discord to access this round count.';
    });
    // If the currently-selected round count just became locked (e.g.
    // session state changed), fall back to the default free option
    // rather than silently running a locked benchmark/battle.
    if(!FREE_ROUND_OPTIONS.has(selectedRounds) && !unlocked){
      selectRounds(10);
    }

    if(breakdownPanel) breakdownPanel.classList.toggle('plus-locked', !unlocked);
    applyGateOverlayMode(breakdownPlusGateBtn);
    applyGateOverlayMode(document.getElementById('battle-sims-calcs-plus-gate'));

    // Calcs sub-tab (19-battle-sims-calcs.js): whole panel is gated,
    // same 'battlesims' grant as everything else here. If it was the
    // active sub-tab when access just got REVOKED somehow (shouldn't
    // normally happen mid-session, but session state can in principle
    // change), bounce back to the Simulator sub-tab rather than leaving
    // a locked panel showing as "open".
    const calcBtn = document.getElementById('battle-sims-subtab-calcs');
    const calcPanel = document.getElementById('battle-sims-calcs-panel');
    const simBtn = document.getElementById('battle-sims-subtab-simulator');
    const simPanel = document.getElementById('battle-sims-simulator-panel');
    if(calcBtn) calcBtn.classList.toggle('locked', !unlocked);
    // Logged out: the '+' badge becomes a 'Log in with Discord to access'
    // line under the name (style.css .login-locked).
    if(calcBtn){
      const loginLocked = !unlocked && !isLoggedInForPlus();
      calcBtn.classList.toggle('login-locked', loginLocked);
      calcBtn.title = loginLocked ? 'Log in with Discord to access' : '';
    }
    if(calcPanel) calcPanel.classList.toggle('plus-locked', !unlocked);
    if(!unlocked && calcPanel && calcPanel.style.display !== 'none' && simBtn && simPanel){
      simBtn.classList.add('active'); simBtn.setAttribute('aria-selected','true');
      if(calcBtn){ calcBtn.classList.remove('active'); calcBtn.setAttribute('aria-selected','false'); }
      simPanel.style.display = '';
      calcPanel.style.display = 'none';
    }
  }

  function selectRounds(rounds){
    selectedRounds = rounds;
    roundBtns.forEach(btn => {
      const isActive = parseInt(btn.dataset.rounds, 10) === rounds;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    });
  }

  roundBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if(btn.classList.contains('locked')){
        openPlusRedeemPrompt();
        return;
      }
      selectRounds(parseInt(btn.dataset.rounds, 10));
    });
  });

  // ---- COLLAPSIBLE STATS PANEL ----
  // Clicking the "Stats" heading collapses/expands everything below it
  // (Main Stats, Secondary Stats, Mastery Chances, Active Effects) via
  // the #battle-sims-main-body grid-template-rows trick in style.css.
  // Unlike the Equipment tab's equivalent collapse, this isn't gated to
  // a mobile breakpoint - it works at any width. Starts expanded.
  const battleSimsMainPanel = document.getElementById('battle-sims-main-panel');
  const battleSimsMainHeading = document.getElementById('battle-sims-main-heading');
  if(battleSimsMainPanel && battleSimsMainHeading){
    battleSimsMainHeading.addEventListener('click', () => {
      battleSimsMainPanel.classList.toggle('collapsed');
    });
  }

  // Enemy Stats collapses the same way at every width, so the Battle Sims
  // column can be shortened on a desktop too. Starts collapsed on phones
  // only, where vertical space is the scarce thing.
  const enemyStatsPanelEl = document.getElementById('battle-sims-enemy-stats-panel');
  const enemyStatsHeadingEl = document.getElementById('battle-sims-enemy-stats-heading');
  if(enemyStatsPanelEl && enemyStatsHeadingEl){
    enemyStatsHeadingEl.setAttribute('role', 'button');
    enemyStatsHeadingEl.setAttribute('tabindex', '0');
    const toggleEnemyStats = () => {
      const collapsed = enemyStatsPanelEl.classList.toggle('collapsed');
      enemyStatsHeadingEl.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    };
    enemyStatsHeadingEl.addEventListener('click', toggleEnemyStats);
    enemyStatsHeadingEl.addEventListener('keydown', e => {
      if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); toggleEnemyStats(); }
    });
    if(window.matchMedia(window.PHONE_LAYOUT_MQ || '(max-width: 820px)').matches){
      enemyStatsPanelEl.classList.add('collapsed');
      enemyStatsHeadingEl.setAttribute('aria-expanded', 'false');
    }
  }

  if(breakdownPlusGateBtn){
    breakdownPlusGateBtn.addEventListener('click', openPlusRedeemPrompt);
  }
  const calcsPlusGateBtn = document.getElementById('battle-sims-calcs-plus-gate');
  if(calcsPlusGateBtn){
    calcsPlusGateBtn.addEventListener('click', openPlusRedeemPrompt);
  }

  applyPlusGateState();

  function setEnemyMode(mode){
    enemyMode = mode;
    window.__battleSimsEnemyMode = mode;
    if(modeDepthBtn) modeDepthBtn.classList.toggle('active', mode === 'depth');
    if(modeDummyBtn) modeDummyBtn.classList.toggle('active', mode === 'dummy');
    if(modePvpBtn) modePvpBtn.classList.toggle('active', mode === 'pvp');
    if(modeDungeonBtn) modeDungeonBtn.classList.toggle('active', mode === 'dungeon');
    updateModeSubrowVisibility();
    syncPvpNormalization();
    renderPvpLineupChoice();
    renderPvpMyKit();
    if(mode !== 'pvp') hidePvpSeries();
  }

  // PvP gear normalization is automatic: while the Battle Simulations tab
  // is open with PvP selected, every equipped item is shown rescaled to
  // depth 10000 (game formula, see computePvpAffixesAndScore in
  // 02-craft-form.js) - no need to flip the Equipment tab's PvP switch.
  // Leaving PvP mode (or the tab) restores whatever the switch was
  // before. Items already at depth 10000 are unaffected. The fight
  // itself is always normalized server-side by the game's own
  // normalizeEquipmentForArenaV2(), for both sides.
  let pvpNormalizationRestore = null; // previous switch state while auto-enabled
  function battleSimsTabVisible(){
    const view = document.getElementById('view-battle-simulations');
    return !!(view && view.classList.contains('active'));
  }
  // Same for Dungeons: the Equipment switch goes to Dungeon (kit numbers)
  // while Battle Simulations -> Dungeons is open, and back afterwards.
  function syncPvpNormalization(){
    if(typeof window.__setNormMode !== 'function') return;
    const tabOpen = battleSimsTabVisible();
    const want = !tabOpen ? null : (enemyMode === 'pvp' ? 'pvp' : (enemyMode === 'dungeon' ? 'dungeon' : null));
    if(want){
      const prev = window.__setNormMode(want, { transient: true });
      if(pvpNormalizationRestore === null) pvpNormalizationRestore = prev;
    } else if(pvpNormalizationRestore !== null){
      window.__setNormMode(pvpNormalizationRestore, { transient: true });
      pvpNormalizationRestore = null;
    }
  }
  document.addEventListener('click', (e) => {
    if(e.target && e.target.closest && e.target.closest('[data-tab]')) setTimeout(syncPvpNormalization, 0);
  });

  updateModeSubrowVisibility();

  // ---- ENEMY STATS card (under "Your Fighter") ----
  const enemyStatsNameEl = document.getElementById('battle-sims-enemy-stats-name');
  const enemyStatsSubEl = document.getElementById('battle-sims-enemy-stats-sub');
  const enemyStatsGridEl = document.getElementById('battle-sims-enemy-stats-grid');
  // The depth's region as the game has it (GET /api/battle-sim/region or the
  // fight's result.region): its name and every rule the fight meets - the
  // region's resistance, a trait, a Guardian's / Gatekeeper's abilities.
  const enemyRegionEl = document.getElementById('battle-sims-enemy-region');
  function renderEnemyRegion(r){
    if(!enemyRegionEl) return;
    if(!r || !r.name){ enemyRegionEl.hidden = true; enemyRegionEl.innerHTML = ''; return; }
    const col = /^#[0-9a-f]{3,8}$/i.test(r.color || '') ? r.color : '';
    const mult = [r.healthMult > 1 ? `HP ×${Math.round(r.healthMult * 100) / 100}` : '', r.attackMult > 1 ? `ATK ×${Math.round(r.attackMult * 100) / 100}` : ''].filter(Boolean).join(' · ');
    enemyRegionEl.style.setProperty('--rc', col || 'var(--accent, #f4c430)');
    enemyRegionEl.innerHTML = `<div class="enemy-region-head">${r.icon ? `<span class="enemy-region-icon">${escapeHtml(r.icon)}</span>` : ''}<b>${escapeHtml(r.name)}</b>`
      + `<span class="enemy-region-meta">Region ${Number(r.index || 0)}${r.band ? ' · ' + escapeHtml(r.band) : ''}${r.start ? ` · depth ${Number(r.start).toLocaleString('en-US')}–${Number(r.end).toLocaleString('en-US')}` : ''}${r.enemyName ? ' · ' + escapeHtml(r.enemyName) : ''}${mult ? ' · ' + mult : ''}</span></div>`
      + (r.badges && r.badges.length ? `<ul class="enemy-region-rules">${r.badges.map(b => `<li><b>${escapeHtml(b.title)}</b> ${escapeHtml(b.body || '')}</li>`).join('')}</ul>` : '<p class="enemy-region-none">No region rules at this depth.</p>');
    enemyRegionEl.hidden = false;
  }
  // rows: [[label, value, extraClass?], ...]
  function renderEnemyStatsCard(name, sub, rows){
    if(enemyStatsNameEl) enemyStatsNameEl.textContent = name || 'No enemy selected';
    if(enemyStatsSubEl){
      enemyStatsSubEl.textContent = sub || '';
      enemyStatsSubEl.style.display = sub ? '' : 'none';
    }
    // (each mode that draws the card shows the region again if it has one)
    renderEnemyRegion(null);
    if(enemyStatsGridEl){
      // Dungeons mode (44-battle-dungeons.js) swaps the grid for its
      // dungeon card - restore the tile grid.
      enemyStatsGridEl.className = 'stat-columns cols-3 enemy-stats-grid';
      // .stat-line / .stat-name / .stat-value are the same elements the
      // "Your Fighter" panel uses, so the enemy tiles pick up the shared
      // tile styling (and the theme's panel transparency) automatically
      // instead of needing their own look. .enemy-stats-tile is kept as a
      // hook for the is-live highlight used during playback.
      enemyStatsGridEl.innerHTML = (rows || []).map(([label, value, cls]) =>
        `<div class="stat-line enemy-stats-tile${cls ? ' ' + cls : ''}"><span class="stat-name">${escapeHtml(label)}</span><span class="stat-value">${escapeHtml(value)}</span></div>`
      ).join('');
    }
  }
  const pct = (v) => (v === undefined || v === null || isNaN(v)) ? '-' : `${Math.round(v * 100) / 100}%`;
  const num = (v) => (v === undefined || v === null || isNaN(v)) ? '-' : Math.round(v).toLocaleString('en-US');

  function renderNoEnemy(message){
    if(enemyNameEl) enemyNameEl.textContent = 'No enemy selected';
    if(enemyTraitEl) enemyTraitEl.style.display = 'none';
    if(enemyStatsEl) enemyStatsEl.textContent = message || 'Enter a depth, pick Dummy, or pick PvP.';
    if(enemyGearDepthEl) enemyGearDepthEl.textContent = '';
    window.__battleSimsCurrentEnemy = null;
    renderEnemyStatsCard('No enemy selected', message || 'Enter a depth, pick Dummy, or pick PvP.', []);
  }

  function renderDepthEnemy(depth){
    if(!Number.isFinite(depth) || depth < 1){
      renderNoEnemy();
      return;
    }

    // Score ≈ Gear Depth (Glossary: "Gear Depth. Same as Score - average
    // of equipped item Scores."). Feeding it in as scaleEnemyStat's
    // gearDepth is what actually turns on frontierEnemyMult (§4 of the
    // scaling doc): push the Depth input far above your kit's Score and
    // the enemy gets measurably tougher via the "ahead of your gear"
    // penalty, exactly as the Glossary's Score entry describes ("Pushing
    // Hunt Depth far above Score makes enemies tougher"). No items
    // equipped -> getAverageEquippedScore() returns undefined ->
    // scaleEnemyStat's own default (gearDepth = depth, i.e. no penalty)
    // kicks in, same behavior as before this change.
    // Since Depth Adventures the tax reads the kit's Power (51-build-power.js).
    const kitDepth = typeof window.__kitTaxDepth === 'function' ? window.__kitTaxDepth() : null;
    const gearDepth = kitDepth || (typeof getAverageEquippedScore === 'function' ? getAverageEquippedScore() : undefined);

    const boss = isDepthBoss(depth) ? getDepthBossTrait(depth) : null;
    let stats = scaleEnemyStat(depth, gearDepth);
    if(boss) stats = applyDepthBossStatMult(stats);

    if(enemyNameEl){
      enemyNameEl.textContent = boss ? boss.bossName : `Enemy Depth ${depth}`;
    }
    if(enemyTraitEl){
      if(boss){
        // "Bleedproof - 85% Bleed Resist", not "Bleedproof - 85%
        // Bleedproof Resist" - the resist type is the damage TYPE it
        // blocks (resistKey), not the trait's own display name.
        const RESIST_TYPE_LABELS = {
          bleed: 'Bleed', poison: 'Poison', fire: 'Fire',
          lightning: 'Lightning', cold: 'Cold (Freeze)', physicalHitResistPct: 'Holy'
        };
        const resistLabel = RESIST_TYPE_LABELS[boss.resistKey] || boss.name;
        enemyTraitEl.textContent = `${boss.name} - ${boss.resistPct}% ${resistLabel} Resist`;
        enemyTraitEl.style.color = boss.color;
        enemyTraitEl.style.display = '';
      } else {
        enemyTraitEl.style.display = 'none';
      }
    }
    if(enemyStatsEl){
      enemyStatsEl.innerHTML = `HP ${formatEnemyNumber(stats.health)}<span class="enemy-stat-sep">/</span><span class="enemy-stat-atk">ATK ${formatEnemyNumber(stats.attack)}</span>`;
    }
    renderGearDepthNote(depth, gearDepth);
    renderEnemyStatsCard(
      boss ? boss.bossName : `Enemy Depth ${depth}`,
      boss ? `Depth boss · ${boss.name} (${boss.resistPct}% resist)` : `Depth ${depth.toLocaleString('en-US')} · estimated before the fight`,
      [['Health', formatEnemyNumber(stats.health)], ['Attack', formatEnemyNumber(stats.attack)],
       ['Defense', formatEnemyNumber(stats.defense)], ['Speed', formatEnemyNumber(stats.speed)]]
    );
    refineDepthEnemy(depth, gearDepth);
    window.__battleSimsCurrentEnemy = {
      name: boss ? boss.bossName : `Enemy Depth ${depth}`,
      health: stats.health, attack: stats.attack, defense: stats.defense, speed: stats.speed,
      invulnerable: false,
      boss: boss ? { name: boss.name, resistKey: boss.resistKey, resistPct: boss.resistPct } : null
    };
  }

  // Small note under the enemy summary showing the player's own Gear
  // Depth (Score) next to the chosen enemy Depth, and whether the
  // "ahead of your gear" penalty (frontierEnemyMult) is currently
  // active - so the Score-driven scaling from the doc is visible, not
  // just silently baked into the HP/ATK numbers above.
  // The numbers above are the base curve. The server's game code then gives
  // the enemy as the fight meets it: the early curve, the depth norm and the
  // depth's region, trait and Gatekeeper.
  let depthEnemyAsk = 0;
  function refineDepthEnemy(depth, gearDepth){
    const ask = ++depthEnemyAsk;
    fetch('/api/battle-sim/depth-enemy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ depth, gearDepth })
    }).then(res => (res.ok ? res.json() : null)).catch(() => null).then(e => {
      if(!e || e.error || ask !== depthEnemyAsk) return;
      if(enemyNameEl) enemyNameEl.textContent = e.name;
      if(enemyStatsEl) enemyStatsEl.innerHTML = `HP ${formatEnemyNumber(e.health)}<span class="enemy-stat-sep">/</span><span class="enemy-stat-atk">ATK ${formatEnemyNumber(e.attack)}</span>`;
      renderEnemyStatsCard(e.name, `Depth ${depth.toLocaleString('en-US')}${e.tier === 'guardian' ? ' · Region Guardian' : e.tier === 'major' ? ' · Major Gatekeeper' : e.tier === 'normal' ? ' · Gatekeeper' : ''} · estimated before the fight`,
        [['Health', formatEnemyNumber(e.health)], ['Attack', formatEnemyNumber(e.attack)],
         ['Defense', formatEnemyNumber(e.defense)], ['Speed', formatEnemyNumber(e.speed)]]);
      renderEnemyRegion(e.region);
    });
  }

  function renderGearDepthNote(depth, gearDepth){
    if(!enemyGearDepthEl) return;
    if(gearDepth === undefined || gearDepth === null || isNaN(gearDepth)){
      enemyGearDepthEl.textContent = 'Equip items to scale this enemy against your gear (your Power).';
      enemyGearDepthEl.classList.remove('enemy-gear-depth-ahead');
      return;
    }
    const ahead = Math.max(0, depth - Math.max(1, gearDepth) - GEAR_PUSH_HEADROOM);
    const roundedGearDepth = Math.round(gearDepth);
    if(ahead > 0){
      enemyGearDepthEl.textContent = `Power ${formatEnemyNumber(roundedGearDepth)} · enemies +${formatEnemyNumber(Math.round((Math.pow(AHEAD_PENALTY_PER_DEPTH, ahead) - 1) * 100))}% stronger (${formatEnemyNumber(ahead)} depths past it + ${GEAR_PUSH_HEADROOM}) - find newer gear`;
      enemyGearDepthEl.classList.add('enemy-gear-depth-ahead');
    } else {
      enemyGearDepthEl.textContent = `Power ${formatEnemyNumber(roundedGearDepth)} · enemy at normal strength`;
      enemyGearDepthEl.classList.remove('enemy-gear-depth-ahead');
    }
  }

  function renderDummyEnemy(){
    if(enemyNameEl) enemyNameEl.textContent = TRAINING_DUMMY.name;
    if(enemyTraitEl){
      enemyTraitEl.textContent = 'Invulnerable - pure DPS target, never dies';
      enemyTraitEl.style.color = 'var(--text-dim)';
      enemyTraitEl.style.display = '';
    }
    if(enemyStatsEl){
      enemyStatsEl.innerHTML = `HP ${formatEnemyNumber(TRAINING_DUMMY.health)}<span class="enemy-stat-sep">/</span><span class="enemy-stat-atk">ATK ${formatEnemyNumber(TRAINING_DUMMY.attack)}</span>`;
    }
    if(enemyGearDepthEl) enemyGearDepthEl.textContent = '';
    renderEnemyStatsCard(TRAINING_DUMMY.name, 'Invulnerable - never dies',
      [['Health', formatEnemyNumber(TRAINING_DUMMY.health)], ['Attack', num(TRAINING_DUMMY.attack)],
       ['Defense', num(TRAINING_DUMMY.defense)], ['Speed', num(TRAINING_DUMMY.speed)]]);
    window.__battleSimsCurrentEnemy = {
      name: TRAINING_DUMMY.name, health: TRAINING_DUMMY.health, attack: TRAINING_DUMMY.attack,
      defense: TRAINING_DUMMY.defense, speed: TRAINING_DUMMY.speed, invulnerable: true, boss: null
    };
  }

  // Local Builds (11-local-builds.js) store `equipment: [{slotKey,
  // itemId, item}]` and Community Builds (server/routes/community-
  // builds.js) return the same shape from their list endpoint - either
  // way, `equipment[].item` is already the full item.data object
  // (affixes, pvpAffixValues, effectName, rarityKey, ...), so this is
  // just a straight pluck. Falls back to matching `items[]` by id for
  // any build shape where `equipment[].item` wasn't inlined.
  function extractEquippedItemsFromBuild(build){
    if(!build) return [];
    if(Array.isArray(build.equipment) && build.equipment.length){
      const direct = build.equipment.map(eq => eq && eq.item).filter(Boolean);
      if(direct.length) return direct;
      if(Array.isArray(build.items)){
        const byId = new Map(build.items.map(it => [it.id, it.data]));
        return build.equipment.map(eq => eq && byId.get(eq.itemId)).filter(Boolean);
      }
    }
    return [];
  }

  // The game's Power of an opponent kit at Arena depth (51-build-power.js):
  // the cached value, or '…' while it is asked for (the card is drawn
  // again once it arrives).
  function arenaPowerText(build, redraw){
    if(!build || typeof window.__buildPowerOf !== 'function') return '-';
    const slots = {};
    (Array.isArray(build.equipment) ? build.equipment : []).forEach(e => { if(e && e.slotKey && e.item) slots[e.slotKey] = e.item; });
    if(!Object.keys(slots).length) return '-';
    const cached = window.__cachedBuildPowerOf(slots, true);
    if(cached !== undefined) return cached ? num(cached.buildPower) : '-';
    window.__buildPowerOf(slots, true).then(v => { if(v) redraw(); });
    return '…';
  }

  function renderPvpEnemy(buildName){
    if(!buildName || !selectedPvpBuildRaw){
      renderNoEnemy('Click PvP to pick an opponent build.');
      return;
    }
    if(enemyTraitEl) enemyTraitEl.style.display = 'none';
    if(pvpLineupChoice === 'series'){
      const kits = lineupKitsOf(selectedPvpBuildRaw);
      if(enemyNameEl) enemyNameEl.textContent = buildName;
      if(enemyStatsEl) enemyStatsEl.textContent = `Arena 3v3 · ${kits.filter(kitFilled).length} kits vs your ${myLineupKits().filter(kitFilled).length}`;
      const LANE = ['FRONT', 'MID', 'BACK'];
      renderEnemyStatsCard(buildName, 'Arena 3v3 · one fight, three kits a side in order: kit 1 FRONT, kit 2 MID, kit 3 BACK - everyone hits the front kit', kits.slice(0, 3).map((k, i) => {
        const power = kitFilled(k) ? arenaPowerText(k, () => renderPvpEnemy(buildName)) : '-';
        return [`${LANE[i]} · ${kitFilled(k) ? (k.mastery || 'Kit') : 'Empty'}`, power === '-' ? '-' : `Power ${power}`];
      }));
      if(enemyGearDepthEl) enemyGearDepthEl.textContent = 'Arena stats (depth 10,000)';
      return;
    }
    buildName = pvpOpponentName();
    if(enemyNameEl) enemyNameEl.textContent = buildName;
    const items = extractEquippedItemsFromBuild(pvpOpponentBuild());
    if(!items.length){
      if(enemyStatsEl) enemyStatsEl.textContent = 'This build has no equipped items - nothing to fight.';
      if(enemyGearDepthEl) enemyGearDepthEl.textContent = '';
      return;
    }
    if(typeof window.__computeStatsFromItemsList === 'function'){
      const stats = window.__computeStatsFromItemsList(items);
      const dt = stats.displayTotals || {};
      const hp = Math.round(dt['health'] || 75);
      const atk = Math.round(dt['attack'] || 0);
      if(enemyStatsEl) enemyStatsEl.textContent = `${items.length} items equipped · Arena HP ${hp.toLocaleString('en-US')} · Attack ${atk.toLocaleString('en-US')}`;
      renderEnemyStatsCard(buildName, `Arena V2 · gear at depth 10,000 · ${items.length} items`, [
        ['Health', formatEnemyNumber(hp)], ['Attack', formatEnemyNumber(atk)],
        ['Defense', formatEnemyNumber(dt['defense'] || 0)], ['Armor', formatEnemyNumber(dt['armor'] || 0)],
        ['Crit Chance', pct(dt['crit-chance'])], ['Crit Damage', pct(dt['crit-damage'])],
        ['Attack Speed', pct(dt['attack-speed'])], ['Resist', pct(dt['resist'])],
        ['Dodge', pct(dt['dodge-chance'])], ['Block', pct(dt['block-chance'])],
        ['Life Steal', pct(dt['life-steal'])], ['Power', arenaPowerText(pvpOpponentBuild(), () => renderPvpEnemy(buildName))]
      ]);
    } else if(enemyStatsEl){
      enemyStatsEl.textContent = `${items.length} items equipped.`;
    }
    if(enemyGearDepthEl) enemyGearDepthEl.textContent = 'Arena stats (depth 10,000)';
  }

  function refreshEnemyDisplay(){
    if(enemyMode === 'dummy'){
      renderDummyEnemy();
    } else if(enemyMode === 'pvp'){
      renderPvpEnemy(selectedPvpBuildName);
    } else if(enemyMode === 'dungeon'){
      // Dungeons (44-battle-dungeons.js): the dungeon card instead of
      // one enemy.
      if(typeof window.__renderDungeonEnemy === 'function') window.__renderDungeonEnemy();
    } else {
      const depth = enemyDepthInput ? parseInt(enemyDepthInput.value, 10) : NaN;
      renderDepthEnemy(depth);
    }
  }

  if(enemyDepthInput){
    enemyDepthInput.addEventListener('input', () => {
      refreshEnemyDisplay();
    });
  }

  // The three mode buttons behave like radio buttons now (always
  // switch straight to that mode, no toggle-back-to-depth) - unlike
  // the old 2-button layout where Dummy toggled and PvP always opened
  // the modal, all three modes are equally first-class here since each
  // has its own sub-row of controls below.
  if(modeDepthBtn){
    modeDepthBtn.addEventListener('click', () => {
      setEnemyMode('depth');
      refreshEnemyDisplay();
    });
  }

  if(modeDummyBtn){
    modeDummyBtn.addEventListener('click', () => {
      setEnemyMode('dummy');
      refreshEnemyDisplay();
    });
  }

  // Switching TO PvP mode no longer auto-opens the picker modal by
  // itself - the mode button just reveals the PvP sub-row's own
  // "Choose an Enemy" button (see chooseEnemyBtn below), which is what
  // actually opens modal-pvp-build-picker.html. This mirrors Depth/Dummy:
  // clicking a mode button only switches modes, it doesn't also trigger
  // a follow-up action on its own.
  if(modePvpBtn){
    modePvpBtn.addEventListener('click', () => {
      setEnemyMode('pvp');
      refreshEnemyDisplay();
    });
  }

  if(modeDungeonBtn){
    modeDungeonBtn.addEventListener('click', () => {
      setEnemyMode('dungeon');
      refreshEnemyDisplay();
    });
  }

  if(chooseEnemyBtn){
    chooseEnemyBtn.addEventListener('click', () => {
      openPvpPickerModal(null);
    });
  }

  // The same modal also picks a build for something else (a Dungeons
  // kit, 44-battle-dungeons.js): window.__openBuildPicker({ title,
  // extras: [{ label, meta }], filter(build), onPick(choice) }) where choice is
  // { extra: index } or { source: 'local' | 'public', build }.
  // pickerHandler is that request while it is open; null = PvP enemy.
  let pickerHandler = null;
  const pvpTitleEl = pvpOverlay ? pvpOverlay.querySelector('.modal-title') : null;
  const PVP_PICKER_TITLE = pvpTitleEl ? pvpTitleEl.textContent : 'Choose PvP Opponent';

  function openPvpPickerModal(handler){
    if(!pvpOverlay) return;
    pickerHandler = handler || null;
    if(pvpTitleEl) pvpTitleEl.textContent = (pickerHandler && pickerHandler.title) || PVP_PICKER_TITLE;
    pvpOverlay.classList.add('open');
    populatePvpBuildOptions();
  }
  window.__openBuildPicker = (opts) => openPvpPickerModal(opts || {});

  function closePvpPickerModal(){
    if(pvpOverlay) pvpOverlay.classList.remove('open');
    pickerHandler = null;
  }

  if(pvpClose) pvpClose.addEventListener('click', closePvpPickerModal);
  if(pvpOverlay){
    pvpOverlay.addEventListener('click', (e) => {
      if(e.target === pvpOverlay) closePvpPickerModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && pvpOverlay && pvpOverlay.classList.contains('open')) closePvpPickerModal();
  });

  pvpTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      pvpSource = tab.dataset.source;
      pvpTabs.forEach(t => {
        const isActive = t === tab;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-checked', isActive ? 'true' : 'false');
      });
      populatePvpBuildOptions();
    });
  });

  // Picking a card: records the build's name + full data, switches
  // Enemy mode to 'pvp', updates the Enemy summary, and closes the
  // modal - one click does the whole job, no separate "confirm" step.
  function selectPvpBuild(entry){
    if(pickerHandler){
      const h = pickerHandler;
      closePvpPickerModal();
      if(typeof h.onPick === 'function') h.onPick(entry.extra != null ? { extra: entry.extra } : { source: entry.source, build: entry.raw });
      return;
    }
    selectedPvpBuildName = entry.name;
    selectedPvpBuildRaw = entry.raw || null;
    pvpLineupChoice = lineupKitsOf(selectedPvpBuildRaw).some(kitFilled) ? 'series' : null;
    hidePvpSeries();
    setEnemyMode('pvp');
    renderPvpLineupChoice();
    renderPvpMyKit();
    refreshEnemyDisplay();
    closePvpPickerModal();
  }

  function renderPvpPickerRow(entry){
    const frag = pvpRowTemplate.content.cloneNode(true);
    const btn = frag.querySelector('.pvp-picker-row');
    frag.querySelector('.pvp-picker-row-name').textContent = entry.name;
    const metaEl = frag.querySelector('.pvp-picker-row-meta');
    if(metaEl) metaEl.textContent = entry.meta || '';
    btn.addEventListener('click', () => selectPvpBuild(entry));
    return frag;
  }

  // Fills the PvP picker modal from either this browser's own Local
  // Builds (synchronous, already in localStorage - see
  // loadLocalBuilds() in public/js/11-local-builds.js) or a fresh
  // fetch of published Community Builds. Keeps the full build object
  // (`raw`) alongside the display name/meta so selectPvpBuild() can
  // pull the actual equipped items out of it - see renderPvpEnemy() and
  // extractEquippedItemsFromBuild().
  const pvpClosedSections = new Set(); // headings closed in the picker
  async function populatePvpBuildOptions(){
    if(!pvpList) return;

    pvpList.querySelectorAll('.pvp-picker-row').forEach(el => el.remove());
    if(pvpLoading) pvpLoading.style.display = '';
    if(pvpErrorEl) pvpErrorEl.style.display = 'none';
    if(pvpNoneEl) pvpNoneEl.style.display = 'none';

    try{
      // A build's tag (DUNG / PvP / ...) in front of its meta line.
      const tagged = (b, text) => {
        const t = b && b.tag ? (b.tag === 'hunt' && b.huntNo ? `HUNT ${b.huntNo}` : b.tag.toUpperCase()) : '';
        const lineup = b && b.lineup && Array.isArray(b.lineup.kits) && b.lineup.kits.length ? '[LINEUP] ' : '';
        return lineup + (t ? `[${t}] ${text}` : text);
      };
      let entries = [];
      // Under headings: Local Builds as that tab groups them now (and
      // without the archived ones), Sharing Groups by group.
      let sections = null;
      const keep = (b) => !(pickerHandler && typeof pickerHandler.filter === 'function') || pickerHandler.filter(b);
      if(pvpSource === 'local'){
        const builds = (typeof window.__pickableLocalBuilds === 'function' ? window.__pickableLocalBuilds() : (typeof loadLocalBuilds === 'function' ? loadLocalBuilds() : [])).filter(keep);
        entries = builds.map(b => ({ name: b.name || 'Untitled Build', meta: tagged(b, b.mastery || ''), raw: b, source: 'local' }));
        if(typeof window.__groupLocalBuildsForPicker === 'function'){
          const byBuild = new Map(entries.map(e => [e.raw, e]));
          sections = window.__groupLocalBuildsForPicker(builds).map(g => ({ label: g.label, entries: g.builds.map(b => byBuild.get(b)) }));
        }
      } else if(pvpSource === 'groups'){
        const groups = typeof window.__sharedBuildsForPicker === 'function' ? await window.__sharedBuildsForPicker() : [];
        sections = groups.map(g => ({ label: g.label, entries: g.builds.filter(keep).map(b => ({ name: b.name || 'Untitled Build', meta: tagged(b, b.mine ? 'you' : b.sharedByName || ''), raw: b, source: 'local' })) })).filter(s => s.entries.length);
        entries = sections.flatMap(s => s.entries);
      } else {
        if(!communityBuildsCache){
          const res = await fetch('/api/community-builds?limit=100&offset=0&sort=newest');
          if(!res.ok) throw new Error('Failed to load Community Builds.');
          const data = await res.json();
          communityBuildsCache = Array.isArray(data) ? data : (data.builds || []);
        }
        entries = communityBuildsCache.map(b => ({
          name: b.name || 'Untitled Build',
          meta: tagged(b, b.discordUsername || 'Unknown'),
          raw: b,
          source: 'public'
        }));
      }

      if(pvpLoading) pvpLoading.style.display = 'none';
      // A build picker may list only some builds (e.g. lineups).
      if(pickerHandler && typeof pickerHandler.filter === 'function') entries = entries.filter(e => pickerHandler.filter(e.raw));

      // A build picker's own choices (e.g. Current Equipment, Empty) first.
      if(pickerHandler && Array.isArray(pickerHandler.extras)){
        pickerHandler.extras.forEach((x, i) => pvpList.appendChild(renderPvpPickerRow({ name: x.label, meta: x.meta || '', extra: i })));
      }

      if(!entries.length){
        if(pickerHandler && pickerHandler.filter){
          if(pvpNoneTitle) pvpNoneTitle.textContent = pvpSource === 'local' ? 'No saved lineups' : 'No published lineups';
          if(pvpNoneSub) pvpNoneSub.textContent = 'Build 3 kits in Equipment (PvP / Dungeon) and save them as a Lineup.';
          if(pvpNoneEl) pvpNoneEl.style.display = '';
          return;
        }
        if(pvpNoneTitle) pvpNoneTitle.textContent = pvpSource === 'local' ? 'No Local Builds to pick' : pvpSource === 'groups' ? 'Nothing shared with you yet' : 'No Community Builds published yet';
        if(pvpNoneSub) pvpNoneSub.textContent = pvpSource === 'local'
          ? 'Save a build in the Local Builds tab first (archived builds are not listed).'
          : pvpSource === 'groups' ? 'Builds shared in your sharing groups (Local Builds tab) show up here.'
          : 'Publish a build to Community Builds first.';
        if(pvpNoneEl) pvpNoneEl.style.display = '';
        return;
      }

      if(sections && !(sections.length === 1 && !sections[0].label)){
        sections.forEach(sec => {
          const key = pvpSource + ':' + sec.label.toLowerCase();
          const closed = pvpClosedSections.has(key);
          const head = document.createElement('button');
          head.type = 'button';
          head.className = 'pvp-picker-row pvp-picker-group' + (closed ? ' is-collapsed' : '');
          head.setAttribute('aria-expanded', closed ? 'false' : 'true');
          const name = document.createElement('span');
          name.className = 'pvp-picker-group-name';
          name.textContent = sec.label;
          const count = document.createElement('span');
          count.className = 'pvp-picker-group-count';
          count.textContent = `${sec.entries.length} ${closed ? '▸' : '▾'}`;
          head.append(name, count);
          head.addEventListener('click', () => { if(closed) pvpClosedSections.delete(key); else pvpClosedSections.add(key); populatePvpBuildOptions(); });
          pvpList.appendChild(head);
          if(!closed) sec.entries.forEach(entry => pvpList.appendChild(renderPvpPickerRow(entry)));
        });
      } else {
        entries.forEach(entry => {
          pvpList.appendChild(renderPvpPickerRow(entry));
        });
      }
    } catch(e){
      if(pvpLoading) pvpLoading.style.display = 'none';
      if(pvpErrorEl) pvpErrorEl.style.display = '';
      if(pvpErrorDetail) pvpErrorDetail.textContent = e.message || 'Unknown error.';
    }
  }

  renderNoEnemy();
