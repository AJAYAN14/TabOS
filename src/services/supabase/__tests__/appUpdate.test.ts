import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DOWNLOAD_URL,
  compareVersions,
  isReleaseMandatoryForVersion,
  sanitizeAppReleaseRow,
} from '../appUpdate';

describe('appUpdate semver helpers', () => {
  it('compares standard versions accurately', () => {
    expect(compareVersions('1.2.1', '1.2.0')).toBe(1);
    expect(compareVersions('1.10.0', '1.2.9')).toBe(1);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('v1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('1.1.9', '1.2.0')).toBe(-1);
  });

  it('handles prerelease ordering', () => {
    expect(compareVersions('1.2.0', '1.2.0-beta.1')).toBe(1);
    expect(compareVersions('1.2.0-beta.2', '1.2.0-beta.1')).toBe(1);
    expect(compareVersions('1.2.0-beta.10', '1.2.0-beta.2')).toBe(1);
    expect(compareVersions('1.2.0-alpha.1', '1.2.0-beta.1')).toBe(-1);
  });

  it('returns 0 for invalid version strings', () => {
    expect(compareVersions('invalid', '1.2.0')).toBe(0);
    expect(compareVersions('1.2.0', '')).toBe(0);
  });

  it('sanitizes release rows and rejects unsafe URLs', () => {
    const clean = sanitizeAppReleaseRow({
      version: '1.3.0',
      channel: 'stable',
      title: ' 新版本 ',
      release_notes: '优化性能',
      download_url: 'javascript:alert(1)',
      release_page_url: 'https://github.com/AJAYAN14/TabOS/releases/tag/v1.3.0',
      min_supported_version: '1.1.0',
      is_mandatory: false,
      published_at: '2027-01-01T12:00:00Z',
    });

    expect(clean).not.toBeNull();
    expect(clean?.download_url).toBe(DEFAULT_DOWNLOAD_URL);
    expect(clean?.title).toBe('新版本');
    expect(clean?.min_supported_version).toBe('1.1.0');
  });

  it('rejects rows with invalid version', () => {
    expect(sanitizeAppReleaseRow({ version: 'not-a-semver' })).toBeNull();
    expect(sanitizeAppReleaseRow(null)).toBeNull();
  });

  it('detects mandatory updates by flag or min_supported_version', () => {
    const base = sanitizeAppReleaseRow({
      version: '1.4.0',
      min_supported_version: '1.3.0',
      is_mandatory: false,
    });
    expect(isReleaseMandatoryForVersion(base, '1.2.0')).toBe(true);
    expect(isReleaseMandatoryForVersion(base, '1.3.0')).toBe(false);

    const flagged = sanitizeAppReleaseRow({
      version: '1.4.0',
      is_mandatory: true,
    });
    expect(isReleaseMandatoryForVersion(flagged, '1.3.9')).toBe(true);
  });
});
