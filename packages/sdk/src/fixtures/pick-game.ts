// A game small enough to read in one go, with a secret, a vote, a reveal and a grace clock, for the
// safety suite's own tests. It keeps every rule as it stands, and breaks one when asked to.
import { z } from "zod";
import type { PlayerId } from "@opg/protocol";
import { everyoneDone, onlyAbsentLeft, pullInDeadline, restoreDeadline, type GraceRestore, type PhaseWait } from "../grace";
import { survivingVotes, withoutKey } from "../player-records";
import { fullestStrokes, type GameSafety } from "../safety";
import type { GameContext, GameDefinition, Rng, WordPairContent } from "../types";

const ROUNDS = 2;
const PICK_MS = 30_000;
const REVEAL_MS = 6_000;
const POINTS = 100;

/** Each is one mistake a real game could make. */
export type Flaw =
  | "shows live picks"
  | "marks the answer"
  | "keeps a returning player's lost time"
  | "waits in full for a missing player"
  | "forgets the pick of a player who drops"
  | "cuts the reveal short"
  | "stops its clock on a kick"
  | "keeps a kicked player's score"
  | "ends when a player drops"
  | "hurries an empty room"
  | "loses the picks of whoever is away"
  | "waits on after a kick while others are away"
  | "keeps a vote for a kicked player"
  | "keeps a Set in its state"
  | "keeps a Set no screen shows"
  | "has a reveal without a clock"
  | "has a phase no one reaches"
  | "takes a pick of nothing"
  | "throws on a pick of nothing"
  | "marks its state on a pick it refuses"
  | "takes a second pick"
  | "takes a pick in the reveal"
  | "pays as players pick"
  | "pays more than it shows"
  | "pays once more at the end"
  | "shows phones the old totals"
  | "reworks the points after a kick"
  | "never pays"
  | "sends too much"
  | "saves too much"
  | "has a bot that sends too much"
  | "has an action no one plays"
  | "lets anyone scribble"
  | "deals a hint it does not list"
  | "remembers the first pick outside its state"
  | "files a pick in place"
  | "sorts its options in a view";

type PickPhase = "pick" | "reveal" | "encore";

interface PickState {
  phase: PickPhase;
  round: number;
  words: { right: string; options: string[] }[];
  picks: Record<PlayerId, string>;
  /** Who each player backs to be right: a vote for a player, worth nothing. */
  backed: Record<PlayerId, PlayerId>;
  paid: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  over: boolean;
  deadline: number | null;
  graceRestore?: GraceRestore | undefined;
  /** Only the flaw puts one here: JSON turns it into an empty object. */
  seen?: Set<string>;
  ballast?: string | undefined;
  /** The VIP's own doodle in the margin, which no screen shows. */
  ink?: string;
  /** Only the flaw deals one. */
  hint?: string;
}

const pickViewSchema = z.object({
  phase: z.enum(["pick", "reveal", "encore"]),
  totals: z.record(z.string(), z.number()),
  options: z.array(z.string()),
  pickedIds: z.array(z.string()),
  picks: z.record(z.string(), z.string()).nullable(),
  answer: z.string().nullable(),
  extra: z.string(),
});
type PickView = z.infer<typeof pickViewSchema>;

const pickPlayerViewSchema = pickViewSchema.extend({
  myPick: z.string().nullable(),
  myBacked: z.string().nullable(),
  myPoints: z.number().nullable(),
});
type PickPlayerView = z.infer<typeof pickPlayerViewSchema>;

type PickAction = { type: "pick"; choice: string } | { type: "back"; target: PlayerId } | { type: "scribble"; ink: string };
type PickGame = GameDefinition<PickState, PickAction, PickView, PickPlayerView, WordPairContent>;
export type PickSafety = GameSafety<PickState, PickAction, PickView, PickPlayerView, WordPairContent>;

function wordOf(state: PickState): { right: string; options: string[] } {
  return state.words[state.round] ?? { right: "", options: [] };
}

function without<T>(record: Record<PlayerId, T>, playerId: PlayerId): Record<PlayerId, T> {
  return Object.fromEntries(Object.entries(record).filter(([id]) => id !== playerId));
}

/** Once a round, while the picks are open, a player may back another. */
function back(state: PickState, playerId: PlayerId, target: PlayerId): PickState {
  const known = [playerId, target].every((id) => Object.hasOwn(state.scores, id));
  if (state.phase !== "pick" || !known || state.backed[playerId] !== undefined) return state;
  return { ...state, backed: { ...state.backed, [playerId]: target } };
}

/** The pick game, with one mistake in it when `flaw` names one. */
function pickGame(flaw?: Flaw): PickGame {
  const has = (name: Flaw): boolean => flaw === name;
  /** As good as a module variable: each game made here has its own, as each copy of a module does. */
  let firstPick = "";

  function startReveal(state: PickState, ctx: GameContext): PickState {
    const { right } = wordOf(state);
    const worth = has("never pays") || has("pays as players pick") ? 0 : POINTS;
    const ballast = has("keeps a Set no screen shows") ? String(state.seen?.size) : state.ballast;
    const paid = Object.fromEntries(Object.keys(state.scores).map((id) => [id, state.picks[id] === right ? worth : 0]));
    const tip = has("pays more than it shows") ? 1 : 0;
    const scores = Object.fromEntries(Object.entries(state.scores).map(([id, score]) => [id, score + (paid[id] ?? 0) + tip]));
    const deadline = has("has a reveal without a clock") ? null : ctx.now + REVEAL_MS;
    if (has("remembers the first pick outside its state")) return { ...state, phase: "reveal", ballast: firstPick, paid, scores, deadline };
    return { ...state, phase: "reveal", ballast, paid, scores, deadline, graceRestore: undefined };
  }

  function revealWhenDone(state: PickState, ctx: GameContext): PickState {
    if (state.phase !== "pick") return state;
    const wait: PhaseWait = { playerIds: Object.keys(state.scores), isDone: (id) => state.picks[id] !== undefined };
    const alone = ctx.connectedIds.length < 2;
    if (everyoneDone(wait) && !(alone && has("waits on after a kick while others are away"))) return startReveal(state, ctx);
    const hurried = has("hurries an empty room") && ctx.connectedIds.length === 0;
    if (!onlyAbsentLeft(wait, ctx.connectedIds) && !hurried) {
      return has("keeps a returning player's lost time") ? state : restoreDeadline(state, ctx.now);
    }
    return has("waits in full for a missing player") ? state : pullInDeadline(state, ctx.now);
  }

  /** The picks that count when the time runs out: all of them, whoever is still here. */
  function counted({ picks }: PickState, ctx: GameContext): Record<PlayerId, string> {
    if (!has("loses the picks of whoever is away")) return picks;
    return Object.fromEntries(Object.entries(picks).filter(([id]) => ctx.connectedIds.includes(id)));
  }

  /** Whether this pick may count now. The real rules in one place, less whatever the flaw takes out. */
  function accepts(state: PickState, playerId: PlayerId, choice: string): boolean {
    const { options } = wordOf(state);
    if (has("throws on a pick of nothing") && !options.includes(choice)) throw new Error("no such option");
    if (state.scores[playerId] === undefined) return false;
    if (!options.includes(choice) && !has("takes a pick of nothing")) return false;
    if (state.phase !== "pick") return has("takes a pick in the reveal");
    return state.picks[playerId] === undefined || has("takes a second pick");
  }

  /** The VIP alone may scribble, while the picks are open. */
  function scribble(state: PickState, ink: string, isVip: boolean): PickState {
    if (state.phase !== "pick" || state.ink === ink) return state;
    return isVip || has("lets anyone scribble") ? { ...state, ink } : state;
  }

  function extraFor(state: PickState): string {
    if (has("sends too much")) return "é".repeat(200_000);
    return has("keeps a Set in its state") ? String(state.seen?.size) : "";
  }

  function hostView(state: PickState): PickView {
    const open = state.phase === "pick";
    if (has("sorts its options in a view")) wordOf(state).options.sort();
    return {
      phase: state.phase,
      totals: state.scores,
      options: wordOf(state).options,
      pickedIds: Object.keys(state.picks),
      picks: open && !has("shows live picks") ? null : state.picks,
      answer: open && !has("marks the answer") ? null : wordOf(state).right,
      extra: extraFor(state),
    };
  }

  return {
    id: "pick",
    name: "Pick Test",
    blurb: "A fixture game for the safety suite.",
    minPlayers: 3,
    maxPlayers: 5,
    minutes: 1,
    contentKind: "word-pairs",
    noTv: true,
    setup(ctx) {
      const words = ctx.rng
        .shuffle(ctx.content.items)
        .slice(0, ROUNDS)
        .map(({ crew, decoy }) => ({ right: crew, options: ctx.rng.shuffle([crew, decoy]) }));
      const scores = Object.fromEntries(ctx.players.map(({ id }) => [id, 0]));
      const state: PickState = { phase: "pick", round: 0, words, picks: {}, backed: {}, paid: {}, scores, over: false, deadline: ctx.now + PICK_MS };
      if (has("keeps a Set in its state") || has("keeps a Set no screen shows")) state.seen = new Set(["one"]);
      if (has("deals a hint it does not list")) state.hint = ctx.rng.pick(ctx.content.items).decoy;
      if (has("saves too much")) state.ballast = "漢".repeat(700_000);
      return state;
    },
    actionSchema: z.union([
      z.object({ type: z.literal("pick"), choice: z.string().max(100) }),
      z.object({ type: z.literal("back"), target: z.string().max(100) }),
      z.object({ type: z.literal("scribble"), ink: z.string().max(4000) }),
    ]),
    onAction(state, playerId, action, ctx) {
      if (action.type === "scribble") return scribble(state, action.ink, playerId === ctx.vipId);
      if (action.type === "back") return back(state, playerId, action.target);
      if (!accepts(state, playerId, action.choice)) {
        if (has("marks its state on a pick it refuses")) state.ballast = "marked";
        return state;
      }
      if (Object.keys(state.picks).length === 0) firstPick = action.choice;
      if (has("files a pick in place")) Object.assign(state.picks, { [playerId]: action.choice });
      const early = has("pays as players pick") ? POINTS : 0;
      const scores = { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + early };
      return revealWhenDone({ ...state, scores, picks: { ...state.picks, [playerId]: action.choice } }, ctx);
    },
    nextDeadline: (state) => state.deadline,
    onDeadline(state, ctx) {
      const extra = has("pays once more at the end") ? 1 : 0;
      if (state.phase === "pick") return startReveal({ ...state, picks: counted(state, ctx) }, ctx);
      const round = state.round + 1;
      if (round >= ROUNDS) {
        const scores = Object.fromEntries(Object.entries(state.scores).map(([id, score]) => [id, score + extra]));
        return { ...state, scores, over: true, deadline: null };
      }
      return { ...state, phase: "pick", round, picks: {}, backed: {}, paid: {}, deadline: ctx.now + PICK_MS };
    },
    onPlayerRemoved(state, playerId, ctx) {
      const scores = has("keeps a kicked player's score") ? state.scores : without(state.scores, playerId);
      const backed = has("keeps a vote for a kicked player") ? withoutKey(state.backed, playerId) : survivingVotes(state.backed, playerId);
      const next = revealWhenDone({ ...state, scores, backed, picks: without(state.picks, playerId), paid: without(state.paid, playerId) }, ctx);
      if (has("reworks the points after a kick")) return { ...next, paid: {} };
      return has("stops its clock on a kick") ? { ...next, deadline: null } : next;
    },
    onPlayersChanged(state, ctx) {
      const missing = Object.keys(state.scores).some((id) => !ctx.connectedIds.includes(id));
      if (missing && has("ends when a player drops")) return { ...state, deadline: null };
      if (state.phase === "reveal" && has("cuts the reveal short")) {
        return missing && state.deadline !== null
          ? { ...state, deadline: state.deadline - 1000, graceRestore: { from: state.deadline - 1000, to: state.deadline } }
          : restoreDeadline(state, ctx.now);
      }
      if (!has("forgets the pick of a player who drops")) return revealWhenDone(state, ctx);
      const picks = Object.fromEntries(Object.entries(state.picks).filter(([id]) => ctx.connectedIds.includes(id)));
      return revealWhenDone({ ...state, picks }, ctx);
    },
    hostView,
    playerView: (state, playerId) => ({
      ...hostView(state),
      totals: has("shows phones the old totals") && state.phase === "reveal" ? {} : state.scores,
      myPick: state.picks[playerId] ?? null,
      myBacked: state.backed[playerId] ?? null,
      myPoints: state.phase === "reveal" ? (state.paid[playerId] ?? 0) : null,
    }),
    isOver: (state) => state.over,
    scores: (state) => state.scores,
    bot: (view, rng) =>
      view.phase === "pick" && view.myPick === null ? { type: "pick", choice: rng.pick(view.options) } : null,
    canReact: (state) => state.phase === "reveal",
  };
}

/** The pick game's entry in the safety suite. */
export function pickSafety(flaw?: Flaw): PickSafety {
  const game = pickGame(flaw);
  const entry: PickSafety = {
    game,
    phases: flaw === "has a phase no one reaches" ? ["pick", "reveal", "encore"] : ["pick", "reveal"],
    screens: { host: pickViewSchema, player: pickPlayerViewSchema },
    actions: { pick: { shownIn: ["reveal"] }, back: "open", scribble: "open" },
    dealt: {
      "the right answer": {
        change: (state) =>
          state.phase === "pick"
            ? { ...state, words: state.words.map((word) => ({ ...word, right: word.options.find((option) => option !== word.right) ?? "" })) }
            : null,
      },
      "a word still to come": {
        change: (state) => ({
          ...state,
          words: state.words.map((word, at) => (at > state.round ? { right: "changed", options: ["changed", "changed too"] } : word)),
        }),
      },
    },
    points: (view) => view.myPoints,
  };
  if (flaw === "has an action no one plays") return entry;
  entry.rarely = (view, rng, isVip) => {
    if (view.phase !== "pick") return null;
    if (isVip && rng.int(2) === 0) return { type: "scribble", ink: `line ${rng.int(1000)}` };
    return view.myBacked === null ? { type: "back", target: rng.pick(Object.keys(view.totals)) } : null;
  };
  if (flaw !== "has a bot that sends too much") return entry;
  // Four thousand characters are the most the schema takes, and more than one frame carries.
  const ink = JSON.stringify(fullestStrokes(0)).padEnd(4000, "x").slice(0, 4000);
  return { ...entry, heaviest: (view: PickPlayerView, rng: Rng) => (game.bot(view, rng) === null ? null : { type: "scribble", ink }) };
}
