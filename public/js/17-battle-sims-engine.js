// =========================================================
// BATTLE SIMULATIONS - COMBAT ENGINE
// =========================================================
// Wires real round-by-round combat into the Fight / Calculate DPR
// buttons in the Battle Simulations tab (view-battle-simulations.html,
// public/js/16-battle-sims-enemy.js). Reads:
//   - window.__battleSimsPlayerData  (set by computeEquippedStats() in
//     04-equipment-slots.js - { totals, displayTotals, contributions,
//     depthMult, score })
//   - window.__battleSimsCurrentEnemy (set by renderDepthEnemy() /
//     renderDummyEnemy() / renderPvpEnemy() in 16-battle-sims-enemy.js
//     { name, health, attack, defense, speed, invulnerable, boss })
//   - window.__battleSimsEnemyMode ('depth' | 'dummy' | 'pvp')
// and renders into #battle-sims-log-body / #battle-sims-breakdown-*.
//
// PvP mode is intentionally NOT implemented yet (Choose an Enemy picks a
// build, but there's no opponent-stat conversion or two-sided simulation
// wired up - see the file-level comment in 16-battle-sims-enemy.js).
// Fight/Calculate DPR against a PvP-mode enemy show a "coming soon"
// message instead of running, same as the Enemy panel's own display already does.
//
// This engine intentionally does NOT recompute player stats itself - it
// reads the already-converted displayTotals (via
// window.__battleSimsPlayerData) that Equipment tab shows the player, so
// Battle Simulations numbers always agree 1:1 with the Equipment tab.
// See tracker notes: "priority is consistency with Equipment tab stats."

(function(){

  // ---- Legendary/Mythic effect ID list (matches Glossary `effect` names,
  // uppercase, exactly as stored on item.effectName) ----
  // Used only to validate/lookup - the actual "does the player have this"
  // check is hasLegendary(id)/hasMythic(id) below, driven by the
  // currently-equipped items' effectName field (collectEquippedEffectTags()
  // in 04-equipment-slots.js), NOT a checkbox list like the standalone tool.

  let equippedLegendaryNames = new Set(); // uppercase effectName strings
  let equippedMythicNames = new Set();

  // ---- Active effect context ----
  // hasL()/hasM() below check whichever Sets are "active" right now
  // by default that's the real player's equipped-items Sets above
  // (refreshEquippedEffectSets() points activeXNames at them, same as
  // before this was introduced - PvE/normal Fight behavior is
  // unchanged). PvP mode has TWO combatants each with their own kit, so
  // runPvpFight() (18-battle-sims-combat.js) calls setActiveEffects()
  // to point hasL()/hasM() at whichever side is currently acting right
  // before running that side's turn - this lets every existing
  // effect-check in this file and in 18-battle-sims-combat.js
  // (hasL('SHATTER'), hasM('GENESIS'), etc.) work correctly for BOTH
  // sides of a PvP fight without rewriting each one to take an explicit
  // context argument.
  let activeLegendaryNames = equippedLegendaryNames;
  let activeMythicNames = equippedMythicNames;

  function refreshEquippedEffectSets(){
    equippedLegendaryNames = new Set();
    equippedMythicNames = new Set();
    if(typeof collectEquippedEffectTags === 'function'){
      const tags = collectEquippedEffectTags();
      tags.forEach(t => {
        const key = (t.effectName || '').toUpperCase();
        if(!key) return;
        if(t.rarityKey === 'mythic') equippedMythicNames.add(key);
        else equippedLegendaryNames.add(key);
      });
    }
    activeLegendaryNames = equippedLegendaryNames;
    activeMythicNames = equippedMythicNames;
  }

  // Builds a {legendary, mythic} Set pair from an arbitrary list of
  // item.data objects - same dedupe-by-effectName rule as
  // collectEquippedEffectTags() in 04-equipment-slots.js (one entry per
  // distinct effectName, case-insensitive), just operating on a plain
  // array instead of the live equippedBySlot map. Used for a PvP
  // opponent's build, which is never "equipped" in this browser's own
  // Equipment tab.
  function buildEffectSetsFromItems(itemsList){
    const legendary = new Set(), mythic = new Set();
    (itemsList || []).forEach(item => {
      if(!item) return;
      const rarityKey = (item.rarityKey || '').toLowerCase();
      if(rarityKey !== 'legendary' && rarityKey !== 'mythic') return;
      const effectName = (item.effectName || '').trim();
      if(!effectName) return;
      const key = effectName.toUpperCase();
      if(rarityKey === 'mythic') mythic.add(key); else legendary.add(key);
    });
    return { legendary, mythic };
  }

  function setActiveEffects(legendarySet, mythicSet){
    activeLegendaryNames = legendarySet || new Set();
    activeMythicNames = mythicSet || new Set();
  }

  function hasL(effectId){
    return activeLegendaryNames.has(effectId.toUpperCase());
  }
  function hasM(effectId){
    return activeMythicNames.has(effectId.toUpperCase());
  }
  // Genesis (Mythic): confirmed via user - EVERY numeric Legendary bonus/
  // damage/heal value in the game is multiplied by this. Applied at the
  // point each such value is computed below, not baked into hasL().
  function genesisMult(){ return hasM('GENESIS') ? 1.5 : 1; }

  const round = Math.round, max = Math.max, min = Math.min;

  // ---- Player base Speed ----
  // Confirmed in Task_code.js: player Speed=10 is a fixed base constant,
  // not a gear affix (no "Speed Rating" affix exists anywhere in the
  // decompiled source - unlike Attack Speed, which IS a real affix).
  // Analogous to Health(base 75)/Attack(base 6) here - a base value, not
  // something Equipment tab needs a field for. Enemies get scaled Speed
  // from scaleEnemyStat() (16-battle-sims-enemy.js); player Speed stays
  // fixed at this constant until the game itself lets it be modified.
  const PLAYER_BASE_SPEED = 10;

  // ---- Damage mitigation formula ----
  // This app's own Equipment tab / Glossary have NO combat-math formula
  // anywhere (Glossary only describes Defense/Armor in prose) - the game's
  // real mitigation curve was confirmed separately (decompiled bytecode +
  // a verified in-game example: effective defense ≈203478 raw defense
  // against 428,000,000 incoming damage produced exactly 161,000 final
  // damage). That confirmed formula is ported here as-is:
  //   mitigation = effectiveDefense × 8
  //   finalDamage = round(rawDamage × 100 / (100 + mitigation))
  // effectiveDefense itself is NOT recomputed here - it's read directly
  // from window.__battleSimsPlayerData.displayTotals['effective-defense']
  // (see readPlayerStats() below), so it always matches what Equipment
  // tab shows, including that tab's current Armor-has-no-effect quirk.
  const DEFENSE_MITIGATION_FACTOR = 8;
  function calcDamage(raw, effectiveDefense, ignoreArmor){
    if(ignoreArmor || effectiveDefense<=0) return max(1, round(raw));
    const mit = effectiveDefense * DEFENSE_MITIGATION_FACTOR;
    return max(1, round(raw * 100 / (100 + mit)));
  }

  // ---- Reading player stats from the app's own computed totals ----
  // Mirrors the exact keys computeEquippedStats() (04-equipment-slots.js)
  // writes into displayTotals - see AFFIX_TO_STAT there for the full list.
  function readPlayerStats(){
    const data = window.__battleSimsPlayerData;
    const dt = (data && data.displayTotals) || {};
    const totals = (data && data.totals) || {};
    const depthMult = (data && data.depthMult) || 1;

    return {
      ap: totals['attack-power'] || 0,
      sp: totals['spell-power'] || 0,
      // Base attack damage - Equipment tab's own combined formula
      // (base 6 + Attack Power + Spell Power×0.45), already computed as
      // displayTotals['attack']. The old standalone tool split AP/SP into
      // separate "physical strike" vs "elemental scaling" roles; THIS
      // app's model is one combined Attack number for the base swing
      // used as-is below instead of re-deriving strike power.
      attack: dt['attack'] || 0,
      hp: dt['health'] || 75,
      maxHp: dt['health'] || 75,
      // Defense/Armor: raw affix sums, kept for reference/breakdown only.
      // Combat math uses effectiveDefense below (dt['effective-defense']),
      // which Equipment tab already computed and displays - the engine
      // does NOT recompute this itself, so it always matches Equipment
      // 1:1, including a quirk currently in that computation: Armor's
      // contribution is effectively 0 there (displayTotals['armor'] is
      // never populated in 04-equipment-slots.js), so only Defense drives
      // Effective Defense right now. Not something to silently "fix"
      // here - flagged separately for the developer.
      defenseRaw: totals['defense'] || 0,
      armorRaw: totals['armor'] || 0,
      effectiveDefense: dt['effective-defense'] || 0,
      critChance: dt['crit-chance'] || 0,
      critDamage: dt['crit-damage'] || 150,
      dodge: dt['dodge-chance'] || 0,
      block: dt['block-chance'] || 0,
      attackSpeed: dt['attack-speed'] || 0,
      lifeSteal: dt['life-steal'] || 0,
      resist: dt['resist'] || 0,
      thornsReflect: dt['thorns-mastery'] || 0, // flat reflect damage, NOT a %  (thornsReflectDamage())
      mastery: {
        frost: totals['frost-mastery'] || 0,
        burn: totals['fire-mastery'] || 0,
        lightning: totals['lightning-mastery'] || 0,
        poison: totals['poison-mastery'] || 0,
        bleed: totals['bleed-mastery'] || 0,
        shadow: totals['shadow-mastery'] || 0,
        execute: totals['execute-mastery'] || 0,
        holy: totals['holy-mastery'] || 0,
        vampire: totals['vampire-mastery'] || 0
      },
      // Mastery % CHANCES (already run through masteryApplyChance/
      // executeInstantKillChance/holyBarrierBonus/vampireEffectBonus by
      // computeEquippedStats() - reuse those, don't recompute the curve).
      masteryChance: {
        frost: dt['frost-mastery'] || 0,
        burn: dt['fire-mastery'] || 0,
        lightning: dt['lightning-mastery'] || 0,
        poison: dt['poison-mastery'] || 0,
        bleed: dt['bleed-mastery'] || 0,
        shadow: dt['shadow-mastery'] || 0,
        execute: dt['execute-mastery'] || 0, // this one is the Instant Kill % itself, not an apply chance
        holy: dt['holy-mastery'] || 0,
        vampire: dt['vampire-mastery'] || 0
      },
      score: data ? data.score : undefined,
      depthMult,
      speed: PLAYER_BASE_SPEED
    };
  }

  // ---- PvP: reading an arbitrary build (local player's own kit, or a
  // picked opponent's Local/Community Build) as a full combatant ----
  // Same field shape as readPlayerStats() above so performAttack/
  // performEnemyAttack/endOfRoundTicks work on either side unchanged.
  // Always PvP-normalized (resist cap 90, Arena HP formula) since this
  // is exclusively used by runPvpFight() in 18-battle-sims-combat.js.
  function readCombatantFromItemsList(itemsList, label){
    const result = (typeof window.__computeStatsFromItemsList === 'function')
      ? window.__computeStatsFromItemsList(itemsList) : null;
    const dt = (result && result.displayTotals) || {};
    const totals = (result && result.totals) || {};
    const depthMult = (result && result.depthMult) || 1;
    return {
      name: label || 'Opponent',
      ap: totals['attack-power'] || 0,
      sp: totals['spell-power'] || 0,
      attack: dt['attack'] || 0,
      hp: dt['health'] || 75,
      maxHp: dt['health'] || 75,
      defenseRaw: totals['defense'] || 0,
      armorRaw: totals['armor'] || 0,
      effectiveDefense: dt['effective-defense'] || 0,
      // Alias for performAttack's defender-side field name (readEnemy()
      // returns `def`, readPlayerStats() returns `effectiveDefense`
      // this combatant plays BOTH the "p" attacker role and the "e"
      // defender role across a PvP fight, so it needs both names).
      def: dt['effective-defense'] || 0,
      critChance: dt['crit-chance'] || 0,
      critDamage: dt['crit-damage'] || 150,
      dodge: dt['dodge-chance'] || 0,
      block: dt['block-chance'] || 0,
      attackSpeed: dt['attack-speed'] || 0,
      lifeSteal: dt['life-steal'] || 0,
      resist: dt['resist'] || 0,
      thornsReflect: dt['thorns-mastery'] || 0,
      mastery: {
        frost: totals['frost-mastery'] || 0, burn: totals['fire-mastery'] || 0,
        lightning: totals['lightning-mastery'] || 0, poison: totals['poison-mastery'] || 0,
        bleed: totals['bleed-mastery'] || 0, shadow: totals['shadow-mastery'] || 0,
        execute: totals['execute-mastery'] || 0, holy: totals['holy-mastery'] || 0,
        vampire: totals['vampire-mastery'] || 0
      },
      masteryChance: {
        frost: dt['frost-mastery'] || 0, burn: dt['fire-mastery'] || 0,
        lightning: dt['lightning-mastery'] || 0, poison: dt['poison-mastery'] || 0,
        bleed: dt['bleed-mastery'] || 0, shadow: dt['shadow-mastery'] || 0,
        execute: dt['execute-mastery'] || 0, holy: dt['holy-mastery'] || 0,
        vampire: dt['vampire-mastery'] || 0
      },
      score: result ? result.score : undefined,
      depthMult,
      speed: PLAYER_BASE_SPEED,
      effectsRaw: buildEffectSetsFromItems(itemsList),
      invulnerable: false
    };
  }

  // ---- Reading the currently-selected enemy ----
  function readEnemy(){
    const e = window.__battleSimsCurrentEnemy;
    if(!e) return null;
    return {
      name: e.name,
      hp: e.health,
      maxHp: e.health,
      atk: e.attack,
      def: e.defense,
      speed: e.speed,
      invulnerable: !!e.invulnerable,
      boss: e.boss || null
    };
  }

  // Boss traits (Bleedproof, Poisonhide, Cinder Ward, Storm Ward, Frozen
  // Core, Consecrated - see BOSS_TRAITS in 16-battle-sims-enemy.js) give
  // resist against ONE SPECIFIC damage category, not a universal
  // elemental resist stat like the player has. Maps a damage category
  // ('fire'|'poison'|'bleed'|'lightning'|'cold'|'physical') to the
  // resist % that applies, 0 if the boss's trait (if any) doesn't match.
  function resistForCategory(enemy, category){
    if(!enemy.boss) return 0;
    if(enemy.boss.resistKey === category) return enemy.boss.resistPct;
    if(category === 'physical' && enemy.boss.resistKey === 'physicalHitResistPct') return enemy.boss.resistPct;
    return 0;
  }

  // =========================================================
  // STATUS EFFECT STATE
  // =========================================================
  function freshPlayerStatus(){
    return {
      attackCount: 0, tempAttackPower: 0, barrier: 0, barrierExpiry: null,
      relentlessBonus: 0, ambushUsedThisStun: false, coupDeGraceUsed: false,
      hellfireBonus: 0, hotPursuitBonus: 0, spellSurgeStacks: 0, spellSurgeSpBonus: 0,
      evasiveFlowStacks: 0, luckyHitStacks: 0, adrenalineTurns: 0, adrenalineAsBonus: 0,
      infiniteLoopBonus: {}, ironWillUsed: false
    };
  }
  function freshEnemyStatus(){
    return {
      burn: null, poison: null, bleed: null, shock: null, freeze: null, brittle: null,
      stun: null, dazed: null, shockSurgeBonus: 0, freezeImmunityTurns: 0,
      consecutiveFreezeSkips: 0, freezeApplications: 0, _nextShatterDouble: false, _scorchShred: 0
    };
  }

  // Iron Will (Mythic): "Once per fight, ignore a Freeze/Stun that would
  // skip your turn." In this app's PvE model the enemy never skips its
  // own turn from Freeze/Stun (those statuses only gate Shatter/Ambush/
  // Void Strike procs here - see freshEnemyStatus() above), so Iron Will
  // has no visible effect there, same as the game: a depth/dummy enemy
  // never has the Shadow/Frost Mastery needed to actually stun/freeze
  // the PLAYER in the first place. It matters in PvP, where an opponent
  // CAN freeze/stun you and your turn really can be skipped - see
  // isTurnSkippedByCC() in 18-battle-sims-combat.js, which is what
  // actually calls this. Consumes the once-per-fight charge and returns
  // true if this specific skip should be ignored.
  function tryIronWillNegate(status){
    if(!hasM('IRON WILL') || status.ironWillUsed) return false;
    status.ironWillUsed = true;
    return true;
  }

  // ---- Centralized heal application ----
  // Every heal in the game (Lay on Hands, Living Fire, Blood Rush, Aegis,
  // Leech, Life Steal, ...) routes through here so PvP's Heal Dampen
  // (Arena V2: heals taper to 0% effectiveness between round 6 and 13 -
  // ARENA_V2_PACING since 1.0.10.78, was round 10 to 19 - an anti-stall
  // mechanic) only has to be implemented in ONE place instead of at every
  // call site. No-op multiplier (1.0) outside PvP or before round 6, so PvE
  // behavior is completely unchanged.
  const ARENA_V2_HEAL_DAMPEN_START_ROUND = 6;
  const ARENA_V2_HEAL_DAMPEN_ZERO_ROUND = 14;
  function arenaHealDampenMult(round_, isPvp){
    if(!isPvp) return 1;
    if(round_ < ARENA_V2_HEAL_DAMPEN_START_ROUND) return 1;
    if(round_ >= ARENA_V2_HEAL_DAMPEN_ZERO_ROUND) return 0;
    // 1 - (round - start + 1) / (zero - start): 0.875 at round 6 ... 0 at round 13
    return max(0, 1 - (round_ - (ARENA_V2_HEAL_DAMPEN_START_ROUND - 1)) / (ARENA_V2_HEAL_DAMPEN_ZERO_ROUND - ARENA_V2_HEAL_DAMPEN_START_ROUND));
  }
  function applyHeal(actor, rawAmount, isPvp, round_){
    if(rawAmount <= 0) return 0;
    const mult = arenaHealDampenMult(round_ || currentRoundRef || 0, isPvp);
    const healed = max(0, round(rawAmount * mult));
    if(healed <= 0) return 0;
    const before = actor.hp;
    actor.hp = min(actor.maxHp, actor.hp + healed);
    return actor.hp - before;
  }

  // ---- Resist - app has no combat mitigation formula of its
  // own (Glossary is prose-only), so this ports the confirmed game curve.
  // Cap 75% (PvE), same cap STAT_FORMULAS.resist.cap uses for the
  // player's own resist stat. ----
  const ELEMENTAL_RESIST_CAP = 75;
  function applyResist(dmg, resistPct){
    const eff = min(ELEMENTAL_RESIST_CAP, max(0, resistPct||0));
    return max(1, round(dmg * (1 - eff/100)));
  }

  // =========================================================
  // DoT constants - confirmed game values from the earlier Task_code.js
  // audit (this app has no equivalent formulas of its own for these).
  // =========================================================
  const DOT = {
    BURN_DURATION: 4, POISON_DURATION: 5, BLEED_DURATION: 5, SHOCK_DURATION: 3,
    burnTickBase: 12, infernoRampPerTurn: 2.5, infernoRampCap: 20,
    burnDetonateHeat: 4, burnDetonateMult: 1.55,
    hellfireBonusPerAttack: 1.25, hellfireBonusCap: 16,
    hotPursuitBonusPerProc: 1.25, hotPursuitBonusCap: 14,
    livingFireHealMaxHpPct: 0.05, scorchResistShredPerTick: 3, scorchResistShredCap: 22,
    poisonTickBase: 3.8, poisonTickStackFactor: 0.34, poisonTickStackCap: 15,
    poisonDecayRampPerTick: 4, poisonDecayRampCap: 50, poisonVenomSurgeFollowUpMult: 0.54,
    poisonApplyStackCap: 12, poisonDeadlyToxinStackCap: 400, necroticShadowPctOfPoisonTick: 0.35,
    bleedTickBase: 11, bleedTickStackFactor: 0.16, bleedTickStackCap: 14, bleedApplyStackCap: 12,
    bleedHemorrhageCritBonus: 1.25, bloodRushHealMaxHpPct: 0.05,
    bleedOpenWoundsPctPerStack: 2.6, bleedSerratedAutoMult: 1.14,
    bleedFrenzyAsPerStack: 1.35, bleedFrenzyAsCap: 15,
    bleedBloodlustApPerHitPct: 1.4, bleedBloodlustApCapPct: 24,
    bleedAdrenalineTurns: 3, bleedAdrenalineAsBonus: 16,
    shockTickBase: 8, shockRampPerProc: 5.5, shockRampCap: 50, shockProcBonusPerStack: 4.5,
    shockSurgeCap: 10, stormheartProcPerStack: 0.03, voltaicTouchProcBonus: 0.07,
    freezeResistDepthStart: 1500, freezeResistDepthSpan: 3000, freezeResistMax: 0.6,
    aftermathDazedTurns: 3, aftermathDamageTakenPct: 75,
    ambushBurstBase: 18, voidStrikeBase: 28, shadowEchoBurstMult: 1.65, nightfallLuckyStunChance: 15,
    frostShatterBase: 18, frostShatterDamageScale: 1.15, iceLanceAttackPowerPct: 0.48,
    iceArmorBarrierMaxHpPct: 0.04, frozenWallBarrierMaxHpPct: 0.04,
    holySanctuaryBarrierMaxHpPct: 0.12, holyConsecrationBarrierMaxHpPct: 0.04,
    holyAegisHealMaxHpPct: 0.05, holyBulwarkDamageReduction: 0.15, holyBeaconHealBonus: 0.25,
    thornsReflectPct: 0.15, evasiveFlowDodgePerStack: 1.25, evasiveFlowStackCap: 5,
    shadowstepDodgePerLuckyHit: 1.25, wardbreakerBarrierDmgMult: 3.5, flurryExecuteAsBonus: 34,
    EXECUTE_THRESHOLD_BASE: 0.35, deathMarkExecuteThresholdBonus: 0.22, coupDeGraceMult: 4,
    executeCritInRangeMult: 1.65, executeCritOutOfRangeMult: 1.28,
    executeFinisherInRangeMult: 1.5, executeFinisherOutOfRangeMult: 1.2,
    huntFocusCritBonus: 20, huntFocusCritBonusOutOfRange: 14,
    precisionCritDamageBonus: 65, overkillExecuteHpThreshold: 0.45,
    apexPredatorCritBonus: 22, apexPredatorAsBonus: 22,
    timeDilationProcChanceBonus: 12, LEGENDARY_BASE_PROC_CHANCE: 35,
    barrierMaxHpRatio: 0.6, BARRIER_EXPIRY_TURNS: 5,
    spellSurgePctPerProc: 2.5, spellSurgeStackCap: 15,
    leechHealMaxHpPct: 0.08,
    // Blood Magic (Legendary): confirmed in the earlier Task_code.js
    // audit (tracker.md) - hasLegendaryEffect(...,'bloodMagic') adds a
    // flat +3 temp Attack Power per proc, no cap seen in that fragment.
    // Shares the same p.status.tempAttackPower pool Bloodlust also
    // writes to (both are "temp AP" mechanics per the Glossary).
    bloodMagicTempApPerProc: 3,
    // Ironbound (Legendary): Glossary - "barrier za block" (grants
    // Barrier when you Block). No exact % was ever confirmed against
    // Task_code.js (tracker.md only verified THAT it triggers on block,
    // not the barrier size) - using the same 4% max-HP-per-proc size as
    // the other small on-trigger barriers (Ice Armor, Frozen Wall,
    // Consecration) as a reasonable placeholder pending confirmation.
    ironboundBarrierMaxHpPct: 0.03,
    // ---- Arena V2 PvP-only constants (tracker.md "PvP / Arena" section)
    ARENA_V2_MAX_ROUNDS: 40,
    ARENA_V2_RESIST_CAP: 90,
    ARENA_V2_FREEZE_DEPTH_START: 1500, ARENA_V2_FREEZE_DEPTH_SPAN: 3000, ARENA_V2_FREEZE_MAX_REDUCTION: 0.6,
    ARENA_V2_DEPTH: 10000
  };

  function isFrostMarked(status){ return !!(status.freeze || status.brittle); }

  function applyBurnTick(enemyStatus, player, resistPct, effCrit, critDamage, isPvp){
    const st = enemyStatus.burn;
    if(!st) return 0;
    const flatBonus = (player.status.hellfireBonus||0) + (player.status.hotPursuitBonus||0);
    let tick = round((st.tickDamage + flatBonus) * (1+min(st.rampPct,DOT.infernoRampCap)/100));
    st.heat = (st.heat||0)+1;
    let detonate = 0;
    if(st.heat >= DOT.burnDetonateHeat){ detonate = max(1, round(tick*DOT.burnDetonateMult)); st.heat = 0; }
    if(hasL('COMBUSTION')) st.rampPct = min(DOT.infernoRampCap, (st.rampPct||0)+4*genesisMult());
    if(hasL('SCORCH')) enemyStatus._scorchShred = min(DOT.scorchResistShredCap, (enemyStatus._scorchShred||0)+DOT.scorchResistShredPerTick*genesisMult());
    st.turnsRemaining -= 1;
    if(st.turnsRemaining>0 && hasL('INFERNO')) st.rampPct = min(DOT.infernoRampCap, (st.rampPct||0)+DOT.infernoRampPerTurn*genesisMult());
    if(st.turnsRemaining<=0) enemyStatus.burn = null;
    let total = tick + detonate;
    total = applyResist(total, (resistPct||0) - (enemyStatus._scorchShred||0));
    if(hasL('IGNITE') && effCrit!==undefined && Math.random()*100 < effCrit){
      total = round(total * (critDamage/100));
    }
    if(hasL('LIVING FIRE')){
      const heal = max(1, round(player.maxHp * DOT.livingFireHealMaxHpPct * genesisMult()));
      applyHeal(player, heal, isPvp);
    }
    return total;
  }

  function applyPoisonTick(enemyStatus, resistPct){
    const st = enemyStatus.poison;
    if(!st) return 0;
    const decayMult = 1 + min(st.decayRamp||0, DOT.poisonDecayRampCap)/100;
    const stackMult = 1 + (min(st.stacks,DOT.poisonTickStackCap)-1) * DOT.poisonTickStackFactor;
    let tick = round(st.basePerStack * stackMult * decayMult);
    if(hasL('PLAGUEHEART')) tick = round(tick * (1+0.075*genesisMult()));
    let total = tick;
    if(hasL('VENOM SURGE')) total += max(1, round(tick*DOT.poisonVenomSurgeFollowUpMult*genesisMult()));
    let necroticDmg = 0;
    if(hasL('NECROTIC')){
      let perStackNecrotic = round(tick * DOT.necroticShadowPctOfPoisonTick);
      if(hasL('VENOM SURGE')) perStackNecrotic *= 2;
      necroticDmg = max(1, round(perStackNecrotic * genesisMult()));
      total += necroticDmg;
    }
    if(hasL('DECAY')) st.decayRamp = min(DOT.poisonDecayRampCap, (st.decayRamp||0)+3*genesisMult());
    st.turnsRemaining -= 1;
    if(st.turnsRemaining<=0) enemyStatus.poison = null;
    return applyResist(total, (resistPct||0) - (enemyStatus._scorchShred||0));
  }

  function applyBleedTick(enemyStatus, effCrit, critDamage, player, resistPct, isPvp){
    const st = enemyStatus.bleed;
    if(!st) return 0;
    const stackMult = 1 + (min(st.stacks,DOT.bleedTickStackCap)-1) * DOT.bleedTickStackFactor;
    let tick = round(st.damagePerStack * stackMult);
    if(hasL('HEMORRHAGE') && effCrit!==undefined && Math.random()*100 < effCrit){
      tick = round(tick * DOT.bleedHemorrhageCritBonus * genesisMult());
    }
    if(hasL('BLOOD RUSH')){
      const heal = max(1, round(player.maxHp * DOT.bloodRushHealMaxHpPct * genesisMult()));
      applyHeal(player, heal, isPvp);
    }
    st.turnsRemaining -= 1;
    if(st.turnsRemaining<=0) enemyStatus.bleed = null;
    tick = max(1, tick);
    // Bleedproof boss trait (85% Bleed resist) - CONFIRMED found missing
    // during a post-integration check: this tick previously had no
    // resist parameter at all, so Bleedproof bosses took full Bleed
    // damage despite their trait. Added to match Burn/Poison/Shock,
    // which already applied resistForCategory().
    if(resistPct!==undefined) tick = applyResist(tick, resistPct);
    return tick;
  }

  function applyShockTick(enemyStatus, resistPct){
    const st = enemyStatus.shock;
    if(!st) return 0;
    if(hasL('OVERCHARGE')) st.rampPct = min(DOT.shockRampCap, (st.rampPct||0) + DOT.shockRampPerProc*genesisMult());
    if(hasL('STATIC')) st.rampPct = min(DOT.shockRampCap, (st.rampPct||0) + DOT.shockRampPerProc*genesisMult());
    const rampMult = 1 + min(st.rampPct||0, DOT.shockRampCap)/100;
    let tick = round(st.tickDamage * rampMult);
    if(hasL('STORMHEART')) tick = round(tick * (1+st.stacks*DOT.stormheartProcPerStack*genesisMult()));
    st.turnsRemaining -= 1;
    if(st.turnsRemaining<=0) enemyStatus.shock = null;
    tick = max(1, tick);
    if(hasL('TEMPEST')) return tick;
    return applyResist(tick, (resistPct||0) - (enemyStatus._scorchShred||0));
  }

  // =========================================================
  // Combat log + damage tracking
  // =========================================================
  let combatLog = [];
  let combatStats = { totalDmg: 0, byCategory: {}, byEffect: {} };
  // statusCounts: how many times each status effect was APPLIED (not
  // how many ticks it dealt damage for - that's byCategory/byEffect
  // above) - Freeze, Stun, Dazed, Brittle, Burn, Poison, Bleed, Shock,
  // etc. Keyed by a short display name, see trackStatus() call sites in
  // 18-battle-sims-combat.js. defenseCounts: how many incoming attacks
  // (against the player, PvE, or against whichever side in PvP) were
  // Dodged, Blocked, or landed as a full Hit - see trackDefense() call
  // sites in resolveDefendedHit(). Both power the Status Breakdown /
  // Defense Breakdown sections of the Damage Breakdown panel.
  let statusCounts = {};
  let defenseCounts = { dodged: 0, blocked: 0, hit: 0 };
  let currentPlayerStatusRef = null;
  let currentRoundRef = 0;

  function logEntry(msg, cls){ combatLog.push({msg, cls: cls||null}); }
  function resetCombatStats(){
    combatLog = [];
    combatStats = { totalDmg: 0, byCategory: {}, byEffect: {} };
    statusCounts = {};
    defenseCounts = { dodged: 0, blocked: 0, hit: 0 };
  }
  function trackDmg(category, effectName, amount){
    combatStats.totalDmg += amount;
    combatStats.byCategory[category] = (combatStats.byCategory[category]||0) + amount;
    if(!combatStats.byEffect[effectName]) combatStats.byEffect[effectName] = { dmg:0, hits:0 };
    combatStats.byEffect[effectName].dmg += amount;
    combatStats.byEffect[effectName].hits += 1;
  }
  // name: display label for the status, e.g. 'Freeze', 'Stun', 'Burn'.
  function trackStatus(name){
    statusCounts[name] = (statusCounts[name]||0) + 1;
  }
  // outcome: 'dodged' | 'blocked' | 'hit'.
  function trackDefense(outcome){
    defenseCounts[outcome] = (defenseCounts[outcome]||0) + 1;
  }
  // Deep-copies the running totals so the caller (18-battle-sims-combat.js)
  // can stamp a snapshot at each round boundary - lets the UI (Damage
  // Breakdown panel) update progressively as the log reveals round by
  // round instead of only once at the very end. Cheap: combatStats is a
  // small flat object, at most a few dozen keys even in a long fight.
  function snapshotCombatStats(){
    return {
      totalDmg: combatStats.totalDmg,
      byCategory: Object.assign({}, combatStats.byCategory),
      byEffect: Object.fromEntries(Object.entries(combatStats.byEffect).map(([k,v]) => [k, { dmg: v.dmg, hits: v.hits }])),
      statusCounts: Object.assign({}, statusCounts),
      defenseCounts: Object.assign({}, defenseCounts)
    };
  }

  function procRoll(effectId){
    const bonus = hasM('TIME DILATION') ? DOT.timeDilationProcChanceBonus : 0;
    let loopBonus = 0;
    if(hasM('INFINITE LOOP') && effectId && currentPlayerStatusRef){
      if(!currentPlayerStatusRef.infiniteLoopBonus) currentPlayerStatusRef.infiniteLoopBonus = {};
      loopBonus = currentPlayerStatusRef.infiniteLoopBonus[effectId] || 0;
    }
    const chance = DOT.LEGENDARY_BASE_PROC_CHANCE + bonus + loopBonus;
    const success = Math.random()*100 < chance;
    if(success && hasM('INFINITE LOOP') && effectId && currentPlayerStatusRef){
      // Uses the currently ACTIVE legendary set, not the real player's
      // equippedLegendaryNames - identical in PvE (they're the same
      // Set there) but necessary in PvP, where the acting combatant
      // might be the opponent, not the local player.
      activeLegendaryNames.forEach(id => {
        if(id !== effectId){
          currentPlayerStatusRef.infiniteLoopBonus[id] = (currentPlayerStatusRef.infiniteLoopBonus[id]||0) + 5;
        }
      });
    }
    if(success && hasL('HOT PURSUIT') && currentPlayerStatusRef){
      currentPlayerStatusRef.hotPursuitBonus = min(DOT.hotPursuitBonusCap, (currentPlayerStatusRef.hotPursuitBonus||0) + DOT.hotPursuitBonusPerProc);
    }
    return success;
  }

  const SHADOW_ECHO_EFFECTS = new Set(['SHADOWSTEP','NIGHTFALL']);
  const SPELL_BASED_ECHO_EFFECTS = new Set(['SHATTER','INFERNO','ICE ARMOR','SPELL SURGE','ICE LANCE',
    'GLACIAL STEP','ARCANE POWER','DEEP FREEZE','SCORCH','DECAY','ICE NOVA','METEOR CORE','VENOM SURGE',
    'ARCANE ECHO','SPELLCHAIN','FROZEN WALL','SHATTER STRIKE','THUNDERCALL','SHOCK OVERCHARGE','OVERCHARGE',
    'STATIC','TEMPEST','STORMBLADE','VOLTAIC TOUCH','MIASMA','BILE TOUCH','NIGHTFALL','AMBUSH','VOID STRIKE']);
  // Overload: CONFIRMED (user) to apply to EVERY Legendary effect, not
  // just burst-damage ones - echoRepeats() is called from every effect
  // block in performAttack() below, not just the original 9 burst effects.
  function echoRepeats(effectId){
    let mult = 1;
    if(hasM('OVERLOAD')) mult *= 2;
    // Reflection (Mythic): "20% szansy na echo" - a PROBABILISTIC
    // version of Overload's guaranteed double-trigger, rolled fresh each
    // time an effect fires (same "does this proc echo" slot Overload/
    // Shadow Echo/Arcane Echo already occupy here).
    if(hasM('REFLECTION') && Math.random()*100 < 20) mult *= 2;
    if(hasL('SHADOW ECHO') && SHADOW_ECHO_EFFECTS.has(effectId)) mult *= 2;
    if(hasL('ARCANE ECHO') && SPELL_BASED_ECHO_EFFECTS.has(effectId)) mult *= 2;
    return mult;
  }

  // ---- Arena V2 PvP helpers (tracker.md "PvP / Arena" findings) ----
  // Freeze duration IS scaled by depth in PvP (unlike Stun, which the
  // game explicitly exempts via a pvpTarget check) - at the fixed Arena
  // depth (10000) this multiplier is a confirmed 0.4.
  function pvpFreezeDurationMult(){
    const { ARENA_V2_FREEZE_DEPTH_START: start, ARENA_V2_FREEZE_DEPTH_SPAN: span, ARENA_V2_FREEZE_MAX_REDUCTION: maxR, ARENA_V2_DEPTH: depth } = DOT;
    if(depth <= start) return 1;
    return 1 - maxR * min(1, (depth - start) / span);
  }

  // Runs fn() echoRepeats(effectId) times (Overload×2 always, Shadow/
  // Arcane Echo ×2 conditionally). Wraps proc-triggered effect logic so
  // Overload's confirmed "every Legendary echoes" scope is centralized
  // in one place instead of hand-added to each of the 74 effect blocks
  // individually. NOT used for passive/always-on effects with no discrete
  // "trigger" moment (e.g. Precision's flat crit damage bonus, Thorns
  // Mastery reflect) - those aren't things that make sense to "run twice."
  function triggerLegendaryEffect(effectId, fn){
    const repeats = echoRepeats(effectId);
    for(let i=0; i<repeats; i++) fn(i);
  }

  function grantBarrier(p, amount){
    let boosted = amount;
    if(p.mastery.holy>0){
      boosted = round(amount * (1 + min(35, (p.mastery.holy/8000)*100)/100));
    }
    const maxBarrier = max(0, round(p.maxHp * DOT.barrierMaxHpRatio));
    const room = maxBarrier - (p.status.barrier||0);
    const applied = min(max(0,boosted), max(0,room));
    if(applied>0){
      p.status.barrier = (p.status.barrier||0) + applied;
      if(!hasM('UNBREAKABLE')) p.status.barrierExpiry = DOT.BARRIER_EXPIRY_TURNS;
    }
    return applied;
  }

  function calcShatterDamage(p, triggeredByCrit, e){
    const base = max(1, round(DOT.frostShatterBase * (1+p.sp/100) * (1+p.mastery.frost/100)));
    // Precision: CONFIRMED (Glossary) to apply its crit damage bonus to
    // Shatter when the swing crits, not just the base attack - was
    // missing here, base attack was the only place it applied before.
    const effCritDamage = p.critDamage + (hasL('PRECISION') ? DOT.precisionCritDamageBonus : 0);
    const mult = triggeredByCrit ? effCritDamage/100 : 1;
    let dmg = round(base * mult * genesisMult());
    if(e.status._nextShatterDouble){ dmg *= 2; e.status._nextShatterDouble = false; }
    dmg = round(dmg * DOT.frostShatterDamageScale);
    return dmg;
  }

  window.__battleSimsEngine = {
    refreshEquippedEffectSets, hasL, hasM, genesisMult, readPlayerStats, readEnemy, readCombatantFromItemsList, calcDamage, resistForCategory,
    freshPlayerStatus, freshEnemyStatus, DOT, applyResist, isFrostMarked,
    applyBurnTick, applyPoisonTick, applyBleedTick, applyShockTick,
    logEntry, resetCombatStats, trackDmg, procRoll, echoRepeats, triggerLegendaryEffect, grantBarrier, calcShatterDamage,
    getCombatLog: () => combatLog, getCombatStats: () => Object.assign({}, combatStats, { statusCounts, defenseCounts }),
    snapshotCombatStats, trackStatus, trackDefense,
    setCurrentPlayerStatusRef: (s) => { currentPlayerStatusRef = s; },
    setCurrentRound: (r) => { currentRoundRef = r; },
    // ---- PvP additions ----
    buildEffectSetsFromItems, setActiveEffects, tryIronWillNegate,
    applyHeal, arenaHealDampenMult, pvpFreezeDurationMult,
    PLAYER_BASE_SPEED
  };

})();
