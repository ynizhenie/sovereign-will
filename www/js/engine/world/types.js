// The shapes of the game's data, for the editor (JSDoc): what a settler, an enemy, a building... carries.
// Nothing runs here. Use one as  /** @type {import('../engine/world/types.js').Settler} */  (the path
// from your file). Fields not listed are set by one mechanic for its own use.

/**
 * @typedef {{ x: number, y: number }} Point
 */

/**
 * @typedef {Point & { isOcean?: boolean, isFishing?: boolean, straightShore?: boolean, fishTimer?: number, fishActiveTick?: number, fishCount?: number, fishRegrowTimer?: number }} WaterTile
 */

/**
 * A visiting merchant. Its boat path and offers are part of the saved world so a visit resumes consistently.
 * @typedef {Object} Trader
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {number} visualRadius
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} speed
 * @property {string} faction
 * @property {string} type
 * @property {string} color
 * @property {Look} look
 * @property {number} facing
 * @property {number} walk
 * @property {'arriving'|'walkingToHall'|'waiting'|'walkingToShore'|'departing'} status
 * @property {Point[]} seaPath
 * @property {Point} shore
 * @property {Point} hallStop
 * @property {number} stayLeft
 * @property {number} phraseLeft
 * @property {{ text: string, until: number }} [say]
 * @property {Point | null} packSpot
 * @property {{ id: string, goods: string, itemId: string, amount: number, remaining: number, cost: Object<string, number>, originalCost?: Object<string, number>, discountPercent?: number }[]} offers
 * @property {string[]} [salePenalties] items whose sale rate is temporarily worse for this visit
 * @property {Object<string, number>} [saleCounts] successful sale packages this visit, by item id
 * @property {Object} boat
 * @property {Point[] | null} [path]
 * @property {Point | null} [pathTarget]
 */

/**
 * How a settler or an enemy looks (#306, settlers.looks.js): a man or a woman, one of the five looks of that
 * kind, and a shade (its hair's colour, of the colours its kind has)
 * @typedef {{ female: boolean, style: number, shade: number, pinkHair?: boolean, singleHorn?: boolean, crossEyes?: boolean }} Look
 */

/**
 * A colony unit (GAME_CONFIG.settlerTypes): created by createSettler, driven by SETTLER_BEHAVIOURS.
 * @typedef {Object} Settler
 * @property {number} id
 * @property {string} [name]       generated from faction and look; optional for older saves
 * @property {boolean} [nameGenerated]
 * @property {number} x
 * @property {number} y
 * @property {string} type           GAME_CONFIG.settlerTypes key ('normal', 'big', 'zombie'...)
 * @property {boolean} [plagueHero]
 * @property {boolean} [plagueUnit]
 * @property {boolean} [ancientStoneGolem]
 * @property {boolean} [golemActive]
 * @property {number} [golemVariant]
 * @property {number} [golemDesertVariant]
 * @property {{x: number, y: number} | null} [plagueMoveTarget]
 * @property {Building | null} [plagueGraveTarget]
 * @property {boolean} [plagueGraveWorkActive]
 * @property {number} [quiverCapacity]
 * @property {string} role           'worker', 'soldier', 'archer' or 'pet'
 * @property {boolean} [drowsy]      up at night for an order of the player's, working at half its pace (#279)
 * @property {Object} [nightOrderTarget] marked resource or blueprint assigned to this settler for the night
 * @property {number} [grumbledAt]   the tick it last said it wants to sleep
 * @property {number} [struckAt]     the tick it last struck at something (#279: a torch in hand goes to its side)
 * @property {number} [moveVx]       eased horizontal movement step
 * @property {number} [moveVy]       eased vertical movement step
 * @property {number} [aimVx]        horizontal speed while moving this tick
 * @property {number} [aimVy]        vertical speed while moving this tick
 * @property {number} [battleAttackSpeed] battle-only variation in attack cadence
 * @property {number} [attackCooldown]
 * @property {Enemy | null} [fightTarget] the enemy it's currently fighting
 * @property {Enemy | null} [shelteringFromEnemy] the in-base threat it is staying sheltered from
 * @property {Enemy | null} [lastAttacker] the enemy that most recently damaged it
 * @property {Enemy | null} [retaliationTarget] the enemy it is briefly focusing after being hit
 * @property {number} [retaliationUntil] the tick when its retaliation target expires
 * @property {number | null} [petKeeperId] the nearby soldier or archer a dog or beast follows in Endless
 * @property {number} [raftCompanionId] the soldier or archer carrying this dog or beast across water
 * @property {Enemy | null} [petAttackTarget] an enemy that recently attacked its pet
 * @property {number} [petAttackTick] when that enemy attacked the pet
 * @property {number} [treatedAt]   (#326) the tick a medic last worked on it
 * @property {number} [necroTreatedAt] the tick a necromancer last healed it
 * @property {boolean} [raider]      in the party of a raid on an enemy camp (#255)
 * @property {Point} [raidSpot]      its place in the party's line at the map's edge (#255)
 * @property {Point | null} [patrolTarget] menu patrol target while the scene is active
 * @property {Point} [exitSpot]      where it runs to, out of an enemy camp (#279)
 * @property {boolean} [healing]     at the camp's shelter till it's mended (#279)
 * @property {number} [orderedBy]  the id of the captain that gave it its target (#326: its morale held meanwhile)
 * @property {boolean} [holdOrder]  told to hold its spot (the card's Hold, #326): it stays there picked or not, till Free
 * @property {Point} [orderSpot]     where it stands in a fight under orders (a raid's camp, a battle), told nothing to fight
 * @property {Object | null} [orderTarget]  what the player told it to fight there
 * @property {string} weapon         GAME_CONFIG.weapons key, 'fist' for none
 * @property {string} tool           GAME_CONFIG.tools key, 'none' for none
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} [experience]
 * @property {number} [level]
 * @property {Object<string, number>} [progression] XP by skill track
 * @property {string} [lastAttackerTrack] specialization of the enemy that last hit it
 * @property {number} speed
 * @property {number} radius         the collision body
 * @property {number} visualRadius   the drawn body (a big one is drawn larger than it collides)
 * @property {Look} [look]          a man or a woman, one of their looks: how it's drawn (#306)
 * @property {boolean} isPossessed   steered by the player (its AI is off)
 * @property {{ type: string, amount: number, loads?: number, forFire?: Building, forBlueprint?: Building, corpse?: Object, toHeap?: boolean, forChop?: boolean, forTrap?: Building, counted?: boolean, forPit?: Building, forCage?: Building, forGrave?: Building, forTorch?: Building, captive?: Object } | null} carrying
 * @property {Point[] | null} path   the way it walks, tile by tile (moveEntityTowards)
 * @property {Point | null} pathTarget
 * @property {boolean} [pathReached] whether the last searched route reached its target
 * @property {Point[] | null} [patrolTemplate]
 * @property {string} [activity]     the behaviour that took its last tick (for the selected settler's info)
 * @property {number} [hunger]       seconds until its next meal
 * @property {boolean} [quiver]
 * @property {number} [arrows]
 * @property {number} [rifleAmmo]
 * @property {boolean} [camouflage]
 * @property {boolean} [shield]
 * @property {boolean|string} [helmet]  (#326, 27.10, 27)
 * @property {string} [helmetGear] the helmet's gear id, while helmet stays true for old saves and callers
 * @property {string|boolean} [armor]
 * @property {boolean} [backpack]
 * @property {boolean} [wateringCan]
 * @property {boolean} [whistle]     a foreman's (#248)
 * @property {boolean} [banner]      a captain's (#248)
 * @property {number} [working]      seconds it's still shown at work (getHeldItemPose)
 * @property {string | null} [workKind]  what work: 'build', 'butcher', 'pick' (drawn: a hammer, a knife, a hand, #279)
 * @property {number} [swingT]       seconds left in the current strike animation
 * @property {string | null} [swingWeapon] temporary weapon shown during a structure strike
 * @property {Object | null} [daggerTarget] nearby target that keeps a ranged unit in melee mode
 * @property {number} [facing]       the angle its held item points at
 * @property {Object} [order]        a tap order while possessed or a selected settler's gather order (settlers.orders.js)
 * @property {Object} [raftTrip]     the raft and route for an automatic crossing between islands
 * @property {boolean} [onRaft]       riding a raft; hands are rowing and held items are stowed
 * @property {Object | null} targetEquipment what it goes to the town hall to swap to (equip): weapon, tool, gear...
 * @property {Watchtower | null} [towerAssignment] the watchtower it guards
 * @property {{ tower: Watchtower, x: number, y: number } | null} [towerEntry] the entry tile it walks to before climbing
 * @property {number} [towerIdle]   seconds up its platform with nothing in reach (#326: down after a while)
 * @property {number} [towerRestUntil] the tick it may climb a platform again
 * @property {boolean} [trapped]    held in the other side's iron trap (#326)
 * @property {number} [trappedFor]  seconds it's held yet
 * @property {((s: any, tick: any, markedOnly?: boolean) => boolean) | null} [lastBehaviour] the behaviour that took it last tick (everyday work goes on without the whole list, #322)
 * @property {{ x: number, y: number }} [pathSeen] where it was at the last look for worn paths (kept on it, so in saves)
 * @property {boolean} [isIdle]
 * @property {boolean} [wasIdle]    it was idle last tick (cleanDung)
 * @property {boolean} [chopTrip]   on its way to chop firewood (chopFirewood)
 * @property {{ resource: string, until: number } | null} [focus] what its foreman said to gather first (#248)
 * @property {Object | null} [captainTarget] the enemy its captain gave it (#248)
 * @property {Object | null} [supportAnchor] the fighter this medic/necromancer follows
 * @property {number[]} [squadIds]   a commander's squad
 * @property {number} [orderIn]      seconds till a commander's next order
 * @property {number} [armIn]        seconds till a captain's next arming order (#279)
 * @property {number} [lentBy]       the captain that lent it its weapon for a wave (#279)
 * @property {number} [orderTurn]    whose turn in its squad it is
 * @property {number | null} [orderTo] the one a foreman is walking to with an order
 * @property {{ icon: string, until: number } | null} [orderBubble] an order showing over it
 * @property {{ toId: number, until: number } | null} [orderLine] a commander's line to the one it told
 * @property {Object | null} [catchTarget] the enemy it's catching for a cage (#250)
 * @property {Object | null} [catchCage] the cage it's for
 * @property {Object | null} [butcherTarget] the corpse it's cutting up (#250)
 * @property {number} [butcherTimer]
 * @property {Object | null} [graveTarget] the grave a necromancer works (#253)
 * @property {Object | null} [lastGraveTarget] the last menu grave a necromancer worked
 * @property {number} [graveTimer]
 * @property {boolean} [asleep]     asleep at night (#257)
 * @property {Object | null} [sleepAt] the shelter it sleeps at
 * @property {{ x: number, y: number } | null} [sleepSpot]
 * @property {boolean} [torchInHand] a torch in its hand for the night (#257)
 * @property {boolean} [torchPickup] on its way to storage for a night torch (#257)
 * @property {number} [torchNight]   the night it took one
 * @property {Point} [torchReturnStorage] where to return its borrowed torch
 * @property {Object | null} [torchTarget] the torch post it's going to light
 * @property {number | null} [escortId]   the soldier covering it at night with no torch (#279)
 * @property {number | null} [escortingId] the settler this soldier covers at night (#279)
 * @property {boolean} [wantsMeal]  hungry: going for its meal (goEat, #248)
 * @property {{ left: number, icon: string } | null} [eating] eating its meal, what it eats (#248)
 * @property {Object | null} [pileTarget] the pile it's going to carry into a storage (#248)
 * @property {Point | null} [reliefSpot] where it's going to relieve itself
 * @property {Point | null} [reliefGrass] grass it chose to relieve itself beside
 * @property {number} [reliefGrassUntilTick] when the temporary gathering reservation expires
 * @property {boolean} [needsRelief] it has to go (#248)
 * @property {number} [reliefTimer] seconds it's been at it, at its spot
 * @property {number} [relievingAt] the tick it was last at it (the censor, #298)
 * @property {Object<string, number>} [today]  what it did today, for its story by the fire (#279)
 * @property {{ from: Object, id: string } | null} [sortJob] what it's carrying over to its own storage (#279)
 * @property {number} [haulWalk]    seconds carrying a corpse to the heap (carryCorpse)
 * @property {{ act: string, left: number, spot: { x: number, y: number } | null, partnerId: number | null, angle?: number, onPoint?: number, progress?: { x: number, y: number }, dug?: number, seat?: number } | null} [idle]  its pastime (#199)
 * @property {{ icon?: string, progress: number, until: number } | null} [crafting]  a thing it's making (drawn, #232)
 * @property {boolean} [swaying]     an idle undead swaying
 * @property {boolean} [soul_lantern]  (#326) a necromancer's soul lantern at its side
 * @property {number} [lanternSouls]  (#326) the souls in it
 * @property {number} [lanternTimer]  (#326) the time to the next one let out by a grave
 * @property {Object | null} [pickedRes]  (#322) the resource it picked to work, kept a third of a second (pickedAt: the tick; pickedGear: what it carried then)
 * @property {number} [pickedAt]
 * @property {string} [pickedGear]
 * @property {number} [masterId]    (#326) a temporary zombie's necromancer (its id): it keeps by it and goes where it sends it
 * @property {Object | null} [zombieTarget]  (#326) a necromancer's: the enemy its zombies are sent at
 * @property {{ x: number, y: number, a: number, age: number, fromEnemy: boolean, bolt?: boolean }[]} [stuck]  (#326) arrows in it, where they struck (offsets from it)
 * @property {number | null} [guardingId]  the gatherer it guards (escortGatherers)
 * @property {boolean} [guardFollowing] whether it is closing distance to a guarded gatherer
 * @property {boolean} [escortFollowing] whether it is closing distance to a night escort
 * @property {Object | null} [huntingBoar] the specific boar it is currently hunting
 * @property {{ boar: object, x: number, y: number } | null} [boarSearch] last location it is heading to in fog
 * @property {Object | null} [dungTarget]  the pile of dung it's going for (cleanDung)
 * @property {boolean} [hasArmor]
 * @property {number} [usingCan]     seconds left of watering with the can
 * @property {number} [bagHerbs]     a medic's herbs
 * @property {number} [chopTimer]    a woodcutter chopping firewood
 * @property {Object | null} [markTarget]  the marked resource it's working (kept till done, #232)
 * @property {Object | null} [corpseTarget]  the corpse it's going to carry out of the base (#199)
 * @property {number} [burning]      seconds left on fire
 * @property {number} [temporary]    a raised zombie's seconds left
 * @property {{ elapsed: number, duration: number }} [drowning] a raised zombie sinking in water
 * @property {{ land: Point, water: Point, entering?: boolean } | null} [waterPursuit] a raised zombie following its necromancer into water
 * @property {boolean} [leaving]     let go (#314): walking away out of the colony
 * @property {{ x: number, y: number }} [leaveTo]  where it's walking to, to be gone
 * @property {boolean} [leftColony]  gone: taken off the list after the tick
 * @property {number} [petHunger]   a pet's hunger (#314): 1 and more, hungry
 * @property {boolean} [petHungry]
 * @property {number} [petSleep]    a pet's sleep, seconds left
 * @property {boolean} [petHealing] a dog or beast sleeping to recover health
 * @property {Object | null} [petHealHome] the shelter or town hall it rests beside
 * @property {Point | null} [petHealSpot] its reserved place to sleep
 * @property {boolean} [petFollowing] a pet closing the last distance to its keeper
 * @property {number} [flushAfter] path tick when a dog or beast can next flush a boar
 * @property {{ x: number, y: number, until: number } | null} [petFlushTarget] grass a pet is flushing a boar from
 * @property {number} [ghostGone]   a ghost gone after flying into an enemy, seconds till it's back
 * @property {any} [escort]          the necromancer a ghost goes to a fight with
 * @property {Point} [ghostPanicFrom] where an enemy ghost touched it
 * @property {number} [ghostStunnedUntil] pathTick until the undead is stunned by a ghost
 * @property {number} [stunnedUntil] pathTick until a golem-stunned unit can act again
 * @property {boolean} [fled]        gone without a corpse or loot
 * @property {any} [feeding]         the pet a settler is feeding
 * @property {boolean} [ghostly]     a ghost (#314): nobody pushes it, it pushes nobody
 * @property {boolean} [crumbled]
 * @property {boolean} [deadProcessed]
 * @property {Building} [sacrificeAt]
 * @property {number} [morale]         0..100 (#207)
 * @property {boolean} [panic]
 * @property {{ x: number, y: number, until: number }} [raising] a necromancer's corpse being raised, till pathTick until
 */

/**
 * A wave's unit (GAME_CONFIG.enemies): created by createConfiguredEnemy, driven by tickEnemy.
 * @typedef {Object} Enemy
 * @property {Object | null} [corpseMealTarget] a corpse claimed for healing
 * @property {string} [name]       generated from faction and look; optional for older saves
 * @property {boolean} [nameGenerated]
 * @property {Object} [struckBy]   (#326) the last settler that hit it, and when (struckTick): in the fog it turns on that one
 * @property {number} [struckTick]
 * @property {Building | null} [siegeTarget] the building the enemy is actively breaking
 * @property {number} [siegeTargetTick] the last tick it kept attacking that building
 * @property {number} [moveVx]       eased horizontal movement step
 * @property {number} [moveVy]       eased vertical movement step
 * @property {number} [aimVx]        horizontal speed while moving this tick
 * @property {number} [aimVy]        vertical speed while moving this tick
 * @property {number} [pathRetryTimer] movement retry delay
 * @property {number} [directBlockedTimer] delay before retrying direct movement
 * @property {Enemy | null} [escort] a ghost's necromancer
 * @property {boolean} [petFollowing] a pet closing the last distance to its fighter
 * @property {{ x: number, y: number, a: number, age: number, fromEnemy: boolean, bolt?: boolean }[]} [stuck]  (#326) arrows in it, where they struck (offsets from it)
 * @property {boolean} [ghostly]     a ghost (#314): nobody pushes it, it pushes nobody
 * @property {number} [ghostStunnedUntil] pathTick until the undead is stunned by a ghost
 * @property {number} [stunnedUntil] pathTick until a golem-stunned unit can act again
 * @property {{ icon: string, until: number } | null} [orderBubble] an order showing over it (a commander's, #279)
 * @property {{ text: string, until: number }} [say] its current spoken phrase
 * @property {string} enemyKey       GAME_CONFIG.enemies key
 * @property {number} [experience]
 * @property {number} [level]
 * @property {Object<string, number>} [progression] XP by skill track
 * @property {Building | null} [platform] (#326) the red side's platform it's going up, or shooting from
 * @property {(Point & { tower: Building }) | null} [platformEntry] the reachable tile it climbs from
 * @property {number} [treatedAt]  (#326) the tick a medic last worked on it
 * @property {number} [necroTreatedAt] the tick a necromancer last healed it
 * @property {Object | null} [supportAnchor] the fighter this medic/necromancer follows
 * @property {Object} [lastHitBy]     who struck it last (its slayer's day, #279)
 * @property {string} [lastHitTrack] specialization used for its last hit
 * @property {Point} [guard]         its post in an enemy camp (#255): it holds it till a raider comes near
 * @property {boolean} [guardOff]   off its post, going after the raiders (#279)
 * @property {boolean} [scoutChasing] a camp guard sent after a scout (#279)
 * @property {boolean} [campGuard]  defender of the persistent Endless camp; passive outside a raid
 * @property {number} [campId] the persistent camp this enemy belongs to
 * @property {Settler | Building} [campIntruderTarget] player unit or structure a camp guard is attacking
 * @property {number} [campTalkTimer] seconds until its next camp conversation
 * @property {boolean} [campTalkReply] the guard has a reply queued for its next conversation
 * @property {string} [campTalkPartnerName] the guard it is currently speaking with
 * @property {number} [campPatrolWait] seconds before its next short patrol
 * @property {Point} [campPatrolTarget] a camp guard's current patrol destination
 * @property {{ x: number, y: number, elapsed: number }} [campPatrolProgress] progress tracking for a patrol destination
 * @property {Point} [campSleepSpot] a camp guard's assigned sleeping spot
 * @property {boolean} [campFireKeeper] the sole guard who tends the camp's fire while remaining at its side
 * @property {boolean} [campFuelDuty] legacy saved camp-fuel assignment, removed on load
 * @property {number} [campFuelLoad] legacy saved camp-fuel amount, removed on load
 * @property {Building} [campFuelTarget] legacy saved camp-fuel target, removed on load
 * @property {boolean} [fleeing]    a scout pointed at, running now (one came near it, or it was hit, #279)
 * @property {number} [musterUntil]  the tick a wave's enemy stops gathering and attacks (#279)
 * @property {Point[]} [musterRoute] safe waypoints around the player's territory before a wave
 * @property {boolean} [waveTentBuilder] builder assigned to construct this wave's spawner
 * @property {boolean} [releaseBuilderOnLanding] a timed raft wave builder not yet ashore
 * @property {boolean} [portalTransit] held at a demon wave portal
 * @property {Point} [muster]        where it gathers
 * @property {boolean} [captain]     a commander with a banner, telling its own whom to go for (#279)
 * @property {boolean} [scout]       a scout (#279): walks the edge, doesn't fight, runs from settlers
 * @property {number} [leaveIn]      a scout's seconds till it goes
 * @property {Point | null} [scoutTo] where a scout walks to
 * @property {number} [lookFor]      a scout's seconds still looking where it stands
 * @property {boolean} [leaving]     a scout on its way off the map
 * @property {boolean} [gone]        a scout off the map
 * @property {boolean} [trapped]    held in an iron trap (#248)
 * @property {boolean} [torch]       an enemy with a torch, in a night wave (#257)
 * @property {number} [toCatch]      the id of the settler catching it for a cage (#250)
 * @property {number} [trappedFor]   seconds till it's free
 * @property {string} type           'normal', 'big', 'archer'...
 * @property {boolean} [bigBody]
 * @property {boolean} [ancientStoneGolem]
 * @property {boolean} [golemActive]
 * @property {boolean} [golemLevelApplied]
 * @property {boolean} [golemActivationSpoken]
 * @property {number | null} [golemActivationWave]
 * @property {boolean} [asleep]
 * @property {number} [golemVariant]
 * @property {number} [golemDesertVariant]
 * @property {string} [ruinId]
 * @property {{ x0: number, y0: number, x1: number, y1: number }} [ruinBounds] the ruin it guards
 * @property {Point} [golemHome]
 * @property {Point} [golemSpawn]
 * @property {Enemy | null} [golemTarget]
 * @property {Enemy | Settler | null} [golemAggroTarget]
 * @property {number} [golemAttackCooldown]
 * @property {number} x
 * @property {number} y
 * @property {number} hp
 * @property {number} maxHp
 * @property {number} radius
 * @property {number} [visualRadius]
 * @property {number} speed
 * @property {number} damage      a second in melee, an arrow's for an archer
 * @property {number} [attackCooldown]
 * @property {number} [herbs]
 * @property {number} [hitDamage] a melee hit's, the player's own unit's (a battle tile shows it, #255)
 * @property {number} [meleeDamage] an archer out of arrows' melee damage a second, its melee kind's (#255)
 * @property {string} weapon
 * @property {number} [shotCooldown] seconds between its shots, a bow's in a settler's hands (#255)
 * @property {Object<string, number>} reward   what killing it adds to the stock
 * @property {Settler | Trader | null} [attackTarget]
 * @property {boolean} [menuStaged]
 * @property {Point | null} [menuEntryTarget]
 * @property {Object | null} buildTarget     the tent site it's building
 * @property {Object | null} [tentBuildTarget] the tent site reserved for a wave builder
 * @property {Point[] | null} path
 * @property {Point | null} pathTarget
 * @property {boolean} [pathReached] whether the last searched route reached its target
 * @property {number} [pathTimer]
 * @property {number} [arrows]
 * @property {number} [rifleAmmo]
 * @property {boolean} [camouflage]
 * @property {number} [facing]
 * @property {Look} [look]         how it's drawn, given when it's made (#306)
 * @property {number} [burning]
 * @property {number} [temporary]
 * @property {Enemy | null} [raisedBy] the necromancer that raised this temporary enemy zombie
 * @property {string} [raisedWeapon] weapon the temporary zombie took from its corpse
 * @property {boolean} [crumbled]
 * @property {number} [plagueGroupId]
 * @property {Point} [plagueGoal]
 * @property {boolean} [summoned]     from a tent, not the wave
 * @property {boolean} [waveSummoned] spawned by a tent during a wave
 * @property {boolean} [fromWave]
 * @property {boolean} [menuThreat] scripted enemy the menu scene's fighters should engage
 * @property {number} [prepWave] wave number this enemy is preparing for
 * @property {'west' | 'east' | 'north' | 'south'} [waveArrivalSide] map edge this wave enemy arrived from
 * @property {boolean} [markedTarget] the player pointed at it
 * @property {boolean} [rewardGranted]
 * @property {Object} [battleEntry]   its place in a battle's line-up
 * @property {number} [battleAttackSpeed] battle-only variation in attack cadence
 * @property {number} [morale]         0..100 (#207)
 * @property {boolean} [panic]
 * @property {boolean} [fled]          ran off the map's edge
 * @property {boolean} [deadNoted]     its fall has shaken (and heartened) those around
 * @property {boolean} [hurtVoiceSpoken] spoke after dropping below 30% health
 * @property {string} [armor]          'iron': a wave enemy in armour (#203)
 * @property {boolean} [shield]
 * @property {boolean|string} [helmet]  (#326, 27.10, 27)
 * @property {string} [helmetGear] the helmet's gear id, while helmet stays true for old saves and callers
 * @property {{ x: number, y: number, until: number }} [raising] a necromancer's corpse being raised, till pathTick until
 */

/**
 * A blueprint (GAME_CONFIG.buildings, or a demolition): created by createBuildingBlueprint, worked on in
 * game.blueprints; finished, it goes to game.buildings as a Building.
 * @typedef {Object} Blueprint
 * @property {string} type           GAME_CONFIG.buildings key, or 'demolish_building'
 * @property {boolean} [raidShelter] a shelter pitched in an enemy camp (#279)
 * @property {boolean} [raidStagingShelter] a temporary shelter built before a raid (#279)
 * @property {boolean} [raidPortal] a temporary portal used by a demon raid
 * @property {boolean} [built] a completed structure
 * @property {boolean} [battleMazeWall] a non-breakable Backrooms arena wall
 * @property {number} [battleMazeMask] neighboring Backrooms wall tiles as a bit mask
 * @property {boolean} [enemyCampStructure] part of the persistent Endless camp
 * @property {number | null} [builderId] who of the party builds it
 * @property {boolean} [nightOrderBlocked] outside available torch or escort coverage
 * @property {number} x              its tile's centre
 * @property {number} y
 * @property {number} progress       building work done, of maxProgress
 * @property {number} maxProgress
 * @property {number} [hp]
 * @property {number} [maxHp]
 * @property {Object<string, number>} [needs]  materials still to be brought
 * @property {Building} [targetBuilding] what a demolition takes down
 * @property {Building} [replaces]   what it's built over and replaces (a door on a wall, #248)
 */

/**
 * A building standing on the map (game.buildings).
 * @typedef {Object} Building
 * @property {string} type           GAME_CONFIG.buildings key
 * @property {boolean} [raidShelter] a shelter pitched in an enemy camp (#279)
 * @property {boolean} [raidStagingShelter] a temporary shelter built before a raid (#279)
 * @property {boolean} [raidPortal] a temporary portal used by a demon raid
 * @property {boolean} [built] a completed structure
 * @property {boolean} [battleMazeWall] a non-breakable Backrooms arena wall
 * @property {number} [battleMazeMask] neighboring Backrooms wall tiles as a bit mask
 * @property {boolean} [enemyCampStructure] part of the persistent Endless camp
 * @property {boolean} [enemyCampOutpost] the camp warehouse that supplies its firekeeper
 * @property {number} [campId] the persistent camp this building belongs to
 * @property {number | null} [builderId] the settler assigned to build it
 * @property {number} x              its tile's centre
 * @property {number} y
 * @property {{ x: number, y: number }} [pierWater] the dock's adjacent water tile
 * @property {number} [progress]
 * @property {number} [maxProgress]
 * @property {number} hp
 * @property {number} maxHp
 * @property {Object<string, number>} [needs]  materials still to be brought to the blueprint
 * @property {{ capacity?: number }} [tower]
 * @property {Settler[]} [guards]    a watchtower's archers
 * @property {'red'} [side]        (#326) the enemy's (a battle's red half, a raid's camp); else the player's
 * @property {string} [variant]     (#326) a dummy's look, picked once
 * @property {{ x: number, y: number, a: number, age: number, fromEnemy: boolean, bolt?: boolean }[]} [arrowsStuck]  (#326) a dummy's: the arrows in it, taken back by whoever trains
 * @property {number} [usesLeft]     a trap's uses
 * @property {number} [dung]         a compost heap's dung (#232)
 * @property {number} [fish]         a fish trap's catch waiting (#199)
 * @property {number} [baitLeft]     a fish trap's catches left on its bait (#248)
 * @property {number} [bait]         an iron trap's bait in it (#248)
 * @property {Object | null} [holding] what an iron trap holds: an enemy or a boar (#248)
 * @property {number} [rearm]        seconds till an iron trap is set again
 * @property {Object<string, number>} [store] what a warehouse holds (#248)
 * @property {Object[]} [corpses]    a corpse pit's (#250)
 * @property {Object | null} [captive] who's in a cage (#250)
 * @property {boolean} [lit]        a torch post lit for the night (#257)
 * @property {number} [rest]        seconds a grave rests before it can be worked again (#253)
 * @property {number} [fishTimer]
 * @property {number} [radius]
 * @property {boolean} [repairRequested]
 * @property {boolean} [plagueCemetery]
 * @property {number} [plagueCemeteryId] (Plague) which cemetery, for the corpses it raises
 * @property {number} [plagueCorpseTimer] (Plague) seconds till its next corpse
 * @property {boolean} [isDemolishing]
 * @property {Building} [targetBuilding] what a demolition blueprint takes down
 * @property {number} [fuelLeft]     a campfire's
 * @property {number} [burning]
 * @property {number} [oreLoaded]    a smelter's
 * @property {number} [coalLoaded]
 * @property {number} [ironProduced]
 * @property {number} [smeltProgress]
 * @property {Settler | null} [collector]
 * @property {number} [cookProgress] a campfire's piece cooking now, 0..1
 */

/**
 * A platform (a watchtower): a building with its tower and its guards
 * @typedef {Building & { tower: { capacity: number, minEnemies: number, range: number, damage: number, cooldown: number, projectileSpeed: number }, guards: Settler[] }} Watchtower
 */

/**
 * The town hall: a storage too, and what the enemies are after.
 * @typedef {{ x: number, y: number, radius: number, hp: number, maxHp: number, repairRequested: boolean, store?: Object<string, number> }} TownHall
 */

/**
 * A tone or a burst of noise (engine/platform/audio.js): its sound type, pitch (gliding to `to`), length,
 * loudness, attack, a lowpass filter for a tone, a band's sharpness (q)
 * @typedef {{ type?: string, freq?: number, to?: number, dur: number, gain: number, attack?: number, filter?: number, q?: number }} Sound
 */

/**
 * The state of the game being played (engine/world/state.js).
 * @typedef {Object} Game
 * @property {'endless'|'battle'|'editor'|'menu'} gameMode
 * @property {string} menuScene
 * @property {boolean} gameStarted
 * @property {boolean} loading
 * @property {boolean} loadingRender
 * @property {number} loadingRenderFrame
 * @property {boolean} isPaused
 * @property {string} gameDifficulty
 * @property {boolean} cardMode  Endless with cards (#255)
 * @property {boolean} traderEnabled
 * @property {boolean} plagueMode
 * @property {Object | null} plague
 * @property {{ difficulty: string, groupCount: number, groupCountCustom?: boolean, groupDelay: number, groupDelayCustom?: boolean, groupGrowthLevels: number, groupGrowthLevelsCustom?: boolean }} [plagueSettings] (Plague) what was picked for this run
 * @property {{ cols: number, rows: number }} mapSettings
 * @property {Object | null} customMap
 * @property {Point[]} editorOutposts up to three enemy camp markers in a custom map
 * @property {{ x: number, y: number, ruinShape?: number }[]} editorRuins ruin markers in a custom map
 * @property {number} editorRuinCount ruin markers to place when creating a map in the editor
 * @property {Object | null} worldSeed
 * @property {number} COLS
 * @property {number} ROWS
 * @property {number} WORLD_WIDTH
 * @property {number} WORLD_HEIGHT
 * @property {number} waveInterval
 * @property {number} waveTimer
 * @property {number} waveNum
 * @property {number} boarRespawnTimer
 * @property {number} territoryBoarRespawnsPending
 * @property {number} pathTick
 * @property {string} buildMode
 * @property {Settler | null} selectedSettler
 * @property {Settler[]} selectedGroup
 * @property {boolean} addingToGroup
 * @property {Object | null} defensePlan
 * @property {Settler[]} settlers
 * @property {Trader | null} trader
 * @property {number} traderLastVisitNightId
 * @property {string[]} traderSalePenalties items with worse sale rates on the next visit
 * @property {boolean} weatherEnabled
 * @property {{ pinkHair: boolean, demonSingleHorn: boolean, undeadCrossEyes: boolean }} rareAppearances
 * @property {Enemy[]} enemies
 * @property {Building[]} buildings
 * @property {Object[]} rafts
 * @property {Object[]} raftWrecks
 * @property {Object[]} craftOrders   things being made: { key, category, id, crafter, stage, progress, for, yields?, waitFor? }
 * @property {Blueprint[]} blueprints
 * @property {Object[]} trees         (things on the map: x, y, hp, priority... as each list's own)
 * @property {Object[]} cacti
 * @property {Object[]} boulders
 * @property {Object[]} ruinWalls
 * @property {Object[]} grassList
 * @property {Object[]} berryBushes
 * @property {Object[]} farmPlots
 * @property {Object[]} farmZones
 * @property {Object[]} blightZones
 * @property {boolean} [battleBlight]  (#326) a battle on blighted ground
 * @property {Object[]} naturalRocks
 * @property {WaterTile[]} waterTiles
 * @property {number} [fishCount] fish remaining in this shoal
 * @property {number} [fishRegrowTimer] seconds until another fish returns
 * @property {Object[]} desertTiles
 * @property {Object | null} desertRegion
 * @property {Object[]} savannaTiles
 * @property {Point[]} beachTiles
 * @property {Object[]} sticks
 * @property {Object[]} pebbles
 * @property {Object[]} logs
 * @property {Point[]} stumps       where a felled tree stood: its stump, till a tree grows again (#306)
 * @property {Object[]} loot          piles fallen enemies dropped: { x, y, yield, items }
 * @property {number} dayTime      seconds into the day (#257)
 * @property {number} daytimeScale Endless day/night cycle duration relative to the default
 * @property {boolean} editorHideTimeAndWeather
 * @property {number} nightId      which night it is
 * @property {boolean} wasNight
 * @property {boolean} autoBlight   the undead's necromancers blight the nearest ground by themselves (#253)
 * @property {boolean} autoBlightDone none left to blight: the switch is off for good
 * @property {boolean} showBaseZone whether the base's patrol boundary is drawn while the Zones tab is shown
 * @property {string[]} portalQueue  a wave's enemy demons still to come out of the portals (#250)
 * @property {number} portalTimer
 * @property {number | null} [portalWavePrep] the wave number assigned to queued portal spawns
 * @property {Object | null} [demonWaveTransit] demons entering and leaving their wave portals
 * @property {{ x: number, y: number, type: string, amount: number, layer?: number }[]} piles  stock on the ground by a full storage (#248), in packs (#279)
 * @property {Object<string, number>} armory  tools, weapons, gear in store, by '<category>:<id>'
 * @property {number} coins  the player's currency balance
 * @property {Object[]} ironOres
 * @property {Object[]} coalOres
 * @property {Object[]} boars
 * @property {Object | null} armorOrder
 * @property {Object[]} enemyTents
 * @property {Object[]} enemyTentBlueprints
 * @property {Object[]} projectiles
 * @property {Object[]} soulFx (#326) { x, y, who | to, t, dur, kind: 'in' | 'out' }: a soul in flight
 * @property {{ x: number, y: number, a: number, age: number, fromEnemy: boolean, bolt?: boolean }[]} stuckArrows (#326) arrows lying where they stopped
 * @property {Object<string, number>} foodMix
 * @property {Object[]} bloodSplats
 * @property {Object[]} dung
 * @property {Object[]} corpses
 * @property {number} enemyArrowStock
 * @property {number} enemyHerbStock
 * @property {number} waveSize        how many the last wave brought
 * @property {boolean} waveRouted     it's lost most of them and run (#207)
 * @property {Object<string, boolean>} playerGear  armour / a shield / a helmet the player has made
 * @property {Object[]} forests
 * @property {Object[]} pendingRespawns
 * @property {Object<string, number>} paths  'gx,gy' -> how worn its ground is (#248)
 * @property {Object<string, boolean>} unlocked  cards picked (#255): '<category>:<id>' -> opened
 * @property {number} cardsDue   waves come whose card is still to be offered
 * @property {number} cardsWave  waves counted for cards
 * @property {string[] | null} cardOffer  the cards offered now
 * @property {{ id: number, x: number, y: number, radius: number, seed: number, layout?: string, structureType?: string, structureCount?: number, campTalkUntil?: number } | null} enemyCamp the enemy's persistent camp on the Endless map
 * @property {{ id: number, x: number, y: number, radius: number, seed: number, layout?: string, structureType?: string, structureCount?: number, campTalkUntil?: number }[]} enemyCamps persistent enemy camps
 * @property {number} enemyCampCount number of persistent camps selected in Endless
 * @property {number} ruinCount number of generated ruins selected in Endless
 * @property {boolean} fogEnabled whether the Endless map's unexplored area is hidden
 * @property {number | null} raidCampId the camp currently selected for raid or scouting
 * @property {boolean} enemyCampDestroyed
 * @property {Object[]} enemyRafts  rafts bringing a wave after the camp is destroyed
 * @property {Object | null} wavePreparation  the next wave gathered before its attack
 * @property {boolean} raidActive
 * @property {Enemy[]} scouts  enemy scouts between waves (#279)
 * @property {Point[]} reliefZones  tiles marked to relieve in (#279)
 * @property {Point[]} postZones    tiles marked for soldiers' posts
 * @property {Point[]} pathZones    (#326) tiles marked as a path, trodden for good
 * @property {number} scoutClock
 * @property {any} weather  the weather now (#308, world.weather.js); null: none yet
 */

export {};
