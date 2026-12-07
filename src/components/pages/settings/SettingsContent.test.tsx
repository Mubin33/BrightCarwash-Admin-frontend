// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('./SettingsTabs', () => ({ SettingsTabs: () => <div data-testid="tabs" /> }));
vi.mock('./ProfileSettings', () => ({ ProfileSettings: () => <div data-testid="profile" /> }));
vi.mock('./BusinessSettings', () => ({ BusinessSettings: () => <div data-testid="business" /> }));
vi.mock('./SecuritySettings', () => ({ SecuritySettings: () => <div data-testid="security" /> }));
vi.mock('../website-cms/BusinessHours/BusinessHours', () => ({ default: () => <div data-testid="hours" /> }));

import { SettingsContent } from './SettingsContent';

afterEach(cleanup);

const shown = () => ['profile', 'security', 'hours', 'business'].filter((id) => screen.queryByTestId(id));

describe('SettingsContent', () => {
  it('always renders the tabs', () => {
    render(<SettingsContent />);
    expect(screen.getByTestId('tabs')).toBeTruthy();
  });

  it('defaults to the profile panel', () => {
    render(<SettingsContent />);
    expect(shown()).toEqual(['profile']);
  });

  it('shows profile when profile flag is set (takes priority)', () => {
    render(<SettingsContent profile security businessHours />);
    expect(shown()).toEqual(['profile']);
  });

  it('shows security when only security is set', () => {
    render(<SettingsContent security businessHours />);
    expect(shown()).toEqual(['security']);
  });

  it('shows business hours when only businessHours is set', () => {
    render(<SettingsContent businessHours />);
    expect(shown()).toEqual(['hours']);
  });

  it('falls back to profile for the (disabled) business flag', () => {
    render(<SettingsContent business />);
    expect(shown()).toEqual(['profile']);
  });
});
