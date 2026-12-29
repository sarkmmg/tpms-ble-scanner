/**
 * ავტომატური unit ტესტები OTA პარსერისა და semver შედარებისთვის (`npm test`).
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GEORGIAN_CHANGELOG,
  HAS_GEORGIAN_REGEX,
  applySafeBrandReplacements,
  parseReleaseChangelog,
} from '../src/utils/changelogParser.ts';
import { compareSemver, normalizeVersion } from '../src/services/updater.ts';

test('HAS_GEORGIAN_REGEX ამოიცნობს ქართულ ასოებს და უარყოფს ინგლისურ ტექსტს', () => {
  assert.equal(HAS_GEORGIAN_REGEX.test('საბურავის წნევის განახლება'), true);
  assert.equal(HAS_GEORGIAN_REGEX.test('fix: ble scanner timeout'), false);
});

test('ინგლისური ან ცარიელი release ტექსტი აბრუნებს ქართულ fallback-ს', () => {
  assert.equal(
    parseReleaseChangelog('chore: bump dependencies and fix crash'),
    DEFAULT_GEORGIAN_CHANGELOG
  );
  assert.equal(parseReleaseChangelog('   '), DEFAULT_GEORGIAN_CHANGELOG);
  assert.equal(parseReleaseChangelog(null), DEFAULT_GEORGIAN_CHANGELOG);
});

test('ბრენდის ავტო-ჩანაცვლება არასდროს ეხება URL-ებს, დომენებს, რეპოს სახელებს და ფაილის გზებს', () => {
  const input =
    'განახლდა TPMS Scanner: https://github.com/owner/tpms-scanner/releases, tpms-scanner.ge და src/services/updater.ts';
  const output = applySafeBrandReplacements(input);

  assert.match(output, /განახლდა TPMS BLE სკანერი:/);
  assert.ok(output.includes('https://github.com/owner/tpms-scanner/releases'));
  assert.ok(output.includes('tpms-scanner.ge'));
  assert.ok(output.includes('src/services/updater.ts'));
});

test('semver შედარება სწორად ადარებს ვერსიებს v პრეფიქსით და pre-release-ით', () => {
  assert.equal(normalizeVersion('v1.2.3'), '1.2.3');
  assert.ok(compareSemver('v1.2.0', '1.1.9') > 0);
  assert.ok(compareSemver('1.0.10', '1.0.2') > 0);
  assert.ok(compareSemver('1.2.0', '1.2.0-beta.1') > 0);
  assert.equal(compareSemver('v1.0.0', '1.0.0'), 0);
});
