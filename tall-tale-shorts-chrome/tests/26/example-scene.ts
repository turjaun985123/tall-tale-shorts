// Agent 26 — staged example scene (QA renders this later; no capture in this seat).
// The good60 fixture's arc ("Finn the Fox finds an injured bird") blocked
// beat-by-beat from the story_beats.py beat sheet: one shot per beat, each
// camera choice taken from library/storytelling.md §3's pointers.
// Written in the template's shots.ts idiom against core helpers; it is a
// staging sketch for the integration/QA seat, not a buildable project file.
//
// Beat sheet (story_beats.py, good60): hook L1 · setup L2-4 · rising L5-11 ·
// reveal L12-13 · turn L14 · payoff L15-16 · echo L17-19.

import { smashIn, craneDown, slowPush, orbitShot, whipPan, reveal, punchIn,
         dutch, craneUp, cutIn, anchored } from './core/shots';
import { reactCue, moodCue, talkTrack } from './core/motion';

// S-hook — L1 "A fox found a bird that could not fly."
// craneDown establishes the forest and lands on Finn + the still bird;
// the claim's whole picture is readable in the opening frame (§1 hook).
export const sHook = (E: any, finn: any, bird: any, lt: number) =>
  craneDown(E.cam.high, E.cam.low, finn.head, bird.head, lt);

// S-setup — L2-4: the ordinary forest round. slowPush intimacy build;
// idle_breathe rides under everything (clip:idle_breathe from the sheet).
export const sSetup = (E: any, finn: any, lt: number) =>
  slowPush(E.cam.wide, E.cam.mid, finn.head, lt);

// S-rising — L5-11: circling, the bent wing, the hawk's shadow.
// moodCue carries the escalation arc as one key list; whipPan moves the
// place-change inside the circling line; scale alternates per §1 rising.
export const sRising = (E: any, finn: any, t: number, lt: number) => {
  const mood = moodCue([[0, 'neutral'], [Wd('wing'), 'worried'], [Wd('hawk'), 'suspicious']], t);
  return { cam: whipPan(E.forest.centre, 5.5, 1.7, 0, 0.6, lt), mood };
};

// S-reveal — L12-13: the wing twitches; she was hiding, not dying.
// reveal() completes ON the word; reactCue answers on Finn; cutIn gives
// the listener's face within the same line (cameras.md T6).
export const sReveal = (E: any, finn: any, bird: any, t: number, lt: number) => ({
  cam: reveal(E.cam.mid, E.cam.close, finn.head, bird.wing, lt, Wd('twitched')),
  finn: reactCue(t, Wd('twitched'), { mood: 'shock', takes: 2 }),
  answer: cutIn(finn, finn.faceY, E.cam.close),
});

// S-turn — L14: the hawk still hunts. One emphasis device only (§1 turn):
// a 5-degree dutch, nothing else moves.
export const sTurn = (E: any, lt: number) => ({ ...dutch(5), cam: E.cam.midHold });

// S-payoff — L15-16: the healed wing. punchIn lands on the payoff word;
// celebrate is posed, not cued, so the hold reads (T4).
export const sPayoff = (E: any, bird: any, lt: number) =>
  punchIn(E.cam.mid, E.cam.close, bird.head, lt, Wd('flew', 18));

// S-echo — L17-19: restage the hook (T7) — craneUp out of the opening
// framing, anchored so the final word lands exactly as the loop closes.
export const sEcho = (E: any, finn: any, lt: number) =>
  craneUp(E.cam.low, E.cam.high, finn.head, finn.head, anchored(lt, Wd('flew', 19)));
