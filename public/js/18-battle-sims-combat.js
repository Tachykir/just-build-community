// =========================================================
// BATTLE SIMULATIONS - ATTACK LOOP
// =========================================================
// The actual round-by-round fight, built on top of the data/formula
// helpers in 17-battle-sims-engine.js (window.__battleSimsEngine).
// Wires into runFight()/runCalculateDpr() in 16-battle-sims-enemy.js.

(function(){
  const E = window.__battleSimsEngine;
  const { hasL, hasM, genesisMult, calcDamage, resistForCategory, applyResist,
    freshPlayerStatus, freshEnemyStatus, DOT, isFrostMarked,
    applyBurnTick, applyPoisonTick, applyBleedTick, applyShockTick,
    logEntry, resetCombatStats, trackDmg, procRoll, triggerLegendaryEffect,
    grantBarrier, calcShatterDamage, getCombatLog, getCombatStats, snapshotCombatStats,
    trackStatus, trackDefense,
    setCurrentPlayerStatusRef, setCurrentRound,
    buildEffectSetsFromItems, setActiveEffects, tryIronWillNegate,
    applyHeal, pvpFreezeDurationMult, PLAYER_BASE_SPEED } = E;
  const round = Math.round, max = Math.max, min = Math.min;

  const MAX_ROUNDS = 20;
  const PVP_MAX_ROUNDS = DOT.ARENA_V2_MAX_ROUNDS;

  // ---- Execute range / threshold helpers ----
  function execThreshold(p){
    const execMasteryBonus = min(0.15, (p.masteryChance.execute||0)/200); // execute mastery % → up to +15pp, scaled down from its own 0-30 range
    return DOT.EXECUTE_THRESHOLD_BASE + execMasteryBonus + (hasL('DEATH MARK') ? DOT.deathMarkExecuteThresholdBonus : 0);
  }
  function inExecRange(p, e){
    return (e.hp/e.maxHp) <= execThreshold(p) || (hasM('APEX PREDATOR') && (e.hp/e.maxHp) <= (p.hp/p.maxHp));
  }

  // ---- One full attack action (one "turn" of the player's) ----
  // pvpCtx (PvP only): { defender: {legendary, mythic}, defenderLabel,
  // attackerLabel, isPvp }. When present, the base auto-attack hit is
  // routed through the DEFENDER's own dodge/Block/Barrier/Thorns/
  // Retribution/Last Stand (resolveDefendedHit(), same mitigation a PvE
  // enemy's swing already gives the player) before any of this
  // attacker's elemental/burst procs run. Left undefined for every PvE
  // call site - behavior there is byte-for-byte unchanged from before
  // PvP existed (defender always just eats the raw hit, exactly like a
  // depth/dummy enemy always has).
  function performAttack(p, e, pvpCtx){
    let strikes = 1;
    if(hasM('FIRST BLOOD') && p.status.attackCount===0) strikes = 2;
    if(p.status.attackCount%4===0 && hasM('TEMPORAL LOOP')) strikes = 2;

    const preInExecRange = inExecRange(p, e);
    const flurryAsBonus = (hasL('FLURRY') && preInExecRange) ? DOT.flurryExecuteAsBonus : 0;
    const totalAttackSpeed = p.attackSpeed + (p.status.relentlessBonus||0) + bleedAttackSpeedBonus(p, e) + flurryAsBonus;
    const asRoll = totalAttackSpeed>0 && Math.random()*100 < min(50, totalAttackSpeed);
    if(asRoll) strikes = max(strikes, 2);
    if(asRoll && hasL('FLURRY') && preInExecRange) strikes = max(strikes, 3);

    for(let s=0; s<strikes && e.hp>0; s++){
      p.status.attackCount += 1;
      if(hasM('RELENTLESS')) p.status.relentlessBonus = (p.status.relentlessBonus||0) + 2;
      if(hasL('STORMBLADE') && e.status.shock){
        e.status.shockSurgeBonus = min(DOT.shockSurgeCap, (e.status.shockSurgeBonus||0)+1);
      }
      if(hasL('HELLFIRE')){
        p.status.hellfireBonus = min(DOT.hellfireBonusCap, (p.status.hellfireBonus||0) + DOT.hellfireBonusPerAttack);
      }
      if((p.status.adrenalineTurns||0) > 0) p.status.adrenalineTurns -= 1;

      // Spell Surge (Legendary): each landed strike has a chance to
      // stack +2.5% of your BASE Spell Power (captured once, at combat
      // start, in p.status._spellSurgeBaseSp), up to 15 stacks
      // (+37.5% Spell Power by the end of a long fight). Uses the same
      // base proc-chance roll (procRoll) every other passive stacking
      // Legendary in this file uses (Hellfire, Hot Pursuit, etc.).
      if(hasL('SPELL SURGE') && (p.status.spellSurgeStacks||0) < DOT.spellSurgeStackCap && procRoll('SPELL SURGE')){
        p.status.spellSurgeStacks = (p.status.spellSurgeStacks||0) + 1;
        const base = p.status._spellSurgeBaseSp!=null ? p.status._spellSurgeBaseSp : p.sp;
        const gain = base * DOT.spellSurgePctPerProc/100 * genesisMult();
        p.status.spellSurgeSpBonus = (p.status.spellSurgeSpBonus||0) + gain;
        p.sp += gain;
      }

      // Blood Magic (Legendary): flat +3 temp Attack Power per proc,
      // shares the same tempAttackPower pool Bloodlust (Bleed section,
      // below) also feeds - both convert into extra Attack Power on the
      // base hit, see effAp/effAttack just below.
      if(hasL('BLOOD MAGIC') && procRoll('BLOOD MAGIC')){
        p.status.tempAttackPower = (p.status.tempAttackPower||0) + DOT.bloodMagicTempApPerProc * genesisMult();
      }

      const effCrit = effectiveCritChance(p, e);
      let isCrit = (hasM('FIRST BLOOD') && p.status.attackCount===1) || Math.random()*100 < effCrit;
      // BUGFIX: p.status.tempAttackPower (Bloodlust / Blood Magic) was
      // being accumulated all fight but never actually added to any
      // damage formula - a fully dead stat. It converts 1:1 into Attack
      // the same way gear Attack Power does (attackFromPowers() in
      // 04-equipment-slots.js adds Attack Power straight onto Attack),
      // so it's added here onto the base hit, and onto p.ap (effAp)
      // below for the AP-scaling proc formulas (Ice Lance, Bleed tick
      // base, Bloodlust's own gain/cap).
      const tempAp = p.status.tempAttackPower||0;
      const effAp = p.ap + tempAp;
      let dmg = calcDamage(p.attack + tempAp, e.def, false);
      let critMult = isCrit ? (p.critDamage + (hasL('PRECISION')?DOT.precisionCritDamageBonus:0))/100 : 1;
      dmg = round(dmg*critMult);
      const bleedAutoMult = bleedAutoDamageMult(e);
      if(bleedAutoMult !== 1) dmg = round(dmg * bleedAutoMult);
      if(hasL('WARDBREAKER') && e.status.barrier>0) dmg = round(dmg * DOT.wardbreakerBarrierDmgMult);

      // Execute Crit / Finisher (confirmed: Finisher uses SEPARATE in/out values, not one flat 1.35)
      if(hasL('EXECUTE') && isCrit){
        const rangeNow = inExecRange(p, e);
        dmg = round(dmg * (rangeNow ? DOT.executeCritInRangeMult : DOT.executeCritOutOfRangeMult) * genesisMult());
      }
      const finisherRange = (e.hp/e.maxHp) <= 0.38;
      if(hasL('FINISHER') && finisherRange){
        const rangeNow = inExecRange(p, e);
        dmg = round(dmg * (rangeNow ? DOT.executeFinisherInRangeMult : DOT.executeFinisherOutOfRangeMult) * genesisMult());
      }
      if(hasL('COUP DE GRACE') && !p.status.coupDeGraceUsed && inExecRange(p,e)){
        p.status.coupDeGraceUsed = true;
        dmg = round(dmg * DOT.coupDeGraceMult * genesisMult());
        logEntry('⚔️ Coup de Grace!', 'crit');
      }

      dmg = max(1, dmg);

      // ---- Instant Execute (Overkill) ----
      if(!e.invulnerable && e.hp>0){
        const instantThreshold = hasL('OVERKILL') ? DOT.overkillExecuteHpThreshold : 0.2;
        if((e.hp/e.maxHp) <= instantThreshold){
          const execChance = min(30, p.masteryChance.execute||0);
          if(execChance>0 && Math.random()*100 < execChance){
            trackDmg('Attack','Instant Execute', e.hp);
            e.hp = 0;
            logEntry(`💀 INSTANT EXECUTE${hasL('OVERKILL')?' (Overkill)':''}!`, 'exec');
            break;
          }
        }
      }

      // PvP only: the base hit (not the elemental/burst procs below) is
      // mitigated by the DEFENDER's own dodge/Block/Barrier/Thorns/
      // Retribution/Last Stand - see resolveDefendedHit(). Switches the
      // active hasL()/hasM() context to the defender for the duration of
      // that resolution, then restores the attacker's context for every
      // proc below (Shatter, Ambush, DoT applies, etc. all belong to the
      // attacker). PvE keeps the old unmitigated behavior exactly.
      if(pvpCtx){
        setActiveEffects(pvpCtx.defender.legendary, pvpCtx.defender.mythic);
        dmg = resolveDefendedHit(e, p, dmg, isCrit, pvpCtx.defenderLabel, pvpCtx.attackerLabel);
        setActiveEffects(pvpCtx.attacker.legendary, pvpCtx.attacker.mythic);
        trackDmg('Attack','Attack', dmg);
        // No extra logEntry here - resolveDefendedHit() already logged
        // the outcome (dodge / block-mitigated hit / full hit), unlike
        // the plain PvE branch below where nothing has logged yet.
      } else {
        e.hp = max(0, e.hp - dmg);
        trackDmg('Attack','Attack', dmg);
        logEntry(`Hit for <b>${fmt(dmg)}</b>${isCrit?' (CRIT)':''}`, isCrit?'crit':null);
      }
      if(e.hp<=0) break;

      if(p.lifeSteal>0){
        const heal = max(1, round(dmg * p.lifeSteal/100));
        applyHeal(p, heal, !!pvpCtx);
      }
      // Leech (Legendary): heals a flat % of your own max HP on crit
      // independent of, and stacks with, Life Steal above (Life Steal
      // scales off damage dealt, Leech is a flat HP% regardless of hit size).
      if(hasL('LEECH') && isCrit){
        const heal = max(1, round(p.maxHp * DOT.leechHealMaxHpPct * genesisMult()));
        applyHeal(p, heal, !!pvpCtx);
      }

      // Precision's crit damage bonus for Ignite (Burn tick) and Hemorrhage
      // (Bleed tick) is applied inline where those ticks actually run
      // endOfRoundTicks() below, and inside calcShatterDamage() for Shatter.

      // ---- Frost: Shatter ----
      // BUGFIX: this block used to trigger for ANY player who Froze/
      // Brittled the enemy, with no check that they actually own the
      // Shatter Legendary (Bone King's Crown) - the opposite problem
      // from most of the audit's "dead chip" findings: here the effect
      // fired for everyone, whether or not the item was equipped.
      // Shatter Strike alone (without base Shatter) force-triggers
      // Shatter on crit per its own tooltip, so it's kept as an
      // independent OR condition, not folded into hasL('SHATTER').
      if(isFrostMarked(e.status) && (hasL('SHATTER') || hasL('SHATTER STRIKE'))){
        const shatterChance = min(100, p.critChance * genesisMult());
        const shatterRolls = (hasL('SHATTER STRIKE') && isCrit) || Math.random()*100 < shatterChance;
        if(shatterRolls){
          triggerLegendaryEffect('SHATTER', () => {
            const shatterDmg = calcShatterDamage(p, isCrit, e);
            e.hp = max(0, e.hp - shatterDmg);
            trackDmg('Frost','Shatter', shatterDmg);
            logEntry(`❄️ Shatter: <b>${fmt(shatterDmg)}</b>`, 'crit');
          });
          if(hasM('ABSOLUTE ZERO') && e.status.freeze){
            e.status.freeze = null;
            e.status.brittle = { turnsRemaining: 2 };
            trackStatus('Brittle');
          }
        }
      }
      // ---- Ice Lance ----
      if(hasL('ICE LANCE') && isCrit && isFrostMarked(e.status)){
        triggerLegendaryEffect('ICE LANCE', () => {
          let iceLanceDmg = round(effAp * DOT.iceLanceAttackPowerPct * genesisMult());
          iceLanceDmg = calcDamage(iceLanceDmg, e.def, false);
          e.hp = max(0, e.hp - iceLanceDmg);
          trackDmg('Frost','Ice Lance', iceLanceDmg);
          logEntry(`🧊 Ice Lance: <b>${fmt(iceLanceDmg)}</b>`, 'crit');
        });
      }

      // ---- Freeze / Brittle apply (Frost Mastery) ----
      if(Math.random()*100 < (p.masteryChance.frost||0)){
        let duration = 1 + (hasL('DEEP FREEZE')?1:0);
        // Arena V2: Freeze duration (unlike Stun, which is explicitly
        // exempted) IS scaled down in PvP - confirmed 0.4× at the fixed
        // Arena depth (10000).
        if(pvpCtx) duration = max(1, Math.round(duration * pvpFreezeDurationMult()));
        e.status.freeze = { turnsRemaining: duration, _freshThisRound: true };
        e.status.freezeApplications = (e.status.freezeApplications||0) + 1;
        if(hasL('ICE NOVA') && e.status.freezeApplications>=5){
          e.status._nextShatterDouble = true;
          e.status.freezeApplications = 0;
        }
        logEntry('🧊 Freeze applied', null);
        trackStatus('Freeze');
        if(hasL('ICE ARMOR')){
          triggerLegendaryEffect('ICE ARMOR', () => {
            const barrier = max(1, round(p.maxHp * DOT.iceArmorBarrierMaxHpPct * genesisMult()));
            trackDmg('Barrier','Ice Armor', grantBarrier(p, barrier));
          });
        }
        if(hasL('FROZEN WALL')){
          triggerLegendaryEffect('FROZEN WALL', () => {
            const barrier = max(1, round(p.maxHp * DOT.frozenWallBarrierMaxHpPct * genesisMult()));
            trackDmg('Barrier','Frozen Wall', grantBarrier(p, barrier));
          });
        }
      }

      // ---- Shadow: Ambush / Void Strike / Nightfall / Aftermath / Veilwalk ----
      const enemyStunnedNow = !!(e.status.stun && e.status.stun.turnsRemaining>0);
      if(hasL('AMBUSH') && isCrit && enemyStunnedNow && !e.status.ambushUsedThisStun){
        e.status.ambushUsedThisStun = true;
        triggerLegendaryEffect('AMBUSH', () => {
          let ambushDmg = round(DOT.ambushBurstBase * (1+p.ap/100) * (1+max(0,p.mastery.shadow)/100) * (p.critDamage/100));
          ambushDmg = round(ambushDmg * genesisMult());
          if(hasL('SHADOW ECHO')) ambushDmg = round(ambushDmg * DOT.shadowEchoBurstMult);
          ambushDmg = max(1, ambushDmg);
          e.hp = max(0, e.hp - ambushDmg);
          trackDmg('Shadow','Ambush', ambushDmg);
          logEntry(`🗡️ Ambush: <b>${fmt(ambushDmg)}</b>`, 'crit');
        });
      }
      const shadowStunProc = Math.random()*100 < (p.masteryChance.shadow||0);
      const nightfallProc = hasL('NIGHTFALL') && procRoll('NIGHTFALL') && (Math.random()*100 < (DOT.nightfallLuckyStunChance + (hasM('TIME DILATION')?DOT.timeDilationProcChanceBonus:0)));
      let freshStun = false;
      if(shadowStunProc || nightfallProc){
        e.status.stun = { turnsRemaining: 1 };
        e.status.ambushUsedThisStun = false;
        freshStun = true;
        logEntry('💫 Stun applied', null);
        trackStatus('Stun');
      }
      // Veilwalk: CONFIRMED (Task_code.js + user) - fires on EVERY Stun
      // apply, independent of Void Strike (was previously nested inside
      // Void Strike's own block - that was the bug).
      if(freshStun && hasL('VEILWALK')){
        const cleared = [];
        ['burn','poison','bleed','shock','freeze','stun','dazed'].forEach(k => {
          if(k!=='stun' && p.status[k]){ p.status[k]=null; cleared.push(k); }
        });
        if(cleared.length>0) logEntry(`✨ Veilwalk cleanses: ${cleared.join(', ')}`, null);
      }
      if(freshStun && hasL('VOID STRIKE') && procRoll('VOID STRIKE')){
        triggerLegendaryEffect('VOID STRIKE', () => {
          let voidDmg = round(DOT.voidStrikeBase * (1+p.sp/100) * (1+max(0,p.mastery.shadow)/100));
          voidDmg = round(voidDmg * genesisMult());
          if(hasL('SHADOW ECHO')) voidDmg = round(voidDmg * DOT.shadowEchoBurstMult);
          voidDmg = max(1, voidDmg);
          e.hp = max(0, e.hp - voidDmg);
          trackDmg('Shadow','Void Strike', voidDmg);
          logEntry(`🌀 Void Strike: <b>${fmt(voidDmg)}</b>`, 'crit');
        });
      }

      // ---- Burn apply (Fire Mastery) ----
      if(Math.random()*100 < (p.masteryChance.burn||0)){
        const base = max(1, round(DOT.burnTickBase*(1+p.sp/100)*(1+p.mastery.burn/100)));
        e.status.burn = e.status.burn || { turnsRemaining: DOT.BURN_DURATION, tickDamage:0, rampPct:0, heat:0 };
        e.status.burn.tickDamage = max(e.status.burn.tickDamage, base);
        e.status.burn.turnsRemaining = DOT.BURN_DURATION;
        if(hasL('METEOR CORE')){
          e.status.burn.tickDamage = round(e.status.burn.tickDamage * 1.6);
          e.status.burn.rampPct = max(e.status.burn.rampPct||0, 12);
        }
        logEntry('🔥 Burn applied', null);
        trackStatus('Burn');
      }

      // ---- Spellchain (unconfirmed mechanic, kept as-is per earlier audit) ----
      if(hasL('SPELLCHAIN') && procRoll('SPELLCHAIN')){
        if(!e.status.burn){
          const base = max(1, round(DOT.burnTickBase*(1+p.sp/100)*(1+p.mastery.burn/100)));
          e.status.burn = { turnsRemaining: DOT.BURN_DURATION, tickDamage: base, rampPct:0, heat:0 };
        } else {
          e.status.burn.turnsRemaining = DOT.BURN_DURATION;
        }
        logEntry('⛓️ Spellchain: Burn applied/refreshed', null);
        if(Math.random()*100 < 25){
          e.status.burn.turnsRemaining = DOT.BURN_DURATION;
          logEntry('⛓️ Spellchain echo', null);
        }
      }

      // ---- Poison apply (Poison Mastery) ----
      if(Math.random()*100 < (p.masteryChance.poison||0)){
        if(!e.status.poison) e.status.poison = { turnsRemaining: DOT.POISON_DURATION, stacks:0, basePerStack:0, decayRamp:0 };
        const cap = hasL('DEADLY TOXIN') ? DOT.poisonDeadlyToxinStackCap : DOT.poisonApplyStackCap;
        const stackGain = hasL('DEADLY TOXIN') ? 2 : 1; // CONFIRMED: Deadly Toxin adds 2 stacks/proc, not just a higher cap
        e.status.poison.stacks = min(cap, e.status.poison.stacks + stackGain);
        e.status.poison.basePerStack = max(1, round(DOT.poisonTickBase*(1+p.sp/160)*(1+p.mastery.poison/180)));
        e.status.poison.turnsRemaining = hasL('TOXIC') ? 10 : DOT.POISON_DURATION;
        logEntry('☠️ Poison applied', null);
        trackStatus('Poison');
      }
      // Lacerate secondary mechanic: CONFIRMED - separate from its own
      // apply roll, ANY hit against an already-Bleeding target adds +1
      // stack ABOVE the normal cap.
      if(hasL('LACERATE') && e.status.bleed){
        e.status.bleed.stacks = e.status.bleed.stacks + 1; // no cap here, confirmed
      }
      // ---- Bleed apply (Bleed Mastery) ----
      if(hasL('LACERATE') || Math.random()*100 < (p.masteryChance.bleed||0)){
        if(!e.status.bleed) e.status.bleed = { turnsRemaining: DOT.BLEED_DURATION, stacks:0, damagePerStack:0 };
        e.status.bleed.stacks = min(DOT.bleedApplyStackCap, e.status.bleed.stacks+1);
        e.status.bleed.damagePerStack = max(1, round(DOT.bleedTickBase*(1+p.ap/100)*(1+p.mastery.bleed/100)));
        e.status.bleed.turnsRemaining = DOT.BLEED_DURATION;
        logEntry('🩸 Bleed applied', null);
        trackStatus('Bleed');
        if(hasL('ADRENALINE')){
          p.status.adrenalineTurns = DOT.bleedAdrenalineTurns;
          p.status.adrenalineAsBonus = DOT.bleedAdrenalineAsBonus;
        }
      }
      if(hasL('BLOODLUST') && e.status.bleed){
        const gain = max(1, round(p.ap * DOT.bleedBloodlustApPerHitPct/100 * genesisMult()));
        const cap = max(1, round(p.ap * DOT.bleedBloodlustApCapPct/100));
        p.status.tempAttackPower = min(cap, (p.status.tempAttackPower||0) + gain);
      }

      // ---- Miasma / Bile Touch (silent procs, no roll) ----
      if(hasL('MIASMA')){
        if(hasL('SHADOWSTEP')) p.status.luckyHitStacks = (p.status.luckyHitStacks||0) + 1;
        triggerLegendaryEffect('MIASMA', () => {
          if(!e.status.poison) e.status.poison = { turnsRemaining: DOT.POISON_DURATION, stacks:0, basePerStack:0, decayRamp:0 };
          e.status.poison.stacks = min(DOT.poisonApplyStackCap, e.status.poison.stacks+1);
          logEntry('🌫️ Miasma applies Poison stack', null);
        });
      }
      if(hasL('BILE TOUCH') && isCrit){
        if(hasL('SHADOWSTEP')) p.status.luckyHitStacks = (p.status.luckyHitStacks||0) + 1;
        triggerLegendaryEffect('BILE TOUCH', () => {
          if(e.status.poison){
            const bileDmg = max(1, round(e.status.poison.basePerStack * e.status.poison.stacks * 0.5 * genesisMult()));
            e.hp = max(0, e.hp - bileDmg);
            trackDmg('Poison','Bile Touch', bileDmg);
            logEntry(`🤢 Bile Touch: <b>${fmt(bileDmg)}</b>`, 'crit');
          }
        });
      }

      // ---- Lightning apply + procs ----
      if(Math.random()*100 < (p.masteryChance.lightning||0)){
        const newTick = max(1, round(DOT.shockTickBase*(1+p.sp/100)*(1+p.mastery.lightning/100)));
        e.status.shock = e.status.shock || { turnsRemaining: DOT.SHOCK_DURATION, stacks:0, tickDamage:0, rampPct:0 };
        e.status.shock.stacks = min(5, e.status.shock.stacks+1);
        e.status.shock.tickDamage = max(e.status.shock.tickDamage, newTick);
        e.status.shock.turnsRemaining = DOT.SHOCK_DURATION;
        logEntry('⚡ Shock applied', null);
        trackStatus('Shock');
      }
      if(hasL('THUNDERCALL') && isCrit && procRoll('THUNDERCALL')){
        triggerLegendaryEffect('THUNDERCALL', () => {
          const tcDmg = max(1, round(DOT.shockTickBase*2*(1+p.sp/100)*genesisMult()));
          e.hp = max(0, e.hp - tcDmg);
          trackDmg('Lightning','Thundercall', tcDmg);
          logEntry(`⚡ Thundercall: <b>${fmt(tcDmg)}</b>`, 'crit');
        });
      }
      if(hasL('SHOCK OVERCHARGE') && isCrit && procRoll('SHOCK OVERCHARGE') && e.status.shock){
        triggerLegendaryEffect('SHOCK OVERCHARGE', () => {
          const socDmg = max(1, round(DOT.shockTickBase*(1+e.status.shockSurgeBonus*DOT.shockProcBonusPerStack/100)*genesisMult()));
          e.hp = max(0, e.hp - socDmg);
          trackDmg('Lightning','Shock Overcharge', socDmg);
          logEntry(`⚡ Shock Overcharge: <b>${fmt(socDmg)}</b>`, 'crit');
        });
      }
      if(hasL('VOLTAIC TOUCH') && isCrit && e.status.shock && procRoll('VOLTAIC TOUCH')){
        triggerLegendaryEffect('VOLTAIC TOUCH', () => {
          const vDmg = max(1, round(e.status.shock.tickDamage * (1+DOT.voltaicTouchProcBonus) * genesisMult()));
          e.hp = max(0, e.hp - vDmg);
          trackDmg('Lightning','Voltaic Touch', vDmg);
          logEntry(`⚡ Voltaic Touch: <b>${fmt(vDmg)}</b>`, 'crit');
        });
      }

      // ---- Arcane Power ----
      if(hasL('ARCANE POWER') && procRoll('ARCANE POWER')){
        triggerLegendaryEffect('ARCANE POWER', () => {
          if(!e.status.burn){
            const base = max(1, round(DOT.burnTickBase*(1+p.sp/100)*(1+p.mastery.burn/100)));
            e.status.burn = { turnsRemaining: DOT.BURN_DURATION, tickDamage: base, rampPct:0, heat:0 };
          }
          if(!e.status.poison){
            const base = max(1, round(DOT.poisonTickBase*(1+p.sp/160)*(1+p.mastery.poison/180)));
            e.status.poison = { turnsRemaining: DOT.POISON_DURATION, stacks:1, basePerStack:base, decayRamp:0 };
          }
          if(!e.status.shock){
            const newTick = max(1, round(DOT.shockTickBase*(1+p.sp/100)*(1+p.mastery.lightning/100)));
            e.status.shock = { turnsRemaining: DOT.SHOCK_DURATION, stacks:1, tickDamage:newTick, rampPct:0 };
          }
          logEntry('🔮 Arcane Power: Burn+Poison+Shock applied', null);
        });
      }

      // ---- Holy: Lay on Hands / Divine Light / Beacon / Aegis ----
      if(hasL('LAY ON HANDS') && procRoll('LAY ON HANDS')){
        triggerLegendaryEffect('LAY ON HANDS', () => {
          let heal = max(1, round(p.maxHp * 0.05 * genesisMult()));
          if(hasL('BEACON')) heal = round(heal * (1+DOT.holyBeaconHealBonus));
          applyHeal(p, heal, !!pvpCtx);
          if(hasL('DIVINE LIGHT')){
            const barrier = min(round(p.maxHp*0.03), round(heal*0.5));
            trackDmg('Barrier','Divine Light', grantBarrier(p, max(0,barrier)));
          }
        });
      }

      // ---- Chaos Theory (Mythic) ----
      // NOT implemented in this pass: forcing a genuinely random equipped
      // Legendary to fire requires a per-effect dispatch table (74 entries)
      // that doesn't exist yet in this file - building it accurately for
      // every effect is a larger job than fits this integration pass.
      // Flagged here instead of faked with a no-op, per "poprawki mogą
      // przyjść później przy beta testach" - Chaos Theory currently has
      // no effect in the simulation; a player equipping it won't see
      // wrong numbers, just an effect that doesn't do anything yet.

      // ---- Retribution / Thorns (flat reflect) ----
      // Handled on the enemy's attack step (needs to know if a hit was
      // blocked), not here - see performEnemyAttack() below.
    }
  }

  function bleedAutoDamageMult(e){
    let mult = 1;
    const bleedStacks = e.status.bleed ? e.status.bleed.stacks : 0;
    if(bleedStacks>0){
      if(hasL('OPEN WOUNDS')) mult *= 1 + (bleedStacks * DOT.bleedOpenWoundsPctPerStack/100);
      if(hasL('SERRATED EDGE')) mult *= DOT.bleedSerratedAutoMult;
    }
    return mult;
  }
  function bleedAttackSpeedBonus(p, e){
    let bonus = 0;
    if(hasL('FRENZY') && e.status.bleed){
      bonus += min(DOT.bleedFrenzyAsCap, e.status.bleed.stacks * DOT.bleedFrenzyAsPerStack);
    }
    if(hasL('ADRENALINE') && (p.status.adrenalineTurns||0) > 0){
      bonus += p.status.adrenalineAsBonus||0;
    }
    return bonus;
  }
  function effectiveCritChance(p, e){
    let bonus = 0;
    if(hasL('HUNT FOCUS')){
      bonus += inExecRange(p,e) ? DOT.huntFocusCritBonus : DOT.huntFocusCritBonusOutOfRange;
    }
    if(hasM('APEX PREDATOR') && inExecRange(p,e)) bonus += DOT.apexPredatorCritBonus;
    return min(100, p.critChance + bonus);
  }
  function fmt(n){ return Math.round(n).toLocaleString('en-US'); }
  // ---- Shared defense resolution ----
  // Resolves ONE already-rolled incoming hit (rawDmg) against
  // `defender`'s own dodge/Block/Barrier/Thorns/Retribution/Last Stand/
  // Ironbound. Mutates defender.hp (and attacker.hp for Retribution/
  // Thorns reflect) and returns the FINAL damage actually applied to
  // defender.hp (0 if dodged, fully absorbed, or saved by Last Stand).
  // Shared by performEnemyAttack (PvE: the depth/dummy enemy's swing
  // defender is always the player) and performAttack's pvpCtx branch
  // (PvP: either combatant can be the defender). The caller is
  // responsible for making sure hasL()/hasM() are pointed at the
  // DEFENDER's own effect set before calling this (setActiveEffects)
  // every check in here is a defensive Legendary/Mythic that belongs to
  // whoever is getting hit, not whoever's swinging.
  function resolveDefendedHit(defender, attacker, rawDmg, isCrit, defenderLabel, attackerLabel){
    let dmg = rawDmg;
    let effectiveDodge = defender.dodge;
    if(hasL('EVASIVE FLOW')) effectiveDodge += (defender.status.evasiveFlowStacks||0) * DOT.evasiveFlowDodgePerStack;
    if(hasL('SHADOWSTEP')) effectiveDodge += (defender.status.luckyHitStacks||0) * DOT.shadowstepDodgePerLuckyHit;
    effectiveDodge = min(15, effectiveDodge); // dodgeChance.cap from STAT_FORMULAS
    const dodged = Math.random()*100 < effectiveDodge;
    if(dodged && hasL('EVASIVE FLOW')){
      defender.status.evasiveFlowStacks = min(DOT.evasiveFlowStackCap, (defender.status.evasiveFlowStacks||0)+1);
    }
    const blocked = !dodged && Math.random()*100 < min(35, defender.block);

    if(dodged){
      trackDefense('dodged');
      logEntry(`${defenderLabel} dodges ${attackerLabel}'s attack.`, 'miss');
      return 0;
    }
    if(blocked){
      trackDefense('blocked');
      dmg = round(dmg * 0.5);
      logEntry(`${defenderLabel} blocks ${attackerLabel}'s attack - <b>${fmt(dmg)}</b> gets through.`, null);
      if(hasL('RETRIBUTION') && defender.thornsReflect>0){
        attacker.hp = max(0, attacker.hp - defender.thornsReflect);
        trackDmg('Attack','Retribution (Thorns)', defender.thornsReflect);
        logEntry(`🔁 Retribution reflects <b>${fmt(defender.thornsReflect)}</b>`, null);
      }
      // Ironbound (Legendary): grants Barrier whenever you Block.
      if(hasL('IRONBOUND')){
        const barrier = max(1, round(defender.maxHp * DOT.ironboundBarrierMaxHpPct * genesisMult()));
        trackDmg('Barrier','Ironbound', grantBarrier(defender, barrier));
        logEntry(`🛡️ Ironbound: +${fmt(barrier)} Barrier`, null);
      }
    } else {
      trackDefense('hit');
      // Last Stand: lethal hit consumes Barrier instead of Health
      if(hasL('LAST STAND') && (dmg - defender.hp) > 0 && defender.status.barrier > 0){
        defender.status.barrier = 0;
        dmg = 0;
        logEntry('🩹 Last Stand absorbs a lethal blow!', 'crit');
      }
      if(defender.status.barrier > 0){
        const absorbed = min(defender.status.barrier, dmg);
        defender.status.barrier -= absorbed;
        dmg -= absorbed;
        if(hasL('BULWARK') && defender.status.barrier > 0) dmg = round(dmg * (1 - DOT.holyBulwarkDamageReduction));
        if(hasL('AEGIS') && absorbed > 0){
          const heal = max(1, round(absorbed * DOT.holyAegisHealMaxHpPct));
          applyHeal(defender, heal, !!defender._isPvp);
        }
        if(absorbed > 0) logEntry(`🛡️ Barrier absorbs <b>${fmt(absorbed)}</b>`, null);
      }
      defender.hp = max(0, defender.hp - dmg);
      logEntry(`${attackerLabel} hits ${defenderLabel} for <b>${fmt(dmg)}</b>${isCrit?' (CRIT)':''}`, isCrit?'crit':null);
      // Thorns (Legendary chip, distinct from Retribution): reflects a %
      // of any UNBLOCKED hit taken, scaled by Thorns Mastery flat reflect value.
      if(hasL('THORNS') && defender.thornsReflect > 0 && dmg > 0){
        const reflect = max(1, round(dmg * DOT.thornsReflectPct));
        attacker.hp = max(0, attacker.hp - reflect);
        trackDmg('Attack','Thorns', reflect);
        logEntry(`🌵 Thorns reflects <b>${fmt(reflect)}</b>`, null);
      }
    }
    return dmg;
  }

  // ---- Enemy's attack on the player ----
  // Depth/Dummy enemies in this app deal pure physical damage (no
  // elemental/status kit of their own - confirmed by scaleEnemyStat()
  // only producing health/attack/defense/speed, nothing else). Player
  // never gets Frozen/Stunned/etc. in this app's PvE model, matching the
  // old standalone tool's same asymmetric design. Thin wrapper around
  // resolveDefendedHit() now - hasL()/hasM() are already pointed at the
  // player's own (the only meaningful) context throughout a PvE fight,
  // so no context-switch is needed here.
  function performEnemyAttack(p, e){
    if(e.invulnerable) { logEntry(`${e.name} does not attack (invulnerable target).`, null); return; }
    let dmg = calcDamage(e.atk, p.effectiveDefense, false);
    const isCrit = Math.random()*100 < 5; // no confirmed enemy crit stat surfaced by this app's enemy model; 5% base placeholder
    if(isCrit) dmg = round(dmg * 1.5);
    resolveDefendedHit(p, e, dmg, isCrit, 'You', e.name);
  }

  // ---- End-of-round DoT ticks + status decrements ----
  function endOfRoundTicks(p, e, isPvp){
    if(e.hp<=0) return;
    const effCrit = effectiveCritChance(p, e);
    const burnDmg = applyBurnTick(e.status, p, resistForCategory(e,'fire'), effCrit, p.critDamage + (hasL('PRECISION')?DOT.precisionCritDamageBonus:0), isPvp);
    if(burnDmg>0){ e.hp = max(0,e.hp-burnDmg); trackDmg('Burn','Burn',burnDmg); logEntry(`🔥 Burn tick: <b>${fmt(burnDmg)}</b>`, null); }
    if(e.hp<=0) return;
    const poisonDmg = applyPoisonTick(e.status, resistForCategory(e,'poison'));
    if(poisonDmg>0){ e.hp = max(0,e.hp-poisonDmg); trackDmg('Poison','Poison',poisonDmg); logEntry(`☠️ Poison tick: <b>${fmt(poisonDmg)}</b>`, null); }
    if(e.hp<=0) return;
    const bleedDmg = applyBleedTick(e.status, effCrit, p.critDamage + (hasL('PRECISION')?DOT.precisionCritDamageBonus:0), p, resistForCategory(e,'bleed'), isPvp);
    if(bleedDmg>0){ e.hp = max(0,e.hp-bleedDmg); trackDmg('Bleed','Bleed',bleedDmg); logEntry(`🩸 Bleed tick: <b>${fmt(bleedDmg)}</b>`, null); }
    if(e.hp<=0) return;
    const shockDmg = applyShockTick(e.status, resistForCategory(e,'lightning'));
    if(shockDmg>0){ e.hp = max(0,e.hp-shockDmg); trackDmg('Shock','Shock',shockDmg); logEntry(`⚡ Shock tick: <b>${fmt(shockDmg)}</b>`, null); }
    if(hasL('GLACIAL STEP') && isFrostMarked(e.status) && e.hp>0){
      let glacialDmg = round(18 * (1+p.sp/100) * (1+p.mastery.frost/100)); // frostShatterBase reused as glacial-step base per earlier audit note
      glacialDmg = max(1, round(glacialDmg * genesisMult()));
      glacialDmg = applyResist(glacialDmg, resistForCategory(e,'cold') - (e.status._scorchShred||0));
      e.hp = max(0, e.hp - glacialDmg);
      trackDmg('Frost','Glacial Step', glacialDmg);
      logEntry(`❄️ Glacial Step tick: <b>${fmt(glacialDmg)}</b>`, null);
    }

    if(e.status.freeze && !e.status.freeze._freshThisRound){
      e.status.freeze.turnsRemaining -= 1;
      if(e.status.freeze.turnsRemaining<=0) e.status.freeze = null;
    }
    if(e.status.brittle){
      e.status.brittle.turnsRemaining -= 1;
      if(e.status.brittle.turnsRemaining<=0) e.status.brittle = null;
    }
    if(e.status.freeze) e.status.freeze._freshThisRound = false;
    if(e.status.stun){
      e.status.stun.turnsRemaining -= 1;
      if(e.status.stun.turnsRemaining<=0){
        e.status.stun = null;
        if(hasL('AFTERMATH')){
          e.status.dazed = { turnsRemaining: DOT.aftermathDazedTurns };
          logEntry(`💫 Aftermath: target Dazed for ${DOT.aftermathDazedTurns} turns.`, null);
          trackStatus('Dazed');
        }
      }
    }
    if(e.status.dazed){
      e.status.dazed.turnsRemaining -= 1;
      if(e.status.dazed.turnsRemaining<=0) e.status.dazed = null;
    }
    if(e.status.freezeImmunityTurns>0) e.status.freezeImmunityTurns -= 1;

    if(p.status.barrier>0 && p.status.barrierExpiry!=null){
      p.status.barrierExpiry -= 1;
      if(p.status.barrierExpiry<=0){
        logEntry('🛡️ Your Barrier expires.', null);
        p.status.barrier = 0;
        p.status.barrierExpiry = null;
      }
    }
  }

  // =========================================================
  // FIGHT ORCHESTRATION
  // =========================================================
  // maxRounds: how many rounds this run is allowed to go before being
  // cut off as "not resolved" - driven by the Rounds picker
  // (3/6/10/20) in the UI, see selectedRounds in
  // 16-battle-sims-enemy.js. Falls back to the engine's own ceiling
  // (MAX_ROUNDS = 20) when not passed so any other/older call site
  // keeps working unchanged.
  function runFullFight(maxRounds){
    const roundLimit = maxRounds || MAX_ROUNDS;
    E.refreshEquippedEffectSets();
    resetCombatStats();

    const pStats = E.readPlayerStats();
    const eStats = E.readEnemy();
    if(!eStats) return { error: 'no-enemy' };

    const p = Object.assign({}, pStats, { status: freshPlayerStatus() });
    const e = Object.assign({}, eStats, { status: freshEnemyStatus() });
    setCurrentPlayerStatusRef(p.status);

    // Pre-combat Mythic setup
    if(hasM('COLOSSUS')) p.ap += round(p.maxHp * 0.02);
    if(hasM('ELEMENTAL ASCENSION')){
      // CONFIRMED (Task_code.js, exact register trace): Holy IS included
      // in the source sum (7 terms / 7), not excluded then added after.
      const sum = p.mastery.frost + p.mastery.burn + p.mastery.poison + p.mastery.lightning + p.mastery.bleed + p.mastery.shadow + (p.mastery.holy||0);
      const bonus = round(sum/7);
      p.mastery.frost+=bonus; p.mastery.burn+=bonus; p.mastery.poison+=bonus;
      p.mastery.lightning+=bonus; p.mastery.bleed+=bonus; p.mastery.shadow+=bonus; p.mastery.holy=(p.mastery.holy||0)+bonus;
    }
    if(hasL('SANCTUARY')){
      const barrier = max(1, round(p.maxHp * DOT.holySanctuaryBarrierMaxHpPct * genesisMult()));
      trackDmg('Barrier','Sanctuary', grantBarrier(p, barrier));
      logEntry(`🛡️ Sanctuary: +${fmt(barrier)} Barrier`, null);
    }
    if(hasL('CONSECRATION')){
      const barrier = max(1, round(p.maxHp * DOT.holyConsecrationBarrierMaxHpPct * genesisMult()));
      trackDmg('Barrier','Consecration', grantBarrier(p, barrier));
      logEntry(`🛡️ Consecration: +${fmt(barrier)} Barrier`, null);
    }

    logEntry(`Fight start - You (${fmt(p.hp)} HP) vs ${e.name} (${fmt(e.hp)} HP)`, 'round');

    let round_ = 0;
    let winner = null;
    // One cumulative-stats snapshot per round (index 0 = end of round 1,
    // etc.), stamped once the round's damage ticks are fully applied
    // lets the Damage Breakdown panel replay progressively alongside the
    // Combat Log instead of jumping straight to the final total.
    const roundStats = [];
    while(round_ < roundLimit && p.hp>0 && e.hp>0){
      round_++;
      setCurrentRound(round_);
      logEntry(`ROUND ${round_}`, 'round');

      const order = p.speed >= e.speed ? ['p','e'] : ['e','p'];
      for(const who of order){
        if(p.hp<=0 || e.hp<=0) break;
        if(who==='p') performAttack(p, e);
        else performEnemyAttack(p, e);
      }
      endOfRoundTicks(p, e);
      roundStats.push(snapshotCombatStats());

      if(p.hp<=0){ winner='enemy'; break; }
      if(e.hp<=0){ winner='player'; break; }
    }

    if(winner==='player') logEntry(`VICTORY - you defeat ${e.name} in round ${round_}`, 'win');
    else if(winner==='enemy') logEntry(`DEFEAT - ${e.name} defeats you in round ${round_}`, 'lose');
    else logEntry(`Fight not resolved within ${roundLimit} rounds.`, 'lose');

    return {
      winner, rounds: round_,
      playerHpRemaining: p.hp, playerMaxHp: p.maxHp,
      enemyHpRemaining: e.hp, enemyMaxHp: e.maxHp,
      log: getCombatLog(), stats: getCombatStats(), roundStats
    };
  }

  // =========================================================
  // PvP FIGHT ORCHESTRATION (Arena V2)
  // =========================================================
  // Two-sided fight between the local player's currently-equipped kit
  // and a picked opponent's Local/Community Build. Reuses every
  // existing effect-check (hasL/hasM), DoT tick, and mitigation
  // function unchanged - the only new machinery is:
  //  - each combatant gets a single MERGED status object (own buffs +
  //    afflictions received, see below) instead of the PvE model's two
  //    separate p.status/e.status shapes, since in PvP either side can
  //    both attack (own buffs) and defend (receive afflictions);
  //  - setActiveEffects() swaps which combatant's kit hasL()/hasM()
  //    currently see, right before whichever side is acting;
  //  - performAttack's pvpCtx argument routes the base auto-attack hit
  //    through the DEFENDER's own dodge/Block/Barrier/Thorns instead of
  //    landing unmitigated (see resolveDefendedHit()).
  function buildPvpCombatant(itemsList, label){
    const c = E.readCombatantFromItemsList(itemsList, label);
    // Merge freshPlayerStatus() (own buffs: barrier, attackCount,
    // hellfireBonus, tempAttackPower, spellSurgeStacks, ironWillUsed...)
    // and freshEnemyStatus() (afflictions received: burn/poison/bleed/
    // shock/freeze/brittle/stun/dazed...) into ONE object - the two
    // shapes don't share any field names, so this is safe and lets
    // every existing p.status.X / e.status.X access in this file work
    // unchanged regardless of whether this combatant is currently
    // attacking or defending.
    c.status = Object.assign(freshPlayerStatus(), freshEnemyStatus());
    c._isPvp = true;
    return c;
  }

  function runPvpFight(opponentItemsList, opponentName, maxRounds){
    const roundLimit = maxRounds || PVP_MAX_ROUNDS;
    resetCombatStats();

    const localItems = (typeof window.__getEquippedItemsList === 'function') ? window.__getEquippedItemsList() : [];
    const you = buildPvpCombatant(localItems, 'You');
    const foe = buildPvpCombatant(opponentItemsList || [], opponentName || 'Opponent');

    // Pre-combat Mythic setup, once per side, with that side's own kit
    // active - mirrors runFullFight()'s pre-combat block above exactly,
    // just run twice (once per combatant).
    [you, foe].forEach(side => {
      setActiveEffects(side.effectsRaw.legendary, side.effectsRaw.mythic);
      if(hasM('COLOSSUS')) side.ap += round(side.maxHp * 0.02);
      if(hasM('ELEMENTAL ASCENSION')){
        const sum = side.mastery.frost + side.mastery.burn + side.mastery.poison + side.mastery.lightning + side.mastery.bleed + side.mastery.shadow + (side.mastery.holy||0);
        const bonus = round(sum/7);
        side.mastery.frost+=bonus; side.mastery.burn+=bonus; side.mastery.poison+=bonus;
        side.mastery.lightning+=bonus; side.mastery.bleed+=bonus; side.mastery.shadow+=bonus; side.mastery.holy=(side.mastery.holy||0)+bonus;
      }
      if(hasL('SANCTUARY')){
        const barrier = max(1, round(side.maxHp * DOT.holySanctuaryBarrierMaxHpPct * genesisMult()));
        trackDmg('Barrier','Sanctuary', grantBarrier(side, barrier));
        logEntry(`🛡️ ${side.name}: Sanctuary +${fmt(barrier)} Barrier`, null);
      }
      if(hasL('CONSECRATION')){
        const barrier = max(1, round(side.maxHp * DOT.holyConsecrationBarrierMaxHpPct * genesisMult()));
        trackDmg('Barrier','Consecration', grantBarrier(side, barrier));
        logEntry(`🛡️ ${side.name}: Consecration +${fmt(barrier)} Barrier`, null);
      }
    });

    logEntry(`PvP fight start - You (${fmt(you.hp)} HP) vs ${foe.name} (${fmt(foe.hp)} HP)`, 'round');

    // Both sides always use the fixed PLAYER_BASE_SPEED (no Speed affix
    // exists in this game) - a genuine tie, every round. Rule #1
    // (confirmed): ties always resolve in favor of the LOCAL player.
    const order = you.speed >= foe.speed ? [you, foe] : [foe, you];

    function otherOf(side){ return side===you ? foe : you; }

    // Iron Will (Mythic) / turn-skip check - only meaningful in PvP,
    // where a combatant can actually be Frozen/Stunned by their
    // opponent (see the Iron Will comment in 17-battle-sims-engine.js).
    function attemptsTurn(side){
      setActiveEffects(side.effectsRaw.legendary, side.effectsRaw.mythic);
      const st = side.status;
      const frozen = st.freeze && st.freeze.turnsRemaining>0;
      const stunned = st.stun && st.stun.turnsRemaining>0;
      if(!frozen && !stunned) return true;
      if(tryIronWillNegate(st)){
        logEntry(`💪 ${side.name} shrugs off ${frozen?'Freeze':'Stun'} with Iron Will!`, null);
        return true;
      }
      logEntry(`${side.name} is ${frozen?'Frozen':'Stunned'} and cannot act.`, null);
      return false;
    }

    let round_ = 0;
    let winner = null;
    const roundStats = [];
    while(round_ < roundLimit && you.hp>0 && foe.hp>0){
      round_++;
      setCurrentRound(round_);
      logEntry(`ROUND ${round_}`, 'round');

      for(const mover of order){
        if(you.hp<=0 || foe.hp<=0) break;
        const target = otherOf(mover);
        if(!attemptsTurn(mover)) continue;
        setActiveEffects(mover.effectsRaw.legendary, mover.effectsRaw.mythic);
        // procRoll()'s Hot Pursuit / Infinite Loop bonus bookkeeping
        // reads/writes currentPlayerStatusRef - must point at whichever
        // combatant is acting THIS turn, same as setActiveEffects above,
        // or those two Legendaries silently no-op (or worse, write onto
        // a stale status object) for either side in PvP.
        setCurrentPlayerStatusRef(mover.status);
        const pvpCtx = {
          attacker: mover.effectsRaw, defender: target.effectsRaw,
          attackerLabel: mover.name, defenderLabel: target.name
        };
        performAttack(mover, target, pvpCtx);
      }

      // End-of-round ticks run once per DIRECTION so each side's own
      // ramps (Hellfire, Living Fire, Glacial Step, ...) and own Barrier
      // decay are read from the correct owner - see buildPvpCombatant().
      if(you.hp>0 && foe.hp>0){
        setActiveEffects(you.effectsRaw.legendary, you.effectsRaw.mythic);
        endOfRoundTicks(you, foe, true);
        if(foe.hp>0){
          setActiveEffects(foe.effectsRaw.legendary, foe.effectsRaw.mythic);
          endOfRoundTicks(foe, you, true);
        }
      }
      roundStats.push(snapshotCombatStats());

      if(you.hp<=0){ winner='foe'; break; }
      if(foe.hp<=0){ winner='you'; break; }
    }

    if(winner==='you') logEntry(`VICTORY - you defeat ${foe.name} in round ${round_}`, 'win');
    else if(winner==='foe') logEntry(`DEFEAT - ${foe.name} defeats you in round ${round_}`, 'lose');
    else logEntry(`Fight not resolved within ${roundLimit} rounds.`, 'lose');

    return {
      winner: winner==='you' ? 'player' : (winner==='foe' ? 'enemy' : null),
      rounds: round_,
      playerHpRemaining: you.hp, playerMaxHp: you.maxHp,
      enemyHpRemaining: foe.hp, enemyMaxHp: foe.maxHp,
      enemyName: foe.name,
      log: getCombatLog(), stats: getCombatStats(), roundStats
    };
  }

  window.__battleSimsCombat = { performAttack, performEnemyAttack, endOfRoundTicks, runFullFight, runPvpFight,
    execThreshold, inExecRange, bleedAutoDamageMult, bleedAttackSpeedBonus, effectiveCritChance, fmt };

})();
