import * as buttonsVoting from '@src/musiq/buttons-voting';
import * as update from '@src/musiq/update';
import * as util from './util';
import '@testing-library/jest-dom';

beforeAll(() => {
  util.renderTemplate('musiq.html', {'voting-system': true});
});

beforeEach(() => {
  util.prepareDocument();
  update.clearState();
});

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

test.each(['.vote-up', '.vote-down'])
('voting frequency shows a timeout bar after the limit', (buttonClass) => {
  buttonsVoting.onReady();
  const button = document.querySelector<HTMLElement>(
      '#current-song-card ' + buttonClass);

  for (let i = 0; i < 10; i++) {
    button!.click();
  }
  expect(document.querySelector('#warning-toast')!
      .classList.contains('showing')).toBe(false);
  expect(getComputedStyle(document.querySelector('#vote-timeout')!).display)
      .toBe('none');

  button!.click();
  expect(document.querySelector('#warning-toast')!
      .classList.contains('showing')).toBe(true);
  expect(document.querySelector<HTMLElement>('#vote-timeout')!.style.display)
      .toBe('flex');
  expect(document.querySelector<HTMLElement>(
      '#vote-timeout-bar')!.style.transition).toContain('width');
});
