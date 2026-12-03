import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialHandState, POSE_CLASSES } from './poseClasses.js';
import { RestrictedPoseHold } from './restrictedPose.js';

const middle = { thumb: 0, index: 20, middle: 95, ring: 35, pinky: 25 };
const ring = { thumb: 40, index: 40, middle: 40, ring: 80, pinky: 40 };

test('an isolated middle or ring finger must remain for three uninterrupted seconds', () =>
{
  const hold = new RestrictedPoseHold();
  hold.observe(middle, 0);
  hold.observe({ ...middle, thumb: 100, middle: 80 }, 2900);
  assert.equal(hold.expired(2999), false);
  assert.equal(hold.expired(3000), true);
  hold.observe(ring, 3001);
  assert.equal(hold.expired(6000), false);
  hold.observe({ ...ring, index: 41 }, 6000);
  hold.observe(ring, 6001);
  assert.equal(hold.expired(9000), false);
  assert.equal(hold.expired(9001), true);
});

test('rest, the 17 reference poses, and neighbouring raised-finger combinations remain available', () =>
{
  const hold = new RestrictedPoseHold();
  for (const hand of [createInitialHandState(), ...POSE_CLASSES.map(pose => pose.flexion),
    { ...ring, thumb: 100 }, { ...middle, ring: 100 }, { ...middle, middle: 79 }, { ...ring, pinky: 80 }])
  {
    hold.observe(hand, 0);
    assert.equal(hold.active, false);
    assert.equal(hold.expired(3000), false);
  }
});
