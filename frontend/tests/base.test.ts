import '@testing-library/jest-dom';
import * as base from '@src/base';
import * as api from '@src/util';
import {getElement} from '@src/util';
import * as util from './util';
import {waitFor} from '@testing-library/dom';

beforeAll(() => {
  util.renderTemplate('base.html', {
    'local_enabled': true,
    'youtube_enabled': true,
  });
});

beforeEach(() => {
  util.prepareDocument();
  jest.spyOn(api, 'get').mockResolvedValue({});
});

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

test.each([
  [base.infoToast, 'info-toast'],
  [base.successToast, 'success-toast'],
  [base.warningToast, 'warning-toast'],
  [base.errorToast, 'error-toast'],
])('toasts become visible', async (toastCallable, elementId) => {
  base.onReady();
  const toast = document.getElementById(elementId);
  expect(toast).not.toBeVisible();
  toastCallable('');
  await waitFor(() => expect(toast).toBeVisible());
});

test('base state is updated', () => {
  const state = {
    'partymode': true,
    'users': 7,
    'fraudDetected': false,
    'visitors': 318,
    'defaultPlatform': 'youtube',
  };
  base.updateBaseState(state);
  expect(document.querySelector('#navbar-icon')).toHaveClass('partymode');
  expect(document.querySelector('#users')).toHaveTextContent('7');
  expect(document.querySelector('#visitors')).toHaveTextContent('318');
});

test('hashtag is submitted', () => {
  base.onReady();
  const post = jest.spyOn(api, 'post').mockResolvedValue({});
  const plus = getElement('#hashtag-plus');
  plus.click();
  const input = getElement<HTMLInputElement>('#hashtag-input');
  input.value = 'raveberry';
  plus.click();

  expect(post).toHaveBeenCalledWith(
      urls['submit-hashtag'], {hashtag: 'raveberry'});
});

test('platform preferences are stored', () => {
  base.onReady();
  expect(base.localStorageGet('platform')).toBeNull();
  getElement('#local').click();
  expect(base.localStorageGet('platform')).toEqual('local');
  getElement('#youtube').click();
  expect(base.localStorageGet('platform')).toEqual('youtube');
});

test.each([
  [true, false, true, true],
  [true, true, true, false],
  [true, false, false, false],
  [false, false, true, false],
])('update notifications', async (
    isAdmin, updatesIgnored, updateAvailable, bannerShouldBeShown) => {
  (globalThis as any).ADMIN = isAdmin;
  if (updatesIgnored) {
    base.localStorageSet('ignore-updates', '');
  }
  const get = jest.spyOn(api, 'get').mockResolvedValue(updateAvailable);

  base.handleUpdateBanner();

  const banner = document.querySelector('#update-banner');
  if (bannerShouldBeShown) {
    await waitFor(() => expect(banner).toHaveClass('show'));
  } else {
    await Promise.resolve();
    expect(banner).not.toHaveClass('show');
  }
  expect(get).toHaveBeenCalledTimes(isAdmin && !updatesIgnored ? 1 : 0);
});
