import type { HandState } from './poseClasses.js';

const EXTENDED = 80;
const FOLDED = 40;
const RESET_AFTER_MS = 3000;

function isolatedFinger(hand: HandState): 'middle' | 'ring' | null
{
  if (hand.index > FOLDED || hand.pinky > FOLDED) return null;
  // In the middle-finger gesture the thumb can rest across the fist or stick out.
  if (hand.middle >= EXTENDED && hand.ring <= FOLDED) return 'middle';
  if (hand.ring >= EXTENDED && hand.middle <= FOLDED && hand.thumb <= FOLDED) return 'ring';
  return null;
}

export class RestrictedPoseHold
{
  private pose: ReturnType<typeof isolatedFinger> = null;
  private since = 0;

  observe(hand: HandState, now: number): void
  {
    const next = isolatedFinger(hand);
    if (next === this.pose) return;
    this.pose = next;
    this.since = now;
  }

  get active(): boolean { return this.pose !== null; }

  expired(now: number): boolean { return this.active && now - this.since >= RESET_AFTER_MS; }
}
