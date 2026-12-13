# emberbanner-vale-20261213

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/taufan98/emberbanner-vale-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/taufan98/emberbanner-vale-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Emberbanner — Vale of Cinders** is a complete turn-based tactics battle in the browser. Five heroes — Ser Branna the Banner Knight, Wren the Vale Archer, Kael the Ember Mage, Mother Sova the Dawn Cleric and Tilo the Sky Lancer — force a stone bridge over the Ember River against the Cinder Warden's seven-strong force on a 12×8 grid. The **turn order** runs by speed and reshuffles every round (the strip at the top shows who acts next); each hero moves once on the blue tiles (numbers are terrain cost) and acts once, in any order. Terrain decides fights: cinder pines give −20% to be hit, ruined walls −30%, ash hills grant +10% hit and +1 bow range, and the river is impassable except at the bridge. Foes in range wear a red ring, and clicking one opens a **forecast** — hit %, damage, crit, every cover modifier named, and the counterattack you will eat — before you commit. Each class has a signature **ability**: Cleave, Piercing Shot (ignores cover, marks), Ember Nova (cross-shaped blast that sets foes burning), Radiant Mend (heal + cleanse) and Sky Charge. Burn, poison, mark and shield status all tick and show on the board. The enemy AI heals its wounded, blasts hero clusters, takes cover and high ground, and the Warden slams and shields himself when hurt. Win by defeating all seven foes; lose if all five heroes fall; victory is graded S–D. Procedural WebAudio (swords, bows, ember whooshes, mend chimes, war drums — M mutes), pause-free readable enemy turns, help overlay (H), restart (R). No library, no images, no network at runtime: all art and sound are generated in code, and it plays offline from its own files.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — Enter or click TO BATTLE. Mouse: click a blue tile to move, click a red-ringed foe for the forecast and again to strike, use the Attack / Ability / Undo / End turn buttons. Keyboard: arrows or WASD move the cursor, Enter confirms, 1 Attack, 2 Ability, 3 End turn, U undo move, Tab cycles targets, Esc cancels, H help, M mute, R restart. Deterministic screenshot scenes live at `?shot=cover|ability|title|victory&seed=N`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=tv86zvxh&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
