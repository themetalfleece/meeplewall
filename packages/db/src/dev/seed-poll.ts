import type { PlayerCountPoll } from "../schema/player-count-poll.ts";

/** A small poll for a 1 to `maxPlayers` game, with Best winning at the counts in `bestAt` only. */
export function seedPoll({
  maxPlayers,
  bestAt,
}: {
  maxPlayers: number;
  bestAt: readonly number[];
}): PlayerCountPoll {
  const results: PlayerCountPoll["results"] = [];
  for (let players = 1; players <= maxPlayers; players += 1) {
    const isBest = bestAt.includes(players);
    const isAlone = players === 1 && !isBest;
    results.push({
      players: String(players),
      best: isBest ? 60 : 10,
      recommended: isAlone ? 5 : 40,
      notRecommended: isAlone ? 80 : 20,
    });
  }
  results.push({
    players: `${maxPlayers}+`,
    best: 0,
    recommended: 5,
    notRecommended: 90,
  });

  return {
    totalVotes: 100,
    results,
  };
}
