import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildForecastDays,
  formatBatteryDisplay,
  formatClockTime,
  weatherCodeToInfo,
} from './systemInfo';

test('formatClockTime formats 12h and 24h with and without seconds', () => {
  const d = new Date('2026-12-09T17:05:09');
  assert.equal(formatClockTime(d, true, false), '17:05');
  assert.equal(formatClockTime(d, true, true), '17:05:09');
  assert.equal(formatClockTime(d, false, false), '5:05 PM');
  assert.equal(formatClockTime(d, false, true), '5:05:09 PM');

  const midnight = new Date('2026-12-09T00:04:00');
  assert.equal(formatClockTime(midnight, false, false), '12:04 AM');
});

test('formatBatteryDisplay renders charging and discharging states accurately', () => {
  assert.equal(formatBatteryDisplay({ level: 84.6, charging: false, supported: true }), '🔋 85%');
  assert.equal(formatBatteryDisplay({ level: 42, charging: true, supported: true }), '⚡ 42%');
  assert.equal(formatBatteryDisplay({ level: 120, charging: false, supported: false }), '🔋 100%');
});

test('weatherCodeToInfo and buildForecastDays map WMO codes and dates cleanly', () => {
  assert.deepEqual(weatherCodeToInfo(0, true), { condition: 'Sunny', icon: '☀️' });
  assert.deepEqual(weatherCodeToInfo(63, true), { condition: 'Rain', icon: '🌧️' });
  assert.deepEqual(weatherCodeToInfo(95, true), { condition: 'Thunderstorm', icon: '⛈️' });

  const days = buildForecastDays(
    ['2026-12-10', '2026-12-11'],
    [30.4, 27.8],
    [20.2, 19.1],
    [0, 61]
  );
  assert.equal(days.length, 2);
  assert.equal(days[0].maxTemp, 30);
  assert.equal(days[1].icon, '🌧️');
});
