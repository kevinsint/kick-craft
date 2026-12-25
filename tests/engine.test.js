/* SPDX-License-Identifier: GPL-3.0-only
 * Copyright (C) 2026 Kevin Sint */
/* The sound engine of index.html, run in node with no browser: node tests/engine.test.js */
'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const engine = page.match(/<script>\n\/\* SPDX[\s\S]*?<\/script>/)[0].replace(/<\/?script>/g, '');
const { makeCore, makeKickEngine, kickShare, makeTube } = new Function(engine + '; return { makeCore, makeKickEngine, kickShare, makeTube };')();
const RATE = 96000;

/* one hit from silence: the layers' samples for `seconds` */
function hit(values, seconds) {
  const core = makeCore(RATE), count = Math.floor(RATE * seconds);
  const shot = { all: new Float32Array(count), body: new Float32Array(count), click: new Float32Array(count), rumble: new Float32Array(count), texture: new Float32Array(count), lfo: new Float32Array(count) };
  core.message({ set: values }); core.message({ hit: 1 });
  for (let i = 0; i < count; i++) { core.tick(); for (const name in shot) shot[name][i] = core[name]; }
  return shot;
}
const peak = (wave) => wave.reduce((top, v) => Math.max(top, Math.abs(v)), 0);
const allFinite = (wave) => wave.every(Number.isFinite);

/* every click mode and drive type, at both ends of the knobs, through the output filter: no bad value, no overload */
for (const choice of ['full', 'fm1']) for (const mode of [0, 1, 2]) for (const type of [0, 1, 2]) for (const end of [0, 127]) {
  const out = new Float32Array(48000), kick = makeKickEngine(48000);
  kick.message({ textureRate: choice });
  kick.message({ set: { mode1: mode, type1: type, attack1: end, cattack1: end, cattack2: 127 - end, noise2: end, ccurve2: end, rattack1: end, drive1: end, rphase1: end, sweep1: end, sweep2: 127 - end, depth2: end, curve2: end, bmod: end ? 120 : 50, bpts: end ? 3 : 0, bend1: end, bend2: 127 - end, snap2: end, tune2: end, cmod: end ? 120 : 50, cpts: end ? 3 : 0, pitch1: end ? 60 : 0, pitch2: end ? 0 : 60, delay1: end, dfbk1: end, llevel1: end, ldark1: end, lper1: end ? 13 : 0, lphase1: end, tex1: 127, tattack1: end, tdecay1: end, tcurve1: end, topen1: end, tnoise1: end, trev1: end, tsize1: end, tlow1: end, thigh1: end, bpm: 200 }, run: true });
  kick.process(out);
  assert.ok(allFinite(out), `${choice}, mode ${mode}, type ${type}, knobs at ${end}: a value is not a number`);
  assert.ok(peak(out) <= 1, `${choice}, mode ${mode}, type ${type}, knobs at ${end}: the output is above full level`);
}

/* the three levels do not move each other */
{
  const full = hit({}, 1), noBody = hit({ level1: 0 }, 1), noClick = hit({ click1: 0 }, 1), noRumble = hit({ rumble1: 0 }, 1);
  assert.strictEqual(peak(noBody.body), 0, 'the body is silent at LEVEL 0');
  assert.strictEqual(peak(noBody.click), peak(full.click), 'the click does not change with the body at 0');
  assert.strictEqual(peak(noBody.rumble), peak(full.rumble), 'the rumble does not change with the body at 0');
  assert.strictEqual(peak(noClick.click), 0, 'the click is silent at LEVEL 0');
  assert.strictEqual(peak(noClick.body), peak(full.body), 'the body does not change with the click at 0');
  assert.strictEqual(peak(noRumble.rumble), 0, 'the rumble is silent at LEVEL 0');
  assert.strictEqual(peak(noRumble.body), peak(full.body), 'the body does not change with the rumble at 0');
}

/* the body's ATTACK cuts only the start: after the attack time the wave is the wave with no attack (low cut off) */
{
  const attackSeconds = 0.001 * Math.pow(2, 90 / 127 * 8.64), from = Math.ceil(attackSeconds * RATE) + 1;
  const plain = hit({ attack1: 0, hpf1: 0, click1: 0, rumble1: 0 }, 0.5).body, cut = hit({ attack1: 90, hpf1: 0, click1: 0, rumble1: 0 }, 0.5).body;
  for (let i = from; i < plain.length; i++) assert.strictEqual(cut[i], plain[i], `the wave differs after the attack, at sample ${i}`);
  assert.ok(Math.abs(cut[Math.floor(from / 4)]) < 0.05, 'the body is low in the first quarter of the attack');
}

/* the body's pitch curve does not move the click */
assert.deepStrictEqual(hit({ curve1: 20 }, 0.25).click, hit({ curve1: 96 }, 0.25).click, 'the click changed with the body\'s PITCH CURVE');

/* the rumble ends on the clock: LENGTH is a part of a bar at the tempo, and it only closes the gate (SIZE at its top, so the tail is longer than each LENGTH) */
for (const [rlen, bpm, bars] of [[1, 120, 1 / 8], [2, 120, 1 / 4], [3, 120, 1 / 2], [2, 90, 1 / 4]]) {
  const seconds = bars * 240 / bpm, rumble = hit({ rlen1: rlen, bpm, rattack1: 0, size1: 127 }, seconds * 1.6 + 0.3).rumble, top = peak(rumble);
  let last = 0;
  rumble.forEach((v, i) => { if (Math.abs(v) > top / 1000) last = i; });
  assert.ok(last / RATE <= seconds * 1.02, `LENGTH ${bars} at ${bpm} BPM: the rumble goes on after ${seconds} s`);
  assert.ok(last / RATE >= seconds * 0.85, `LENGTH ${bars} at ${bpm} BPM: the rumble stops long before ${seconds} s`);
}

/* the TEMPO does not change the sound of a hit: the body and the click are the same, and the rumble is the same until its gate starts to close */
{
  const slow = hit({ bpm: 90, rlen1: 3 }, 0.6), fast = hit({ bpm: 180, rlen1: 3 }, 0.6), same = Math.floor(0.7 * (1 / 2 * 240 / 180) * RATE) - 1;
  assert.deepStrictEqual(fast.body, slow.body, 'the body changed with the TEMPO');
  assert.deepStrictEqual(fast.click, slow.click, 'the click changed with the TEMPO');
  assert.ok(peak(slow.rumble.subarray(0, same)) > 0.01, 'the rumble is silent');
  assert.deepStrictEqual(fast.rumble.subarray(0, same), slow.rumble.subarray(0, same), 'the rumble changed with the TEMPO before its gate closes');
}

/* SIZE is the reverb's own time, not on the clock: a larger SIZE leaves more of the tail at the same LENGTH and TEMPO */
{
  const level = (wave) => Math.sqrt(wave.subarray(Math.floor(0.8 * RATE), Math.floor(1.2 * RATE)).reduce((sum, v) => sum + v * v, 0));
  const small = hit({ size1: 20, rlen1: 4, rattack1: 0 }, 1.3).rumble, large = hit({ size1: 120, rlen1: 4, rattack1: 0 }, 1.3).rumble;
  assert.ok(level(large) > 10 * level(small), 'SIZE does not change the length of the reverb\'s tail');
}

/* the texture is the body's second output: its LEVEL moves no other layer, and the body's LEVEL does not move it */
{
  const full = hit({}, 1), noTexture = hit({ tex1: 0 }, 1), noBody = hit({ level1: 0 }, 1);
  assert.ok(peak(full.texture) > 0.05, 'the texture is silent');
  assert.strictEqual(peak(noTexture.texture), 0, 'the texture is silent at LEVEL 0');
  for (const name of ['body', 'click', 'rumble']) assert.deepStrictEqual(noTexture[name], full[name], `the ${name} changed with the texture at 0`);
  assert.deepStrictEqual(noBody.texture, full.texture, 'the texture changed with the body at 0');
  assert.deepStrictEqual(hit({}, 1).texture, full.texture, 'two hits from silence do not give the same texture');
}

/* the gate: DECAY is where the texture ends (no reverb), ATTACK cuts its start, OPEN is how bright it is */
{
  const end = (wave) => { const top = peak(wave); let last = 0; wave.forEach((v, i) => { if (Math.abs(v) > top / 100) last = i; }); return last / RATE; };
  const bright = (wave) => { let moves = 0, size = 0; for (let i = 1; i < wave.length; i++) { moves += (wave[i] - wave[i - 1]) ** 2; size += wave[i] ** 2; } return moves / size; };
  const dry = { trev1: 0, decay1: 127 };      /* a long body, so the gate ends the texture and not the body */
  const short = hit({ ...dry, tdecay1: 20 }, 2).texture, long = hit({ ...dry, tdecay1: 110 }, 2).texture;
  assert.ok(end(short) < 0.1, 'a short DECAY does not close the gate');
  assert.ok(end(long) > 3 * end(short), 'DECAY does not change the length of the texture');
  const late = hit({ ...dry, tattack1: 127 }, 0.3).texture, atOnce = hit({ ...dry, tattack1: 0 }, 0.3).texture;
  assert.ok(peak(late.subarray(0, Math.floor(0.01 * RATE))) < 0.2 * peak(atOnce.subarray(0, Math.floor(0.01 * RATE))), 'ATTACK does not cut the start of the texture');
  assert.ok(bright(hit({ ...dry, topen1: 127 }, 0.3).texture) > 10 * bright(hit({ ...dry, topen1: 0 }, 0.3).texture), 'OPEN does not change the brightness');
  assert.ok(bright(hit({ ...dry, tnoise1: 127 }, 0.3).texture) > 10 * bright(hit({ ...dry, tnoise1: 0 }, 0.3).texture), 'NOISE adds no noise');
}

/* the gate's DCY CURVE: at 0 the gate falls fast at the start, at 127 it stays open and falls at the end; at each curve the texture is closed after DECAY */
{
  const dry = { trev1: 0, decay1: 127, tdecay1: 80, tnoise1: 127 }, seconds = 0.02 * Math.pow(2, 80 / 127 * 6.64);
  const level = (wave, from, to) => Math.sqrt(wave.subarray(Math.floor(from * seconds * RATE), Math.floor(to * seconds * RATE)).reduce((sum, v) => sum + v * v, 0));
  const fast = hit({ ...dry, tcurve1: 0 }, seconds * 1.5).texture, line = hit({ ...dry, tcurve1: 42 }, seconds * 1.5).texture, held = hit({ ...dry, tcurve1: 127 }, seconds * 1.5).texture;
  assert.ok(level(line, 0.5, 0.8) > 3 * level(fast, 0.5, 0.8), 'DCY CURVE at 42 is not slower than at 0');
  assert.ok(level(held, 0.5, 0.8) > 1.5 * level(line, 0.5, 0.8), 'DCY CURVE at 127 does not keep the gate open');
  for (const wave of [fast, line, held]) assert.ok(level(wave, 1.1, 1.5) < 0.001 * level(wave, 0, 1), 'the texture goes on after DECAY');
}

/* the texture's reverb1: REVERB at 0 leaves no tail after the gate, and SIZE is the length of the tail */
{
  const tail = (wave) => Math.sqrt(wave.subarray(Math.floor(0.6 * RATE), Math.floor(0.9 * RATE)).reduce((sum, v) => sum + v * v, 0));
  const gate = { tdecay1: 20, decay1: 20 };
  assert.ok(tail(hit({ ...gate, trev1: 0 }, 1).texture) < 1e-6, 'the texture goes on with REVERB at 0');
  assert.ok(tail(hit({ ...gate, trev1: 127, tsize1: 127 }, 1).texture) > 100 * tail(hit({ ...gate, trev1: 127, tsize1: 20 }, 1).texture), 'SIZE does not change the length of the tail');
}

/* the two filters at the texture's end, after its reverb1: LOW CUT takes the lows out, HIGH CUT takes the highs out, and at their ends they are off */
{
  const size = (wave) => Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0));
  const moves = (wave) => { let total = 0; for (let i = 1; i < wave.length; i++) total += (wave[i] - wave[i - 1]) ** 2; return Math.sqrt(total); };
  const lows = { tnoise1: 0, drive1: 0, topen1: 127 }, highs = { tnoise1: 127, topen1: 127, level1: 0 };      /* a texture of the body's sine only; a texture with much noise */
  assert.ok(size(hit({ ...lows, tlow1: 127 }, 0.5).texture) < 0.05 * size(hit({ ...lows, tlow1: 0 }, 0.5).texture), 'LOW CUT leaves the lows');
  assert.ok(moves(hit({ ...highs, thigh1: 0 }, 0.5).texture) < 0.05 * moves(hit({ ...highs, thigh1: 127 }, 0.5).texture), 'HIGH CUT leaves the highs');
  assert.ok(moves(hit({ ...highs, tlow1: 127 }, 0.5).texture) > 0.5 * moves(hit({ ...highs, tlow1: 0 }, 0.5).texture), 'LOW CUT takes the highs out too');
  assert.ok(size(hit({ ...lows, thigh1: 0 }, 0.5).texture) > 0.5 * size(hit({ ...lows, thigh1: 127 }, 0.5).texture), 'HIGH CUT takes the lows out too');
}

/* the rumble's LFO: LFO PER BAR is the number of its cycles in a bar at the tempo, and LFO PHASE is where in its cycle it starts */
{
  const ups = (wave) => { let count = 0; for (let i = 1; i < wave.length; i++) if (wave[i - 1] < 0 && wave[i] >= 0) count++; return count; };
  const almostBar = 0.99 * 240 / 100;
  for (const [lper, cycles] of [[2, 1], [4, 3], [5, 4], [9, 8]]) assert.strictEqual(ups(hit({ bpm: 100, lper1: lper }, almostBar).lfo), cycles - 1, `LFO PER BAR ${cycles}: not ${cycles} cycles in a bar`);
  const from0 = hit({ lper1: 3 }, 0.5).lfo, from180 = hit({ lper1: 3, lphase1: 64 }, 0.5).lfo, from90 = hit({ lper1: 3, lphase1: 32 }, 0.01).lfo;
  for (let i = 0; i < from0.length; i += 997) assert.ok(Math.abs(from0[i] + from180[i]) < 1e-6, 'LFO PHASE at 180 degrees is not the wave upside down');
  assert.ok(from90[100] > 0.99, 'LFO PHASE at 90 degrees does not start at the top');
}

/* the click's MOD LEVEL morphs SNAP, TUNE and SWEEP between 2 to 5 markers: a marker's place gives that marker, and between two markers the knobs' values are mixed */
{
  const click = (values) => hit({ rumble1: 0, tex1: 0, cpts: 0, ...values }, 0.2).click;      /* 2 markers, when the test does not give another number */
  const one = { tune1: 10, snap1: 20, bend1: 30 }, two = { tune2: 110, snap2: 90, bend2: 100 }, three = { tune3: 60, snap3: 127, bend3: 0 };
  const as1 = (marker, n) => Object.fromEntries(Object.entries(marker).map(([name, v]) => [name.replace(String(n), '1'), v]));      /* a marker's values, put at marker 1 */
  assert.deepStrictEqual(click({ ...one, ...two, cmod: 0 }), click(one), 'MOD LEVEL at 0 is not marker 1');
  assert.deepStrictEqual(click({ ...one, ...two, cmod: 120 }), click(as1(two, 2)), 'MOD LEVEL at its top is not the last of 2 markers');
  assert.deepStrictEqual(click({ ...one, ...two, ...three, cpts: 1, cmod: 120 }), click(as1(three, 3)), 'MOD LEVEL at its top is not the last of 3 markers');
  assert.deepStrictEqual(click({ ...one, ...two, ...three, cpts: 1, cmod: 60 }), click(as1(two, 2)), 'MOD LEVEL at the middle is not marker 2 of 3');
  assert.deepStrictEqual(click({ ...one, ...two, cmod: 60 }), click({ tune1: 60, snap1: 55, bend1: 65 }), 'MOD LEVEL between two markers does not mix their values');
  assert.deepStrictEqual(click({ ...one, ...two, cpts: -1, cmod: 90 }), click(one), 'with one marker the click is not marker 1 at each MOD LEVEL');
  assert.deepStrictEqual(hit({ ...one, ...two, cmod: 90 }, 0.2).click, hit(one, 0.2).click, 'a kick with no number of markers does not have one marker');
  for (const [name, low, high] of [['cattack', 0, 100], ['ccurve', 10, 120], ['noise', 0, 127]]) {      /* ATTACK, PITCH CURVE and NOISE are in the markers too */
    assert.deepStrictEqual(click({ [name + 1]: low, [name + 2]: high, cmod: 120 }), click({ [name + 1]: high }), `MOD LEVEL at its top does not give marker 2's ${name}`);
    assert.notDeepStrictEqual(click({ [name + 1]: low, [name + 2]: high, cmod: 0 }), click({ [name + 1]: high }), `${name} does not change the click`);
  }
  assert.notDeepStrictEqual(click({ ...one, ...two, cmod: 0 }), click({ ...one, ...two, cmod: 40 }), 'MOD LEVEL does not change the click');
  assert.deepStrictEqual(click({ cmod: 90, cpts: 3 }), click({}), 'MOD LEVEL changes the click when all the markers are the same');
}

/* the body's MOD LEVEL morphs PITCH, DEPTH, SWEEP and PITCH CURVE between 2 to 5 markers, as the click's does, and the two MOD LEVELs do not move each other */
{
  const shot = (values) => hit({ rumble1: 0, tex1: 0, bpts: 0, ...values }, 0.2), body = (values) => shot(values).body;      /* 2 markers, when the test does not give another number */
  const one = { pitch1: 12, depth1: 20, sweep1: 30, curve1: 10 }, two = { pitch2: 36, depth2: 100, sweep2: 90, curve2: 120 }, three = { pitch3: 5, depth3: 127, sweep3: 0, curve3: 60 };
  const as1 = (marker, n) => Object.fromEntries(Object.entries(marker).map(([name, v]) => [name.replace(String(n), '1'), v]));      /* a marker's values, put at marker 1 */
  assert.notDeepStrictEqual(body(one), body(as1(two, 2)), 'the body\'s markers do not change the body');
  assert.deepStrictEqual(body({ ...one, ...two, bmod: 0 }), body(one), 'the body\'s MOD LEVEL at 0 is not marker 1');
  assert.deepStrictEqual(body({ ...one, ...two, bmod: 120 }), body(as1(two, 2)), 'the body\'s MOD LEVEL at its top is not the last of 2 markers');
  assert.deepStrictEqual(body({ ...one, ...two, ...three, bpts: 1, bmod: 60 }), body(as1(two, 2)), 'the body\'s MOD LEVEL at the middle is not marker 2 of 3');
  assert.deepStrictEqual(body({ ...one, ...two, ...three, bpts: 1, bmod: 120 }), body(as1(three, 3)), 'the body\'s MOD LEVEL at its top is not the last of 3 markers');
  assert.deepStrictEqual(body({ ...one, ...two, bmod: 60 }), body({ pitch1: 24, depth1: 60, sweep1: 60, curve1: 65 }), 'the body\'s MOD LEVEL between two markers does not mix their values');
  assert.deepStrictEqual(body({ ...one, ...two, bpts: -1, bmod: 90 }), body(one), 'with one marker the body is not marker 1 at each MOD LEVEL');
  assert.deepStrictEqual(hit({ rumble1: 0, tex1: 0, ...one, ...two, bmod: 90 }, 0.2).body, body(one), 'a kick with no number of body markers does not have one marker');
  assert.deepStrictEqual(shot({ ...one, ...two, bmod: 90 }).click, shot(one).click, 'the body\'s MOD LEVEL moves the click');
  assert.deepStrictEqual(shot({ tune2: 100, cpts: 0, cmod: 90 }).body, shot({}).body, 'the click\'s MOD LEVEL moves the body');
  const hz = (values) => { const core = makeCore(RATE); core.message({ set: { sweep1: 0, sweep2: 0, bpts: 0, ...values } }); core.message({ hit: 1 }); core.tick(); return core.hz; };
  assert.ok(Math.abs(hz({ pitch1: 12, pitch2: 36, bmod: 60 }) - 65.406) < 0.01, 'PITCH between C1 and C3 is not C2');
}

/* the texture's MOD LEVEL morphs all its knobs but LEVEL between 2 to 5 markers, and the rumble's does the same; no MOD LEVEL moves another layer */
{
  const shot = (values) => hit({ tpts: 0, rpts: 0, ...values }, 0.3);      /* 2 markers, when the test does not give another number */
  const as1 = (marker, n) => Object.fromEntries(Object.entries(marker).map(([name, v]) => [name.replace(new RegExp(n + '$'), '1'), v]));      /* a marker's values, put at marker 1 */
  const sets = {
    texture: { g: 't', one: { tattack1: 0, tdecay1: 30, tcurve1: 0, topen1: 40, tnoise1: 20, trev1: 0, tsize1: 30, tlow1: 0, thigh1: 127 },
      two: { tattack2: 60, tdecay2: 100, tcurve2: 80, topen2: 120, tnoise2: 100, trev2: 100, tsize2: 90, tlow2: 40, thigh2: 87 },
      mix: { tattack1: 30, tdecay1: 65, tcurve1: 40, topen1: 80, tnoise1: 60, trev1: 50, tsize1: 60, tlow1: 20, thigh1: 107 } },
    rumble: { g: 'r', one: { rattack1: 20, dark1: 30, grit1: 10, rphase1: 0, reverb1: 127, size1: 30, rlen1: 2, delay1: 0, ddiv1: 3, dfbk1: 20, lper1: 3, lphase1: 0, lshape1: 0, llevel1: 0, ldark1: 0 },
      two: { rattack2: 60, dark2: 90, grit2: 110, rphase2: 64, reverb2: 67, size2: 90, rlen2: 4, delay2: 100, ddiv2: 7, dfbk2: 80, lper2: 7, lphase2: 64, lshape2: 2, llevel2: 100, ldark2: 60 },
      mix: { rattack1: 40, dark1: 60, grit1: 60, rphase1: 32, reverb1: 97, size1: 60, rlen1: 3, delay1: 50, ddiv1: 5, dfbk1: 50, lper1: 5, lphase1: 32, lshape1: 1, llevel1: 50, ldark1: 30 } }
  };
  for (const layer in sets) {
    const { g, one, two, mix } = sets[layer], three = Object.fromEntries(Object.entries(one).map(([name, v]) => [name.replace(/1$/, '3'), v])), wave = (values) => shot(values)[layer], mod = g + 'mod', pts = g + 'pts';
    assert.notDeepStrictEqual(wave(one), wave(as1(two, 2)), `the ${layer}'s markers do not change the ${layer}`);
    assert.deepStrictEqual(wave({ ...one, ...two, [mod]: 0 }), wave(one), `the ${layer}'s MOD LEVEL at 0 is not marker 1`);
    assert.deepStrictEqual(wave({ ...one, ...two, [mod]: 120 }), wave(as1(two, 2)), `the ${layer}'s MOD LEVEL at its top is not the last of 2 markers`);
    assert.deepStrictEqual(wave({ ...one, ...two, ...three, [pts]: 1, [mod]: 60 }), wave(as1(two, 2)), `the ${layer}'s MOD LEVEL at the middle is not marker 2 of 3`);
    assert.deepStrictEqual(wave({ ...one, ...two, [mod]: 60 }), wave(mix), `the ${layer}'s MOD LEVEL between two markers does not mix their values`);
    assert.deepStrictEqual(wave({ ...one, ...two, [pts]: -1, [mod]: 90 }), wave(one), `with one marker the ${layer} is not marker 1 at each MOD LEVEL`);
    assert.deepStrictEqual(hit({ ...one, ...two, [mod]: 90 }, 0.3)[layer], hit(one, 0.3)[layer], `a kick with no number of ${layer} markers does not have one marker`);
    for (const other of ['body', 'click', 'texture', 'rumble']) if (other !== layer)
      assert.deepStrictEqual(shot({ ...one, ...two, [mod]: 90 })[other], shot(one)[other], `the ${layer}'s MOD LEVEL moves the ${other}`);
  }
  /* a knob with a list of values (LENGTH, DLY TIME, LFO PER BAR, LFO SHAPE) goes to the nearest value of the list between two markers */
  assert.deepStrictEqual(shot({ rlen1: 1, rlen2: 4, rmod: 50 }).rumble, shot({ rlen1: 2 }).rumble, 'LENGTH between two markers is not the nearest length');
}

/* every knob of a layer is in its markers: the LEVEL and the knobs with a list of values too */
{
  const shot = (values) => hit({ bpts: 0, cpts: 0, tpts: 0, rpts: 0, ...values }, 0.3);
  assert.deepStrictEqual(shot({ level1: 20, level2: 100, bmod: 60 }).body, shot({ level1: 60 }).body, 'the body\'s LEVEL is not mixed between two markers');
  assert.deepStrictEqual(shot({ decay1: 20, decay2: 100, drive1: 0, drive2: 100, attack1: 0, attack2: 60, bmod: 120 }).body, shot({ decay1: 100, drive1: 100, attack1: 60 }).body, 'the body\'s DECAY, DRIVE and ATTACK are not in its markers');
  assert.deepStrictEqual(shot({ type1: 0, type2: 2, bmod: 50 }).body, shot({ type1: 1 }).body, 'DRIVE TYPE between two markers is not the nearest type');
  assert.deepStrictEqual(shot({ click1: 20, click2: 100, cmod: 60 }).click, shot({ click1: 60 }).click, 'the click\'s LEVEL is not mixed between two markers');
  assert.deepStrictEqual(shot({ mode1: 0, mode2: 2, tone1: 20, tone2: 100, cmod: 120 }).all, shot({ mode1: 2, tone1: 100 }).all, 'CLICK MODE and TONE are not in the click\'s markers');
  assert.deepStrictEqual(shot({ tex1: 20, tex2: 100, tmod: 60 }).texture, shot({ tex1: 60 }).texture, 'the texture\'s LEVEL is not mixed between two markers');
  assert.deepStrictEqual(shot({ rumble1: 20, rumble2: 100, rmod: 60 }).rumble, shot({ rumble1: 60 }).rumble, 'the rumble\'s LEVEL is not mixed between two markers');
}

/* VOLUME, one for each layer, is the last thing before the mix: at 0 the layer is silent, no other layer moves, and it is not the layer's LEVEL */
{
  const full = hit({}, 0.5), layers = { body: 'bvol', texture: 'tvol', click: 'cvol', rumble: 'rvol' };
  for (const layer in layers) {
    const none = hit({ [layers[layer]]: 0 }, 0.5), half = hit({ [layers[layer]]: 64 }, 0.5);
    assert.strictEqual(peak(none[layer]), 0, `the ${layer} is not silent at VOLUME 0`);
    assert.ok(peak(half[layer]) > 0.2 * peak(full[layer]) && peak(half[layer]) < peak(full[layer]), `the ${layer}'s VOLUME at the middle is not between silence and full`);
    for (const other in layers) if (other !== layer) assert.deepStrictEqual(none[other], full[other], `the ${layer}'s VOLUME moves the ${other}`);
    assert.notDeepStrictEqual(none.all, full.all, `the ${layer}'s VOLUME does not change the mix`);
  }
  assert.deepStrictEqual(hit({ bvol: 127, tvol: 127, cvol: 127, rvol: 127 }, 0.5).all, full.all, 'a kick with no VOLUME is not at full volume');
  assert.deepStrictEqual(hit({ mode1: 1, cvol: 0 }, 0.5).body, hit({ mode1: 1 }, 0.5).body, 'in FM the click\'s VOLUME changes how much the click bends the body');
}

/* the sequencer: each step that is on in `pat` (step 1 is its lowest bit) hits the kick, over STEPS steps, and DIVISION is the number of steps in a bar */
{
  const played = (values, seconds) => {      /* the steps that hit, in order */
    const core = makeCore(RATE), steps = []; let hits = 0;
    core.message({ set: { rumble1: 0, tex1: 0, bpm: 120, ...values }, run: true });
    for (let i = 0; i < RATE * seconds; i++) { core.tick(); if (core.hits !== hits) { hits = core.hits; steps.push(core.step); } }
    return steps;
  };
  assert.deepStrictEqual(played({}, 1.99), [0, 4, 8, 12], 'a new kick does not play 4 hits in a bar');
  assert.strictEqual(played({ pat: 0xffff, div: 0 }, 0.99).length, 2, 'DIVISION 1/4: not 4 steps in a bar');
  assert.strictEqual(played({ pat: 0xffff, div: 3 }, 0.99).length, 8, 'DIVISION 1/16: not 16 steps in a bar');
  assert.strictEqual(played({ pat: 0xffff, div: 4 }, 0.99).length, 12, 'DIVISION 1/16T: not 24 steps in a bar');
  assert.strictEqual(played({ pat: 0xffff, div: 5 }, 0.99).length, 16, 'DIVISION 1/32: not 32 steps in a bar');
  const burst = [0, 1, 2, 7, 8, 9, 12, 13].reduce((bits, step) => bits + 2 ** step, 0);      /* ...____...__.. */
  assert.deepStrictEqual(played({ pat: burst, steps: 14, div: 5 }, 14 * 0.0625 - 0.01), [0, 1, 2, 7, 8, 9, 12, 13], 'the bursts of the pattern do not play as they are drawn');
  assert.deepStrictEqual(played({ pat: burst, steps: 8, div: 5 }, 16 * 0.0625 - 0.01), [0, 1, 2, 7, 0, 1, 2, 7], 'STEPS does not set the length of the pattern');
  assert.deepStrictEqual(played({ pat: 2 ** 31, steps: 32, div: 5 }, 1.99), [31], 'step 32 does not play');
}

/* SOLO: the output is the parts that are solo, mixed as in the kick; one part alone is that part's own wave, and no solo or all four is the whole kick */
{
  const out = (solo) => {
    const core = makeCore(RATE), count = Math.floor(RATE * 0.3), shot = { out: new Float32Array(count), all: new Float32Array(count), body: new Float32Array(count), click: new Float32Array(count), texture: new Float32Array(count), rumble: new Float32Array(count) };
    core.message({ set: { tex1: 64, rumble1: 64 } }); if (solo) core.message({ solo }); core.message({ hit: 1 });
    for (let i = 0; i < count; i++) { core.tick(); for (const name in shot) shot[name][i] = core[name]; }
    return shot;
  };
  const whole = out();
  for (const part of ['body', 'click', 'texture', 'rumble']) {
    assert.ok(peak(whole[part]) > 0.01, `the ${part} is silent in the test of SOLO`);
    assert.deepStrictEqual(out([part]).out, whole[part], `SOLO of the ${part} is not the ${part} alone`);
  }
  assert.deepStrictEqual(whole.out, whole.all, 'with no SOLO the output is not the whole kick');
  assert.deepStrictEqual(out('all').out, whole.all, 'SOLO "all" is not the whole kick');
  assert.deepStrictEqual(out([]).out, whole.all, 'SOLO of no part is not the whole kick');
  assert.deepStrictEqual(out(['body', 'click', 'texture', 'rumble']).out, whole.all, 'SOLO of the four parts is not the whole kick');
  const two = out(['click', 'rumble']).out;
  assert.notDeepStrictEqual(two, whole.click, 'SOLO of the click and the rumble is the click alone');
  assert.notDeepStrictEqual(two, whole.rumble, 'SOLO of the click and the rumble is the rumble alone');
  assert.ok(two.every((v, i) => Math.abs(v - whole.click[i] - whole.rumble[i]) < 1e-6), 'SOLO of the click and the rumble is not their sum');
  assert.notDeepStrictEqual(out(['body', 'texture']).out, whole.all, 'SOLO of the body and the texture is the whole kick');
}

/* Share: the link holds the kick as it plays now, one value for each knob at its MOD LEVEL, with no marker; and only numbers come back from a link */
{
  const share = kickShare(), groups = { b: ['level', 'pitch'], c: ['click', 'mode'] };
  const values = { bpm: 128, bvol: 100, pat: 2 ** 31, bpts: 1, bmod: 30, level: 5, level1: 0, level2: 100, level3: 50, pitch: 9, pitch1: 24, pitch2: 30, pitch3: 36, cpts: -1, cmod: 0, click: 1, click1: 71, click2: 9, mode: 0, mode1: 2, mode2: 0 };
  const flat = share.flat(values, groups);
  assert.deepStrictEqual(flat, { bpm: 128, bvol: 100, pat: 2 ** 31, level: 50, pitch: 27, click: 71, mode: 2 }, 'the shared kick is not the values at the MOD LEVEL, with no marker');
  assert.deepStrictEqual(share.unpack(share.pack(flat, 64)), { draft: 64, values: flat }, 'a link does not give back the kick it was made from');
  assert.match(share.pack(flat, 64), /^[A-Za-z0-9_-]+$/, 'a link has a character that a URL changes');
  const code = (thing) => Buffer.from(JSON.stringify(thing)).toString('base64url');
  for (const bad of ['', '%%%', code(5), code({ d: 64 }), code({ d: 64, v: [1] }), code({ d: 64, v: { level: '<b>' } }), code({ d: 64, v: { level: null } }), 'A'.repeat(9000)])
    assert.strictEqual(share.unpack(bad), null, 'a link that is not a kick is taken: ' + bad.slice(0, 20));
}

/* Import: a file gives what it holds, one preset or a list of presets, and only the numbers of each one; a file that is not a preset gives nothing */
{
  const share = kickShare(), one = { app: 'kick-craft', name: ' Grit ', draft: 61, values: { bpm: 90, level1: 5, bad: 'x', worse: null } };
  assert.deepStrictEqual(share.read(JSON.stringify(one)), [{ name: 'Grit', draft: 61, values: { bpm: 90, level1: 5 } }], 'a file with one preset does not give that preset');
  assert.deepStrictEqual(share.read(JSON.stringify({ app: 'kick-craft', presets: [one, { name: 'B'.repeat(50), values: {} }] })),
    [{ name: 'Grit', draft: 61, values: { bpm: 90, level1: 5 } }, { name: 'B'.repeat(36), draft: 0, values: {} }], 'a file with a list of presets does not give each one');
  for (const bad of ['nope', '5', 'null', '{}', '{"values":[1]}', '{"presets":[]}', '{"presets":[{"name":"a"}]}', '{"presets":[5]}'])
    assert.strictEqual(share.read(bad), null, 'a file that is not a preset is taken: ' + bad);
}

/* TEXTURE RATE: FULL is the page's texture at the core's rate; FM-1 runs it as the FM-1 does, at an eighth of the FM-1's rate (44118 Hz) */
{
  /* a script of hits (the sequencer and one hit by hand) with a bright texture, its reverb, both cuts and the rumble: out, texture and all of each sample */
  const BRIGHT = { tex1: 100, tnoise1: 100, topen1: 120, trev1: 90, tsize1: 80, tlow1: 60, thigh1: 64, rumble1: 64, bpm: 140, pat: 0x5555 };
  const script = (rate, choice) => {
    const core = makeCore(rate), count = Math.floor(rate * 1.5), samples = new Float64Array(count * 3);
    if (choice) core.message({ textureRate: choice });
    core.message({ set: BRIGHT, run: true });
    for (let i = 0; i < count; i++) {
      if (i === Math.floor(rate * 0.3)) core.message({ hit: 1 });
      core.tick(); samples[i * 3] = core.out; samples[i * 3 + 1] = core.texture; samples[i * 3 + 2] = core.all;
    }
    return samples;
  };
  const fnv = (samples) => { let h = 0x811c9dc5; for (const byte of new Uint8Array(samples.buffer)) h = Math.imul(h ^ byte, 0x01000193) >>> 0; return h.toString(16); };
  /* FULL is the page as it was before TEXTURE RATE (Draft 66), to the sample: hashes taken from that page */
  for (const [rate, hash] of [[96000, '3080d4e9'], [88200, '39d45068']]) {
    const samples = script(rate);
    assert.ok(peak(samples) > 0.3 && peak(samples.filter((_, i) => i % 3 === 1)) > 0.05, `the script at ${rate} is silent`);
    assert.strictEqual(fnv(samples), hash, `FULL at ${rate}: the kick is not the one of Draft 66`);
    assert.strictEqual(fnv(script(rate, 'full')), hash, `FULL chosen at ${rate}: the kick is not the one of Draft 66`);
  }
  assert.notStrictEqual(fnv(script(96000, 'fm1')), '3080d4e9', 'FM-1: the kick is FULL\'s');

  /* one hit from silence at a TEXTURE RATE */
  const shot = (values, seconds, choice) => {
    const core = makeCore(RATE), count = Math.floor(RATE * seconds), made = { body: new Float32Array(count), click: new Float32Array(count), rumble: new Float32Array(count), texture: new Float32Array(count) };
    core.message({ textureRate: choice }); core.message({ set: values }); core.message({ hit: 1 });
    for (let i = 0; i < count; i++) { core.tick(); for (const name in made) made[name][i] = core[name]; }
    return made;
  };
  /* the share of a wave's energy above `hz`: a Hann window, then a radix-2 FFT of its first 2^15 samples */
  const above = (wave, hz) => {
    const n = 32768, re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (wave[i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const step = -2 * Math.PI / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(step * k), s = Math.sin(step * k), a = i + k, b = a + len / 2, tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    let high = 0, all = 0;
    for (let k = 1; k < n / 2; k++) { const e = re[k] * re[k] + im[k] * im[k]; all += e; if (k * RATE / n >= hz) high += e; }
    return high / all;
  };
  const rms = (wave) => Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
  const end = (wave) => { const top = peak(wave); let last = 0; wave.forEach((v, i) => { if (Math.abs(v) > top / 100) last = i; }); return last / RATE; };      /* where it is last above -40 dB */

  /* a bright texture (all noise, OPEN at its top, the gate held open, a short body): its highs are gone above the low rate's top, about 2.75 kHz */
  const bright = { tnoise1: 127, topen1: 127, trev1: 60, tdecay1: 90, tcurve1: 127, decay1: 0, rumble1: 0 }, full = shot(bright, 0.4, 'full'), fm1 = shot(bright, 0.4, 'fm1');
  const share = (wave) => ({ at6: above(wave.texture, 6000), at3: above(wave.texture, 3000) }), shares = { full: share(full), fm1: share(fm1) };
  assert.ok(shares.full.at6 > 0.1, 'the bright texture has no highs at FULL');
  assert.ok(shares.fm1.at3 < 0.1 * shares.full.at3, 'FM-1: the texture keeps its highs above 3 kHz');      /* measured: 70 % at FULL, 3.3 % at FM-1 */
  assert.ok(shares.fm1.at6 < 0.01 * shares.full.at6, 'FM-1: the texture keeps its highs above 6 kHz');      /* measured: 44 % at FULL, 0.26 % at FM-1 */
  /* the low rate changes no other part, to the sample */
  for (const part of ['body', 'click', 'rumble']) assert.deepStrictEqual(fm1[part], full[part], `FM-1: the ${part} is not FULL's`);
  {
    const withRumble = { rumble1: 64 }, fullR = shot(withRumble, 0.4, 'full'), fm1R = shot(withRumble, 0.4, 'fm1');
    for (const part of ['body', 'click', 'rumble']) assert.deepStrictEqual(fm1R[part], fullR[part], `FM-1: the ${part} is not FULL's with the rumble on`);
  }
  /* a texture under 2 kHz (the body, no noise, its reverb, LOW CUT and HIGH CUT): as loud and as long at each rate. A filter tuned for the wrong rate shows here */
  const low = { tnoise1: 0, topen1: 60, trev1: 90, tsize1: 70, tlow1: 40, thigh1: 64, tdecay1: 60, rumble1: 0 };
  {
    const a = shot(low, 1.5, 'full').texture, b = shot(low, 1.5, 'fm1').texture, dB = 20 * Math.log10(rms(b) / rms(a));
    assert.ok(Math.abs(dB) < 1.5, `FM-1: the texture is ${dB.toFixed(2)} dB from FULL's`);      /* measured: -0.78 dB */
    assert.ok(Math.abs(end(b) / end(a) - 1) < 0.05, `FM-1: the texture ends at ${end(b)} s, FULL's at ${end(a)} s`);      /* measured: 0.360 s against 0.363 s */
  }
  /* the texture's reverb falls as fast at each rate (noise under 2.1 kHz, the gate shut in 20 ms, REVERB and SIZE at their top): the tail against the first 0.1 s. Its damping tuned for the wrong rate shows here */
  {
    const room = { tnoise1: 127, topen1: 80, trev1: 127, tsize1: 127, tdecay1: 20, decay1: 0, rumble1: 0 };
    const fall = (wave) => rms(wave.subarray(0.3 * RATE, 1.2 * RATE)) / rms(wave.subarray(0, 0.1 * RATE)), atFull = fall(shot(room, 1.2, 'full').texture);
    const dB = 20 * Math.log10(fall(shot(room, 1.2, 'fm1').texture) / atFull);
    assert.ok(Math.abs(dB) < 0.5, `FM-1: the texture's tail is ${dB.toFixed(2)} dB from FULL's`);      /* measured: -0.01 dB */
  }
  /* the choice is the page's, not the kick's: a preset set after it does not change it */
  {
    const core = makeCore(RATE), count = Math.floor(RATE * 0.3), wave = new Float32Array(count);
    core.message({ textureRate: 'fm1' }); core.message({ set: { ...bright, textureRate: 0 } }); core.message({ hit: 1 });
    for (let i = 0; i < count; i++) { core.tick(); wave[i] = core.texture; }
    assert.deepStrictEqual(wave, shot(bright, 0.3, 'fm1').texture, 'a preset changed the TEXTURE RATE');
  }
  /* a value the core does not know is FULL */
  assert.deepStrictEqual(shot(bright, 0.4, 'fm1-half').texture, full.texture, 'an unknown TEXTURE RATE is not FULL');
  /* back to FULL: the texture is FULL's again */
  {
    const core = makeCore(RATE), count = Math.floor(RATE * 0.3), wave = new Float32Array(count);
    core.message({ textureRate: 'fm1' }); core.message({ set: bright }); core.message({ textureRate: 'full' }); core.message({ hit: 1 });
    for (let i = 0; i < count; i++) { core.tick(); wave[i] = core.texture; }
    assert.deepStrictEqual(wave, full.texture.subarray(0, count), 'back to FULL, the texture is not FULL\'s');
  }
  /* every texture knob at its ends, at each rate: no bad value, and the tail dies (no echo, loop or filter that grows) */
  {
    const KNOBS = ['tex', 'tattack', 'tdecay', 'tcurve', 'topen', 'tnoise', 'trev', 'tsize', 'tlow', 'thigh'];
    const ends = [KNOBS.map(() => 0), KNOBS.map(() => 127), KNOBS.map((_, n) => (n % 2 ? 127 : 0)), KNOBS.map((_, n) => (n % 2 ? 0 : 127))];
    for (const choice of ['full', 'fm1']) for (const at of ends) {
      const values = Object.fromEntries(KNOBS.map((knob, n) => [knob + 1, at[n]])), wave = shot({ ...values, tex1: 127, decay1: 127 }, 5, choice).texture;
      const early = rms(wave.subarray(0, RATE)), late = rms(wave.subarray(4.5 * RATE));
      assert.ok(allFinite(wave), `${choice}, texture knobs at ${at.join(' ')}: a value is not a number`);
      assert.ok(late < 0.01 * early + 1e-9, `${choice}, texture knobs at ${at.join(' ')}: the texture does not die (${early}, ${late})`);
    }
  }
  /* a change of the choice while the kick plays: no bad value */
  {
    const core = makeCore(RATE);
    core.message({ set: bright, run: true });
    for (let i = 0; i < RATE; i++) { if (i % 9001 === 0) core.message({ textureRate: ['fm1', 'full'][(i / 9001) % 2] }); core.tick(); assert.ok(Number.isFinite(core.out), 'a change of TEXTURE RATE gives a bad value'); }
  }
}

console.log('engine: all tests pass');

/* FM-1 DRIVE: the tube stage is the firmware's, to the sample. A sine of 800 frames near a full sample for 12 000 frames, then silence, 20 000 frames in all, at the
   FM-1's rate: the hash of every sample (FNV-1a on 32 bits) and three samples are what drone_kick_drive of the firmware (app/drone.h) gives. Up to 89 (70 %) it is
   one tube; 108 and 127 have the second tube too */
for (const [drive, hash, early, mid, after] of [[19, 741726500, 20873, 28583, 125], [64, 723002260, 15729, 20929, 2667], [89, 3992304666, 11259, 17101, 4321], [108, 2980628535, 7966, 14368, 4016], [127, 2167949879, 3328, 11751, -155]]) {
  const tube = makeTube(0), wave = [];
  let h = 2166136261;
  tube.set(drive);
  for (let i = 0; i < 20000; i++) wave.push(tube.run(i < 12000 ? Math.round(30000 * Math.sin(2 * Math.PI * i / 800)) : 0));
  for (const v of wave) h = Math.imul(h ^ (v >>> 0), 16777619) >>> 0;
  assert.deepStrictEqual([wave[100], wave[5000], wave[12500]], [early, mid, after], `FM-1 DRIVE ${drive}: three samples are the firmware's`);
  assert.strictEqual(h, hash, `FM-1 DRIVE ${drive}: every sample is the firmware's`);
}
/* FM-1 DRIVE 0, and a core that never had a DRIVE: the kick as it is, to the bit. DRIVE up: another sound, within full level. Back at 0: the kick as it is again */
{
  const run = (drives) => { const kick = makeKickEngine(48000), out = new Float32Array(48000), all = [];
    for (const drive of drives) { if (drive !== null) kick.message({ fm1Drive: drive }); kick.message({ hit: 1 }); kick.process(out); all.push(Float32Array.from(out)); }
    return all; };
  const plain = run([null, null, null]), zero = run([0, 0, 0]), driven = run([127, 0, 0]), bad = run(['x', -1, 200]);
  assert.deepStrictEqual(zero, plain, 'FM-1 DRIVE 0: the kick as it is, to the bit');
  assert.deepStrictEqual(bad, plain, 'an FM-1 DRIVE that is no value of the knob is 0');
  assert.ok(allFinite(driven[0]) && peak(driven[0]) <= 1, 'FM-1 DRIVE 127: within full level');
  assert.ok(driven[0].some((v, i) => Math.abs(v - plain[0][i]) > 0.01), 'FM-1 DRIVE 127: another sound');
  assert.deepStrictEqual(driven[2], plain[2], 'FM-1 DRIVE back at 0: a second later the kick is as it is, to the bit');
}
/* FM-1 DRIVE on a part that is solo: the stage is on what is heard */
{
  const core = makeCore(RATE), plain = makeCore(RATE);
  let differs = false;
  for (const each of [core, plain]) { each.message({ solo: ['body'] }); each.message({ hit: 1 }); }
  core.message({ fm1Drive: 127 });
  for (let i = 0; i < RATE / 4; i++) { core.tick(); plain.tick(); differs = differs || Math.abs(core.out - plain.out) > 0.01; assert.ok(Number.isFinite(core.out)); }
  assert.ok(differs, 'FM-1 DRIVE 127 with the body solo: the body alone is driven');
}
console.log('FM-1 DRIVE: ok');

/* KICK TUNE: the parts of the drum tuned together. At 0 st the kick is as it is, to the bit; at +12 st the body's pitch and the click's are twice as high at each frame;
   the texture's own filters move only with TEXTURE TUNE on, and TEXTURE TUNE alone, at 0 st, changes nothing */
{
  const shot = (values) => { const core = makeCore(RATE), n = RATE / 4, out = { all: new Float32Array(n), texture: new Float32Array(n), hz: new Float32Array(n), hz2: new Float32Array(n) };
    core.message({ set: values }); core.message({ hit: 1 });
    for (let i = 0; i < n; i++) { core.tick(); for (const name in out) out[name][i] = core[name]; }
    return out; };
  const bright = { tex1: 127, topen1: 60, tlow1: 40, thigh1: 80 };
  const plain = shot(bright), zero = shot({ ...bright, ktune: 0, ttune: 1 }), up = shot({ ...bright, ktune: 12 }), upTex = shot({ ...bright, ktune: 12, ttune: 1 }), down = shot({ ...bright, ktune: -12 });
  assert.deepStrictEqual(zero.all, plain.all, 'KICK TUNE 0 st, TEXTURE TUNE ON: the kick as it is, to the bit');
  for (let i = 1; i < RATE / 4; i += 97) {
    assert.ok(Math.abs(up.hz[i] / plain.hz[i] - 2) < 1e-6 && Math.abs(up.hz2[i] / plain.hz2[i] - 2) < 1e-6, 'KICK TUNE +12 st: the body and the click are an octave up, together');
    assert.ok(Math.abs(down.hz[i] / plain.hz[i] - 0.5) < 1e-6 && Math.abs(down.hz2[i] / plain.hz2[i] - 0.5) < 1e-6, 'KICK TUNE -12 st: an octave down, together');
  }
  assert.ok(allFinite(up.all) && allFinite(upTex.all) && allFinite(down.all), 'KICK TUNE: no bad value');
  assert.ok(upTex.texture.some((v, i) => Math.abs(v - up.texture[i]) > 1e-4), 'TEXTURE TUNE ON: the texture is another sound at +12 st');
  const far = shot({ ...bright, thigh1: 126, ktune: 24, ttune: 1 });
  assert.ok(allFinite(far.all), 'KICK TUNE +24 st with TEXTURE TUNE and HIGH CUT near its top: no bad value');
}
console.log('KICK TUNE: ok');

