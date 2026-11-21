// lib/exploreSenseIdeas.js
//
// TEMPORARY (closed testing) -- Explore "Tickle your senses": the built-in
// ideas, data only. Five senses, each a list of { key, text }.
//
// Keys are 'sense-<sense>-<n>', n counting from 1 in list order. They
// will be stored later as quick_quests.prompt_key, so a key is NEVER
// renumbered or reused: new ideas go at the end of their sense with the
// next number, and a retired idea keeps its number unused.
//
// SENSE_KEYS are the same keys, in the same order, as EXPLORE_SENSES in
// components/ExploreRing.js (a component; not imported here so this file
// stays plain data with no React Native imports).

export const SENSE_KEYS = ['see', 'hear', 'smell', 'taste', 'touch'];

const SENSE_LABELS = { see: 'See', hear: 'Hear', smell: 'Smell', taste: 'Taste', touch: 'Touch' };

function ideas(sense, texts) {
  return texts.map((text, i) => ({ key: `sense-${sense}-${i + 1}`, text }));
}

export const SENSE_IDEAS = {
  see: ideas('see', [
    'Hunt down three things that share a colour.',
    "Look for something around you that you've somehow never noticed.",
    'See if you can spot a face hiding in an object.',
    'Look up and follow the clouds for a couple of minutes.',
    'Pick out the thing near you that looks the most weathered.',
    'Spot some beauty in a place that seems plain.',
    'Hunt for a reflection that catches your eye.',
    "See what's different from yesterday.",
    'Pick the most eye-catching shop window close by.',
    "See what's worth a look within a hundred steps.",
    'Seek out a tucked-away corner somewhere you know well.',
    "Spot an object that really doesn't belong where it is.",
    'Snap an everyday object as if it belonged in a gallery.',
    "Take a photo from an angle you wouldn't normally choose.",
    "Seek out a view you haven't seen before.",
    'Find something the colour of the sky right now.',
    'Watch the light change on one spot for a minute.',
    'Spot three round things near you.',
    'Look closely at a leaf or a plant you pass.',
    'Find a shadow with an interesting shape.',
  ]),
  hear: ideas('hear', [
    'Count the different birdsongs you can pick out.',
    "Play a song you haven't heard for years.",
    "Put on a song sung in a language you don't know.",
    "Somewhere safe, shut your eyes and tune in to what's around you.",
    'Go looking for a song that could become a new favourite.',
    'Pause and count the sounds you can hear.',
    'Listen for the quietest sound in the room.',
    'Hum a tune you like.',
    'Listen to one song all the way through, doing nothing else.',
    'Notice a sound that is usually just in the background.',
    'Listen to rain, wind or traffic for a minute.',
    'Tap a rhythm on a table and listen to it.',
    'Listen to the sound of your own footsteps.',
    'Notice which sound is closest and which is furthest away.',
    'Listen to a piece of music with no words.',
  ]),
  smell: ideas('smell', [
    'Smell something in your kitchen and guess what went into it.',
    'Smell a herb or spice from your kitchen.',
    'Breathe in the air by an open window.',
    'Find a smell that reminds you of a place.',
    'Smell a piece of fruit before you eat it.',
    'Notice the smell of your tea, coffee or soap.',
    'Notice the smell of the air after rain, or in the morning.',
    'Smell a book, a blanket or a pillow you like.',
    'Smell something fresh: grass, a flower or a leaf.',
    'Notice the smell of a room as you walk into it.',
    'Smell three different things at home and pick your favourite.',
  ]),
  taste: ideas('taste', [
    "Combine two foods you've never had together, using things you already have.",
    'Take your time with a taste and try to name five flavours in it.',
    'Make your favourite drink in a new way.',
    'Cook something new from three ingredients you already have.',
    "Try a food that's new to you and that you know is fine for you.",
    'Take one bite slowly and notice the flavours.',
    'Notice how a warm drink tastes as it cools.',
    'Have something you enjoy and notice how it tastes.',
    'Take a sip of water and notice how it feels.',
    "Notice the flavour of something you're already having.",
  ]),
  touch: ideas('touch', [
    'Touch five things that each feel different.',
    'Feel three different textures within reach.',
    'Find something warm and something cool near you.',
    'Run your hand along something smooth.',
    'Hold a stone, a leaf or a cup and notice its weight.',
    'Feel your feet on the ground for a few breaths.',
    'Touch the bark of a tree.',
    'Feel the warmth of a cup in your hands.',
    'Feel the breeze or the sun on your skin.',
    "Notice the fabric of what you're wearing.",
    'Run your hands under cool water.',
    'Stroke something soft.',
  ]),
};

const IDEA_BY_KEY = Object.fromEntries(
  SENSE_KEYS.flatMap((sense) => SENSE_IDEAS[sense].map((idea) => [idea.key, { ...idea, sense }])),
);

// "See", "Hear", ... or null for an unknown key.
export function senseLabel(key) {
  return SENSE_LABELS[key] || null;
}

// { key, text, sense } for a built-in idea key, or null.
export function ideaByKey(key) {
  return IDEA_BY_KEY[key] || null;
}
