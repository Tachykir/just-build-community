  // =========================== GLOSSARY DATA ===========================
  // The Glossary view is retired (the Wiki replaces it): this file stays as
  // read-only data for the craft form, effect tooltips and the Wiki seed
  // (server/wiki/build-seed.js). renderGlossary() does nothing without
  // #glossary-sections.
  const GLOSSARY_DATA = {
  // Ancient / Cursed / Fused Legendaries (OTA 1.0.10.35), Capstone (OTA 1.0.10.79): the game text
  // (summary) and how each one works, from the combat code.
  "variants": [
    {"effect": "GLACIER'S TOLL", "item": "Glacier's Toll", "element": "frost", "family": "ancient", "base": "Bone King's Crown", "summary": "Shatter no longer rolls on attacks. When Freeze or Brittle wears off, the enemy always Shatters — +25% damage per turn it stayed marked (max 3).", "mechanics": "Replaces Shatter: Shatter is no longer rolled when you attack. Instead, every time Freeze or Brittle ends on the enemy, it Shatters automatically. That Shatter deals +25% damage for each turn the enemy stayed Frozen or Brittle, up to 3 turns (+75%).", "combat": "On Freeze / Brittle ending: Shatter damage × (1 + 0.25 × min(3, turns the mark lasted)). No Shatter roll on attacks."},
    {"effect": "PERMAFROST WARD", "item": "Permafrost Ward", "element": "frost", "family": "ancient", "base": "Ice Shield", "summary": "Grants Barrier like Frozen Wall but never reflects. When Barrier absorbs a hit worth 8%+ of your max Health, the attacker becomes Brittle.", "mechanics": "Keeps Frozen Wall's Barrier, but the Barrier never reflects damage. When your Barrier absorbs a single hit worth at least 8% of your max Health, the attacker becomes Brittle.", "combat": "Frozen Wall reflect = 0. Hit absorbed by Barrier ≥ 8% of max Health → attacker Brittle."},
    {"effect": "BLACK ICE", "item": "Crown of Black Ice", "element": "frost", "family": "cursed", "base": "Bone King's Crown", "summary": "Shatter chance becomes your Critical Chance ×1.6. Cursed: every Shatter gives the enemy 2 extra turns of Freeze and Stun immunity.", "mechanics": "Keeps Shatter, but its proc chance is replaced by your Critical Chance × 1.6. Cursed: every Shatter gives the enemy 2 more turns of immunity to Freeze and Stun. Only one Cursed item can be equipped at a time.", "combat": "Shatter chance = min(100%, Crit Chance × 1.6). After each Shatter: enemy Freeze and Stun immunity +2 turns."},
    {"effect": "HOARFROST", "item": "Hoarfrost Band", "element": "frost", "family": "cursed", "base": "Frozen Band", "summary": "Freeze lasts two extra turns. Cursed: Frozen enemies take 40% less damage.", "mechanics": "Replaces Deep Freeze: Freeze lasts 2 turns longer. Cursed: everything you do to a Frozen enemy deals 40% less damage - attacks, procs and status ticks. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Freeze duration +2 turns. Enemy Frozen: attack, proc and tick damage × 0.6."},
    {"effect": "SANCTIFIED FROST", "item": "Sanctified Frostrobe", "element": "frost", "family": "fused", "base": "Frostwoven Robe", "summary": "Freeze still grants Barrier. While you have Barrier, Frost hits deal up to +25% damage (scales with the lower of Frost and Holy Mastery).", "mechanics": "Keeps Ice Armor (Freeze still grants Barrier). While you have Barrier, your Frost hits deal up to +25% damage; the bonus grows with the lower of your Frost and Holy Mastery, so both schools must be built to reach it.", "combat": "Barrier > 0: Frost proc damage × (1 + up to 0.25, scaled by min(Frost Mastery, Holy Mastery))."},
    {"effect": "STORMLANCE", "item": "Stormlance Fingers", "element": "frost", "family": "fused", "base": "Frozen Fingers", "summary": "Ice Lance also fires on critical hits against Shocked enemies, as Lightning damage (scales with the lower of Frost and Lightning Mastery).", "mechanics": "Keeps Ice Lance. In addition, a critical hit against a Shocked enemy fires Ice Lance as Lightning damage, scaled by the lower of your Frost and Lightning Mastery.", "combat": "Crit vs Shocked enemy: extra Ice Lance as Lightning damage, Mastery = min(Frost, Lightning)."},
    {"effect": "WILDFIRE", "item": "Crown of Wildfire", "element": "burn", "family": "ancient", "base": "Crown of Eternal Flame", "summary": "A fresh Burn starts at the full Inferno ramp, then loses 7% per tick. Re-applying refreshes the duration, not the ramp.", "mechanics": "Replaces Inferno: a fresh Burn starts at the full Inferno ramp instead of building up, then loses 7 percentage points of ramp with every tick. Re-applying Burn refreshes its duration, not the ramp - the burst is strongest right after a new Burn.", "combat": "New Burn: ramp = Inferno maximum; every Burn tick: ramp − 7. Re-apply: duration refreshed, ramp unchanged."},
    {"effect": "KINDLING", "item": "Kindling Gloves", "element": "burn", "family": "ancient", "base": "Gloves of Embers", "summary": "Burn ticks no longer roll to crit. Every 4th Burn tick is a guaranteed critical hit at double Critical Damage.", "mechanics": "Replaces Ignite: Burn ticks no longer roll to crit. Instead every 4th Burn tick is a guaranteed critical hit that uses double your Critical Damage.", "combat": "Burn tick n: n mod 4 = 0 → crit with Crit Damage × 2; other ticks never crit."},
    {"effect": "PYRE HEART", "item": "Pyre Heart", "element": "burn", "family": "cursed", "base": "Infernal Chestguard", "summary": "Burn deals +40% damage. Cursed: no Living Fire healing, and you cannot be healed while the enemy is Burning.", "mechanics": "Replaces Living Fire: your fire procs and Burn ticks deal +40% damage. Cursed: no Living Fire healing, and you cannot be healed at all while the enemy is Burning. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Fire proc and Burn tick damage × 1.4. Enemy Burning → all healing on you is blocked."},
    {"effect": "CINDERBRAND", "item": "Cinderbrand", "element": "burn", "family": "cursed", "base": "Infernal Blade", "summary": "Every attack ramps Burn twice as fast (cap 32%). Cursed: your attacks deal 25% less damage.", "mechanics": "Replaces Hellfire: every attack raises the Burn ramp twice as fast, up to 32%. Cursed: your attacks deal 25% less damage. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Burn ramp per attack × 2, cap 32%. Attack damage × 0.75."},
    {"effect": "STORMSCORCH", "item": "Stormscorch Ring", "element": "burn", "family": "fused", "base": "Burning Ring", "summary": "Burn ticks shred elemental resists even when the enemy has no fire resist — but only while it is both Burning and Shocked (cap 22%).", "mechanics": "Replaces Scorch: Burn ticks shred the enemy's elemental resists even when it has no fire resist, but only while the enemy is both Burning and Shocked. The shred is capped at 22%.", "combat": "Enemy Burning and Shocked: each Burn tick lowers elemental resist, total shred ≤ 22%."},
    {"effect": "TOXIC PURSUIT", "item": "Toxic Pursuit Boots", "element": "burn", "family": "fused", "base": "Ash Boots", "summary": "Consecutive attacks build Burn damage 1.5× faster — but only against Poisoned enemies.", "mechanics": "Replaces Hot Pursuit: consecutive attacks build Burn damage 1.5× faster - but only against a Poisoned enemy. Against an enemy without Poison it gives nothing.", "combat": "Enemy Poisoned: Hot Pursuit Burn build-up per consecutive attack × 1.5."},
    {"effect": "LINGERING MIASMA", "item": "Lingering Miasma", "element": "poison", "family": "ancient", "base": "Miasma Crown", "summary": "No Miasma hits. Your first hit poisons the enemy, and your Poison never wears off — it gains a stack every turn.", "mechanics": "Replaces Miasma: no Miasma hits. Your first hit of the fight poisons the enemy, and that Poison never wears off - it gains one stack every turn for the rest of the fight.", "combat": "First hit: apply Poison. Poison duration: permanent; +1 Poison stack per turn."},
    {"effect": "BILE BLOOM", "item": "Bile Bloom Gauntlets", "element": "poison", "family": "ancient", "base": "Bile-Tipped Gauntlets", "summary": "Non-critical hits apply a Poison stack. Critical hits consume 3 stacks for an instant Poison burst.", "mechanics": "Replaces Bile Touch: every non-critical hit applies one Poison stack. A critical hit instead consumes 3 Poison stacks and deals their damage at once as a Poison burst.", "combat": "Non-crit hit: +1 Poison stack. Crit: remove 3 stacks → instant Poison damage for them."},
    {"effect": "ROTFANG", "item": "Rotfang", "element": "poison", "family": "cursed", "base": "Venom Fang", "summary": "Each proc applies 4 Poison stacks (cap raised like Deadly Toxin). Cursed: re-applying no longer refreshes Poison — when it runs out, every stack falls off.", "mechanics": "Replaces Deadly Toxin: each proc applies 4 Poison stacks, and the stack cap is raised like Deadly Toxin. Cursed: applying Poison again no longer refreshes its duration - when it runs out, every stack falls off at once. Only one Cursed item can be equipped at a time.", "combat": "Proc: +4 Poison stacks (Deadly Toxin cap). Poison duration not refreshed; expiry removes all stacks."},
    {"effect": "TOXIC HEART", "item": "Toxic Heart", "element": "poison", "family": "cursed", "base": "Plagueheart Carapace", "summary": "Poison ticks deal +40% damage. Cursed: your attacks deal 30% less damage.", "mechanics": "Replaces Plagueheart: Poison ticks deal +40% damage. Cursed: your attacks deal 30% less damage. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Poison tick damage × 1.4. Attack damage × 0.7."},
    {"effect": "FEVER DECAY", "item": "Fever Ring", "element": "poison", "family": "fused", "base": "Poison Ring", "summary": "Decay still ramps every turn — and also ramps on every Burn tick against a Poisoned enemy.", "mechanics": "Keeps Decay (it still ramps every turn). In addition, every Burn tick against a Poisoned enemy ramps Decay once more, so a Fire / Poison build ramps it much faster.", "combat": "Decay ramp +1 step per turn, and +1 step per Burn tick while the enemy is Poisoned."},
    {"effect": "UMBRAL ROT", "item": "Umbral Leggings", "element": "poison", "family": "fused", "base": "Gravewalker Leggings", "summary": "No passive Shadow tick. Poison ticks on Stunned or Umbra-marked enemies deal +60% damage.", "mechanics": "Replaces Necrotic: no passive Shadow tick. Poison ticks deal +60% damage on enemies that are Stunned, under Umbra or Shadow-marked. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Enemy Stunned / Umbra / Shadow-marked: Poison tick damage × 1.6."},
    {"effect": "GROUNDING DISCHARGE", "item": "Grounding Mantle", "element": "lightning", "family": "ancient", "base": "Storm Mantle", "summary": "Applies Shock without a ramp. When Shock wears off, every lost stack fires a Lightning hit.", "mechanics": "Replaces Overcharge: applies Shock at full strength without a ramp. When the Shock wears off, every stack that is lost fires a Lightning hit.", "combat": "Shock applied without ramp. Shock expires: one Lightning hit per stack lost."},
    {"effect": "GRAND CONDUCTOR", "item": "Grand Conductor", "element": "lightning", "family": "ancient", "base": "Conductor's Plate", "summary": "Lightning damage gains +6% per different debuff on the target (Burn, Poison, Bleed, Shock, Freeze, Stun, Ionize, Umbra — max 6) instead of per Shock stack.", "mechanics": "Replaces Stormheart: your Lightning hits and Shock ticks deal +6% damage for each different debuff on the target - Burn, Poison, Bleed, Shock, Freeze, Stun, Ionize, Umbra - up to 6 debuffs (+36%), instead of a bonus per Shock stack. Scales with Legendary strength (Genesis ×1.5, a pet carries it at its carry %).", "combat": "Lightning hit and Shock tick damage × (1 + 0.06 × min(6, distinct debuffs on the target) × Legendary strength)."},
    {"effect": "OVERLOADED GRIP", "item": "Overloaded Grip", "element": "lightning", "family": "cursed", "base": "Voltaic Gauntlets", "summary": "Critical hits apply 4 Shock stacks and double Ionize. Cursed: all Shock falls off after 2 turns.", "mechanics": "Keeps Voltaic Touch. Critical hits apply 4 Shock stacks instead of 2 and double the Ionize bonus. Cursed: all Shock falls off 2 turns after it is applied. Only one Cursed item can be equipped at a time.", "combat": "Crit: +4 Shock stacks, Ionize × 2. Shock duration = 2 turns."},
    {"effect": "THUNDERSTRIKE", "item": "Thunderstrike", "element": "lightning", "family": "cursed", "base": "Stormbreaker Blade", "summary": "Lightning hits deal +50% damage. Cursed: every Lightning hit consumes all Shock stacks.", "mechanics": "Keeps Stormblade. Your Lightning hits deal +50% damage. Cursed: every Lightning hit consumes all Shock stacks on the target, so Shock can never stack up. Only one Cursed item can be equipped at a time.", "combat": "Lightning hit damage × 1.5; each Lightning hit removes all Shock stacks."},
    {"effect": "FROZEN STATIC", "item": "Frozen Static Legguards", "element": "lightning", "family": "fused", "base": "Stormborn Legguards", "summary": "Applies Shock without a ramp. Shock ticks deal double damage to Frozen or Brittle enemies.", "mechanics": "Replaces Static: applies Shock without a ramp, and Shock ticks deal double damage to Frozen or Brittle enemies. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Shock applied without ramp. Enemy Frozen / Brittle: Shock tick damage × 2."},
    {"effect": "ARC IGNITER", "item": "Arc Igniter", "element": "lightning", "family": "fused", "base": "Stormborn Charm", "summary": "Shock critical hits apply Burn. Shock ticks deal +25% damage to Burning enemies.", "mechanics": "Keeps Thundercall. Critical Shock hits set the enemy on fire (apply Burn), and Shock ticks deal +25% damage to Burning enemies. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Shock crit: apply Burn. Enemy Burning: Shock tick damage × 1.25."},
    {"effect": "GUTTING BLADE", "item": "Gutting Blade", "element": "bleed", "family": "ancient", "base": "Bloodletter", "summary": "No per-stack attack bonus. Every 14th Bleed stack you apply ruptures the wound for a burst of Bleed damage (bigger with more stacks).", "mechanics": "Replaces Open Wounds: no bonus damage per Bleed stack on attacks. Instead every 14th Bleed stack you apply ruptures the wound for a burst of Bleed damage that grows with the stacks on the target.", "combat": "Every 14th Bleed stack applied: Bleed burst scaled by current stacks."},
    {"effect": "CRIMSON SPRINT", "item": "Crimson Sprinters", "element": "bleed", "family": "ancient", "base": "Crimson Greaves", "summary": "Each new Bleed stack grants +1% Attack Speed for the rest of the fight (max 20), even after the bleeding stops.", "mechanics": "Replaces Frenzy: each new Bleed stack you apply gives +1% Attack Speed for the rest of the fight, up to +20%. The bonus stays even after the Bleed ends.", "combat": "Per Bleed stack applied: Attack Speed +1 (max +20), lasts the whole fight."},
    {"effect": "ARTERIAL", "item": "Arterial Relic", "element": "bleed", "family": "cursed", "base": "Blood Relic", "summary": "Bleed critical hits deal +60% damage. Cursed: Bleed ticks that do not crit deal half damage.", "mechanics": "Keeps Hemorrhage. Critical Bleed ticks deal +60% damage. Cursed: Bleed ticks that do not crit deal half damage. Only one Cursed item can be equipped at a time.", "combat": "Bleed tick crit: × 1.6 on top of Crit Damage; non-crit Bleed tick: × 0.5."},
    {"effect": "FRENZIED", "item": "Frenzied Plate", "element": "bleed", "family": "cursed", "base": "Sanguine Plate", "summary": "Hits against Bleeding enemies grant double temporary Attack Power. Cursed: you take 15% more damage while the enemy bleeds.", "mechanics": "Keeps Bloodlust. Hits against a Bleeding enemy grant twice the temporary Attack Power. Cursed: you take 15% more damage while the enemy is Bleeding. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Enemy Bleeding: Bloodlust Attack Power gain × 2; damage you take × 1.15."},
    {"effect": "SANGUINE RUSH", "item": "Sanguine Pauldrons", "element": "bleed", "family": "fused", "base": "Blooddrinker Pauldrons", "summary": "Bleed ticks still heal you. While Sanguine (≥85% Health), Bleed ticks deal +30% damage.", "mechanics": "Keeps Blood Rush (Bleed ticks still heal you). While you are Sanguine (85%+ Health), your Bleed ticks deal +30% damage. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Sanguine: Bleed tick damage × 1.3."},
    {"effect": "BUTCHER'S BAND", "item": "Butcher's Band", "element": "bleed", "family": "fused", "base": "Serrated Band", "summary": "No bonus outside Execute range. Attacks against Bleeding enemies in Execute range deal +35% damage.", "mechanics": "Replaces Serrated Edge: no bonus outside Execute range. Attacks against a Bleeding enemy in Execute range deal +35% damage. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Enemy Bleeding and in Execute range: attack damage × 1.35."},
    {"effect": "PATIENT SHADOW", "item": "Shroud of Patience", "element": "shadow", "family": "ancient", "base": "Shroud of Ambush", "summary": "Ambush no longer needs a critical hit: the first hit on a Stunned enemy fires it, at 70% damage.", "mechanics": "Replaces Ambush: Ambush no longer needs a critical hit or a Legendary roll - the first hit on a Stunned enemy fires it, at 70% of its damage. Once per Stun, as before.", "combat": "First hit on a Stunned enemy: Ambush burst × 0.7 (no crit or proc roll needed)."},
    {"effect": "AFTERIMAGE", "item": "Afterimage Cord", "element": "shadow", "family": "ancient", "base": "Phantom Cord", "summary": "Dodge no longer ramps. Every Dodge makes your next hit a guaranteed critical hit.", "mechanics": "Replaces Evasive Flow: Dodge no longer ramps. Every time you Dodge, your next hit is a guaranteed critical hit.", "combat": "On Dodge: next hit Crit Chance = 100% (used up by that hit)."},
    {"effect": "HUNGERING VOID", "item": "Hungering Void", "element": "shadow", "family": "cursed", "base": "Void Band", "summary": "Void Strike deals +30% damage. Cursed: each Void Strike costs 5% of your max Health and blocks your healing for a turn.", "mechanics": "Keeps Void Strike. Void Strike deals +30% damage. Cursed: each Void Strike costs you 5% of your max Health and blocks your healing for one turn. Only one Cursed item can be equipped at a time.", "combat": "Void Strike damage × 1.3; per Void Strike: you lose 5% max Health, healing blocked 1 turn."},
    {"effect": "SHADOW PACT", "item": "Boots of the Shadow Pact", "element": "shadow", "family": "cursed", "base": "Silent Boots", "summary": "Lucky Hits grant twice the Dodge Rating. Cursed: hits you fail to dodge deal 25% more damage.", "mechanics": "Keeps Shadowstep. Lucky Hits grant twice the Dodge Rating. Cursed: hits you fail to dodge deal 25% more damage to you. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Lucky Hit Dodge Rating × 2. Damage taken from hits × 1.25."},
    {"effect": "PLAGUE DAZE", "item": "Plaguemarked Leggings", "element": "shadow", "family": "fused", "base": "Shadowmarked Leggings", "summary": "When Stun ends the enemy is Dazed — Poison ticks deal double damage while Dazed (instead of +68% from everything).", "mechanics": "Replaces Aftermath: when Stun ends the enemy is Dazed, and your Poison ticks deal double damage while it is Dazed - instead of Aftermath's +68% to all damage. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Stun ends → enemy Dazed. Enemy Dazed: Poison tick damage × 2."},
    {"effect": "VEIL OF NIGHT", "item": "Veil of Night", "element": "shadow", "family": "fused", "base": "Veilwalk Charm", "summary": "Applying a fresh Stun heals you for 6% of your max Health instead of cleansing debuffs.", "mechanics": "Replaces Veilwalk: applying a fresh Stun heals you for 6% of your max Health, instead of cleansing your debuffs.", "combat": "Fresh Stun applied: heal 6% of max Health."},
    {"effect": "THIRSTING FANG", "item": "Thirsting Fang", "element": "vampire", "family": "ancient", "base": "Crimson Fang", "summary": "Crimson Strike no longer needs Sanguine: it always deals ×1.6, plus 10% more for every 10% Health you are missing.", "mechanics": "Replaces Crimson Strike's Sanguine condition: Crimson Strike always deals ×1.6, plus another ×0.1 for every 10% of Health you are missing - the lower your Health, the harder it hits.", "combat": "Crimson Strike × (1.6 + 0.1 × floor(missing Health % ÷ 10))."},
    {"effect": "BLOODTIDE", "item": "Bloodtide Treads", "element": "vampire", "family": "ancient", "base": "Bloodthrill Treads", "summary": "Double attacks become a third attack while you are below 50% Health (instead of while Sanguine).", "mechanics": "Replaces Bloodthrill: double attacks become a third attack while you are below 50% Health, instead of while Sanguine.", "combat": "Health < 50%: a double attack adds a third attack."},
    {"effect": "FEVERED BLOOD", "item": "Fevered Cuirass", "element": "vampire", "family": "cursed", "base": "Sanguine Cuirass", "summary": "Gain +40% Attack Speed while below 50% Health. Cursed: you can never be Sanguine.", "mechanics": "Replaces Sanguine Fury: gain +40% Attack Speed while below 50% Health. Cursed: you can never be Sanguine - every Sanguine bonus (Vampire damage, damage reduction, Sanguine effects of other items) is lost. Only one Cursed item can be equipped at a time.", "combat": "Health < 50%: Attack Speed +40. Sanguine state disabled."},
    {"effect": "GORGING", "item": "Gorging Band", "element": "vampire", "family": "cursed", "base": "Vampire Band", "summary": "Leech heals 2.5× as much. Cursed: your max Health is 20% lower.", "mechanics": "Keeps Leech. Leech heals 2.5 times as much. Cursed: your max Health is 20% lower. Only one Cursed item can be equipped at a time.", "combat": "Leech heal × 2.5. Max Health × 0.8."},
    {"effect": "NIGHT GRASP", "item": "Night Grasp", "element": "vampire", "family": "fused", "base": "Vampiric Grasp", "summary": "Vampiric Touch also fires on any hit against Stunned or Umbra-marked enemies, but no longer heals.", "mechanics": "Keeps Vampiric Touch. It also fires on any hit against a Stunned or Umbra-marked enemy, but Vampiric Touch no longer heals you.", "combat": "Hit vs Stunned / Umbra enemy: Vampiric Touch fires; its heal = 0."},
    {"effect": "CRIMSON PACT", "item": "Crimson Pact", "element": "vampire", "family": "fused", "base": "Crimson Charm", "summary": "Healing you receive adds a Bleed stack to the enemy (once per turn).", "mechanics": "Replaces Blood Magic: whenever you are healed, the enemy gets one Bleed stack - at most once per turn.", "combat": "Heal received: enemy +1 Bleed stack, once per round."},
    {"effect": "PATIENT HUNTER", "item": "Helm of the Patient Hunter", "element": "execute", "family": "ancient", "base": "Helm of the First Hunter", "summary": "Critical hits lose the flat Execute bonus. Each non-critical hit adds +12% to your next critical hit (max +96%, doubled gain in Execute range).", "mechanics": "Replaces Execute: critical hits lose the flat Execute bonus. Each non-critical hit adds +12% to your next critical hit, up to +96%; in Execute range each hit adds twice as much. The stored bonus is spent on the next crit.", "combat": "Non-crit hit: bonus += 12% (24% in Execute range), max 96%. Next crit damage × (1 + bonus), then bonus = 0."},
    {"effect": "HEADSMAN'S RHYTHM", "item": "Headsman's Rhythm", "element": "execute", "family": "ancient", "base": "Headsman's Blade", "summary": "Instead of only the first hit, every 4th hit in Execute range deals the Coup de Grace bonus.", "mechanics": "Replaces Coup de Grace: instead of only the first hit, every 4th hit in Execute range deals the Coup de Grace bonus.", "combat": "In Execute range: hit n with n mod 4 = 0 → Coup de Grace bonus."},
    {"effect": "EXECUTIONER'S OATH", "item": "Executioner's Oath", "element": "execute", "family": "cursed", "base": "Helm of the First Hunter", "summary": "Critical hits deal ×2.0 in Execute range. Cursed: ×0.85 outside it.", "mechanics": "Replaces Execute: critical hits deal ×2 damage in Execute range. Cursed: ×0.85 outside it. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Crit damage × 2 in Execute range, × 0.85 outside."},
    {"effect": "BLOODIED", "item": "Bloodied Band", "element": "execute", "family": "cursed", "base": "Band of the Kill", "summary": "+40 Critical Chance in Execute range. Cursed: half Critical Chance outside it.", "mechanics": "Replaces Hunt Focus: +40 Critical Chance in Execute range. Cursed: your Critical Chance is halved outside Execute range. Only one Cursed item can be equipped at a time.", "combat": "Execute range: Crit Chance +40; outside: Crit Chance × 0.5."},
    {"effect": "BLOOD MARK", "item": "Pendant of the Blood Mark", "element": "execute", "family": "fused", "base": "Pendant of the Prey", "summary": "Execute range begins 1.5% earlier per Bleed stack on the target (max +18%), instead of a flat increase.", "mechanics": "Replaces Death Mark: Execute range starts 1.5% earlier for every Bleed stack on the target, up to +18%, instead of a flat increase.", "combat": "Execute threshold + min(18%, 1.5% × Bleed stacks on the target)."},
    {"effect": "RETALIATOR'S GRIP", "item": "Retaliator's Grip", "element": "execute", "family": "fused", "base": "Wardbreaker Gauntlets", "summary": "No Barrier multiplier. Thorns damage you reflect is doubled against enemies in Execute range.", "mechanics": "Replaces Wardbreaker: no Barrier multiplier. Thorns damage you reflect is doubled against enemies in Execute range. The multiplier is flat: Genesis and pet carry strength do not change it.", "combat": "Enemy in Execute range: reflected Thorns × 2."},
    {"effect": "BARK OF AGES", "item": "Bark of Ages", "element": "thorns", "family": "ancient", "base": "Ironbark Greaves", "summary": "No Barrier condition: each hit you take this fight reduces later damage by 3% (max 30%).", "mechanics": "Replaces Ironbark: no Barrier condition. Every hit you take this fight lowers the damage of later hits by 3%, up to 30%.", "combat": "Damage taken × (1 − min(0.30, 0.03 × hits taken so far))."},
    {"effect": "SPITEFUL LANCE", "item": "Spiteful Lance", "element": "thorns", "family": "ancient", "base": "Thornlance", "summary": "Attacks deal the Thornlance bonus while you have NO Barrier.", "mechanics": "Replaces Thornlance's condition: your attacks get the Thornlance bonus while you have NO Barrier instead of while you have one.", "combat": "Barrier = 0: attacks get the Thornlance Attack Power bonus."},
    {"effect": "HOLLOW VENGEANCE", "item": "Hollow Vengeance", "element": "thorns", "family": "cursed", "base": "Hollow Plate of Silence", "summary": "Reflect twice as much damage when hit. Cursed: your attacks deal 40% less damage.", "mechanics": "Keeps Thorns. You reflect twice as much damage when hit. Cursed: your attacks deal 40% less damage. The multiplier is flat: Genesis and pet carry strength do not change it. Only one Cursed item can be equipped at a time.", "combat": "Reflected damage × 2. Attack damage × 0.6."},
    {"effect": "CROWN OF THORNS", "item": "Crown of Thorns", "element": "thorns", "family": "cursed", "base": "Briar Crown", "summary": "Every hit you take grants 2.5× Briarskin Barrier. Cursed: no opening Barrier.", "mechanics": "Keeps Briarskin's Barrier per hit and multiplies it by 2.5. Cursed: no opening Barrier at the start of the fight. Only one Cursed item can be equipped at a time.", "combat": "Per hit taken: Briarskin Barrier × 2.5. Fight-start Barrier = 0."},
    {"effect": "HEADSMAN'S BELT", "item": "Headsman's Belt", "element": "thorns", "family": "fused", "base": "Warlord's Belt", "summary": "Blocked attacks reflect triple damage against enemies in Execute range.", "mechanics": "Keeps Retribution. Blocked attacks reflect triple damage against enemies in Execute range.", "combat": "Block vs enemy in Execute range: Retribution reflect × 3."},
    {"effect": "HALLOWED SPIKES", "item": "Hallowed Spikes", "element": "thorns", "family": "fused", "base": "Spike Mantle", "summary": "Blocking still grants Barrier, and that Barrier also hits the attacker for up to 30% of it as Thorns damage (scales with Holy Mastery).", "mechanics": "Keeps Spike Mantle (blocking still grants Barrier). That Barrier also hits the attacker for up to 30% of its value as Thorns damage, growing with your Holy Mastery.", "combat": "On block: Barrier as before + Thorns damage = Barrier × up to 30% (scaled by Holy Mastery)."},
    {"effect": "PENANCE", "item": "Gauntlets of Penance", "element": "holy", "family": "ancient", "base": "Gauntlets of Mercy", "summary": "No random heals. Every 5th attack heals for 3× the Lay on Hands amount.", "mechanics": "Replaces Lay on Hands: no random heals. Every 5th attack heals you for 3 times the Lay on Hands amount.", "combat": "Attack n with n mod 5 = 0: heal = 3 × Lay on Hands heal."},
    {"effect": "RISING SANCTUARY", "item": "Helm of the Rising Sanctuary", "element": "holy", "family": "ancient", "base": "Helm of Sanctuary", "summary": "Opening Barrier is 30% smaller, but the first time it breaks it fully regrows.", "mechanics": "Replaces Sanctuary: the opening Barrier is 30% smaller, but the first time it breaks it fully regrows (once per fight).", "combat": "Opening Barrier × 0.7; first break: Barrier restored to that value once."},
    {"effect": "MARTYR'S BEACON", "item": "Martyr's Beacon", "element": "holy", "family": "cursed", "base": "Beacon of Hope", "summary": "All healing you receive is 1.6× stronger. Cursed: Barrier you gain is halved.", "mechanics": "Replaces Beacon: all healing you receive is 1.6 times stronger. Cursed: Barrier you gain is halved. Only one Cursed item can be equipped at a time.", "combat": "Healing received × 1.6. Barrier gained × 0.5."},
    {"effect": "MARTYR'S BARGAIN", "item": "Martyr's Bargain", "element": "holy", "family": "cursed", "base": "Blood Shield", "summary": "Once per fight, lethal damage leaves you at 1 Health and grants +60% Attack Power. Cursed: no Barrier-based Last Stand.", "mechanics": "Replaces Last Stand: once per fight, damage that would kill you leaves you at 1 Health and grants +60% Attack Power for the rest of the fight. Cursed: no Barrier-based Last Stand. Only one Cursed item can be equipped at a time.", "combat": "First lethal hit: Health = 1, Attack Power × 1.6. Last Stand Barrier = 0."},
    {"effect": "WINTER'S BULWARK", "item": "Winter's Bulwark", "element": "holy", "family": "fused", "base": "Bulwark Greaves", "summary": "Still reduces damage while you have Barrier. Enemies that hit your Barrier become Brittle (at most every 2 turns).", "mechanics": "Keeps Bulwark (damage reduction while you have Barrier). Enemies that hit your Barrier become Brittle - at most once every 2 turns.", "combat": "Hit on your Barrier: attacker Brittle (cooldown 2 turns)."},
    {"effect": "HALLOWED GROUND", "item": "Hallowed Ground", "element": "holy", "family": "fused", "base": "Consecrated Relic", "summary": "No Barrier: at the end of a round you fought, deal Holy damage equal to 3× the Barrier it would have granted (scales with the lower of Holy and Thorns Mastery).", "mechanics": "Replaces Consecration: no Barrier. At the end of each round you fought in, you deal Holy damage equal to 3 times the Barrier Consecration would have given; it scales with the lower of your Holy and Thorns Mastery.", "combat": "Round end: Holy damage = 3 × Consecration Barrier, Mastery = min(Holy, Thorns)."},
    {"effect": "PURE WINTER", "item": "Pure Winter Mantle", "element": "holy", "family": "fused", "base": "Aegis Mantle", "summary": "While you have Barrier: +22.5% attack damage to chilled / frozen enemies and +30% Frost hits.", "mechanics": "Replaces Aegis. While you have Barrier: +22.5% attack damage against chilled or Frozen enemies and +30% Frost hits. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Barrier > 0: attacks × 1.225 vs chilled / Frozen; Frost hits × 1.3."},
    {"effect": "STORMSHATTER", "item": "Stormshatter Blade", "element": "frost", "family": "fused", "base": "Crimson Sword of Frost", "summary": "Lightning hits and Shock deal +45% to chilled / frozen enemies; attacks +15% to frozen enemies.", "mechanics": "Replaces Shatter Strike. Lightning hits and Shock deal +45% to chilled or Frozen enemies; attacks deal +15% to Frozen enemies. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy chilled / Frozen: Lightning hits and Shock × 1.45; enemy Frozen: attacks × 1.15."},
    {"effect": "PLASMA", "item": "Plasma Totem", "element": "lightning", "family": "fused", "base": "Storm Totem", "summary": "Lightning hits +37.5% to burning enemies; Burn ticks +37.5% on shocked enemies.", "mechanics": "Replaces Tempest. Lightning hits deal +37.5% to Burning enemies; Burn ticks deal +37.5% on Shocked enemies. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy Burning: Lightning hits × 1.375; enemy Shocked: Burn ticks × 1.375."},
    {"effect": "PLAGUEFIRE", "item": "Plaguefire Legguards", "element": "burn", "family": "fused", "base": "Flamestride Pants", "summary": "Burn ticks +37.5% on poisoned enemies; Poison ticks +37.5% on burning enemies.", "mechanics": "Replaces Combustion. Burn ticks deal +37.5% on Poisoned enemies; Poison ticks deal +37.5% on Burning enemies. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy Poisoned: Burn ticks × 1.375; enemy Burning: Poison ticks × 1.375."},
    {"effect": "BLIGHT", "item": "Blight Idol", "element": "poison", "family": "fused", "base": "Poison Idol", "summary": "Shadow hits +45% to poisoned enemies; Poison ticks +37.5% on shadow-marked enemies.", "mechanics": "Replaces Venom Surge. Shadow hits deal +45% to Poisoned enemies; Poison ticks deal +37.5% on shadow-marked enemies. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy Poisoned: Shadow hits × 1.45; enemy shadow-marked: Poison ticks × 1.375."},
    {"effect": "NIGHTDRINKER", "item": "Nightdrinker Grips", "element": "shadow", "family": "fused", "base": "Nightshackle Gauntlets", "summary": "Attacks +22.5% and Vampire hits +45% to stunned / shadow-marked enemies.", "mechanics": "Replaces Nightfall. Attacks deal +22.5% and Vampire hits +45% to Stunned or shadow-marked enemies. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy Stunned / shadow-marked: attacks × 1.225, Vampire hits × 1.45."},
    {"effect": "HEMOMANCY", "item": "Hemomancer's Ring", "element": "vampire", "family": "fused", "base": "Exsanguinate Band", "summary": "Attacks +18% and Vampire hits (Crimson Strike, Vampiric Touch) +45% to bleeding enemies.", "mechanics": "Replaces Exsanguinate. Attacks deal +18% and Vampire hits (Crimson Strike, Vampiric Touch) +45% to Bleeding enemies. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy Bleeding: attacks × 1.18, Vampire hits × 1.45."},
    {"effect": "BUTCHER", "item": "Butcher's Hood", "element": "bleed", "family": "fused", "base": "Crown of Gore", "summary": "Attacks and Bleed ticks +30% on bleeding enemies below 50% Health.", "mechanics": "Replaces Lacerate. Attacks and Bleed ticks deal +30% on Bleeding enemies below 50% Health. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy Bleeding and below 50% Health: attacks and Bleed ticks × 1.3."},
    {"effect": "PUNISH", "item": "Punisher's Wire", "element": "thorns", "family": "fused", "base": "Razorwire Gauntlets", "summary": "Thorns reflect +60% and attacks +12% while the enemy is below 50% Health.", "mechanics": "Replaces Razorwire. Thorns reflect +60% and attacks +12% while the enemy is below 50% Health. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Enemy below 50% Health: reflect × 1.6, attacks × 1.12."},
    {"effect": "JUDGMENT", "item": "Ring of Judgment", "element": "holy", "family": "fused", "base": "Holy Ring", "summary": "While you have Barrier: Thorns reflect +60% and attacks +12%.", "mechanics": "Replaces Divine Light. While you have Barrier: Thorns reflect +60% and attacks +12%. The value is the item-level version of the hybrid perk (×1.5 of the Atlas perk).", "combat": "Barrier > 0: reflect × 1.6, attacks × 1.12."},
    {"effect": "WINTERCROWN", "item": "Wintercrown Diadem", "element": "frost", "family": "capstone", "base": "Bone King's Crown", "summary": "A Shatter leaves the enemy Brittle for 2 turns instead of thawing it, and every Shatter on that enemy makes the later ones deal +15% (max +60%).", "mechanics": "Keeps Shatter and adds a capstone on top of it: a Shatter leaves the enemy Brittle for 2 turns instead of thawing it, and every Shatter on that enemy makes the later ones deal +15% (max +60%). Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "A Shatter leaves the enemy Brittle for 2 turns instead of thawing it, and every Shatter on that enemy makes the later ones deal +15% (max +60%)."},
    {"effect": "STORMCROWN", "item": "Stormcrown Coil", "element": "lightning", "family": "capstone", "base": "Stormborn Legguards", "summary": "When Shock reaches 5 stacks your next attack discharges it: one Lightning hit per stack. Shock stays on at 2 stacks.", "mechanics": "Keeps Static and adds a capstone on top of it: when Shock reaches 5 stacks your next attack discharges it: one Lightning hit per stack. Shock stays on at 2 stacks. Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "When Shock reaches 5 stacks your next attack discharges it: one Lightning hit per stack. Shock stays on at 2 stacks."},
    {"effect": "CINDERTHRONE", "item": "Cinderthrone Brand", "element": "burn", "family": "capstone", "base": "Crown of Eternal Flame", "summary": "When the Inferno ramp is full the enemy becomes a Pyre: Burn ticks twice for 3 turns, then the ramp starts over.", "mechanics": "Keeps Inferno and adds a capstone on top of it: when the Inferno ramp is full the enemy becomes a Pyre: Burn ticks twice for 3 turns, then the ramp starts over. Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "When the Inferno ramp is full the enemy becomes a Pyre: Burn ticks twice for 3 turns, then the ramp starts over."},
    {"effect": "VENOMSPIRE", "item": "Venomspire Vial", "element": "poison", "family": "capstone", "base": "Venom Wraps", "summary": "At max Poison stacks the Poison never wears off, and each further application adds +4% Poison damage on that enemy (max +40%).", "mechanics": "Keeps Toxic and adds a capstone on top of it: at max Poison stacks the Poison never wears off, and each further application adds +4% Poison damage on that enemy (max +40%). Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "At max Poison stacks the Poison never wears off, and each further application adds +4% Poison damage on that enemy (max +40%)."},
    {"effect": "NIGHTFALL", "item": "Nightfall Shroud", "element": "shadow", "family": "capstone", "base": "Shroud of Ambush", "summary": "Every fresh Stun, Ambush and Dodge gives a Shade. At 5 Shades your next attack spends them on one Shadow hit worth two Void Strikes.", "mechanics": "Keeps Ambush and adds a capstone on top of it: every fresh Stun, Ambush and Dodge gives a Shade. At 5 Shades your next attack spends them on one Shadow hit worth two Void Strikes. Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "Every fresh Stun, Ambush and Dodge gives a Shade. At 5 Shades your next attack spends them on one Shadow hit worth two Void Strikes."},
    {"effect": "SANGUINE COURT", "item": "Sanguine Court Signet", "element": "vampire", "family": "capstone", "base": "Crimson Fang", "summary": "Healing above full Health is stored as Blood (up to 20% of your max Health). Crimson Strike spends it: it counts as Sanguine and deals up to +60%.", "mechanics": "Keeps Crimson Strike and adds a capstone on top of it: healing above full Health is stored as Blood (up to 20% of your max Health). Crimson Strike spends it: it counts as Sanguine and deals up to +60%. Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "Healing above full Health is stored as Blood (up to 20% of your max Health). Crimson Strike spends it: it counts as Sanguine and deals up to +60%."},
    {"effect": "BLOODGATE", "item": "Bloodgate Cleaver", "element": "bleed", "family": "capstone", "base": "Blood Relic", "summary": "At max Bleed stacks the wound never closes, and every Bleed crit adds a permanent +2% Bleed damage on that enemy (max +30%).", "mechanics": "Keeps Hemorrhage and adds a capstone on top of it: at max Bleed stacks the wound never closes, and every Bleed crit adds a permanent +2% Bleed damage on that enemy (max +30%). Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "At max Bleed stacks the wound never closes, and every Bleed crit adds a permanent +2% Bleed damage on that enemy (max +30%)."},
    {"effect": "LAST VERDICT", "item": "Last Verdict", "element": "execute", "family": "capstone", "base": "Helm of the First Hunter", "summary": "The first time an enemy is in your Execute range, your next 2 hits are guaranteed critical hits that deal +50%.", "mechanics": "Keeps Execute and adds a capstone on top of it: the first time an enemy is in your Execute range, your next 2 hits are guaranteed critical hits that deal +50%. Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "The first time an enemy is in your Execute range, your next 2 hits are guaranteed critical hits that deal +50%."},
    {"effect": "BRIARTHRONE", "item": "Briarthrone Bulwark", "element": "thorns", "family": "capstone", "base": "Briar Crown", "summary": "Thorns damage you reflect is also stored. When your Barrier breaks, all of it is released as one hit.", "mechanics": "Keeps Briarskin and adds a capstone on top of it: thorns damage you reflect is also stored. When your Barrier breaks, all of it is released as one hit. Capstone is the rarest Legendary family (Season 2): it drops from Season Map bosses.", "combat": "Thorns damage you reflect is also stored. When your Barrier breaks, all of it is released as one hit."}
  ],
  "stats": [
    {
      "name": "Health",
      "desc": "Total life. When it reaches zero, you lose the fight. Healing and Life Steal restore Health; Barrier absorbs damage first."
    },
    {
      "name": "Attack",
      "desc": "Damage dealt with attacks each turn. Formula: Attack = max(1, round(6 + Attack Power + Spell Power × 0.45)); at depth 50 or lower it is 6 + Attack Power × 0.5 + Spell Power × 0.35. Your hit on an enemy = max(1, round(Attack × 100 ÷ (100 + enemy effective Defense))), where enemy effective Defense is capped at 150 past depth 50. Status effects and Legendaries add bonus damage on top."
    },
    {
      "name": "Defense",
      "desc": "Reduces incoming damage from enemy attacks. Formula: Defense = round((sum of item Defense + sum of Armor) × 0.45). Effective Defense = Defense up to 10,000, then 10,000 + (Defense − 10,000) × 0.12. Enemy hit on you = max(1, round(enemy Attack × 100 ÷ (100 + effective Defense × 8))); in Arena PvP the factor is 1 and effective Defense is capped at 150."
    },
    {
      "name": "Armor",
      "desc": "Rolled on heavy gear. Armor is not a separate flat reduction: it is added to item Defense, and the sum becomes your Defense = round((sum of Defense + sum of Armor) × 0.45). See Defense for how that reduces each hit."
    },
    {
      "name": "Resist",
      "desc": "Effective % reduction vs fire, frost, lightning, poison, bleed and shadow damage. Converted from Resist Rating with diminishing returns: (1 − e^(−Resist Rating ÷ (450 × depth multiplier))) × 95%, where depth multiplier = max(1, Gear Level ÷ 10), capped at 75% (90% in Arena PvP). In Arena, also reduces attack damage."
    },
    {
      "name": "Resist Rating",
      "desc": "Increases Resist: round((1 − e^(−Resist Rating ÷ (450 × depth multiplier))) × 95)%, capped at 75% (90% in Arena PvP). Higher rating means more reduction, but each point is worth less at high values.."
    },
    {
      "name": "Attack Speed",
      "desc": "Chance to attack twice each turn. Converted from Attack Speed Rating — tap to see your rating and how much you need to cap. Extra attacks can proc Legendaries more often. Hard cap 50% (Relentless raises the double-attack cap to 70%). Formula: Attack Speed = min(50, round(95 × Attack Speed Rating ÷ (Attack Speed Rating + 250 × depth multiplier))), where depth multiplier = max(1, Gear Level ÷ 10). In combat, bonuses (Frenzy, Adrenaline, Blood Frenzy, Sanguine Fury, Flurry, Apex Predator, Bloodhunt, Relentless) add to it before the cap (70% with Relentless)."
    },
    {
      "name": "Crit Chance",
      "desc": "Chance for attacks to critically hit. Converted from Critical Rating with diminishing returns (base scale 570 since Season 1, was 350), capped at 50%. Base profile crit starts at 5% before gear. Crits deal bonus damage based on Crit Damage. Formula: Crit Chance = min(50, round(5 + 95 × Critical Rating ÷ (Critical Rating + 570 × depth multiplier))), where depth multiplier = max(1, Gear Level ÷ 10). Hunt Focus and First Blood add on top of the 50% cap."
    },
    {
      "name": "Crit Damage",
      "desc": "Bonus damage when you land a critical hit. Starts at 150% and scales from gear. Many Legendaries interact with crits (Execute, Leech, Ice Lance). Formula: Crit Damage = min(300, round(150 + sum of Crit Damage affixes)); in combat Precision adds 65 × Legendary strength and a Predator pet adds its perk. A crit deals hit × Crit Damage ÷ 100."
    },
    {
      "name": "Life Steal",
      "desc": "Converted from Life Steal Rating (scale 3670 since Season 1, was 250). Heals max Health × life steal % on each hit — not damage dealt. Hard cap 8%. Formula: Life Steal = min(8, 95 × Life Steal Rating ÷ (Life Steal Rating + 3670 × depth multiplier)); heal per hit = max(1, round(max Health × Life Steal × 0.01))."
    },
    {
      "name": "Barrier",
      "desc": "Absorbs damage before Health. Gained from Holy and Thorns Legendaries (Sanctuary, Ironbound, Ice Armor, Briarskin, Spike Mantle), Bloodhunt and Iron Will. Last Stand can consume Barrier instead of dying."
    },
    {
      "name": "Depth",
      "desc": "Dungeon floor you are targeting for your next Hunt run. Higher Depth means tougher enemies but better loot."
    },
    {
      "name": "Power",
      "desc": "One number per item on the depth scale: Power 20,000 means it plays like gear from depth 20,000. Worked out from the item's real stats and weighted toward your top 1-2 schools, so the same item can read higher in one build than another. Your kit's Power is what the frontier tax reads: at or above the depth, enemies are normal. Replaced the old Power and Item Level in 1.0.10.45."
    },
    {
      "name": "Gear Level",
      "desc": "Average depth of your equipped gear. Ratings and Masteries scale with it: the higher it is, the more rating you need. Below depth 150 the early rating ramp makes your first items count more."
    },
    {
      "name": "Frost Mastery",
      "desc": "Raises Freeze chance toward the Frost cap with school commitment, and scales Shatter / Ice Lance / frost Legendary damage from raw mastery. Full frost gear reaches the Freeze cap; hybrids get a proportional share. Formula: Freeze chance per attack = min(1, Frost Mastery ÷ full-kit budget) × 30%, where full-kit budget = 14 × 25 × depth multiplier and depth multiplier = max(1, Gear Level ÷ 10). Shatter = round(18 × (1 + Spell Power ÷ 100) × (1 + Frost Mastery ÷ 100)) × Legendary strength × 1.15."
    },
    {
      "name": "Fire Mastery",
      "desc": "Raises Burn apply chance toward the Fire cap (58%) with school commitment, and strengthens fire Legendaries (Inferno, Combustion, Hellfire, Living Fire). Formula: Burn apply chance = min(1, Fire Mastery ÷ full-kit budget) × 58%, where full-kit budget = 14 × 25 × depth multiplier. Burn tick = round((12 + Hellfire + Hot Pursuit) × (1 + Spell Power ÷ 135) × (1 + Fire Mastery ÷ 135))."
    },
    {
      "name": "Poison Mastery",
      "desc": "Raises Poison apply chance toward the Poison cap with school commitment, and strengthens poison stacks / Legendaries (Toxic, Decay, Venom Surge, Miasma). Formula: Poison apply chance = min(1, Poison Mastery ÷ full-kit budget) × 70%, where full-kit budget = 14 × 25 × depth multiplier. Poison per stack = round(3.8 × (1 + Spell Power ÷ 160) × (1 + Poison Mastery ÷ 180))."
    },
    {
      "name": "Lightning Mastery",
      "desc": "Raises Shock apply chance toward the Lightning cap with school commitment, and strengthens lightning Legendaries (Overcharge, Tempest, Stormblade, Voltaic Touch). Formula: Shock apply chance = min(1, Lightning Mastery ÷ full-kit budget) × 70%, where full-kit budget = 14 × 25 × depth multiplier. Shock tick = round((8 + surge) × (1 + Spell Power ÷ 100) × (1 + Lightning Mastery ÷ 100))."
    },
    {
      "name": "Bleed Mastery",
      "desc": "Raises Bleed apply chance toward the Bleed cap with school commitment, and strengthens bleed Legendaries (Blood Rush, Lacerate, Frenzy, Open Wounds). Formula: Bleed apply chance = min(1, Bleed Mastery ÷ full-kit budget) × 70%, where full-kit budget = 14 × 25 × depth multiplier. Bleed per stack = round(11 × (1 + Attack Power ÷ 100) × (1 + Bleed Mastery ÷ 100)); attacks × (1 + min(2, Bleed Mastery ÷ 250,000))."
    },
    {
      "name": "Holy Mastery",
      "desc": "Strengthens Barrier generation and holy sustain (Sanctuary, Lay on Hands, Bulwark, Aegis). Holy builds absorb damage and heal through Barrier. Formula: every Barrier grant × (1 + min(0.35, Holy Mastery ÷ 8000))."
    },
    {
      "name": "Shadow Mastery",
      "desc": "Raises Stun chance toward the Shadow cap with school commitment: Stun chance = min(1, Shadow Mastery ÷ full-kit budget) × 30%, where full-kit budget = 14 × 25 × depth multiplier. Shadow bursts scale with raw mastery: Void Strike = round(28 × (1 + Spell Power ÷ 100) × (1 + Shadow Mastery ÷ 100) × 1.38), Ambush = round(18 × (1 + Attack Power ÷ 100) × (1 + Shadow Mastery ÷ 100) × 1.38), both × Legendary strength."
    },
    {
      "name": "Vampire Mastery",
      "desc": "Attack Power sustain school; commitment = min(1, Vampire Mastery ÷ full-kit budget), where full-kit budget = 14 × 25 × depth multiplier. Blood Frenzy: Attack Speed + commitment × 18. Blood Siphon: heal max Health × commitment × 3% per attack (on top of Life Steal). Always-on: attacks × (1 + min(2, Vampire Mastery ÷ 250,000)). Sanguine (Health ≥ 85%): attacks × (1 + commitment × 75%) more and damage taken × 0.78. Vampire gear rolls Attack Power."
    },
    {
      "name": "Execute Mastery",
      "desc": "Instant Kill: chance to finish when the enemy is in the kill band (enemy Health ≤ 20%, or ≤ 45% with Overkill; chance caps at 30%). Execute Range: separate enemy Health window where Execute legendaries hit harder (35% + min(15%, Execute Mastery ÷ 400), Death Mark adds 22% × Legendary strength). Execute Mastery also amplifies attacks: × (1 + min(2, Execute Mastery ÷ 250,000)). Execute gear rolls Attack Power. Formula: instant-kill chance = min(30%, max(1, round(0.018 × Execute Mastery)))%."
    },
    {
      "name": "Thorns Mastery",
      "desc": "Attack Power reflect school. The THORNS chest reflects 18 × (1 + Attack Power / 100) × (1 + Thorns Mastery / 100) when hit. Commitment reduces damage taken by up to 24%. Kit: Thorns, Retribution, Briarskin, Spike Mantle, Razorwire, Ironbark, Thornlance, Living Briar. Thorns gear rolls Attack Power. Formula: damage taken × max(0.5, 1 − min(1, Thorns Mastery ÷ full-kit budget) × 24%), where full-kit budget = 14 × 25 × depth multiplier. Arena only: all reflect damage × 0.75, at most 2.5% of the attacker's max Health per hit, and it hits the attacker's Barrier first."
    },
    {
      "name": "Attack Power",
      "desc": "Primary physical stat. Counts fully toward attacks: Attack = round(6 + Attack Power + Spell Power × 0.45). Scales Bleed (11 × (1 + Attack Power ÷ 100)), Ambush, Thorns and the Vampire pokes. Colossus Mythic adds round(max Health × 0.02) to Attack Power."
    },
    {
      "name": "Spell Power",
      "desc": "Primary magical stat. Counts 45% toward attacks (Attack = round(6 + Attack Power + Spell Power × 0.45)) and scales every elemental effect: Burn (÷135), Poison (÷160), Shock, Lightning hits, Shatter, Void Strike and Umbra (÷100), e.g. Shock tick = round(8 × (1 + Spell Power ÷ 100) × (1 + Lightning Mastery ÷ 100)). Arcane Power applies Burn, Poison, and Shock in one proc."
    },
    {
      "name": "Critical Rating",
      "desc": "Increases Crit Chance: min(50, round(5 + 95 × Critical Rating ÷ (Critical Rating + 570 × depth multiplier))), where depth multiplier = max(1, Gear Level ÷ 10). The higher your Gear Level, the more rating you need — stacking 5–6 items is required to cap at high Gear Level. Precision Legendary greatly boosts crit damage."
    },
    {
      "name": "Life Steal Rating",
      "desc": "Increases Life Steal: min(8, 95 × Life Steal Rating ÷ (Life Steal Rating + 3670 × depth multiplier)), where depth multiplier = max(1, Gear Level ÷ 10). Higher Gear Level requires more stacked rating to reach the cap."
    },
    {
      "name": "Attack Speed Rating",
      "desc": "Increases Attack Speed (double-attack chance): min(50, round(95 × Attack Speed Rating ÷ (Attack Speed Rating + 250 × depth multiplier))), where depth multiplier = max(1, Gear Level ÷ 10). Stacking 5–6 items is required to cap at high Gear Level. Extra attacks raise Legendary proc frequency. Vampire Mastery Blood Frenzy also adds Attack Speed.."
    },
    {
      "name": "Dodge Chance",
      "desc": "Converted from Dodge Rating: min(15, 95 × Dodge Rating ÷ (Dodge Rating + 1820 × depth multiplier)), where depth multiplier = max(1, Gear Level ÷ 10). A successful dodge avoids 100% of that attack's damage. Evasive Flow adds +1.25% dodge per stack (stacks + Legendary strength per dodge, max 5) and Shadowstep +1.25 × Legendary strength per Lucky Hit stack, still capped at 15%."
    },
    {
      "name": "Block Chance",
      "desc": "Converted from Block Rating: min(35, 95 × Block Rating ÷ (Block Rating + 730 × depth multiplier)), where depth multiplier = max(1, Gear Level ÷ 10). A successful block negates the hit. Ironbound and Spike Mantle grant Barrier on block; Retribution reflects Thorns on blocked hits."
    },
    {
      "name": "Dodge Rating",
      "desc": "Increases Dodge Chance: min(15, 95 × Dodge Rating ÷ (Dodge Rating + 1820 × depth multiplier)), where depth multiplier = max(1, Gear Level ÷ 10). Stacked gear investment needed to approach the cap, similar to other rating-based stats."
    },
    {
      "name": "Block Rating",
      "desc": "Increases Block Chance: min(35, 95 × Block Rating ÷ (Block Rating + 730 × depth multiplier)), where depth multiplier = max(1, Gear Level ÷ 10). Successful blocks negate the hit entirely."
    }
  ],
  "statuses": [
    {
      "name": "Burn",
      "element": "fire",
      "desc": "Fire damage over time that ticks each turn. Stacks and ramps with Fire Mastery and burn Legendaries like Inferno, Combustion, and Hellfire.",
      "details": "Crits: Burn ticks do not crit by default. With Ignite, Burn ticks can critically hit using your effective Crit Chance and Crit Damage (Hunt Focus / Precision included). Burn tick base 12. Hellfire (cap 16) and Hot Pursuit (cap 14) add to the tick base; Inferno ramp +2.5%/turn, cap 20%. Every 4 Burn ticks Detonate for ×1.55. Formula: tick = round(tick damage × (1 + min(ramp, 20) ÷ 100)) × (1 − enemy Fire resist ÷ 100), tick damage = round((12 + Hellfire + Hot Pursuit) × (1 + Spell Power ÷ 135) × (1 + Fire Mastery ÷ 135)), 4 turns."
    },
    {
      "name": "Poison",
      "element": "poison",
      "desc": "Damage over time that stacks on the target. Poison Mastery and Legendaries like Toxic, Decay, and Venom Surge extend duration and ramp damage.",
      "details": "Crits: Poison ticks never use Crit Damage (including Miasma). Bonus Poison hits (Miasma, Bile Touch) also ignore Crit Damage — they scale with Spell Power, Poison Mastery, and stacks. Bile Touch only triggers on a critical attack. Decay ramps +4% per tick, cap 50%. Formula: tick = round(damage per stack × (1 + (min(stacks, 15) − 1) × 0.34) × (1 + decay ramp ÷ 100)) × (1 − enemy Poison resist ÷ 100), damage per stack = round(3.8 × (1 + Spell Power ÷ 160) × (1 + Poison Mastery ÷ 180)), 5 turns, 12 stacks max (400 with Deadly Toxin)."
    },
    {
      "name": "Shock",
      "element": "lightning",
      "desc": "Lightning stacks with end-of-turn lightning ticks. Static and Overcharge each keep their own ramp pool (+5.5% per proc, cap 50% per pool) and the pools add together.",
      "details": "Crits: Shock ticks and Lightning proc hits do not use Crit Damage. Some Legendaries (Thundercall, Shock Overcharge, Voltaic Touch) grant bonus Lightning damage only when the attack crits. Voltaic Touch crits apply 2 Shock stacks and Ionize. Formula: tick = round(tick damage × (1 + sum of ramps ÷ 100)) × (1 − enemy Lightning resist ÷ 100), tick damage = round((8 + surge) × (1 + Spell Power ÷ 100) × (1 + Lightning Mastery ÷ 100)), 3 turns, 5 stacks max. Lightning hit = round(base × (1 + Spell Power ÷ 100) × (1 + Lightning Mastery ÷ 100)) × Legendary strength × (1 + stacks × 4.5%) × 0.5."
    },
    {
      "name": "Bleed",
      "element": "bleed",
      "desc": "Physical damage over time from open wounds. Bleed Mastery and bleed Legendaries like Blood Rush, Lacerate, and Frenzy scale with stacks.",
      "details": "Crits: Bleed ticks do not crit by default. With Hemorrhage, ticks can crit using effective Crit Chance / Crit Damage (Hunt Focus / Precision included) × (1 + 0.25 × Legendary strength) extra multiplier. Formula: tick = round(damage per stack × (1 + (min(stacks, 14) − 1) × 0.16) × (1 − enemy Bleed resist ÷ 100)), damage per stack = round(11 × (1 + Attack Power ÷ 100) × (1 + Bleed Mastery ÷ 100)), 5 turns, 12 stacks max."
    },
    {
      "name": "Barrier (Status)",
      "element": "holy",
      "desc": "Temporary shield that absorbs damage before Health. Gained from Holy Legendaries (Sanctuary, Ironbound, Ice Armor). Some effects prevent Barrier from expiring.",
      "details": "Barrier absorbs damage before Health. Max Barrier = 60% max Health. Expires after 5 turns unless Unbreakable is equipped (Unbreakable also makes grants ×1.4). Bulwark and Ironbark reduce incoming damage while Barrier is up; Frozen Wall and Living Briar reflect absorbed damage."
    },
    {
      "name": "Lucky Hit",
      "element": "—",
      "desc": "A bonus proc roll on attacks. Some Shadow and Lightning effects trigger extra bonuses when a Lucky Hit lands.",
      "details": "Shadowstep adds +1 Lucky Hit stack per proc. Stacks boost Dodge while Shadowstep is equipped. Separate from Crit Chance / Crit Damage."
    },
    {
      "name": "Crits & Status Effects",
      "element": "—",
      "desc": "Status tick crits and Shatter use the same Critical Chance / Crit Damage as attacks (including Hunt Focus and Precision). Only specific Legendaries unlock crits on damage-over-time ticks (Ignite for Burn, Hemorrhage for Bleed).",
      "details": "Poison ticks and bonus Poison hits (incl. Miasma) never scale with Crit Damage — they use Spell Power, Poison Mastery, and stacks. Shock ticks and Lightning proc hits do not use Crit Damage. Burn ticks can crit only with Ignite. Bleed ticks can crit only with Hemorrhage (+ extra multiplier). Shatter chance = effective Crit Chance; Shatter damage ×Crit Damage if triggering attack was a crit. Freeze itself deals no damage."
    },
    {
      "name": "Freeze",
      "element": "frost",
      "desc": "Crowd-control status that prevents the frozen target from acting. After breaking free, targets gain brief freeze immunity — Freeze procs still apply Brittle (Shatterable, but no crowd control). Frost Legendaries like Shatter and Ice Lance interact with Freeze and Brittle. Deep enemies thaw faster: at most 2 skipped turns in a row, then 3 turns of freeze immunity; enemy Freeze resist starts at depth 1,500 and grows over the next 3,000 depths, up to 60%.",
      "details": "Freeze deals no damage. Shatter chance = effective Critical Chance (Hunt Focus included). Shatter damage is ×Crit Damage when the triggering attack was a crit. Ice Lance / Shatter Strike require a crit vs Frozen or Brittle."
    },
    {
      "name": "Ionize",
      "element": "lightning",
      "desc": "Applied by Voltaic Touch crits for 3 turns. The enemy takes +25% damage from your Shock ticks and Lightning procs (not other schools).",
      "details": "Scales with Legendary strength. Cleansed by effects that remove debuffs."
    },
    {
      "name": "Umbra",
      "element": "shadow",
      "desc": "Applied by Ambush, Void Strike and Shadow Echo bursts for 5 turns. While active, your attacks deal +40% damage and an extra Spell Power Shadow hit each attack.",
      "details": "Bridges the gap while the enemy is Stun-immune. Scales with Legendary strength. The extra Shadow hit is reduced by the target's Shadow resist (in Arena too)."
    },
    {
      "name": "Dazed",
      "element": "shadow",
      "desc": "Applied by Aftermath for 3 turns when Stun ends. The enemy takes +75% damage while Dazed (item text still says +68%).",
      "details": "Dazed does not count as a fresh Stun for Void Strike or Ambush."
    },
    {
      "name": "Sanguine",
      "element": "vampire",
      "desc": "You are Sanguine while at 85% Health or more. Vampire Mastery attacks hit up to +75% harder and you take damage × (1 − Vampire commitment × 22%), ×0.78 at full commitment (since 1.0.10.7; before it was always ×0.78); Bloodthrill, Crimson Strike and Sanguine Fury key off it.",
      "details": "Life Steal, Blood Siphon and Leech keep you in the window."
    },
    {
      "name": "Stun",
      "element": "shadow",
      "desc": "Crowd-control status: the stunned enemy skips its next action (1 turn). Applied by Shadow Mastery procs (chance = min(1, Shadow Mastery ÷ full-kit budget) × 30%) and by Nightfall Lucky Hits (15% × Legendary strength). Iron Will ignores up to 2 Freezes or Stuns per fight.",
      "details": "A fresh Stun (not a refresh, not Dazed) triggers Void Strike; a crit vs a Stunned enemy triggers Ambush once per Stun; applying a Stun cleanses you with Veilwalk; when it ends Aftermath leaves the enemy Dazed."
    },
    {
      "name": "Prey Mark",
      "element": "execute",
      "desc": "Execute set stacks (4+ Execute pieces): each hit adds a stack, the enemy takes +10% damage per stack (cap 14), and each turn takes round(stacks × (Attack Power × 16 + Execute Mastery × 8)).",
      "details": "Bloodhunt with 8+ Execute pieces: +2 stacks per hit, cap +6 and the tick × 1.45."
    }
  ],
  "legendary": [
    {
      "effect": "SHATTER",
      "item": "Bone King's Crown",
      "element": "frost",
      "summary": "Frozen or Brittle enemies Shatter based on your Critical Chance, dealing massive Frost damage.",
      "mechanics": "Shatter chance vs Frozen or Brittle equals your effective Critical Chance (including Hunt Focus; scales with Legendary strength on the Shatter proc roll). Damage uses Crit Damage when the triggering attack crits. Ice Nova doubles the next Shatter after 5 Freeze/Brittle applications. Shatter Strike forces Shatter on crits vs Frozen or Brittle. [Trigger: 35% chance per attack + every attack vs Frozen/Brittle (chance = Crit Chance × Legendary strength)]",
      "combat": "On every attack vs a Frozen/Brittle enemy (and again when this effect procs): chance = effective Crit Chance × Legendary strength. Damage = round(18 × (1 + Spell Power/100) × (1 + Frost Mastery/100)) × (Crit Damage/100 if the attack crits) × Legendary strength × 2 (Ice Nova charge) × 1.15. The frost mark is then cleared (Absolute Zero: left Brittle)."
    },
    {
      "effect": "INFERNO",
      "item": "Crown of Eternal Flame",
      "element": "burn",
      "summary": "Burn damage increases every turn (ramps, then soft-caps).",
      "mechanics": "Each active Burn turn adds +2.5% × Legendary strength (rounded) to the Inferno ramp, capped at 20%. The cap does not scale with Legendary strength. Burn lasts 4 turns. [Trigger: on proc]",
      "combat": "Each turn a Burn ticks: Inferno ramp += round(4.5 × Legendary strength), cap 42. Proc (35%): Burn ramp = min(42, max(ramp, Inferno ramp)). Burn tick = Burn damage × (1 + ramp/100)."
    },
    {
      "effect": "EXECUTE",
      "item": "Helm of the First Hunter",
      "element": "execute",
      "summary": "Critical hits deal bonus damage always; much stronger in Execute range.",
      "mechanics": "Critical hits deal × (1 + 0.65 × Legendary strength) in Execute range; out of Execute range × (1 + 0.28 × Legendary strength), only with 6+ Execute pieces. Execute sets: 6+ pieces gain +12.5% attack damage per piece; 4+ pieces stack Prey Mark (+10% per stack, cap 14, each turn the enemy takes round(stacks × (Attack Power × 16 + Execute Mastery × 8))). [Trigger: on crit]",
      "combat": "On a critical hit: damage × (1 + 0.65 × Legendary strength) in Execute range; out of range × (1 + 0.28 × Legendary strength), only with 6+ Execute pieces. Execute range = enemy Health ≤ 35% + min(15%, Execute Mastery/400) (+ Death Mark)."
    },
    {
      "effect": "OVERCHARGE",
      "item": "Storm Mantle",
      "element": "lightning",
      "summary": "Applies Shock and ramps Shock tick damage by 2.25% per proc (own ramp pool, cap 50%).",
      "mechanics": "Each proc adds +5.5% to Overcharge's own Shock ramp pool, capped at 50% per pool. Pools from different sources (Static, Overcharge) add together. Shock lasts 3 turns. [Trigger: on proc] The item text still says 2.25%/proc; patch notes and code say 5.5%/proc, cap 50% each.",
      "combat": "Proc (35%): applies 1 Shock stack (cap 5, 3 turns) and adds +5.5 to Overcharge's own Shock ramp (cap 50). Shock tick = tick damage × (1 + sum of ramps/100)."
    },
    {
      "effect": "BLOOD RUSH",
      "item": "Blooddrinker Pauldrons",
      "element": "bleed",
      "summary": "Whenever Bleed deals damage, recover a portion of your maximum Health.",
      "mechanics": "Applies Bleed. Each Bleed tick heals 5% of your max Health (× Legendary strength). Bleed lasts 4 turns. [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Bleed (+1 stack, cap 12, 5 turns). Each Bleed tick heals round(max Health × 5% × Legendary strength) (× Beacon)."
    },
    {
      "effect": "SHADOW ECHO",
      "item": "Void Shoulders",
      "element": "shadow",
      "summary": "Shadow procs echo; Ambush & Void Strike hit harder.",
      "mechanics": "Shadow-type Legendary procs can echo (×2). Ambush / Void Strike bursts gain ×1.65 instead (single burst). [Trigger: passive, while equipped]",
      "combat": "When a Shadow Legendary procs: with Legendary strength ≥ 1 it always fires twice (below 1: chance Legendary strength × 100% + proc bonus). Ambush / Void Strike are not doubled; their burst is × (1 + 0.65 × Legendary strength) instead. Umbra attacks are also strengthened."
    },
    {
      "effect": "THORNS",
      "item": "Hollow Plate of Silence",
      "element": "thorns",
      "summary": "Reflect Attack Power damage when hit. Scales with Attack Power and Thorns Mastery.",
      "mechanics": "Reflect = 18 × (1 + Attack Power / 100) × (1 + Thorns Mastery / 100), rounded, minimum 1. Enables the Thorns school reflect; Thorns Mastery commitment also reduces damage taken (up to 24%). [Trigger: passive, when you take damage]",
      "combat": "When an enemy hit lands on you: reflect round(18 × (1 + Attack Power/100) × (1 + Thorns Mastery/100)) as Thorns damage. Thorns commitment also cuts damage taken, by up to 24%."
    },
    {
      "effect": "LIVING FIRE",
      "item": "Infernal Chestguard",
      "element": "burn",
      "summary": "Burn damage heals you for a portion of your maximum Health.",
      "mechanics": "Applies/refreshes Burn (4 turns). Each Burn tick heals 5% max Health (× Legendary strength). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies/refreshes Burn (4 turns). Each Burn tick heals round(max Health × 5% × Legendary strength) (× Beacon)."
    },
    {
      "effect": "ICE ARMOR",
      "item": "Frostwoven Robe",
      "element": "frost",
      "summary": "Gain Barrier equal to a portion of your maximum Health whenever Freeze is applied.",
      "mechanics": "Grants Barrier = 4% max Health (Holy Mastery soft-caps the bonus). Works on Freeze and Brittle applies (including mastery procs). [Trigger: passive, when Freeze applies]",
      "combat": "Whenever you apply Freeze or Brittle (procs and Frost Mastery): Barrier += round(max Health × 4% × Legendary strength) × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "TOXIC",
      "item": "Venom Wraps",
      "element": "poison",
      "summary": "Poison lasts twice as long.",
      "mechanics": "Applies Poison. Poison duration doubled: 5 → 10 turns while equipped. Default stack cap is 12 (400 with Deadly Toxin). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Poison. Poison duration = 5 × (1 + Legendary strength) turns (10 at Legendary strength 1)."
    },
    {
      "effect": "FINISHER",
      "item": "Execution Bindings",
      "element": "execute",
      "summary": "Attacks deal ×1.22 damage always, ×1.45 in Execute range (scales with Legendary strength).",
      "mechanics": "Game code uses ×1.2 out of Execute range and ×1.5 in Execute range (× Legendary strength); the item text still shows the older ×1.22 / ×1.45 (patch notes now say ×1.2 / ×1.5). Separate from Execute Crit. [Trigger: passive, always / Execute range]",
      "combat": "Every attack: damage × (1 + 0.5 × Legendary strength) in Execute range; out of range × (1 + 0.2 × Legendary strength), only with 6+ Execute pieces. Multiplies on top of the Execute crit bonus."
    },
    {
      "effect": "SPELL SURGE",
      "item": "Arcane Cuffs",
      "element": "neutral",
      "summary": "Each proc increases Spell Power by 2.5% of your current Spell Power (compounding). Stacks up to 15 times.",
      "mechanics": "+2.5% of current Spell Power per proc (compounding), max 15 stacks. Spell Power persists for the fight. [Trigger: on proc]",
      "combat": "Proc (35%), while stacks < 15: Spell Power += max(1, round(Spell Power × 2.5% × Legendary strength)) for the rest of the fight (+1 stack)."
    },
    {
      "effect": "IGNITE",
      "item": "Gloves of Embers",
      "element": "burn",
      "summary": "Burn damage can critically hit.",
      "mechanics": "Applies Burn. Burn ticks can critically hit using your effective Crit Chance and Crit Damage (Hunt Focus / Precision included). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Burn. Each Burn tick rolls effective Crit Chance; on a crit, tick × Crit Damage/100 (Precision included)."
    },
    {
      "effect": "ICE LANCE",
      "item": "Frozen Fingers",
      "element": "frost",
      "summary": "Critical hits against Frozen or Brittle enemies deal bonus Frost damage.",
      "mechanics": "On crit vs Frozen or Brittle: bonus Frost damage = 48% Attack Power × Legendary strength. [Trigger: 35% chance per attack, needs a crit vs Frozen/Brittle]",
      "combat": "Proc (35%), only on a crit vs a Frozen/Brittle enemy: bonus Frost hit = round(Attack × 0.48 × Legendary strength), where Attack = the attack's Attack Power (Attack Power + Spell Power contribution)."
    },
    {
      "effect": "PRECISION",
      "item": "Assassin Gloves",
      "element": "crit",
      "summary": "Critical damage greatly increased (weapon crits, Ignite Burn, Hemorrhage Bleed, and Shatter).",
      "mechanics": "+65 Crit Damage while equipped (weapon crits, Ignite Burn ticks, Hemorrhage Bleed ticks, and Shatter when the attack crits). [Trigger: passive, always equipped]",
      "combat": "Always: Crit Damage += 65 × Legendary strength. Used by weapon crits, Ignite/Hemorrhage tick crits, and Shatter on a crit."
    },
    {
      "effect": "STATIC",
      "item": "Stormborn Legguards",
      "element": "lightning",
      "summary": "Applies Shock and ramps end-of-turn lightning ticks by 2.25% per proc (own ramp pool, cap 50%).",
      "mechanics": "Each proc adds +5.5% to Static's own Shock ramp pool, capped at 50% per pool. Stacks with Overcharge's pool instead of sharing one counter. [Trigger: on proc] The item text still says 2.25%/proc; patch notes and code say 5.5%/proc, cap 50% each.",
      "combat": "Proc (35%): applies 1 Shock stack and adds +5.5 to Static's own Shock ramp (cap 50, stacks with Overcharge / Shock Overcharge). Shock tick × (1 + ramp/100)."
    },
    {
      "effect": "NECROTIC",
      "item": "Gravewalker Leggings",
      "element": "poison",
      "summary": "Poison also deals Shadow damage.",
      "mechanics": "Applies Poison. Poison ticks also deal Shadow damage type. [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Poison. Each Poison tick also deals a Shadow tick = round(Poison tick × 0.35 × Legendary strength)."
    },
    {
      "effect": "COMBUSTION",
      "item": "Flamestride Pants",
      "element": "burn",
      "summary": "Burn damage increases after every Burn tick.",
      "mechanics": "Applies Burn. The Burn ramp increases after every Burn tick. Ramps from Combustion, Inferno and Meteor Core no longer overwrite each other. [Trigger: on proc]",
      "combat": "Proc (35%): applies Burn. After every Burn tick: Burn ramp += round(4 × Legendary strength), cap 42. Burn tick × (1 + ramp/100)."
    },
    {
      "effect": "GLACIAL STEP",
      "item": "Frostwalkers",
      "element": "frost",
      "summary": "Every turn while Frozen or Brittle, enemies take increased Frost damage.",
      "mechanics": "Frozen or Brittle enemies take Glacial Step frost ticks (base 10, scales with Spell Power and Frost Mastery). [Trigger: passive, each turn enemy is Frozen or Brittle]",
      "combat": "End of each turn while the enemy is Frozen/Brittle: Frost tick = round(10 × (1 + Spell Power/100) × (1 + Frost Mastery/100)) × (1 − Frost resist) × Legendary strength."
    },
    {
      "effect": "HOT PURSUIT",
      "item": "Ash Boots",
      "element": "burn",
      "summary": "Each consecutive attack increases Burn damage.",
      "mechanics": "Each proc adds round(1.25 × Legendary strength) to the Hot Pursuit bonus (normally +1), capped at 14, then refreshes Burn and syncs the tick damage. [Trigger: on proc]",
      "combat": "Proc (35%): Hot Pursuit bonus += round(1.25 × Legendary strength) (cap 14), then applies Burn. Burn tick = round((12 + Hellfire + Hot Pursuit) × (1 + Spell Power/135) × (1 + Fire Mastery/135))."
    },
    {
      "effect": "SHADOWSTEP",
      "item": "Silent Boots",
      "element": "shadow",
      "summary": "Lucky Hits increase Dodge Rating.",
      "mechanics": "+1 Lucky Hit stack per proc (+1.25% Dodge per stack while equipped). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): +1 Lucky Hit stack. Dodge chance += stacks × 1.25 × Legendary strength (the Dodge cap of 15% still applies)."
    },
    {
      "effect": "THUNDERCALL",
      "item": "Stormborn Charm",
      "element": "lightning",
      "summary": "Shock effects deal bonus critical damage.",
      "mechanics": "Applies Shock. On crit: bonus Lightning hit (proc base 9, scales with Spell Power and stacks). [Trigger: 35% chance per attack, bonus hit on crit]",
      "combat": "Proc (35%): applies Shock. On a crit, also a Lightning hit with base 9 (see Lightning hit under Stormheart)."
    },
    {
      "effect": "ARCANE POWER",
      "item": "Ancient Charm",
      "element": "neutral",
      "summary": "Applies Burn, Poison, and Shock in one proc.",
      "mechanics": "One proc applies Burn, Poison and Shock at once. Silent proc (no own log line). [Trigger: on proc]",
      "combat": "Proc (35%): applies Burn, Poison and 1 Shock stack at once, each with its normal tick formula."
    },
    {
      "effect": "BLOOD MAGIC",
      "item": "Crimson Charm",
      "element": "vampire",
      "summary": "Healing also grants temporary Attack Power.",
      "mechanics": "Grants temporary Attack Power when this silent proc fires (stacks with other temporary Attack Power such as Bloodfeast). Part of the Vampire school kit. [Trigger: silent proc]",
      "combat": "Proc (35%): temporary Attack Power += round(3 × Legendary strength). It stacks for the whole fight and is added to Attack Power on every hit."
    },
    {
      "effect": "DEEP FREEZE",
      "item": "Frozen Band",
      "element": "frost",
      "summary": "Freeze lasts one extra turn (after depth thaw resist).",
      "mechanics": "Attempts Freeze (or Brittle during freeze immunity). Adds +1 Freeze/Brittle turn after depth resist (so Frozen Band still grants an extra skip at deep depths). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): attempts Freeze (Brittle during freeze immunity). Freeze/Brittle duration = max(1, round(1 × depth multiplier)) + Legendary strength turns."
    },
    {
      "effect": "SCORCH",
      "item": "Burning Ring",
      "element": "burn",
      "summary": "Each Burn tick shreds enemy Resist (max 22% per fight).",
      "mechanics": "Applies Burn. Each Burn tick shreds 3% Resist on the target, up to 22% for the fight. [Trigger: on proc]",
      "combat": "Proc (35%): applies Burn. Each Burn tick lowers the enemy's Fire resist by 3 × Legendary strength points, up to 22 × Legendary strength in total."
    },
    {
      "effect": "DECAY",
      "item": "Poison Ring",
      "element": "poison",
      "summary": "Poison damage ramps up every turn.",
      "mechanics": "Applies Poison. Poison tick ramp +4% per tick (× Legendary strength, cap 50%). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Poison. Each Poison tick: decay ramp += round(4 × Legendary strength), cap 50. Poison tick × (1 + ramp/100)."
    },
    {
      "effect": "LEECH",
      "item": "Vampire Band",
      "element": "vampire",
      "summary": "Critical hits restore a portion of your maximum Health.",
      "mechanics": "Crits heal 8% max Health (× Legendary strength), on top of Life Steal and Blood Siphon. Not based on damage dealt. [Trigger: on crit]",
      "combat": "On every critical hit: heal round(max Health × 8% × Legendary strength) (× Beacon). Does not depend on damage dealt."
    },
    {
      "effect": "DIVINE LIGHT",
      "item": "Holy Ring",
      "element": "holy",
      "summary": "Lay on Hands also grants Barrier equal to half the Health restored (capped vs max Health).",
      "mechanics": "Lay on Hands heals also grant Barrier = 50% of heal amount, capped at 3% max Health. Does not trigger off Life Steal or damage-over-time heals (Blood Rush, Living Fire). [Trigger: Lay on Hands heal only]",
      "combat": "Whenever Lay on Hands heals you: Barrier += min(round(heal × 0.5 × Legendary strength), round(max Health × 3% × Legendary strength))."
    },
    {
      "effect": "SHOCK OVERCHARGE",
      "item": "Thunder Ring",
      "element": "lightning",
      "summary": "Critical Lightning effects deal bonus Shock damage.",
      "mechanics": "Applies Shock + ramp. On crit: bonus Lightning hit (proc base 11), +4.5% per Shock stack on the target like every Lightning hit. [Trigger: 35% chance per attack, bonus hit on crit]",
      "combat": "Proc (35%): applies Shock and adds +5.5 to its own Shock ramp (cap 50). On a crit, also a Lightning hit with base 11."
    },
    {
      "effect": "ICE NOVA",
      "item": "Frozen Crystal",
      "element": "frost",
      "summary": "After five successful Freeze or Brittle applications, your next Shatter deals double damage.",
      "mechanics": "Tracks Freeze and Brittle applications. After 5 successful marks, your next Shatter deals double damage. [Trigger: passive, on every Freeze/Brittle you apply]",
      "combat": "Counts your Freeze/Brittle applications. At 5: next Shatter deals ×2 (chance = min(1, Legendary strength)), then the counter resets."
    },
    {
      "effect": "METEOR CORE",
      "item": "Burning Ember",
      "element": "burn",
      "summary": "Applies Burn with +60% tick damage and a 12% ramp floor (scales with Legendary strength).",
      "mechanics": "Applies Burn with +60% tick damage and sets the Burn ramp to at least 12% (both × Legendary strength). Sets a floor instead of maximum intensity, so it no longer overwrites Inferno / Combustion ramps. [Trigger: on proc]",
      "combat": "Proc (35%): applies Burn with tick = Burn tick × (1 + 0.6 × Legendary strength) and ramp ≥ round(12 × Legendary strength)."
    },
    {
      "effect": "VENOM SURGE",
      "item": "Poison Idol",
      "element": "poison",
      "summary": "Poison ticks twice each turn.",
      "mechanics": "Applies Poison. Poison ticks twice per turn (follow-up tick at 54% strength, × Legendary strength). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Poison. Each turn Poison ticks a second time for round(Poison tick × 0.54 × Legendary strength)."
    },
    {
      "effect": "HEMORRHAGE",
      "item": "Blood Relic",
      "element": "bleed",
      "summary": "Bleed damage can critically hit for greatly increased damage.",
      "mechanics": "Applies Bleed. Bleed ticks can crit using your effective Crit Chance and Crit Damage (Hunt Focus / Precision included), plus ×1.25 Hemorrhage crit multiplier. [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Bleed. Each Bleed tick rolls effective Crit Chance; on a crit, tick × Crit Damage/100 × (1 + 0.25 × Legendary strength)."
    },
    {
      "effect": "ARCANE ECHO",
      "item": "Arcane Orb",
      "element": "neutral",
      "summary": "Spell-based Legendary effects activate twice.",
      "mechanics": "Spell-type Legendary procs (visible spell list) activate twice. Does not double silent or passive effects. [Trigger: passive, doubles spell procs]",
      "combat": "When a Spell-type Legendary procs: with Legendary strength ≥ 1 it fires twice (below 1: chance Legendary strength × 100% + proc bonus). Multiplies with Overload (×2) and Shadow Echo."
    },
    {
      "effect": "TEMPEST",
      "item": "Storm Totem",
      "element": "lightning",
      "summary": "Shock damage ignores 10% of enemy Elemental Resist.",
      "mechanics": "Applies Shock. Your Shock ticks ignore 10% of the enemy's Elemental Resist (e.g. 40% → 30%). Since Season 1 Lightning procs and Shock never take Armor for anyone, so Tempest no longer deals with Armor. [Trigger: on proc]",
      "combat": "Proc (35%): applies Shock. While equipped, every Shock tick uses max(0, enemy Lightning resist − 10)% instead of the full resist."
    },
    {
      "effect": "STORMBLADE",
      "item": "Stormbreaker Blade",
      "element": "lightning",
      "summary": "Lightning hits apply Shock and deal bonus damage per Shock stack.",
      "mechanics": "Applies Shock. Lightning hit proc base 11. +1 Stormblade surge stack per attack (× Legendary strength, cap 10), added to the Shock tick base (8). [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Shock plus a Lightning hit with base 11. Every attack: surge += Legendary strength (cap 10); Shock tick = round((8 + surge) × (1 + Spell Power/100) × (1 + Lightning Mastery/100))."
    },
    {
      "effect": "STORMHEART",
      "item": "Conductor's Plate",
      "element": "lightning",
      "summary": "Lightning damage against Shocked enemies increases by 2.5% per Shock stack.",
      "mechanics": "Lightning hits +3% and Shock ticks +2% per Shock stack (× Legendary strength). [Trigger: passive, vs Shocked enemies]",
      "combat": "Lightning hits × (1 + Shock stacks × 3% × Legendary strength); Shock ticks × (1 + Shock stacks × 2% × Legendary strength). Lightning hit = round(base × (1 + Spell Power/100) × (1 + Lightning Mastery/100)) × Legendary strength × (1 + stacks × 4.5%) × 0.5."
    },
    {
      "effect": "VOLTAIC TOUCH",
      "item": "Voltaic Gauntlets",
      "element": "lightning",
      "summary": "Critical hits apply 2 Shock stacks, apply Ionize (+25% Lightning taken for 3 turns), and deal a bonus Lightning hit.",
      "mechanics": "On crit: applies 2 Shock stacks, applies Ionize for 3 turns (enemy takes +25% Lightning damage from Shock ticks and Lightning procs only, × Legendary strength) and deals a bonus Lightning hit (+7% per Shock stack). [Trigger: on proc; requires crit]",
      "combat": "Proc (35%), only on a crit: max(1, round(2 × Legendary strength)) Shock stacks, then Ionize for max(1, round(3 × Legendary strength)) turns (Lightning taken × (1 + 0.25 × Legendary strength)), then a Lightning hit with base 11. Lightning hits vs Shocked enemies × (1 + 0.07 × Legendary strength)."
    },
    {
      "effect": "MIASMA",
      "item": "Miasma Crown",
      "element": "poison",
      "summary": "Attacks apply Poison and deal bonus Poison damage per stack.",
      "mechanics": "Applies Poison. Bonus Poison hit (proc base 8). +4.5% attack damage per Poison stack. [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): applies Poison plus a Poison hit = round(8 × (1 + Spell Power/160) × (1 + Poison Mastery/180)) × Legendary strength × (1 + Poison stacks × 4.5%) × 1.6."
    },
    {
      "effect": "PLAGUEHEART",
      "item": "Plagueheart Carapace",
      "element": "poison",
      "summary": "Poison hits deal +2% damage per Poison stack (cap 15). Poison ticks deal +7.5% damage.",
      "mechanics": "Poison hits +2% per Poison stack (stacks counted up to 15), Poison ticks +7.5%. [Trigger: passive, vs poisoned enemies]",
      "combat": "Poison hits × (1 + min(stacks, 15) × 2% × Legendary strength). Poison ticks × (1 + 0.075 × Legendary strength)."
    },
    {
      "effect": "BILE TOUCH",
      "item": "Bile-Tipped Gauntlets",
      "element": "poison",
      "summary": "Critical hits apply Poison and deal bonus Poison damage.",
      "mechanics": "On crit: applies Poison and bonus Poison hit (proc base 8). +6.5% attack damage vs poisoned targets. [Trigger: 35% chance per attack, needs a crit]",
      "combat": "Proc (35%), only on a crit: applies Poison plus a Poison hit with base 8 (formula under Miasma). Poison hits vs Poisoned enemies × (1 + 0.065 × Legendary strength)."
    },
    {
      "effect": "SHATTER STRIKE",
      "item": "Crimson Sword of Frost",
      "element": "frost",
      "summary": "Critical hits against Frozen or Brittle enemies always Shatter.",
      "mechanics": "Crit vs Frozen or Brittle always attempts Shatter at 100% proc rate (vs normal Shatter chance = Critical Chance). [Trigger: 35% chance per attack, needs a crit vs Frozen/Brittle]",
      "combat": "Proc (35%), only on a crit vs a Frozen/Brittle enemy: Shatter at 100% chance (normally it is Crit Chance), using the Shatter damage formula."
    },
    {
      "effect": "HELLFIRE",
      "item": "Infernal Blade",
      "element": "burn",
      "summary": "Every attack increases Burn damage.",
      "mechanics": "Each attack adds round(1.25 × Legendary strength) to the Hellfire bonus (normally +1, +2 with Genesis), capped at 16. The bonus adds to the Burn tick base (12). The cap does not scale with Legendary strength. [Trigger: passive, every attack]",
      "combat": "Every attack: Hellfire bonus += round(1.25 × Legendary strength) (cap 16), added to the Burn tick base (12 + Hellfire + Hot Pursuit). Proc (35%): applies/refreshes Burn."
    },
    {
      "effect": "DEADLY TOXIN",
      "item": "Venom Fang",
      "element": "poison",
      "summary": "Each proc applies 2 Poison stacks and raises the stack cap (tick damage still soft-caps at 15 stacks).",
      "mechanics": "Each proc applies 2 Poison stacks (normal is 1). Stack cap raised to 400, but tick damage only counts up to 15 stacks. [Trigger: on proc]",
      "combat": "Proc (35%): applies round(2 × Legendary strength) Poison stacks. Poison stack cap = 12 + 388 × Legendary strength (400 at Legendary strength 1). Tick damage still counts at most 15 stacks."
    },
    {
      "effect": "SPELLCHAIN",
      "item": "Arcane Tome",
      "element": "neutral",
      "summary": "On proc, 25% chance to apply Burn a second time.",
      "mechanics": "On proc, 25% chance to apply Burn a second time (logged as \"Spellchain rekindles Burn.\"). [Trigger: on proc; 25% echo]",
      "combat": "Proc (35%): extra 25% (+ proc bonus) chance to apply Burn once more."
    },
    {
      "effect": "FROZEN WALL",
      "item": "Ice Shield",
      "element": "frost",
      "summary": "Gain Barrier equal to a portion of your maximum Health. When Barrier absorbs damage, reflects Frost equal to the amount absorbed.",
      "mechanics": "Grants Barrier = 4% max Health. Whenever Barrier absorbs a hit, deals Frost damage to the attacker equal to 100% of the amount absorbed (× Legendary strength). [Trigger: on proc / when Barrier absorbs]",
      "combat": "Proc (35%): Barrier += round(max Health × 4% × Legendary strength) (× (1 + min(0.35, Holy Mastery/8000))). When Barrier absorbs a hit, reflect Frost = max(1, round(absorbed × 1.0 × Legendary strength))."
    },
    {
      "effect": "LAST STAND",
      "item": "Blood Shield",
      "element": "holy",
      "summary": "Lethal damage instead consumes all Barrier.",
      "mechanics": "If a hit would kill you, it consumes all Barrier instead. Requires Barrier remaining. [Trigger: passive, lethal damage]",
      "combat": "When a hit would kill you and Barrier > 0: that hit deals 0 and all Barrier is consumed."
    },
    {
      "effect": "IRONBOUND",
      "item": "Girdle of the Bulwark",
      "element": "holy",
      "summary": "Gain Barrier equal to a portion of your maximum Health whenever you Block.",
      "mechanics": "Blocking grants Barrier = 3% max Health. [Trigger: passive, on Block]",
      "combat": "On every Block: Barrier += round(max Health × 3% × Legendary strength) × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "EVASIVE FLOW",
      "item": "Phantom Cord",
      "element": "shadow",
      "summary": "Dodge chance increases after every Dodge.",
      "mechanics": "Each successful Dodge adds stacks (+1.25% Dodge per stack, cap 5) for the rest of the fight. [Trigger: passive, after Dodge]",
      "combat": "After each Dodge: stacks = min(5, stacks + Legendary strength). Dodge chance += stacks × 1.25 for the rest of the fight."
    },
    {
      "effect": "RETRIBUTION",
      "item": "Warlord's Belt",
      "element": "thorns",
      "summary": "Blocked attacks reflect Thorns damage.",
      "mechanics": "Blocked attacks reflect Thorns damage (Attack Power × Thorns Mastery scaling) back to the attacker. [Trigger: passive, on Block]",
      "combat": "On every Block: reflect your full Thorns damage = round(18 × (1 + Attack Power/100) × (1 + Thorns Mastery/100)) to the attacker. Deals 0 without the THORNS effect."
    },
    {
      "effect": "OPEN WOUNDS",
      "item": "Bloodletter",
      "element": "bleed",
      "summary": "Attacks deal bonus damage per Bleed stack on the target (Attack Power scaling).",
      "mechanics": "Applies Bleed. Attacks gain +2.6% damage per Bleed stack on target. [Trigger: 35% chance per attack (Bleed); damage bonus passive vs Bleeding]",
      "combat": "Proc (35%): applies Bleed. Attacks vs a Bleeding enemy × (1 + Bleed stacks × 2.6% × Legendary strength)."
    },
    {
      "effect": "FRENZY",
      "item": "Crimson Greaves",
      "element": "bleed",
      "summary": "While the enemy is Bleeding, gain Attack Speed based on Bleed stacks.",
      "mechanics": "While enemy Bleeds: +1.35% Attack Speed per Bleed stack (cap 15%). [Trigger: 35% chance per attack (Bleed); Attack Speed passive while the enemy Bleeds]",
      "combat": "Proc (35%): applies Bleed (+1 stack, cap 12, 5 turns). While the enemy Bleeds: Attack Speed += min(15, Bleed stacks × 1.35) × Legendary strength. This adds to your double-attack chance (cap 50%, 70% with Relentless)."
    },
    {
      "effect": "LACERATE",
      "item": "Crown of Gore",
      "element": "bleed",
      "summary": "Hits against Bleeding enemies deepen the wound, adding a Bleed stack.",
      "mechanics": "Applies Bleed. Hits against Bleeding targets add +1 Bleed stack. [Trigger: 35% chance per attack (Bleed); +1 stack on every hit vs Bleeding]",
      "combat": "Proc (35%): applies Bleed. Every hit vs a Bleeding enemy adds +1 Bleed stack (cap 12)."
    },
    {
      "effect": "BLOODLUST",
      "item": "Sanguine Plate",
      "element": "bleed",
      "summary": "Hits against Bleeding enemies grant temporary Attack Power (scales with Attack Power).",
      "mechanics": "Hits vs Bleeding targets grant temporary Attack Power = 1.4% of current Attack Power (cap 24% of Attack Power). [Trigger: 35% chance per attack (Bleed); temporary Attack Power on every hit vs Bleeding]",
      "combat": "Proc (35%): applies Bleed. Every hit vs a Bleeding enemy: temporary Attack Power += max(1, round(Attack Power × 1.4% × Legendary strength)), up to round(Attack Power × 24% × Legendary strength) in total."
    },
    {
      "effect": "SERRATED EDGE",
      "item": "Serrated Band",
      "element": "bleed",
      "summary": "Attacks against Bleeding enemies deal 14% more damage.",
      "mechanics": "Attacks vs Bleeding enemies deal ×1.14 damage. [Trigger: passive, vs Bleeding enemies]",
      "combat": "Proc (35%): applies Bleed. Attacks vs a Bleeding enemy × (1 + 0.14 × Legendary strength)."
    },
    {
      "effect": "ADRENALINE",
      "item": "Adrenaline Idol",
      "element": "bleed",
      "summary": "Applying or refreshing Bleed grants a short Attack Speed burst.",
      "mechanics": "Applying Bleed grants +16% Attack Speed for 3 turns. [Trigger: 35% chance per attack (Bleed + Attack Speed burst)]",
      "combat": "Proc (35%): applies Bleed. Applying Bleed sets Attack Speed + round(16 × Legendary strength) for max(1, round(3 × Legendary strength)) turns (refreshes, does not stack)."
    },
    {
      "effect": "SANCTUARY",
      "item": "Helm of Sanctuary",
      "element": "holy",
      "summary": "Begin combat with Barrier equal to a portion of your maximum Health.",
      "mechanics": "Start fight with Barrier = 12% max Health (Holy Mastery soft-scales the grant). [Trigger: combat start]",
      "combat": "Fight start: Barrier = round(max Health × 12% × Legendary strength) × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "LAY ON HANDS",
      "item": "Gauntlets of Mercy",
      "element": "holy",
      "summary": "Attacks have a chance to heal you for a portion of your maximum Health.",
      "mechanics": "Heals 8% max Health (× Legendary strength). Pairs with Divine Light for bonus Barrier. [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): heal round(max Health × 8% × Legendary strength) (× Beacon). With Divine Light it also grants Barrier."
    },
    {
      "effect": "BEACON",
      "item": "Beacon of Hope",
      "element": "holy",
      "summary": "All healing you receive is substantially stronger.",
      "mechanics": "All healing received +25% (multiplicative). Affects Life Steal, Lay on Hands, damage-over-time heals (Blood Rush, Living Fire), etc. [Trigger: passive, all healing]",
      "combat": "Every heal you receive × (1 + 0.25 × Legendary strength), including Life Steal, Vampire Siphon, damage-over-time heals (Blood Rush, Living Fire), Lay on Hands and Aegis."
    },
    {
      "effect": "BULWARK",
      "item": "Bulwark Greaves",
      "element": "holy",
      "summary": "While you have Barrier, take reduced damage from all hits.",
      "mechanics": "Take 15% less damage from all hits while Barrier remains. [Trigger: passive, while Barrier > 0]",
      "combat": "While Barrier > 0: incoming hit damage × (1 − 0.15 × Legendary strength), applied before Barrier absorbs."
    },
    {
      "effect": "AEGIS",
      "item": "Aegis Mantle",
      "element": "holy",
      "summary": "When Barrier absorbs damage, heal for a portion of your maximum Health.",
      "mechanics": "When Barrier absorbs a hit, heal 5% max Health. [Trigger: passive, Barrier absorbs damage]",
      "combat": "Each time Barrier absorbs a hit: heal round(max Health × 5% × Legendary strength) (× Beacon)."
    },
    {
      "effect": "CONSECRATION",
      "item": "Consecrated Relic",
      "element": "holy",
      "summary": "At the end of a round where you attacked or were hit, gain a small Barrier.",
      "mechanics": "End of round (attacked or were hit): gain Barrier = 4% max Health. [Trigger: end of round if you fought]",
      "combat": "End of every round in which you attacked or were hit: Barrier += round(max Health × 4% × Legendary strength) × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "NIGHTFALL",
      "item": "Nightshackle Gauntlets",
      "element": "shadow",
      "summary": "Lucky Hits have a chance to Stun the enemy.",
      "mechanics": "On proc: 15% chance (× Legendary strength) to Stun (Lucky Hit). Synergizes with Void Strike / Veilwalk / Ambush. [Trigger: 35% chance per attack]",
      "combat": "Proc (35%): extra roll at 15 × Legendary strength% (+ proc bonus) to Stun the enemy (Dazed if the enemy is immune to crowd control). A fresh Stun can trigger Void Strike, Ambush and Veilwalk."
    },
    {
      "effect": "AMBUSH",
      "item": "Shroud of Ambush",
      "element": "shadow",
      "summary": "Once per Stun, a critical hit against a Stunned enemy deals a large Shadow burst and leaves Umbra — attacks hit harder and deal Spell Power Shadow damage.",
      "mechanics": "Once per Stun: a crit vs Stunned (not Dazed) deals a Shadow burst (base 18). Then applies Umbra for 5 turns: attacks deal +40% damage plus an extra Spell Power Shadow hit (base 14) each attack. Shadow Echo multiplies the burst ×1.65. [Trigger: passive, on crit vs Stunned]",
      "combat": "Once per Stun, on a crit vs a Stunned (not Dazed) enemy: Shadow burst = round(18 × (1 + Attack Power/100) × (1 + Shadow Mastery/100) × 1.38) × Legendary strength × max(1, Crit Damage/100) × (1 + 0.65 × Legendary strength with Shadow Echo). Then Umbra for 5 turns: attacks × (1 + 0.40 × Legendary strength) plus a Shadow poke = round(14 × (1 + Spell Power/100) × (1 + Shadow Mastery/100)) × Legendary strength."
    },
    {
      "effect": "AFTERMATH",
      "item": "Shadowmarked Leggings",
      "element": "shadow",
      "summary": "When Stun ends, the enemy is Dazed and takes +68% damage for a few turns.",
      "mechanics": "When Stun expires or breaks, apply Dazed for 3 turns. While Dazed the enemy takes +75% damage (item text still says +68%; patch notes now say +75%). [Trigger: passive, when Stun ends]",
      "combat": "When a Stun ends: Dazed for max(1, round(3 × Legendary strength)) turns. While Dazed, the enemy takes damage × (1 + 0.75 × Legendary strength)."
    },
    {
      "effect": "VEILWALK",
      "item": "Veilwalk Charm",
      "element": "shadow",
      "summary": "Applying Stun cleanses all debuffs from you.",
      "mechanics": "Applying Stun cleanses Burn, Poison, Bleed, Shock, Freeze, Brittle, Stun, and Dazed from you. [Trigger: passive, on Stun apply]",
      "combat": "Whenever you Stun the enemy: remove Burn, Poison, Bleed, Shock, Freeze, Brittle, Stun and Dazed from yourself."
    },
    {
      "effect": "VOID STRIKE",
      "item": "Void Band",
      "element": "shadow",
      "summary": "Applying a fresh Stun deals a large Shadow burst and leaves Umbra — attacks hit harder and deal Spell Power Shadow damage. Re-arms when the target acts. Does not trigger from Dazed or Stun refreshes.",
      "mechanics": "On a fresh Stun (not refresh, not Dazed): Shadow burst (base 28, Spell Power × Shadow Mastery scaling), then Umbra for 5 turns (attacks +40% and an extra Spell Power Shadow hit). Shadow Echo ×1.65. Re-arms only when the target acts. [Trigger: passive, on Stun apply]",
      "combat": "On a fresh Stun (not Dazed): Shadow burst = round(28 × (1 + Spell Power/100) × (1 + Shadow Mastery/100) × 1.38) × Legendary strength × (1 + 0.65 × Legendary strength with Shadow Echo). Then Umbra for 5 turns. In PvE it re-arms only after the enemy acts."
    },
    {
      "effect": "WARDBREAKER",
      "item": "Wardbreaker Gauntlets",
      "element": "execute",
      "summary": "Damage against Barrier is multiplied by 3.5.",
      "mechanics": "Damage that hits Barrier counts ×3.5 for absorption. [Trigger: passive, vs Barrier]",
      "combat": "Your hits on an enemy Barrier are counted × (1 + 2.5 × Legendary strength), so the Barrier breaks faster. Health damage is unchanged."
    },
    {
      "effect": "DEATH MARK",
      "item": "Pendant of the Prey",
      "element": "execute",
      "summary": "Execute range begins earlier.",
      "mechanics": "Execute range threshold +22% (stacks with Execute Mastery extension). Your live Execute Range is shown on Execute Mastery in the stats panel. [Trigger: passive, Execute range]",
      "combat": "Execute range = enemy Health ≤ 35% + min(15%, Execute Mastery/400) + 22% × Legendary strength."
    },
    {
      "effect": "FLURRY",
      "item": "Greaves of the Final Blow",
      "element": "execute",
      "summary": "Gain Attack Speed always (stronger in Execute range). Double attacks can become a third attack in Execute range.",
      "mechanics": "In the Execute damage window: +34 Attack Speed (× Legendary strength), and when a double-attack procs, a third attack (chance 100 × Legendary strength %). The window is the real Execute range, or always with a full Bloodhunt set (8+ Execute pieces), or vs an Apex Predator target. [Trigger: passive, in Execute window]",
      "combat": "In the Execute window: Attack Speed += 34 × Legendary strength. When a double attack happens there, a third attack follows (chance min(100%, Legendary strength × 100%))."
    },
    {
      "effect": "COUP DE GRACE",
      "item": "Headsman's Blade",
      "element": "execute",
      "summary": "The first hit after entering Execute range deals greatly increased damage.",
      "mechanics": "First hit after the enemy enters the real Execute range deals ×4 damage (× Legendary strength, once per fight). Bloodhunt's always-hunting window does not count. [Trigger: passive, first Execute-range hit]",
      "combat": "First hit after the enemy enters Execute range: damage × (1 + 3 × Legendary strength) (×4 at Legendary strength 1). Once per fight."
    },
    {
      "effect": "HUNT FOCUS",
      "item": "Band of the Kill",
      "element": "execute",
      "summary": "Critical chance is increased always; much stronger in Execute range. Ignores the Critical Chance cap. Applies to weapon crits, Ignite Burn, Hemorrhage Bleed, and Shatter chance.",
      "mechanics": "+14% Critical Chance always, +20% in Execute range. Ignores the 50% Critical Chance cap. Applies to weapon crits, Ignite / Hemorrhage tick crits and Shatter chance. [Trigger: passive, always / Execute range]",
      "combat": "Crit Chance += 14 × Legendary strength out of Execute range, 20 × Legendary strength in range. Added AFTER the 50% crit cap, so it can exceed it. Also used by Shatter, Ignite and Hemorrhage."
    },
    {
      "effect": "OVERKILL",
      "item": "Relic of the Last Breath",
      "element": "execute",
      "summary": "Instant Execute triggers from a higher Health threshold.",
      "mechanics": "Instant Execute kill band raised to 45% Health (from 20%). [Trigger: passive, instant Execute]",
      "combat": "Instant Execute kill band = enemy Health ≤ 20% + 25% × Legendary strength (45% at Legendary strength 1)."
    },
    {
      "effect": "CRIMSON STRIKE",
      "item": "Crimson Fang",
      "element": "vampire",
      "summary": "Attacks deal bonus Attack Power damage. Much stronger while Sanguine (≥85% Health).",
      "mechanics": "Attacks deal a bonus Attack Power hit (base 18). While Sanguine (Health ≥ 85%) the hit is ×2.25. [Trigger: on proc (35% base per attack)]",
      "combat": "Proc (35%): Attack Power poke = round(18 × (1 + Attack Power/100) × (1 + Vampire Mastery/100)) × Legendary strength, × 2.25 while Sanguine (Health ≥ 85%)."
    },
    {
      "effect": "VAMPIRIC TOUCH",
      "item": "Vampiric Grasp",
      "element": "vampire",
      "summary": "Critical hits deal bonus Attack Power damage and heal you.",
      "mechanics": "On crit: bonus Attack Power hit (base 14) and heal 4% max Health. Stacks with Leech and Life Steal. [Trigger: on proc; requires crit]",
      "combat": "Proc (35%), only on a crit: poke = round(14 × (1 + Attack Power/100) × (1 + Vampire Mastery/100)) × Legendary strength, plus heal round(max Health × 4% × Legendary strength)."
    },
    {
      "effect": "BLOODTHRILL",
      "item": "Bloodthrill Treads",
      "element": "vampire",
      "summary": "While Sanguine (≥85% Health), double attacks become a third attack. Rewards staying topped off with Life Steal and Blood Siphon.",
      "mechanics": "While Sanguine (Health ≥ 85%), every double-attack adds a third attack. [Trigger: passive, while Sanguine]",
      "combat": "While Sanguine (Health ≥ 85%): when a double attack happens, a third attack follows (chance min(100%, Legendary strength × 100%))."
    },
    {
      "effect": "BLOODFEAST",
      "item": "Bloodfeast Crown",
      "element": "vampire",
      "summary": "Start combat with temporary Attack Power (scales with Attack Power). Overhealing converts into more temporary Attack Power (capped as a % of Attack Power).",
      "mechanics": "Opens the fight with temporary Attack Power = 40% of your Attack Power (× Legendary strength). Overhealing converts 45% (× Legendary strength) into more temporary Attack Power. Total temporary Attack Power is capped at 50% of your Attack Power; once there, overheal adds nothing. [Trigger: passive, fight start / on overheal]",
      "combat": "Fight start: temporary Attack Power = round(Attack Power × 40% × Legendary strength). Overheal: temporary Attack Power += max(1, round(overheal × 0.45 × Legendary strength)). Total temporary Attack Power is capped at round(Attack Power × 50%)."
    },
    {
      "effect": "SANGUINE FURY",
      "item": "Sanguine Cuirass",
      "element": "vampire",
      "summary": "While Sanguine (≥85% Health), gain Attack Speed. Vampire Mastery also reduces damage taken while Sanguine.",
      "mechanics": "+22 Attack Speed while Sanguine (Health ≥ 85%). Vampire Mastery also reduces damage taken while Sanguine (×0.78). [Trigger: passive, while Sanguine]",
      "combat": "While Sanguine (Health ≥ 85%): Attack Speed += 22 × Legendary strength."
    },
    {
      "effect": "EXSANGUINATE",
      "item": "Exsanguinate Band",
      "element": "vampire",
      "summary": "Attacks against low-Health enemies hit harder and siphon more.",
      "mechanics": "Attacks vs enemies below 50% Health deal +28% damage, and Blood Siphon heals ×1.5 against them. [Trigger: passive, enemy below 50% Health]",
      "combat": "Enemy Health ≤ 50%: attacks × (1 + 0.28 × Legendary strength) and Vampire siphon heal × (1 + 0.5 × Legendary strength)."
    },
    {
      "effect": "BRIARSKIN",
      "item": "Briar Crown",
      "element": "thorns",
      "summary": "Start combat with Barrier. Taking a hit grants more Barrier.",
      "mechanics": "Opening Barrier 32% max Health at fight start; each hit taken grants Barrier = 10% max Health. [Trigger: passive, fight start / when hit]",
      "combat": "Fight start: Barrier = round(max Health × 32% × Legendary strength); in Arena the fight-start Barrier is halved (16%). Every hit taken: Barrier += round(max Health × 10% × Legendary strength), unchanged in Arena. Both × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "SPIKE MANTLE",
      "item": "Spike Mantle",
      "element": "thorns",
      "summary": "Blocking grants Barrier.",
      "mechanics": "Each Block grants Barrier = 8% max Health. [Trigger: passive, on Block]",
      "combat": "On every Block: Barrier += round(max Health × 8% × Legendary strength) × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "RAZORWIRE",
      "item": "Razorwire Gauntlets",
      "element": "thorns",
      "summary": "When hit, deal bonus Attack Power Thorns damage.",
      "mechanics": "When hit, deals a Thorns hit (base 24, Attack Power × Thorns Mastery scaling) to the attacker. [Trigger: passive, when hit]",
      "combat": "Every hit taken: extra Thorns poke = max(1, round(36 × (1 + Attack Power/100) × (1 + Thorns Mastery/100) × Legendary strength)), on top of Thorns."
    },
    {
      "effect": "IRONBARK",
      "item": "Ironbark Greaves",
      "element": "thorns",
      "summary": "While you have Barrier, take reduced damage from all hits.",
      "mechanics": "While Barrier is up, incoming hits deal 40% less damage. [Trigger: passive, while Barrier > 0]",
      "combat": "While Barrier > 0: incoming hit damage × (1 − 0.40 × Legendary strength). Multiplies with Bulwark."
    },
    {
      "effect": "THORNLANCE",
      "item": "Thornlance",
      "element": "thorns",
      "summary": "While you have Barrier, attacks deal bonus Attack Power damage.",
      "mechanics": "While Barrier is up, attacks deal +70% damage. [Trigger: passive, while Barrier > 0]",
      "combat": "While your Barrier > 0: attacks × (1 + 0.70 × Legendary strength)."
    },
    {
      "effect": "LIVING BRIAR",
      "item": "Living Briar",
      "element": "thorns",
      "summary": "Barrier absorption reflects damage back to the attacker.",
      "mechanics": "Whenever Barrier absorbs a hit, reflects 125% of the absorbed amount to the attacker. [Trigger: passive, when Barrier absorbs]",
      "combat": "Each time your Barrier absorbs a hit: reflect round(absorbed × 1.25 × Legendary strength) as Thorns damage."
    }
  ],
  "mythic": [
    {
      "effect": "ABSOLUTE ZERO",
      "item": "Crown of the Endless Winter",
      "element": "frost",
      "summary": "Shatter refreshes the frost mark as Brittle (Shatterable, no crowd control) instead of clearing it. Does not extend Freeze lock.",
      "mechanics": "After a Shatter the enemy is left Brittle instead of losing the frost mark, so the next crit can Shatter again. Brittle has no crowd control: it does not keep the enemy Frozen and does not extend or refresh the Freeze lock. [Trigger: Passive — checked whenever Shatter triggers]",
      "combat": "After a Shatter: Freeze = none, Brittle = the refreshed frost duration (not the Freeze lock). Brittle can still be Shattered: each attack rolls chance = Crit Chance × Legendary strength."
    },
    {
      "effect": "COLOSSUS",
      "item": "Titan's Burden",
      "element": "neutral",
      "summary": "Maximum Health also grants Attack Power.",
      "mechanics": "Adds Math.round(Max Health × 0.02) as bonus Attack Power — i.e. +2% of your max Health, converted and added flat to Attack Power. Not a 1:1 conversion — corrected from the client's short description, which doesn't state the exact rate. [Trigger: Passive — applied when computing combat stats (start of fight / on gear change)]",
      "combat": "At stat calculation: Attack Power += round(max Health × 0.02)."
    },
    {
      "effect": "UNBREAKABLE",
      "item": "Heart of the Mountain",
      "element": "holy",
      "summary": "Barrier no longer expires and grants are 40% stronger. Once per fight, when Barrier fully breaks, restore a portion of max Health as Barrier.",
      "mechanics": "Barrier no longer expires; every Barrier grant is ×1.4. Once per fight, when Barrier is fully broken, restores Barrier = 15% max Health. [Trigger: passive]",
      "combat": "Every Barrier grant × 1.4. Barrier never expires (normally 5 turns after the last grant). Barrier is still capped at 60% max Health. Once per fight, when Barrier hits 0: Barrier = round(max Health × 15%)."
    },
    {
      "effect": "TEMPORAL LOOP",
      "item": "Timebinder Wraps",
      "element": "neutral",
      "summary": "Every fourth attack repeats as a guaranteed critical hit that triggers all equipped Legendary effects.",
      "mechanics": "Every 4th attack repeats; the repeat is a guaranteed crit and force-triggers every equipped Legendary. [Trigger: passive, every 4th attack]",
      "combat": "Every 4th attack of the fight (4th, 8th, 12th…): the attack repeats as a guaranteed crit, and every equipped Legendary triggers without its proc roll."
    },
    {
      "effect": "OVERLOAD",
      "item": "Hands of Infinity",
      "element": "shadow",
      "summary": "Every Legendary effect activates twice.",
      "mechanics": "Every equipped Legendary effect's proc executes twice instead of once (each proc's damage, heal and status apply happen twice) whenever it triggers. [Trigger: Passive — applied whenever a Legendary effect resolves its proc]",
      "combat": "Each Legendary proc resolves 2× (repeats = 2 × Shadow Echo × Arcane Echo)."
    },
    {
      "effect": "TIME DILATION",
      "item": "Chrono Legguards",
      "element": "neutral",
      "summary": "All Legendary and mastery procs gain a flat chance bonus.",
      "mechanics": "All Legendary and Mastery proc rolls get a flat +12 chance bonus, added to the base 35% before rolling (35% → 47%). [Trigger: Passive — added to every proc-chance roll]",
      "combat": "Every Legendary / mastery proc roll: chance + 12 (e.g. 35% → 47%)."
    },
    {
      "effect": "RELENTLESS",
      "item": "Boots of Acceleration",
      "element": "neutral",
      "summary": "Each attack grants +5 Attack Speed until combat ends. Raises your double-attack chance cap to 70%.",
      "mechanics": "Each attack adds +5 Attack Speed for the rest of the fight. Raises the double-attack cap from 50% to 70%. [Trigger: passive, every attack]",
      "combat": "Every attack: Attack Speed += 5 for the rest of the fight. Double-attack chance = min(70, AS + bonuses) instead of min(50, …)."
    },
    {
      "effect": "ELEMENTAL ASCENSION",
      "item": "Soul Prism",
      "element": "neutral",
      "summary": "Every Elemental Mastery increases all other Masteries.",
      "mechanics": "Sums all 7 Masteries (Frost + Burn + Poison + Lightning + Bleed + Shadow + Holy), divides by 7, and ADDS that average back onto every single Mastery. Corrected from the short client description ('raises your other Masteries') — it's a flat averaging boost applied to all masteries equally, including the ones already highest. [Trigger: Passive — applied when computing combat stats (start of fight / on gear change)]",
      "combat": "At stat calculation: avg = (Frost + Fire + Poison + Lightning + Bleed + Shadow + Holy)/7, and each of these Masteries += avg."
    },
    {
      "effect": "INFINITE LOOP",
      "item": "Ring of Eternity",
      "element": "shadow",
      "summary": "Whenever a Legendary effect triggers, all other Legendary effects gain increased trigger chance.",
      "mechanics": "Whenever any equipped Legendary effect successfully triggers, all your OTHER equipped Legendary effects gain +5 to their own proc chance (35% → 40% → 45% …) for the rest of the fight — procs snowball into more procs. [Trigger: Passive — after any equipped Legendary effect successfully triggers]",
      "combat": "Each time a Legendary procs: every OTHER Legendary gets +5 to its proc chance for the rest of the fight (35% → 40% → 45% …)."
    },
    {
      "effect": "CHAOS THEORY",
      "item": "Ring of Chaos",
      "element": "shadow",
      "summary": "Every attack randomly triggers two equipped Legendary effects.",
      "mechanics": "Each attack randomly picks two equipped Legendary effects and force-triggers them, bypassing their proc roll. [Trigger: passive, every attack]",
      "combat": "Every attack: 2 random equipped Legendaries trigger without a roll, on top of the normal 35% rolls."
    },
    {
      "effect": "GENESIS",
      "item": "Eye of Creation",
      "element": "shadow",
      "summary": "Legendary effects are 50% stronger.",
      "mechanics": "Multiplies the effective strength of ALL your Legendary effects by ×1.5 (Legendary strength 1 → 1.5: every Legendary damage, heal and scaling formula multiplies its bonus part by it). [Trigger: Passive — multiplies every Legendary effect calculation]",
      "combat": "Legendary strength (Legendary strength) = 1.5 instead of 1. It multiplies the bonus part of every Legendary formula (e.g. 1 + 0.14 × Legendary strength)."
    },
    {
      "effect": "FATE",
      "item": "Orb of Destiny",
      "element": "crit",
      "summary": "Affixes on Perfect (99%+) items count as 50% stronger.",
      "mechanics": "While equipped, every equipped item with 99% quality or more (Perfect or God Roll, the Orb included) has its affixes counted ×1.5 in stat aggregation. Items below 99% are unchanged. [Trigger: Passive — applied when computing combat stats (start of fight / on gear change)]",
      "combat": "At stat calculation: affixes of items with quality ≥ 99% × 1.5."
    },
    {
      "effect": "ANNIHILATION",
      "item": "Worldbreaker",
      "element": "execute",
      "summary": "Every third attack repeats every equipped Legendary effect.",
      "mechanics": "Every 3rd attack repeats ALL of your equipped Legendary effects' procs simultaneously — unlike Temporal Loop's plain extra attack, every Legendary you own fires again on that specific attack. [Trigger: Passive — every 3rd attack of the fight (3rd, 6th, 9th…)]",
      "combat": "Every 3rd attack of the fight (3rd, 6th, 9th…): the attack repeats and all equipped Legendaries trigger again."
    },
    {
      "effect": "REFLECTION",
      "item": "Mirror of Worlds",
      "element": "shadow",
      "summary": "Every Legendary effect has a chance to immediately activate again.",
      "mechanics": "After a Legendary effect successfully triggers, there's a separate flat 20% chance for that same effect to immediately activate a second time on the same attack. [Trigger: Passive — after any equipped Legendary effect successfully triggers]",
      "combat": "After each successful Legendary proc: a 20% (+ proc bonus) roll triggers it once more."
    },
    {
      "effect": "APEX PREDATOR",
      "item": "Blade of the Apex",
      "element": "execute",
      "summary": "Damage bonuses treat the lower-Health fighter as in Execute range. Gain crit and Attack Speed while true.",
      "mechanics": "Whichever fighter (you or the enemy) has the lower Health % is treated as being in Execute range for damage-bonus purposes. While that condition favors you, you also gain a flat +22% Crit Chance and +22% Attack Speed. [Trigger: Passive — checked continuously (whichever side has lower Health%)]",
      "combat": "Execute bonuses also apply when enemy Health% ≤ your Health%. While that holds: Crit Chance += 22 and Attack Speed += 22."
    },
    {
      "effect": "FIRST BLOOD",
      "item": "First Blood Cord",
      "element": "crit",
      "summary": "Your first attack each fight is a guaranteed critical hit and immediately repeats. Then gain Attack Speed and crit chance for a few turns.",
      "mechanics": "First attack of the fight is a guaranteed crit and repeats. Then 4 turns of +12 Attack Speed and +8% Crit Chance; during the surge the bonus is not clamped to the 50% crit cap. [Trigger: passive, fight start]",
      "combat": "Attack 1: forced crit and the attack repeats. Then 4 turns of Attack Speed + 12 and Crit Chance + 8 (can exceed the 50% crit cap)."
    },
    {
      "effect": "IRON WILL",
      "item": "Iron Will Band",
      "element": "neutral",
      "summary": "Twice per fight, ignore a Freeze or Stun that would skip your turn and gain Barrier.",
      "mechanics": "Up to 2 times per fight, a Freeze or Stun that would skip your turn is ignored; each time you gain Barrier = 12% max Health (scaled by Holy). [Trigger: passive, when crowd-controlled]",
      "combat": "Up to 2× per fight, a Freeze/Stun that would skip your turn is ignored and Barrier += round(max Health × 12%) × (1 + min(0.35, Holy Mastery/8000))."
    },
    {
      "effect": "BLOODHUNT",
      "item": "Cuirass of the Bloodhunt",
      "element": "execute",
      "summary": "With a real Execute set: always count as hunting (full Execute bonuses), Prey Mark stacks faster and ticks harder. Opening Barrier always. Splash kits keep Barrier only.",
      "mechanics": "With 8+ Execute pieces (including this chest): always counts as in the Execute damage window; +35% attack amp, Prey Mark +2 stacks per hit, cap +6 and ×1.45 damage, +20 Attack Speed, +14% Crit Chance. Always: opening Barrier = 28% max Health (splash kits get ×0.35 of that). [Trigger: passive] It does not fake the Execute Health range for Coup de Grace, Finisher's in-range multiplier or Execute Crit.",
      "combat": "With 8+ Execute pieces: always in the Execute window, attacks × 1.35, Prey Mark +2 stacks per hit (cap 14 + 6), Prey tick × 1.45, Attack Speed + 20, Crit Chance + 14. Fight start: Barrier = max Health × 28% (× 0.35 with fewer than 8 pieces)."
    }
  ],
  "arena": [
    {
      "name": "LP — League Points",
      "desc": "Your visible ranked progress. Wins add LP, losses subtract it. Each division has a tier-specific LP cap; overflow promotes you, dropping below zero demotes you. Wins grant 5–30 LP (about 20 for even matches). Beating higher-rated opponents earns bonus LP (+1 per 25 MMR)."
    },
    {
      "name": "MMR — Matchmaking Rating",
      "desc": "Hidden skill rating (~1200 start) used for matchmaking and LP swings. Updates every match with an Elo-style formula. Never shown on screen."
    },
    {
      "name": "Rank Ladder",
      "desc": "Climb division by division (Bronze → Silver → Gold → Platinum → Diamond), then break into Master and elite titles. Master has no division cap; Grandmaster and Challenger are elite badges for the highest Master LP. Slot counts scale with how many Masters are on the ladder."
    },
    {
      "name": "Matchmaking",
      "desc": "Find Match pairs you with saved builds near your MMR and rank. Divisional players match within 2 tiers. Elite ranks only fight other elite ranks."
    },
    {
      "name": "Defense LP",
      "desc": "Every defense counts: when someone beats your locked-in kits you lose LP, when you hold you gain it. There is no daily cap."
    },
    {
      "name": "Unique Legendaries",
      "desc": "Each legendary or mythic can only be used in one of your 3 Arena kits; items your pet carries count too. Epics can still be used in every kit. Lock In and Find Match name the items used more than once (since 1.0.10.7)."
    },
    {
      "name": "Reflect in Arena",
      "desc": "In Arena only, all reflect damage (Thorns, Retribution, Razorwire, Living Briar, Ice Shield's Frozen Wall, Bramble Heart) is × 0.75, one hit reflects at most 2.5% of the attacker's max Health in total, and reflect hits the attacker's Barrier first. Briarskin's fight-start Barrier is halved (32% → 16% max Health). Hunt, Raids and Dungeons are unchanged (since 1.0.10.7)."
    },
    {
      "name": "Seasons",
      "desc": "Each season resets divisional ranks to Bronze while preserving stats history. Elite titles and end-of-season rewards depend on where you finish when the season closes."
    }
  ],
  "constants": [
    {
      "name": "attackRatingScale",
      "value": "0.07"
    },
    {
      "name": "strengthScale",
      "value": "0.5"
    },
    {
      "name": "basePlayerHealth",
      "value": "75"
    },
    {
      "name": "vitalityHealthMult",
      "value": "3.5"
    },
    {
      "name": "defenseFromItemScale",
      "value": "0.45"
    },
    {
      "name": "defenseMitigationFactor",
      "value": "8"
    },
    {
      "name": "defenseSoftCap",
      "value": "10000"
    },
    {
      "name": "defenseAboveCapScale",
      "value": "0.12"
    },
    {
      "name": "critChanceCap",
      "value": "50"
    },
    {
      "name": "critDamage_base",
      "value": "150"
    },
    {
      "name": "precisionCritDamageBonus",
      "value": "65"
    },
    {
      "name": "bleedHemorrhageCritBonus",
      "value": "1.25"
    },
    {
      "name": "overkillExecuteHpThreshold",
      "value": "0.45"
    },
    {
      "name": "executeCritInRangeMult",
      "value": "1.65"
    },
    {
      "name": "executeCritOutOfRangeMult",
      "value": "1.28"
    },
    {
      "name": "burnTickBase",
      "value": "12"
    },
    {
      "name": "burnDetonateMult",
      "value": "1.55"
    },
    {
      "name": "frostShatterBase",
      "value": "18"
    },
    {
      "name": "frostShatterDamageScale",
      "value": "1.15"
    },
    {
      "name": "shockTickBase",
      "value": "8"
    },
    {
      "name": "poisonTickBase",
      "value": "3.8"
    },
    {
      "name": "bleedTickBase",
      "value": "11"
    },
    {
      "name": "dodgeChanceCap",
      "value": "15"
    },
    {
      "name": "blockChanceCap",
      "value": "35"
    }
  ],
  "rarityBands": {
    "headers": [
      "Rarity",
      "minPct",
      "maxPct"
    ],
    "rows": [
      [
        "common",
        "1.0",
        "1.2"
      ],
      [
        "rare",
        "1.2",
        "1.5"
      ],
      [
        "epic",
        "1.45",
        "1.8"
      ],
      [
        "legendary",
        "1.7",
        "2.1"
      ],
      [
        "mythic",
        "2.05",
        "2.5"
      ]
    ]
  },
  "rollQuality": {
    "headers": [
      "Tier",
      "minPct",
      "maxPct",
      "Chance"
    ],
    "rows": [
      [
        "bad",
        "70%",
        "75%",
        "35%"
      ],
      [
        "normal",
        "80%",
        "90%",
        "40%"
      ],
      [
        "good",
        "90%",
        "97%",
        "20%"
      ],
      [
        "perfect",
        "100%",
        "100%",
        "5%"
      ]
    ]
  },
  "rollTier": {
    "headers": [
      "Tier",
      "Multiplier"
    ],
    "rows": [
      [
        "low",
        "×0.75"
      ],
      [
        "mid",
        "×1.0"
      ],
      [
        "high",
        "×1.25"
      ]
    ]
  }
};

  function glEsc(str){
    const div = document.createElement('div');
    div.textContent = String(str == null ? '' : str);
    return div.innerHTML;
  }

  // Renders a small key/value table (used for constants + rarity/quality tables)
  // Every cell carries its column name (data-label): on a phone the
  // wide tables of chapters 6-7 turn each row into a card (style.css).
  function glTable(headers, rows){
    const thead = '<tr>' + headers.map(h => `<th>${glEsc(h)}</th>`).join('') + '</tr>';
    const tbody = rows.map(r => '<tr>' + r.map((c, i) => `<td data-label="${glEsc(headers[i] || '')}">${glEsc(c)}</td>`).join('') + '</tr>').join('');
    return `<table class="gl-table${headers.length > 3 ? ' gl-table-wide' : ''}"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
  }

  function glEntry(name, metaHtml, bodyHtml, searchText){
    const wrap = document.createElement('div');
    const hasBody = !!String(bodyHtml || '').trim();
    wrap.className = 'gl-entry themed-panel' + (hasBody ? '' : ' gl-entry-flat');
    wrap.dataset.search = searchText.toLowerCase();
    wrap.innerHTML = `
      <div class="gl-entry-head">
        <span class="gl-entry-name">${glEsc(name)}${metaHtml || ''}</span>
        ${hasBody ? '<span class="gl-entry-arrow">&#9662;</span>' : ''}
      </div>
      ${hasBody ? `<div class="gl-entry-body">${bodyHtml}</div>` : ''}
    `;
    if(hasBody){
      wrap.querySelector('.gl-entry-head').addEventListener('click', () => {
        wrap.classList.toggle('open');
      });
    }
    return wrap;
  }

  // =========================================================
  // GLOSSARY ADMIN OVERRIDES
  // =========================================================
  // Lets an admin edit individual field text on existing Glossary
  // entries (Admin Panel -> Glossary tab) without touching this file.
  // GLOSSARY_DATA above stays the single source of TRUTH for which
  // entries exist and in what order - overrides only ever replace a
  // few text fields on an entry that's already here, never add/remove
  // entries (see server/routes/glossary.js for the full contract).
  //
  // Entry key = "<chapter>::<identifier>", where identifier is that
  // entry's `name` (stats/statuses/arena/constants) or `effect`
  // (legendary/mythic) - the same field already used as its display
  // heading, so it's stable across reloads and human-readable if
  // inspected directly in the glossary_overrides table.
  const GLOSSARY_ENTRY_ID_FIELD = {
    stats: 'name', statuses: 'name', arena: 'name', constants: 'name',
    legendary: 'effect', mythic: 'effect'
  };

  function getGlossaryEntryKey(chapter, entry){
    const idField = GLOSSARY_ENTRY_ID_FIELD[chapter];
    return `${chapter}::${entry[idField]}`;
  }

  // Applied once, right after fetching (see fetchGlossaryOverrides
  // below) - mutates GLOSSARY_DATA's entry objects in place so every
  // existing glEntry()/render call downstream just sees the edited
  // text with no special-casing needed anywhere else in this file.
  function applyGlossaryOverrides(overrideMap){
    if(!overrideMap || typeof overrideMap !== 'object') return;
    Object.keys(GLOSSARY_DATA).forEach(chapter => {
      // GLOSSARY_DATA also holds a few non-chapter helper tables
      // (rarityBands/rollQuality/rollTier - plain objects, not arrays
      // of entries) that aren't real glossary chapters and have no
      // entry in GLOSSARY_ENTRY_ID_FIELD. Skip anything that isn't an
      // actual array of entries so .forEach below doesn't blow up.
      if(!Array.isArray(GLOSSARY_DATA[chapter])) return;
      GLOSSARY_DATA[chapter].forEach(entry => {
        const key = getGlossaryEntryKey(chapter, entry);
        const fields = overrideMap[key];
        if(!fields) return;
        Object.keys(fields).forEach(field => {
          // Never allow an override payload to clobber the identifying
          // field itself - that would desync this entry's key from the
          // one the admin panel/back end computed it under.
          if(field === GLOSSARY_ENTRY_ID_FIELD[chapter]) return;
          entry[field] = fields[field];
        });
      });
    });
  }

  // Fetched once on page load. Renders immediately with the built-in
  // defaults first (renderGlossary() at the bottom of this file) so the
  // tab is never blank while this is in flight, then re-renders once
  // overrides resolve - same pattern as fetchFormulasFromServer() in
  // 04-equipment-slots.js.
  async function fetchGlossaryOverrides(){
    try{
      const res = await fetch('/api/glossary-overrides');
      if(!res.ok) throw new Error('Bad response: ' + res.status);
      const overrideMap = await res.json();
      applyGlossaryOverrides(overrideMap);
      renderGlossary();
    } catch(e){
      console.error('Failed to load glossary overrides, showing built-in text.', e);
    }
  }

  // Shared notation for the "In combat" lines on Legendary / Mythic
  // entries. Those lines are read off the game's own combat code (the
  // same bundle the Battle Simulations run), constants included.
  const COMBAT_NOTATION_HTML = '<b>In combat</b> = where the effect runs in the fight and its exact formula. ' +
    '<b>Legendary strength</b> = 1 normally, 1.5 with the Genesis Mythic; when a pet carries the effect it is also multiplied by the pet\'s carry % (e.g. 75% \u2192 0.75). ' +
    '<b>Proc (35%)</b> = rolled on every attack: 35% + Infinite Loop bonus (+12 with Time Dilation). ' +
    'Attack Power, Spell Power and Masteries are your values from the stats panel; round() = nearest whole number.';

  function buildChapter(id, title, count, introHtml, bodyBuilder){
    const chapter = document.createElement('div');
    chapter.className = 'gl-chapter themed-panel';
    chapter.id = 'gl-chapter-' + id;

    const head = document.createElement('div');
    head.className = 'gl-chapter-head';
    head.innerHTML = `
      <h3 class="gl-chapter-title">${glEsc(title)}<span class="gl-chapter-count">${count}</span></h3>
      <span class="gl-chapter-arrow">▾</span>
    `;

    const body = document.createElement('div');
    body.className = 'gl-chapter-body';
    if(introHtml){
      const intro = document.createElement('p');
      intro.className = 'gl-chapter-intro';
      intro.innerHTML = introHtml;
      body.appendChild(intro);
    }
    bodyBuilder(body);

    head.addEventListener('click', () => chapter.classList.toggle('open'));

    chapter.appendChild(head);
    chapter.appendChild(body);
    return chapter;
  }

  // =========================================================
  // CHAPTER 6: FORMULAS - how every number on an item and on the stat
  // sheet is calculated (no damage formulas). Built from the same
  // tables and parameters the app computes with: the affix tables in
  // 02a-game-item-formulas.js and the stat parameters an admin can edit
  // (Admin Panel -> Formulas, window.__getStatFormulas() from
  // 04-equipment-slots.js), so the text follows any change to them.
  // =========================================================
  function glFmt(n){
    const v = Number(n);
    if(!Number.isFinite(v)) return String(n);
    return v.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  // One formula entry: lines of formula (monospace), then notes.
  function glFormulaEntry(name, lines, notes, tableHtml){
    const f = (lines || []).map(l => `<div class="gl-formula-line">${glEsc(l)}</div>`).join('');
    const n = (notes || []).map(t => `<p>${glEsc(t)}</p>`).join('');
    const html = `<div class="gl-formula">${f}</div>${n}${tableHtml || ''}`;
    return glEntry(name, '', html, [name].concat(lines || [], notes || []).join(' '));
  }
  function glFormulaGroup(body, title){
    const h = document.createElement('p');
    h.className = 'gl-table-title gl-formula-group';
    h.textContent = title;
    body.appendChild(h);
    const list = document.createElement('div');
    list.className = 'gl-entries';
    body.appendChild(list);
    return list;
  }

  function buildFormulasChapter(){
    const F = typeof window.__getStatFormulas === 'function' ? window.__getStatFormulas() : null;
    const hasItemTables = typeof GAME_AFFIX_STATS !== 'undefined';
    const RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'];
    const RARITY_LABEL = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' };
    let count = 0;
    const chapter = buildChapter('formulas', '6. Formulas', 0, '', body => {

      // ---- 1. Item affixes ----
      let list = glFormulaGroup(body, 'Items: affix values');
      const add = (l, ...a) => { l.appendChild(glFormulaEntry(...a)); count++; };
      add(list, 'Loot budget', ['budget = max(1, round(2 × drop depth))'],
        []);
      add(list, 'Quality multiplier', ['qMult = clamp(quality % ÷ 100, 0.70, 1.05)'],
        []);
      const tiers = typeof GAME_AFFIX_TIER_MULT !== 'undefined' ? GAME_AFFIX_TIER_MULT : { low: 0.75, mid: 1, high: 1.25 };
      add(list, 'Flat affix (every stat except Crit Damage)',
        ['value = max(1, round((min + (max − min) × qMult) × budget ÷ 20 × tier))'],
        ['min / max = the stat\'s roll range for the item\'s rarity (table below).',
         `tier = ${glFmt(tiers.low)} (low), ${glFmt(tiers.mid)} (mid) or ${glFmt(tiers.high)} (high). Tiers only exist on the fixed affixes of Legendary and Mythic items (set by the item's template); every other affix is mid. A reforged affix keeps the tier of the slot it replaced.`],
        hasItemTables ? glTable(['Stat'].concat(RARITIES.map(r => RARITY_LABEL[r])),
          Object.keys(GAME_AFFIX_STATS).map(name => [name].concat(RARITIES.map(r => {
            const roll = GAME_AFFIX_STATS[name].roll[r];
            return roll ? `${roll[0]}–${roll[1]}${GAME_AFFIX_STATS[name].pct ? '%' : ''}` : '-';
          })))) : '');
      add(list, 'Crit Damage (percent affix)',
        ['value = round(min + (max − min) × qMult)',
         'Common / Rare / Epic: × (1 + 0.15 × log10(drop depth)), then round, min 1'],
        []);
      const defBase = typeof GAME_DEFENSE_BASE !== 'undefined' ? GAME_DEFENSE_BASE : { common: 3, rare: 6, epic: 15, legendary: 12, mythic: 20 };
      add(list, 'Item Defense',
        ['Defense = max(1, round(base × budget ÷ 20 × qMult))'],
        ['Rolled on armor slots (Helm, Shoulders, Chest, Bracers, Gloves, Waist, Legs, Boots, Off Hand).'],
        glTable(['Rarity', 'Base'], RARITIES.map(r => [RARITY_LABEL[r], glFmt(defBase[r])])));
      if(typeof GAME_SLOT_CATEGORY_WEIGHTS !== 'undefined'){
        add(list, 'Affix roll odds (Common / Rare / Epic)',
          ['chance of an affix = its weight ÷ Σ weights of the affixes still available'],
          ['Affixes are drawn one at a time without repeats. Weight by slot and category; masteries always have weight 1. Primary = Attack Power, Spell Power, Health. Offensive = Critical Rating, Crit Damage, Life Steal Rating, Attack Speed Rating. Defensive = Dodge Rating, Block Rating, Armor, Resist Rating.'],
          glTable(['Slot', 'Primary', 'Offensive', 'Defensive'],
            Object.keys(GAME_SLOT_CATEGORY_WEIGHTS).map(s => [s, glFmt(GAME_SLOT_CATEGORY_WEIGHTS[s].primary), glFmt(GAME_SLOT_CATEGORY_WEIGHTS[s].offensive), glFmt(GAME_SLOT_CATEGORY_WEIGHTS[s].defensive)])));
      }
      add(list, 'Quality tiers', ['tier by quality %'], [],
        glTable(['Quality', 'Tier'], [['100% and up', 'God Roll'], ['99%', 'Perfect'], ['95–98%', 'Excellent'], ['90–94%', 'Good'], ['80–89%', 'Common'], ['70–79%', 'Broken']]));
      add(list, 'Arena (PvP) item values',
        ['flat stats and Defense: value × budget(10,000) ÷ budget(drop depth)',
         'Crit Damage: value × (1 + 0.15 × log10(10,000)) ÷ (1 + 0.15 × log10(drop depth))',
         'then round, min 1'],
        []);

      // ---- 3. Gear ----
      list = glFormulaGroup(body, 'Your gear');
      const dm = F ? F.depthMult.divisor : 10;
      add(list, 'Gear Level', ['Gear Level = max(1, round(average depth of the equipped items, with a bonus for quality))'],
        ['In PvP mode the items\' Arena values (depth 10,000) are used.']);
      add(list, 'Build Power', ["Build Power = the game's kitStatLevel: each item's stats weighed by how much the build uses them (top schools' masteries, damage stat and crit most, generic stats less, other schools barely), on the depth scale"],
        ["Computed by the game code on the server (POST /api/battle-sim/build-power). Not an average of the items' Power."]);
      add(list, 'Depth multiplier', [`depth multiplier = max(1, Gear Level ÷ ${glFmt(dm)})`],
        ['Below Gear Level 150 the early rating ramp lowers it: Gear Level ÷ 10 × 0.2^(1 − ln(Gear Level) ÷ ln(150)), at least 0.05.']);

      // ---- 4. Stat sheet ----
      if(F){
        list = glFormulaGroup(body, 'Stats');
        add(list, 'Health',
          [`Health = round(${glFmt(F.health.base)} + Σ Health × ${glFmt(F.health.healthMultiplier)})`,
           `Arena (PvP): round((enemy Health at depth 10,000 + max(0, Health − ${glFmt(F.health.base)}) × 1500) × 1.5 × quality power), quality power = (average quality ÷ 100)³ up to 100%, 1 + (quality − 100) ÷ 5 × 0.4 above`,
         `Dungeon kit: round(round(Health × quality power) × enemy Health at depth 10,000 ÷ 1,750,000)`], []);
        add(list, 'Attack',
          [`Attack = max(1, round(${glFmt(F.attack.base)} + Σ Attack Power + Σ Spell Power × ${glFmt(F.attack.spellPowerMultiplier)}))`,
           'at depth 50 or lower: 6 + Attack Power × 0.5 + Spell Power × 0.35'],
          ['COLOSSUS (Mythic) adds round(2% × Health) to Attack Power first.']);
        add(list, 'Defense',
          [`Defense = max(0, round((Σ Defense + Σ Armor) × ${glFmt(F.defense.multiplier)}))`,
           'Effective Defense = Defense up to 10,000, then 10,000 + (Defense − 10,000) × 0.12'],
          []);
        add(list, 'Armor', ['Armor = Σ Armor'], []);
        add(list, 'Crit Chance',
          [`Crit Chance = min(${glFmt(F.critChance.cap)}, round(${glFmt(F.critChance.base)} + 95 × Critical Rating ÷ (Critical Rating + ${glFmt(F.critChance.scale)} × depth multiplier)))`],
          ['HUNT FOCUS adds on top of the cap (+14 × Legendary strength).']);
        add(list, 'Crit Damage',
          [`Crit Damage = min(${glFmt(F.critDamage.cap)}, round(${glFmt(F.critDamage.base)} + Σ Crit Damage))`],
          ['PRECISION adds 65 × Legendary strength.']);
        const chance = (label, rating, f, extra) => add(list, label,
          [`${label} = min(${glFmt(f.cap)}, 95 × ${rating} ÷ (${rating} + ${glFmt(f.scale)} × depth multiplier))`], extra || []);
        chance('Dodge Chance', 'Dodge Rating', F.dodgeChance);
        chance('Block Chance', 'Block Rating', F.blockChance);
        chance('Life Steal', 'Life Steal Rating', F.lifeSteal, ['In combat each hit heals max Health × Life Steal %.']);
        chance('Attack Speed', 'Attack Speed Rating', F.attackSpeed, ['Rounded to a whole %. Relentless raises the cap in combat to 70%.']);
        add(list, 'Resist',
          [`Resist = min(${glFmt(F.resist.cap)}, round((1 − e^(−Resist Rating ÷ (${glFmt(F.resist.scale)} × depth multiplier))) × 95))`],
          ['Cap 90 in Arena (PvP).']);

        // ---- 5. Masteries ----
        list = glFormulaGroup(body, 'Masteries');
        const schools = [['Frost', F.frostMastery], ['Shadow', F.shadowMastery], ['Fire', F.fireMastery], ['Poison', F.poisonMastery], ['Lightning', F.lightningMastery], ['Bleed', F.bleedMastery]];
        add(list, 'Elemental Masteries (apply chance)',
          ['commitment = min(1, points ÷ (divisor × depth multiplier))', 'chance = commitment × cap'],
          ['TIME DILATION (Mythic) adds +12 to every apply chance.'],
          glTable(['Mastery', 'Divisor', 'Cap'], schools.map(([n, f]) => [n, glFmt(f.divisor), glFmt(f.cap) + '%'])));
        add(list, 'Execute Mastery (Instant Kill chance)',
          [`chance = min(${glFmt(F.executeMastery.cap)}, max(${glFmt(F.executeMastery.minResult)}, round(points × ${glFmt(F.executeMastery.multiplier)})))`],
          []);
        add(list, 'Holy Mastery (Barrier bonus)',
          [`bonus = min(${glFmt(F.holyMastery.cap)}, points ÷ ${glFmt(F.holyMastery.divisor)} × 100) %`], []);
        const vm = F.vampireMastery;
        add(list, 'Vampire Mastery',
          [`commitment = min(1, points ÷ (${glFmt(vm.divisor)} × depth multiplier))`,
           `Sanguine attacks: + commitment × ${glFmt(vm.sanguineAutoPct)} %   (shown value)`,
           `Blood Frenzy: + commitment × ${glFmt(vm.frenzyAsCap)} % Attack Speed`,
           `Blood Siphon: commitment × ${glFmt(vm.siphonMaxHpPct)} % max Health per attack`,
           `always on: min(${glFmt(vm.autoAmpCapPct)}, points ÷ ${glFmt(vm.autoAmpScale)} × 100) % attack bonus`], []);
        const tm = F.thornsMastery;
        add(list, 'Thorns Mastery',
          [`Reflect = max(1, round(${glFmt(tm.reflectBase)} × (1 + Attack Power ÷ 100) × (1 + points ÷ 100)))   (THORNS effect only)`,
           `damage taken × max(0.5, 1 − min(1, points ÷ (${glFmt(tm.divisor)} × depth multiplier)) × ${glFmt(tm.drCap)} ÷ 100)`], []);
      }

      // ---- 6. Effects that change stats ----
      list = glFormulaGroup(body, 'Effects that change stats');
      add(list, 'Legendary strength', ['strength = 1, or 1.5 with GENESIS (Mythic)', 'pet carry: × the pet\'s carry % (e.g. 75% → 0.75)'],
        ['Multiplies PRECISION and HUNT FOCUS below.']);
      add(list, 'FATE (Mythic)', ['affixes of every equipped item with Perfect or God Roll quality × 1.5'], []);
      add(list, 'ELEMENTAL ASCENSION (Mythic)', ['bonus = round(average of your Fire, Frost, Lightning, Poison, Bleed and Shadow points)', 'each of those masteries + bonus'], []);
      add(list, 'COLOSSUS (Mythic)', ['Attack Power + round(2% × Health)'], []);
      add(list, 'PRECISION / HUNT FOCUS (Legendary)', ['Crit Damage + 65 × strength', 'Crit Chance + 14 × strength (past the cap)'], ['Applied in combat; the stat sheet shows them too.']);
      add(list, 'TIME DILATION (Mythic)', ['every elemental mastery apply chance + 12'], []);
    });
    chapter.querySelector('.gl-chapter-count').textContent = count;
    return chapter;
  }

  // =========================================================
  // CHAPTER 7: DROP RATES - read off the game client (bundle 8a7005f2,
  // 2026-09-26): rarities.ts (getRarityWeightsAtDepth, chaseRarityAllowed),
  // the quality roll (rollItemQualityPct, applyQualityFloorToTable,
  // getDepthQualityFloorPct), Prismatic (rollPrismaticUnlock) and the
  // loot packs (getPackRarityWeights, rollPackLootDepth). The tables are
  // computed here with the same steps, so every depth row is exact.
  // =========================================================
  const DROP_RATES = {
    // % of drops at each anchor depth, straight lines in between; past
    // the last anchor they stay flat. Common = the rest (min 5%).
    anchors: [
      { depth: 1,    rare: 25,   epic: 8,   legendary: 0.2, mythic: 0 },
      { depth: 50,   rare: 25.5, epic: 8.5, legendary: 1,   mythic: 0.05 },
      { depth: 100,  rare: 26,   epic: 9,   legendary: 2,   mythic: 0.1 },
      { depth: 500,  rare: 28,   epic: 12,  legendary: 5,   mythic: 0.5 },
      { depth: 1000, rare: 30,   epic: 15,  legendary: 10,  mythic: 1 }
    ],
    commonFloor: 5,
    legendaryMinDepth: 20,   // chaseRarityAllowed: below it a Legendary drops as Epic
    mythicMinDepth: 100,     // ... and a Mythic below 100
    quality: [
      { tier: 'Broken',     minPct: 70,  maxPct: 79,  chance: 0.22 },
      { tier: 'Common',     minPct: 80,  maxPct: 89,  chance: 0.35 },
      { tier: 'Good',       minPct: 90,  maxPct: 94,  chance: 0.25 },
      { tier: 'Excellent',  minPct: 95,  maxPct: 98,  chance: 0.14 },
      { tier: 'Perfect',    minPct: 99,  maxPct: 100, chance: 0.035 },
      { tier: 'God Roll',   minPct: 100, maxPct: 105, chance: 0.005 }
    ],
    qualityFloor: { minPct: 70, maxPct: 90, fullDepth: 100000 },
    // Each egg type rolls on its own after a won dungeon fight
    // (rollDungeonBonusEggs) and hatches into a pet of that rarity. The
    // chances are not published here (shown as Redacted).
    eggs: [
      { name: 'Speckled Egg',  hatches: 'Common' },
      { name: 'Weathered Egg', hatches: 'Rare' },
      { name: 'Runed Egg',     hatches: 'Epic' },
      { name: 'Gilded Egg',    hatches: 'Legendary' },
      { name: 'Void Egg',      hatches: 'Mythic' }
    ],
    eggMaxPerType: null      // MAX_DUNGEON_EGGS_PER_TYPE: 5 until 1.0.10.21, no cap since 1.0.10.35
  };

  // Season 1 loot packs (client 1.0.10.9): Shard prices from the Season
  // patch notes; boost / depth offsets from LOOT_PACKS / TARGETED_LOOT_PACKS,
  // guarantees and quality floors from SEASON_PACK_RULES, the roll from
  // generateSeasonPackItems. Dust no longer buys packs during the Season.
  const SEASON_PACKS = [
    { name: 'Seeker Pack',     shards: 20,  boost: 1.35, offMin: 8,  offMax: 15, targeted: false, guarantee: '-',                         floor: null },
    { name: 'Explorer Pack',   shards: 60,  boost: 1.65, offMin: 15, offMax: 25, targeted: false, guarantee: '1 Epic or better',          floor: 80 },
    { name: 'Ancient Pack',    shards: 150, boost: 2,    offMin: 25, offMax: 40, targeted: false, guarantee: '1 Legendary (10%: Mythic)', floor: 90 },
    { name: 'Targeted Pack',   shards: 40,  boost: 1.35, offMin: 8,  offMax: 15, targeted: true,  guarantee: '-',                         floor: null },
    { name: 'Targeted+ Pack',  shards: 120, boost: 1.65, offMin: 15, offMax: 25, targeted: true,  guarantee: '1 Epic or better',          floor: 80 },
    { name: 'Targeted++ Pack', shards: 300, boost: 2,    offMin: 25, offMax: 40, targeted: true,  guarantee: '1 Legendary, no Mythic',    floor: 90 }
  ];
  const PACK_CARDS = 5, PACK_MAX_OPEN = 20;

  // getRarityWeightsAtDepth(depth, lootRarityBonus%)
  function dropRarityWeights(depth, bonusPct){
    const A = DROP_RATES.anchors;
    const d = Math.max(1, depth);
    let w;
    if(d <= A[0].depth) w = Object.assign({}, A[0]);
    else if(d >= A[A.length - 1].depth) w = Object.assign({}, A[A.length - 1]);
    else {
      for(let i = 0; i < A.length - 1; i++){
        if(d >= A[i].depth && d <= A[i + 1].depth){
          const t = (d - A[i].depth) / (A[i + 1].depth - A[i].depth);
          w = {};
          ['rare', 'epic', 'legendary', 'mythic'].forEach(k => { w[k] = A[i][k] + (A[i + 1][k] - A[i][k]) * t; });
          break;
        }
      }
    }
    const m = 1 + (bonusPct || 0) / 100;
    const out = { rare: w.rare * m, epic: w.epic * m, legendary: w.legendary * m, mythic: w.mythic * m };
    out.common = Math.max(DROP_RATES.commonFloor, 100 - out.rare - out.epic - out.legendary - out.mythic);
    return out;
  }
  // What actually drops: weights normalised, then chaseRarityAllowed
  // turns a too-shallow Legendary / Mythic into an Epic.
  function dropRarityOdds(depth, weights){
    const w = weights || dropRarityWeights(depth, 0);
    const total = w.common + w.rare + w.epic + w.legendary + w.mythic;
    const p = {}; ['common', 'rare', 'epic', 'legendary', 'mythic'].forEach(k => { p[k] = w[k] / total * 100; });
    if(depth < DROP_RATES.legendaryMinDepth){ p.epic += p.legendary; p.legendary = 0; }
    if(depth < DROP_RATES.mythicMinDepth){ p.epic += p.mythic; p.mythic = 0; }
    return p;
  }
  function dropQualityFloor(depth){
    const F = DROP_RATES.qualityFloor;
    const d = Math.max(0, Math.floor(depth));
    const raw = d <= 0 ? F.minPct : Math.round((F.minPct + Math.min(1, d / F.fullDepth) * (F.maxPct - F.minPct)) * 100) / 100;
    return Math.max(F.minPct, Math.min(F.maxPct, raw));
  }
  // applyQualityFloorToTable: tiers below the floor are cut, the tier the
  // floor falls in keeps the share of its range above the floor, then the
  // chances are rescaled to 100%.
  function dropQualityTable(depth){
    const floor = dropQualityFloor(depth);
    const kept = [];
    DROP_RATES.quality.forEach(t => {
      if(t.maxPct <= floor) return;
      if(t.minPct >= floor){ kept.push(Object.assign({}, t)); return; }
      const share = (t.maxPct - floor) / Math.max(0.01, t.maxPct - t.minPct);
      kept.push(Object.assign({}, t, { minPct: floor, chance: t.chance * share }));
    });
    const total = kept.reduce((s, t) => s + t.chance, 0) || 1;
    return { floor, tiers: kept.map(t => Object.assign(t, { chance: t.chance / total })) };
  }
  function packOdds(pack, depth){
    const w = dropRarityWeights(depth, 0);
    const b = pack.boost;
    const out = { rare: w.rare * (1 + (b - 1) * 0.5), epic: w.epic * b, legendary: w.legendary * b, mythic: pack.targeted ? 0 : w.mythic * b };
    out.common = Math.max(DROP_RATES.commonFloor, 100 - out.rare - out.epic - out.legendary - out.mythic);
    return dropRarityOdds(depth, out);
  }
  const glDropPct = (v, d) => {
    if(v === 0) return '0%';
    const digits = d === undefined ? (v < 1 ? 2 : 1) : d;
    return (Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits)).toLocaleString('en-US') + '%';
  };

  function buildDropRatesChapter(){
    let count = 0;
    const chapter = buildChapter('drops', '7. Drop rates', 0, '', body => {
      const add = (l, ...a) => { l.appendChild(glFormulaEntry(...a)); count++; };
      let list = glFormulaGroup(body, 'Rarity');
      const depths = [1, 10, 20, 50, 75, 100, 200, 300, 500, 750, 1000];
      add(list, 'Rarity by depth',
        ['Rare / Epic / Legendary / Mythic: straight line between their values at depths 1, 50, 100, 500 and 1,000, flat past 1,000',
         `Common = max(${DROP_RATES.commonFloor}, 100 − Rare − Epic − Legendary − Mythic)`,
         `Legendary drops only from depth ${DROP_RATES.legendaryMinDepth}, Mythic from depth ${DROP_RATES.mythicMinDepth}: before that they drop as Epic`],
        [],
        glTable(['Depth', 'Common', 'Rare', 'Epic', 'Legendary', 'Mythic'],
          depths.map(d => { const p = dropRarityOdds(d); return [d.toLocaleString('en-US') + (d === 1000 ? '+' : ''), glDropPct(p.common), glDropPct(p.rare), glDropPct(p.epic), glDropPct(p.legendary), glDropPct(p.mythic)]; })));
      add(list, 'One Legendary / Mythic every …',
        ['average drops per Legendary = 100 ÷ Legendary %', 'average drops per Mythic = 100 ÷ Mythic %'], [],
        glTable(['Depth', 'Legendary', 'Mythic'],
          [20, 50, 100, 250, 500, 1000].map(d => { const p = dropRarityOdds(d); return [d.toLocaleString('en-US') + (d === 1000 ? '+' : ''),
            p.legendary ? `1 in ${Math.round(100 / p.legendary).toLocaleString('en-US')}` : '-', p.mythic ? `1 in ${Math.round(100 / p.mythic).toLocaleString('en-US')}` : '-']; })));
      add(list, 'Prismatic',
        ['chance = Redacted of each Legendary drop, Redacted of each Mythic drop'],
        ['A Prismatic drop unlocks the item\'s Prismatic version in your collection.']);

      list = glFormulaGroup(body, 'Eggs');
      const E = DROP_RATES;
      add(list, 'Egg drops',
        ['rolled for every egg type after each won dungeon fight at your deepest depth (not in Hunt or auto-run)',
         E.eggMaxPerType ? `no drop of a type while you hold ${E.eggMaxPerType} of it` : 'no cap on how many eggs of a type you hold (until 1.0.10.35 none dropped while you held 5)',
         'a fight that drops an egg gives no gear item'],
        [],
        glTable(['Egg', 'Hatches', 'Chance', 'Average'],
          E.eggs.map(e => [e.name, e.hatches + ' pet', 'Redacted', 'Redacted'])));

      list = glFormulaGroup(body, 'Quality');
      add(list, 'Quality roll',
        ['1. pick a quality tier by its chance (table)', '2. quality = min% + random × (max% − min%), rounded to 0.01%', '3. never below the depth floor (next entry)'],
        [],
        glTable(['Tier', 'Quality', 'Chance'], DROP_RATES.quality.map(t => [t.tier, `${t.minPct}–${t.maxPct}%`, glDropPct(t.chance * 100)])));
      const F = DROP_RATES.qualityFloor;
      add(list, 'Quality floor by depth',
        [`floor = min(${F.maxPct}, ${F.minPct} + min(1, depth ÷ ${F.fullDepth.toLocaleString('en-US')}) × ${F.maxPct - F.minPct}) %`,
         'tiers entirely below the floor are removed, the tier the floor falls in keeps the part of its range above it, then the chances are scaled back to 100%'],
        ['Depth here is the higher of the fight depth and your deepest depth.',
         'Season 1: during the Season the Season Pass floor replaces this one - 70% + 0.4% per pass level, up to 90% at pass level 50.'],
        glTable(['Depth', 'Floor', 'Broken', 'Common', 'Good', 'Excellent', 'Perfect', 'God Roll'],
          [0, 10000, 25000, 50000, 75000, 100000].map(d => {
            const q = dropQualityTable(d);
            const by = {}; q.tiers.forEach(t => { by[t.tier] = t.chance * 100; });
            return [d.toLocaleString('en-US') + (d === 100000 ? '+' : ''), q.floor + '%'].concat(DROP_RATES.quality.map(t => by[t.tier] ? glDropPct(by[t.tier]) : '-'));
          })));

      list = glFormulaGroup(body, 'Loot packs');
      add(list, 'Season packs',
        [`${PACK_CARDS} cards per pack; prices in Season Shards (◆), see Pack prices`,
         'loot depth = (peak unlocked depth − 1) + random(depth offset)',
         'rarity weights for that depth: Rare × (1 + (boost − 1) × 0.5), Epic, Legendary and Mythic × boost; Targeted packs: no Mythic',
         'every card rolls quality at least max(pack quality floor, your own floor)',
         'guarantee: if no card reaches it, the last card is turned into that rarity (Ancient: 10% of the time a Mythic instead)',
         'every Legendary and Mythic is equally likely; Targeted packs roll only the chosen slot'],
        ['Your own floor is the Season Pass quality floor (70% + 0.4% per pass level, 90% at L50). Pack items give no RAID XP in the Season.'],
        glTable(['Pack', 'Price', 'Rarity boost', 'Depth offset', 'Guarantee', 'Quality floor'],
          SEASON_PACKS.map(p => [p.name, p.shards + ' ◆', '×' + p.boost, `+${p.offMin}–${p.offMax}`, p.guarantee, p.floor ? p.floor + '%' : '-'])));
      add(list, 'Pack odds at depth 1,000+', ['per card, before the guarantee'], [],
        glTable(['Pack', 'Common', 'Rare', 'Epic', 'Legendary', 'Mythic'],
          SEASON_PACKS.map(p => { const o = packOdds(p, 1000); return [p.name, glDropPct(o.common), glDropPct(o.rare), glDropPct(o.epic), glDropPct(o.legendary), glDropPct(o.mythic)]; })));
    });
    chapter.querySelector('.gl-chapter-count').textContent = count;
    return chapter;
  }

  // =========================================================
  // CHAPTER 9: DUNGEONS & SEASON 1 - OTA 1.0.10.3, combat updated to 1.0.10.35 (COMBAT_VERSION 5).
  // Numbers from the client's Dungeons modules (dungeon constants,
  // SUNKEN_CRYPT, DUNGEON_RUNES, DUNGEON_ABILITIES) and the patch notes.
  // The same code runs the Dungeons mode in Battle Simulations.
  // =========================================================
  const DUNGEONS = {
    // (Season 2, 1.0.10.79: levels stretched x3 - DUNGEONS_LEVEL_STRETCH;
    // the per-level growth applies over (level - 1) / 3)
    levelHp: 1.2, levelDamage: 1.14, maxLevel: 999, stretch: 3,
    elite: { hp: 1.6, dmg: 1.4 }, boss: { hp: 3.2, dmg: 2 }, finalBoss: { hp: 1.45, dmg: 1.2 },
    abilityPerLevel: 0.06, abilityMax: 2.5, checkpointHeal: 50, checkpointRevive: 25,
    chambers: [
      ['1', 'Trash pack', '2× Saltbone Skulker, Brine Wraith', '12%'],
      ['2', 'Trash pack', 'Saltbone Skulker, 2× Drowned Acolyte', '12%'],
      ['3', 'Boss', 'Crypt Tide Warden → Checkpoint', '55%'],
      ['4', 'Trash pack', '2× Brine Wraith, Drowned Acolyte', '12%'],
      ['5', 'Trash pack', '2× Saltbone Skulker, Drowned Acolyte', '12%'],
      ['6', 'Boss', 'Brine Hierophant → Checkpoint', '55%'],
      ['7', 'Trash pack', 'Saltbone Skulker, 2× Brine Wraith', '12%'],
      ['8', 'Trash pack', 'Saltbone Skulker, 2× Drowned Acolyte', '12%'],
      ['9', 'Final boss', 'Sunken Crypt Sovereign', 'guaranteed']
    ],
    abilities: [
      ['Cursed Fall', 'Saltbone Skulker', 'When it dies, every living ally takes 18% of their max HP'],
      ['Haunt', 'Brine Wraith', 'While it stands, every 2nd round: your weakest ally (lowest HP %) takes 12%'],
      ['Rising Tide', 'Drowned Acolyte', 'While it stands, every 3rd round: your rearmost living ally takes 25%'],
      ['Tidal Crash', 'Crypt Tide Warden', 'Every 4th round: every living ally takes 15%'],
      ["Warden's Wrath", 'Crypt Tide Warden', 'Below 50% HP: +50% attack for the rest of the fight'],
      ['Brine Litany', 'Brine Hierophant', 'Every 3rd round: every living ally takes 20%'],
      ['Salt Sacrament', 'Brine Hierophant', 'Once below 40% HP: heals itself for 30% of its max HP'],
      ["Sovereign's Decree", 'Sunken Crypt Sovereign', 'Every 3rd round: every living ally takes 20%'],
      ['Undertow', 'Sunken Crypt Sovereign', 'Every 4th round: your rearmost living ally takes 40%'],
      ['Drowned Fury', 'Sunken Crypt Sovereign', 'Below 50% HP: +75% attack for the rest of the fight']
    ],
    runes: [
      ['Heal Spread', 'Support', '50% → 80%', 'of the healing this kit receives is spread to its allies'],
      ['Warding', 'Support', '8% → 14%', 'at fight start and every 3 rounds all allies gain a Barrier of that % of max HP'],
      ['Aegis', 'Support', '10% → 25%', 'enemy abilities deal that % less damage to the whole party while this kit lives (Season 2)'],
      ['Cleave', 'Damage', '40% → 60%', 'attacks splash that % of their damage onto the other enemies'],
      ['Bloodlust', 'Damage', '12% → 25%', 'more damage dealt'],
      ['Executioner', 'Damage', '30% → 60%', 'more damage against enemies below 30% HP'],
      ['Momentum', 'Damage', '2% → 5%', 'more attack damage for every round the fight has lasted, up to 8 rounds (Season 2)'],
      ['Bulwark', 'Tank', '15% → 28%', 'less damage from front-lane attacks'],
      ['Taunt', 'Tank', '40% → 60%', 'enemy single-target abilities hit this kit instead and deal that % less to it; basic attacks still hit the front fighter'],
      ['Last Stand', 'Tank', '20% → 45%', 'once per fight a killing blow leaves this kit at 1 HP with a Barrier of that % of max HP (Season 2)']
    ],
    temper: [['Common', 2], ['Rare', 5], ['Epic', 10], ['Legendary', 20], ['Mythic', 40]]
  };

  function buildDungeonsChapter(){
    let count = 0;
    const D = DUNGEONS;
    const chapter = buildChapter('dungeons', '9. Dungeons & Season 1', 0, '', body => {
      const add = (l, ...a) => { l.appendChild(glFormulaEntry(...a)); count++; };
      let list = glFormulaGroup(body, 'Dungeons');
      add(list, 'Party and kits',
        ['party = 3 Dungeon kits (own gear and pet each); ACTIVE 1 is the front line, ACTIVE 3 the back row',
         'no two kits may share an identity school (same rule as Arena)',
         'kits are rescaled to Depth 10,000 like Arena gear; quality matters like in Arena'],
        ['Dungeon Kits are a separate loadout type from Profile and Arena loadouts: 3 kits (+3 with PLUS) plus any extra loadout slots. Lock in the party before entering - runs always fight with the locked snapshot.']);
      add(list, 'Sunken Crypt',
        ['9 chambers: 6 trash packs and 3 bosses, HP carries over between chambers',
         `after each of the first two bosses: Checkpoint - living kits heal ${D.checkpointHeal}% max HP, fallen kits revive at ${D.checkpointRevive}%`,
         'a wipe (all 3 kits down) ends the run'],
        ['Reward column: chance of an item from that chamber.'],
        glTable(['Chamber', 'Type', 'Enemies', 'Reward'], D.chambers));
      add(list, 'Dungeon level',
        [`start at +1, clearing a level unlocks the next (up to +${D.maxLevel})`,
         `enemy HP × ${D.levelHp}^((level − 1) / ${D.stretch}), enemy damage × ${D.levelDamage}^((level − 1) / ${D.stretch}) - Season 2 stretched the levels ×${D.stretch} (old level L = new level ${D.stretch}L − ${D.stretch - 1})`,
         `elite: HP ×${D.elite.hp}, damage ×${D.elite.dmg} · boss: HP ×${D.boss.hp}, damage ×${D.boss.dmg} · final boss: another HP ×${D.finalBoss.hp}, damage ×${D.finalBoss.dmg}`,
         `ability damage (% of max HP) × min(${D.abilityMax}, 1 + ${D.abilityPerLevel / D.stretch} × (level − 1))`],
        ['The Dungeons leaderboard ranks the highest level cleared, then the party HP left after the last boss (the Avg HP on the Dungeon Complete screen).'],
        glTable(['Level', 'Enemy HP', 'Enemy damage', 'Ability damage'],
          [1, 4, 10, 28, 46, 88].map(l => [`+${l}`, '×' + (Math.pow(D.levelHp, (l - 1) / D.stretch)).toLocaleString('en-US', { maximumFractionDigits: 2 }),
            '×' + (Math.pow(D.levelDamage, (l - 1) / D.stretch)).toLocaleString('en-US', { maximumFractionDigits: 2 }),
            '×' + Math.min(D.abilityMax, 1 + D.abilityPerLevel / D.stretch * (l - 1)).toFixed(2)])));
      add(list, 'Enemy abilities', ['damage is a % of the target\'s max HP'], [],
        glTable(['Ability', 'Enemy', 'Effect'], D.abilities));
      add(list, 'Runes',
        ['one rune per kit; value grows in a straight line from Lv 1 to Lv 10',
         'duplicates level a rune up: Lv N → N+1 needs N duplicates'],
        ['Runes drop when you push your max depth and from Dungeon encounters (bosses more often).'],
        glTable(['Rune', 'Role', 'Lv 1 → Lv 10', 'Effect'], D.runes));
      add(list, 'Dungeon rewards',
        ['encounter won: 3 + level Shards, about 1 Core every 3 encounters',
         'full clear (bonus): 20 + 5 × level Shards, +2 Cores, +1 × level Temper',
         'full clear reward chance: 25% + 1% per level (guaranteed at +75)'], []);

      list = glFormulaGroup(body, 'Season 1');
      add(list, 'Temper',
        ['raises a Season item\'s quality in +1% steps, up to 100% (100–105% god rolls stay drop-only); never fails, all stats and Defense scale with the new quality',
         'cost per +1% by rarity (table), × 1.5 from 80%, × 2 from 90%, × 3 from 95%',
         'salvaging Season gear gives Temper on top of the normal salvage: Epic 1 / Legendary 3 / Mythic 10'],
        ['Example: Legendary 70% → 100% = 1,000 Temper, Mythic = 2,000.'],
        glTable(['Rarity', 'Temper per +1%'], D.temper.map(([r, c]) => [r, String(c)])));
      add(list, 'Earning Cores and Temper',
        ['Cores reforge affixes (1 per reroll for Common / Rare / Epic, 2 Legendary, 3 Mythic); Temper raises quality',
         'daily: Cores 15 at full rate, then up to 25 · Temper 150 at full rate, then up to 250 (reset 00:00 UTC)',
         'unused full-rate days are banked, up to 7 days (105 Cores, 1,050 Temper); past the reduced cap the rest turns into Dust (50 per Core, 5 per Temper)',
         'Raid Daily Goal and Season Pass rewards do not count toward the cap'],
        ['Best farm for both: Dungeons. A full clear at +L pays about 5 Cores (~3 from its 9 encounters + 2 for the clear) and L Temper, so run the highest level you still clear reliably. Arena 3-0s add 2 Cores and 3 Temper; salvage spare Season Epics / Legendaries / Mythics for Temper. Salvaging a tempered / reforged Season item refunds 75% of its Temper and 50% of its Cores.'],
        glTable(['Source', 'Shards', 'Cores', 'Temper'], [
          ['Depth win', '1', '1 per 100 wins', '-'],
          ['Arena match (score 0 / 1 / 2 / 3 - 0:3, 1:2, 2:1, 3:0)', '1 / 3 / 6 / 10', '0 / 0 / 1 / 2', '3 on a 3:0'],
          ['Dungeon encounter won', '3 + level', '~1 per 3 encounters', '-'],
          ['Dungeon full clear (bonus)', '20 + 5 × level', '+2', '+level'],
          ['Salvage Season gear', '-', '-', 'Epic 1 / Legendary 3 / Mythic 10'],
          ['Raid Daily Goal (Bronze / Silver / Gold)', '75 / 100 / 175', '1 / 1 / 1', '5 / 8 / 12'],
          ['Season Pass', '30 per level (60 on even)', '3 at L12 / 24 / 36 / 48', '10 on even levels']
        ]));
      add(list, 'Rating scales',
        ['Crit 350 → 570, Dodge 350 → 1820, Block 300 → 730, Life Steal 250 → 3670 (Attack Speed 250 and Resist 450 unchanged)',
         'chance = 95 × rating ÷ (rating + scale × depth multiplier), caps unchanged'],
        ['One good Legendary line can no longer almost cap Crit / Dodge / Block / Life Steal - Crit needs about 6 lines to reach its 45% (+5 base) cap.']);
      add(list, 'Combat changes',
        ['Lightning procs and Shock no longer take Armor - Armor only reduces attacks',
         'Tempest: Shock ticks ignore 10% of the enemy\'s Elemental Resist (e.g. 40% → 30%)',
         'Bramble Heart (Thornbound pet mastery): the first hit you take each fight is reflected back in full',
         'the opponent\'s pet now works in Arena fights'],
        ['The pet roster grows to 13 families / 52 pets; the new species hatch from eggs during the Season.']);
      add(list, 'Patch 1.0.10.7 - Arena balance',
        ['Arena only: all reflect damage × 0.75 (Thorns, Retribution, Razorwire, Living Briar, Ice Shield\'s Frozen Wall, Bramble Heart)',
         'one hit reflects at most 2.5% of the attacker\'s max Health, and reflect hits the attacker\'s Barrier first',
         'Briarskin\'s fight-start Barrier is halved in Arena (32% → 16% max Health); the Barrier per hit taken is unchanged',
         'each legendary or mythic can only be in one of your 3 Arena kits (pet-carried items count, Epics are free)',
         'everywhere: Sanguine damage taken scales with Vampire commitment, × (1 − commitment × 22%) instead of a flat × 0.78'],
        ['Hunt, Raids and Dungeons keep the old reflect and Briarskin values.']);
      add(list, 'Patch 1.0.11 - Season 2 update',
        ['Pets can\'t carry Cursed, Ancient or Fused Legendaries any more - the carried effect does nothing on a pet (the pet picker leaves them out)',
         'Boss Builds: three builds per player just for World Map and Raid War bosses; an item can sit in them and other loadouts at the same time',
         'Raid Wars: the five builds of a team must come from five different players of the raid; members offer their Boss Builds to the raid',
         'Party meter: damage, healing, shielding and damage taken of each build after a fight or a whole Dungeon run',
         'Taunt (rune): the text now says it - basic attacks still hit your front fighter'],
        ['No combat change: Battle Simulations give the same results as 1.0.10.79 on the same seeds.']);
      add(list, 'Patch 1.0.10.79 - Season 2',
        ['Ranked Arena: a match is one Arena 3v3 fight - three kits a side in order (FRONT, MID, BACK), everyone hits the front kit; a win with no kit lost is 3:0, any other win 2:1 (was a best-of-3 series of 1v1 duels)',
         'Raid Wars: five builds (Tank, Healer, three Damage) against an island\'s raid boss; builds of a school the boss is not weak to deal a tenth',
         'World Map: lands, islands, map bosses, minibosses and Reaches; Forged Legendaries (95%+ Quality, effect +15%) and Capstone Legendary variants drop on it',
         'Dungeons: The Hollow Grove; levels stretched ×3 (one old level is three now, smaller steps); three new runes - Aegis, Momentum, Last Stand; one Capstone item per kit',
         'Pets: 24 new pets and two new families (Duskbound, Gravebound); new pet multipliers'],
        ['Combat results differ from 1.0.10.78. Battle Simulations follow game version 1.0.10.79 (COMBAT_VERSION 6); PvP Lineup vs Lineup plays the 3v3 fight.']);
      add(list, 'Patch 1.0.10.78 - Pre-Season Balance',
        ['Lightning: proc damage scale 0.92 → 0.5; Ionize (Voltaic Touch) +40% → +25% Lightning taken; Shock ticks unchanged',
         'Bleed: tick base 4.9 → 11, each extra stack 28% → 16%',
         'Fire: Burn tick base 6.8 → 12; Inferno ramp +4.5% per turn up to 42% → +2.5% up to 20%',
         'Poison: proc damage scale 1.05 → 1.6; Decay ramp +5.5% per tick up to 75% → +4% up to 50%',
         'Thorns: reflect base 12 → 18, Razorwire base 24 → 36 (Arena keeps its reflect limits)',
         'Execute: Prey Mark tick Attack Power 5.5% → 16%, Execute Mastery 2.8% → 8% (4+ Execute pieces)',
         'Arena: Health × 2 → × 1.5; healing and Barriers fade from round 6 (−12.5% per round) and are gone from round 13 (was −10% per round from round 10, gone from round 19)'],
        ['The game\'s goal: every damage school clears farm content at about the same speed, and Arena fights are about a third shorter. Party Dungeons and Hunt use the same school numbers. Battle Simulations follow game version 1.0.10.78 (COMBAT_VERSION 6).']);
      add(list, 'Patch 1.0.10.62',
        ['no combat changes: every combat value and formula is the same as 1.0.10.48'],
        ['Battle Simulations follow game version 1.0.10.62; Arena, Depth and Dungeon results are unchanged.']);
      add(list, 'Patch 1.0.10.45 - Depth Adventures',
        ['Rooms, Rifts, Regions and Guardians are live for everyone (wiki: Depth Adventure)',
         'a new Power replaces the old Power and Item Level: one number per item on the depth scale, weighted toward your top 1-2 schools; the frontier tax reads your kit\'s Power',
         'enemies are much weaker at the start (full strength at depth 1,000); below depth 150 your first items count more (early rating ramp)',
         'defeats and salvage pay Shards instead of Dust (outside Hunt), Medals pay Dust again',
         'no more minigames: Dust Mine, Depth Collapse and Fishing Hole are gone',
         'The Emberforge is open for everyone; every Dungeon clear guarantees a Legendary at your depth',
         'Arena: no daily defense cap, every defense counts'],
        ['Battle Simulations follow game version 1.0.10.48; Depth fights now include the frontier tax on your Power, regions, traits and Gatekeepers. Arena and Dungeon results are unchanged.']);
      add(list, 'Patch 1.0.10.35',
        ['Dungeon eggs: no more cap of 5 per type',
         'effect texts say "attack" / "hit" instead of "strike" / "autos" - the numbers are unchanged'],
        ['Combat values and formulas are unchanged; Battle Simulations follow game version 1.0.10.35. In Dungeons several kits may use the same Legendary or Mythic - only Arena allows each one in a single kit.']);
    });
    chapter.querySelector('.gl-chapter-count').textContent = count;
    return chapter;
  }

  // =========================================================
  // CHAPTER 8: PACK PRICES - Season 1: packs cost Season Shards (◆),
  // flat prices (no depth scaling); Dust buys cosmetics only.
  // =========================================================
  function buildPackPricesChapter(){
    let count = 0;
    const chapter = buildChapter('pack-prices', '8. Pack prices', 0, '', body => {
      const add = (l, ...a) => { l.appendChild(glFormulaEntry(...a)); count++; };
      const list = glFormulaGroup(body, 'Season Shards');
      add(list, 'Pack prices',
        ['price is a flat number of Season Shards (◆), the same at every depth',
         `${PACK_CARDS} cards per pack, up to ${PACK_MAX_OPEN} packs opened at once`,
         'Dust no longer buys packs during the Season (it buys cosmetics in the Dust Shop)'],
        ['Seeker gives the most cards per Shard; Explorer / Ancient and Targeted+ / ++ add a guarantee and a quality floor (Drop rates → Loot packs).'],
        glTable(['Pack', 'Price', 'Per card', 'Guarantee', 'Quality floor'],
          SEASON_PACKS.map(p => [p.name, p.shards + ' ◆', glFmt(Math.round(p.shards / PACK_CARDS * 10) / 10) + ' ◆', p.guarantee, p.floor ? p.floor + '%' : '-'])));
      add(list, 'Buying several',
        [`max packs = min(${PACK_MAX_OPEN}, floor(Shards ÷ price))`], []);
      add(list, 'Earning Shards',
        ['depth win: 1 · Arena match: 1 / 3 / 6 / 10 (score 0–3: 0:3, 1:2, 2:1, 3:0) · Dungeon encounter: 3 + level · Dungeon full clear: 20 + 5 × level · defeat: 1 · salvage: Common 1 / Rare 2 / Epic 3 / Legendary 5 / Mythic 10 (outside Hunt, in place of Dust)',
         'daily: the first 1,000 at full rate (+ your bank), then 25% with no limit',
         'unused full-rate days are banked, up to 7 days',
         'Raid Daily Goal (Bronze 75 / Silver 100 / Gold 175) and Season Pass levels (30, or 60 on even levels) do not count toward the cap'],
        ['A maxed Rune duplicate also turns into 40 Shards.']);
    });
    chapter.querySelector('.gl-chapter-count').textContent = count;
    return chapter;
  }

  // =========================================================
  // CHAPTER 3b: LEGENDARY VARIANTS - Ancient / Cursed / Fused versions
  // of the Legendaries (OTA 1.0.10.35, game: LEGENDARY_VARIANTS).
  // =========================================================
  function variantIntroHtml(){
    const D = LEGENDARY_VARIANT_DROP;
    const pct = (x) => glFmt(Math.round(Math.min(0.5, x) * 1000) / 10) + '%';
    const w = D.familyWeight;
    return `A Legendary can drop as a variant of itself: the same slot, affixes and Score, with another effect and name.
      <b>Ancient</b> versions rework how the original works, <b>Cursed</b> ones are stronger with a drawback (only one Cursed item can be equipped at a time),
      and <b>Fused</b> ones mix in a second school - some also grant a hybrid perk while equipped.
      Chance a Legendary drop is a variant: ${pct(D.baseChance)} at low depth, rising to ${pct(D.baseChance * 2)} at depth ${glFmt(D.depthForDouble)}+
      (a Dungeon clear's Legendary ×2: ${pct(D.baseChance * 2)} → ${pct(D.baseChance * 4)}).
      Which variant: Ancient ${w.ancient} : Fused ${w.fused} : Cursed ${w.cursed} among the base item's variants.
      Codes made in the game export a variant as its base item.`;
  }

  function renderGlossary(){
    const container = document.getElementById('glossary-sections');
    if(!container) return;
    container.innerHTML = '';

    // ---- Chapter 1: Core Stats, Ratings, Masteries ----
    container.appendChild(buildChapter('stats', '1. Core Stats, Ratings & Masteries', GLOSSARY_DATA.stats.length, '', body => {
      const list = document.createElement('div');
      list.className = 'gl-entries';
      GLOSSARY_DATA.stats.forEach(s => {
        list.appendChild(glEntry(s.name, '', `<p>${glEsc(s.desc)}</p>`, s.name + ' ' + s.desc));
      });
      body.appendChild(list);
    }));

    // ---- Chapter 2: Status Effects ----
    container.appendChild(buildChapter('status', '2. Status Effects', GLOSSARY_DATA.statuses.length, '', body => {
      const list = document.createElement('div');
      list.className = 'gl-entries';
      GLOSSARY_DATA.statuses.forEach(s => {
        const meta = s.element && s.element !== '-' ? `<span class="gl-entry-tag tag-${glEsc(s.element.toLowerCase())}">${glEsc(s.element)}</span>` : '';
        const html = `
          <p>${glEsc(s.desc)}</p>
          ${s.details ? `<p><span class="gl-entry-label">Details</span>${glEsc(s.details)}</p>` : ''}
        `;
        list.appendChild(glEntry(s.name, meta, html, [s.name, s.element, s.desc, s.details].join(' ')));
      });
      body.appendChild(list);
    }));

    // ---- Chapter 3a: Legendary Effects ----
    container.appendChild(buildChapter('legendary', '3. Legendary Effects', GLOSSARY_DATA.legendary.length,
      COMBAT_NOTATION_HTML, body => {
      const list = document.createElement('div');
      list.className = 'gl-entries';
      GLOSSARY_DATA.legendary.forEach(it => {
        const meta = `<span class="gl-entry-tag tag-${glEsc(it.element)}">${glEsc(it.element)}</span>`;
        const html = `
          <p><span class="gl-entry-label">Item</span>${glEsc(it.item)}</p>
          <p><span class="gl-entry-label">Summary</span>${glEsc(it.summary)}</p>
          <p><span class="gl-entry-label">Mechanics</span>${glEsc(it.mechanics)}</p>
          ${it.combat ? `<p class="gl-entry-combat"><span class="gl-entry-label">In combat</span>${glEsc(it.combat)}</p>` : ''}
        `;
        list.appendChild(glEntry(it.effect, meta, html, [it.effect, it.item, it.element, it.summary, it.mechanics, it.combat].join(' ')));
      });
      body.appendChild(list);
    }));

    // ---- Chapter 3b: Legendary variants (02b-legendary-variants.js) ----
    if(LEGENDARY_VARIANTS_LIVE) container.appendChild(buildChapter('variants', '3b. Ancient, Cursed & Fused Legendaries', GLOSSARY_DATA.variants.length,
      variantIntroHtml(), body => {
      const list = document.createElement('div');
      list.className = 'gl-entries';
      GLOSSARY_DATA.variants.forEach(it => {
        const fam = LEGENDARY_VARIANT_FAMILIES[it.family] || { label: it.family };
        const meta = `<span class="gl-entry-tag tag-variant-${glEsc(it.family)}">${glEsc(fam.label)}</span><span class="gl-entry-tag tag-${glEsc(it.element)}">${glEsc(it.element)}</span>`;
        const html = `
          <p><span class="gl-entry-label">Item</span>${glEsc(it.item)} (variant of ${glEsc(it.base)})</p>
          <p><span class="gl-entry-label">Summary</span>${glEsc(it.summary)}</p>
          <p><span class="gl-entry-label">Mechanics</span>${glEsc(it.mechanics)}</p>
          <p class="gl-entry-combat"><span class="gl-entry-label">In combat</span>${glEsc(it.combat)}</p>
        `;
        list.appendChild(glEntry(formatEffectName(it.effect), meta, html,
          [it.effect, it.item, it.base, fam.label, it.element, it.summary, it.mechanics, it.combat].join(' ')));
      });
      body.appendChild(list);
    }));

    // ---- Chapter 4: Mythic Effects ----
    container.appendChild(buildChapter('mythic', '4. Mythic Effects', GLOSSARY_DATA.mythic.length,
      COMBAT_NOTATION_HTML, body => {
      const list = document.createElement('div');
      list.className = 'gl-entries';
      GLOSSARY_DATA.mythic.forEach(it => {
        const meta = `<span class="gl-entry-tag tag-${glEsc(it.element)}">${glEsc(it.element)}</span>`;
        const html = `
          <p><span class="gl-entry-label">Item</span>${glEsc(it.item)}</p>
          <p><span class="gl-entry-label">Summary</span>${glEsc(it.summary)}</p>
          <p><span class="gl-entry-label">Mechanics</span>${glEsc(it.mechanics)}</p>
          ${it.combat ? `<p class="gl-entry-combat"><span class="gl-entry-label">In combat</span>${glEsc(it.combat)}</p>` : ''}
        `;
        list.appendChild(glEntry(it.effect, meta, html, [it.effect, it.item, it.element, it.summary, it.mechanics, it.combat].join(' ')));
      });
      body.appendChild(list);
    }));

    // ---- Chapter 5: Arena & Ranked ----
    container.appendChild(buildChapter('arena', '5. Arena & Ranked', GLOSSARY_DATA.arena.length,
      '', body => {
      const list = document.createElement('div');
      list.className = 'gl-entries';
      GLOSSARY_DATA.arena.forEach(a => {
        list.appendChild(glEntry(a.name, '', `<p>${glEsc(a.desc)}</p>`, a.name + ' ' + a.desc));
      });
      body.appendChild(list);
    }));

    // ---- Chapter 6: Formulas ----
    container.appendChild(buildFormulasChapter());

    // ---- Chapter 7: Drop rates ----
    container.appendChild(buildDropRatesChapter());

    // ---- Chapter 8: Pack prices ----
    container.appendChild(buildPackPricesChapter());

    // ---- Chapter 9: Dungeons & Season 1 ----
    container.appendChild(buildDungeonsChapter());
  }
  // 04-equipment-slots.js calls this once the (admin-editable) stat
  // formulas have loaded, so chapter 6 shows the live numbers.
  window.__refreshGlossary = renderGlossary;

  renderGlossary();

  fetchGlossaryOverrides();

  // ---- GLOSSARY SEARCH: filters entries across all chapters, auto-expands matches ----
  const glossarySearchInput = document.getElementById('glossary-search');
  if(glossarySearchInput){
    glossarySearchInput.addEventListener('input', () => {
      const q = glossarySearchInput.value.trim().toLowerCase();
      const chapters = document.querySelectorAll('.gl-chapter');

      chapters.forEach(chapter => {
        const entries = chapter.querySelectorAll('.gl-entry');
        let visibleCount = 0;

        entries.forEach(entry => {
          const matches = !q || entry.dataset.search.includes(q);
          entry.style.display = matches ? '' : 'none';
          if(matches) visibleCount++;
          if(q && matches){
            entry.classList.add('open');
          } else if(!q){
            entry.classList.remove('open');
          }
        });

        // Tables-only chapters (constants, rarity) have no .gl-entry - always show them
        // unless searching, in which case hide them (nothing to match against).
        if(entries.length === 0){
          chapter.style.display = q ? 'none' : '';
        } else {
          chapter.style.display = visibleCount === 0 ? 'none' : '';
        }

        if(q && visibleCount > 0){
          chapter.classList.add('open');
        } else if(!q){
          chapter.classList.remove('open');
        }
      });
    });
  }

