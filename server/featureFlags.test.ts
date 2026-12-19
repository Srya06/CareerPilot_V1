import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFeatureFlags, requireFeatureFlag } from './featureFlags.ts';

test('resolveFeatureFlags supports master off-switch and per-module opt-out', () => {
  const defaults = resolveFeatureFlags({});
  assert.equal(defaults.CAREERPILOT_V2_ENABLED, true);
  assert.equal(defaults.CAREER_TWIN_ENABLED, true);

  const singleOff = resolveFeatureFlags({ INTERVIEW_LAB_ENABLED: 'false' });
  assert.equal(singleOff.INTERVIEW_LAB_ENABLED, false);
  assert.equal(singleOff.CAREER_TWIN_ENABLED, true);

  const masterOff = resolveFeatureFlags({ CAREERPILOT_V2_ENABLED: 'false' });
  assert.equal(masterOff.CAREER_TWIN_ENABLED, false);
  assert.equal(masterOff.CAREER_AUTOPILOT_ENABLED, false);
});

test('requireFeatureFlag blocks disabled routes with 404 feature_disabled', () => {
  let statusCode = 0;
  let payload: unknown = null;
  let nextCalled = false;
  const mw = requireFeatureFlag('CAREER_AUTOPILOT_ENABLED', () => resolveFeatureFlags({ CAREER_AUTOPILOT_ENABLED: 'false' }));
  mw(
    {} as never,
    {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        payload = body;
        return this;
      },
    } as never,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 404);
  assert.deepEqual((payload as { code: string }).code, 'feature_disabled');
});
