// Voices (#252): phrases in bubbles, not too many
Object.assign(window.sim, (() => {
  const { start, run, helpers: { makeSettler, clearResources } } = window.sim;
  const EVENTS = ['hired', 'tool', 'wave', 'hurt', 'won', 'built', 'sleep', 'morning', 'hungry', 'idle', 'charge', 'sleepy', 'taunt', 'gathered', 'cooked', 'ate', 'kill', 'healing', 'nightEscort', 'dayGuard'];

  // every faction has phrases for every event, in every language
  function phrasesEverywhere() {
    const missing = [];
    for (const lang of ['en', 'ru', 'uk']) {
      setLanguage(lang);
      for (const f of ['humans', 'demons', 'undead']) for (const e of EVENTS) { const k = `voice.${f}.${e}`; if (t(k) === k || !t(k)) missing.push(`${lang} ${k}`); }
    }
    setLanguage('ru');
    return missing;
  }

  // one says something: its bubble with a phrase of its faction's; then not again straight away, nor anyone
  // else for a moment
  function speaking({ seed = 'voices' } = {}) {
    start(seed); clearResources();
    const a = makeSettler(1, townHall.x + 40, townHall.y), b = makeSettler(2, townHall.x - 40, townHall.y);
    settlers = [a, b];
    a.spokeAt = undefined; b.spokeAt = undefined;
    const first = says(a, 'hired');
    const phrase = a.say && a.say.text;
    const known = t('voice.humans.hired').split('|').includes(phrase);
    const again = says(a, 'hired'), other = says(b, 'tool');
    return { first, known, again, other };
  }

  function dayGuardSpeaks({ seed = 'voices-day-guard' } = {}) {
    start(seed); clearResources();
    game.gameMode = 'endless';
    game.dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day / 2;
    game.waveTimer = 999;
    const distance = getBaseRadius() + GAME_CONFIG.idle.guardBeyondTiles * TILE_SIZE + 100;
    const worker = makeSettler(2, townHall.x + distance, townHall.y, { role: 'worker', isIdle: false });
    const soldier = makeSettler(1, worker.x - GAME_CONFIG.idle.guardRange, townHall.y, { role: 'soldier', weapon: 'sword' });
    settlers = [soldier, worker];
    says(soldier, 'hired', true);
    const guarded = escortGatherers(soldier, { dt: 1 / 60, isWaveActive: false });
    return {
      guarded: guarded && soldier.guardingId === worker.id,
      said: t('voice.humans.dayGuard').split('|').includes(soldier.say && soldier.say.text)
    };
  }

  function idleWeatherContext({ seed = 'voices-weather' } = {}) {
    start(seed); clearResources();
    const unit = makeSettler(1, townHall.x + 40, townHall.y);
    game.weather = { kind: 'rain', level: 1 };
    const wet = phrasesFor(unit, 'humans', 'idle');
    game.weather = { kind: 'clear', level: 0 };
    const dry = phrasesFor(unit, 'humans', 'idle');
    const rainyPhrase = t('voice.humans.idle.dry').split('|')[0];
    const wetPhrase = t('voice.humans.idle.wet').split('|')[0];
    const actionsLocalized = ['en', 'ru', 'uk'].every(lang => {
      setLanguage(lang);
      return ['humans', 'demons', 'undead'].every(f => t(`voice.${f}.healing`) !== `voice.${f}.healing`) &&
        t('voice.undead.raised') !== 'voice.undead.raised';
    });
    setLanguage('ru');
    const storyIsTimeNeutral = !/тихий день|quiet day/i.test(['ru', 'en', 'uk'].map(lang => {
      setLanguage(lang); return t('voice.story.none');
    }).join('|'));
    setLanguage('ru');
    return { neverAsksForRainWhileWet: !wet.includes(rainyPhrase), acknowledgesRain: wet.includes(wetPhrase),
      asksForRainWhenDry: dry.includes(rainyPhrase), hasHealingPhrases: ['humans', 'demons', 'undead'].every(f => t(`voice.${f}.healing`) !== `voice.${f}.healing`),
      hasUndeadRaisePhrases: t('voice.undead.raised') !== 'voice.undead.raised', actionsLocalized, storyIsTimeNeutral };
  }

  function ghostSilent({ seed = 'voices-ghost' } = {}) {
    start(seed); clearResources();
    const ghost = makeSettler(1, townHall.x + 40, townHall.y, { type: 'ghost' });
    ghost.idle = { act: 'campfire' };
    settlers = [ghost];
    dayTime = GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day + GAME_CONFIG.daytime.evening + 1;
    run(25);
    return { spoke: !!ghost.say };
  }

  // hired: the new one says so
  function hiredSays({ seed = 'voices-hire' } = {}) {
    start(seed); clearResources();
    stock.food = 100;
    run(3); // (a gap since anyone last spoke)
    const n = settlers.length;
    spawnSettler('normal');
    const hired = settlers[n];
    return { said: !!(hired && hired.say && t('voice.humans.hired').split('|').includes(hired.say.text)) };
  }

  return { voicePhrasesEverywhere: phrasesEverywhere, voiceSpeaking: speaking, voiceIdleWeatherContext: idleWeatherContext,
    voiceGhostSilent: ghostSilent, voiceHiredSays: hiredSays, voiceDayGuardSpeaks: dayGuardSpeaks };
})());
