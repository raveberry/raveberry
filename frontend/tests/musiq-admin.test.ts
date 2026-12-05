import * as buttons from '@src/musiq/buttons';
import * as update from '@src/musiq/update';
import * as api from '@src/util';
import * as util from './util';
import '@testing-library/jest-dom';

beforeAll(() => {
  util.renderTemplate('musiq.html', {'is_admin': true});
});

beforeEach(() => {
  util.prepareDocument();
  update.clearState();
});

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

test('remove all requires playlist mode', async () => {
  buttons.onReady();
  const post = jest.spyOn(api, 'post').mockResolvedValue('removed');
  const warning = document.querySelector('#warning-toast');

  document.querySelector<HTMLElement>('#remove-all')!.click();
  expect(warning).toHaveClass('showing');
  expect(post).not.toHaveBeenCalled();

  document.querySelector<HTMLElement>('#playlist-mode')!.click();
  document.querySelector<HTMLElement>('#remove-all')!.click();
  expect(post).toHaveBeenCalledWith(urls['musiq']['remove-all']);
});
