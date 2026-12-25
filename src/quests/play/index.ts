/** The small mechanics quests share: being noticed, tailing, a chase, things to take, dress (docs/design/quests-2026-12.md §4). */
export { handsFree, holdUp, type ArmsSpec } from './arms';
export { Chase, type ChaseSpec } from './chase';
export { carry, type CarrySpec } from './carry';
export { puff } from './dust';
export { conspicuous, CONSPICUOUS, givesAway, plain } from './dress';
export { turnTo } from './look';
export { saveBefore } from './save';
export { clearBetween, stealthOf, type WatcherSpec } from './stealth';
export { Tail, type TailLeg, type TailSpec } from './tail';
export { placeThing, remarks, removeThing, thingPlaced, type ThingSpec } from './things';
export { body, roomRound, walkable, type Point } from './walker';
