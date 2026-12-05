import * as autocomplete from '@src/musiq/autocomplete';
import * as buttons from '@src/musiq/buttons';
import * as update from '@src/musiq/update';
import * as api from '@src/util';
import * as util from './util';
import {waitFor} from '@testing-library/dom';
import '@testing-library/jest-dom';

beforeAll(() => {
  util.renderTemplate('musiq.html');
});

beforeEach(() => {
  util.prepareDocument();
  update.clearState();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  localStorage.clear();
});

test('autocomplete renders offline and online suggestions', async () => {
  autocomplete.onReady();
  const suggestions = [
    {value: 'local song', type: 'local'},
    {value: 'youtube song', type: 'youtube'},
    {value: 'another youtube song', type: 'youtube'},
    {value: 'spotify song', type: 'spotify'},
  ];
  const fetch = jest.spyOn(globalThis, 'fetch')
      .mockImplementation(async () => util.jsonResponse(suggestions));
  const input = document.querySelector<HTMLInputElement>('#music-input');
  input!.value = 'test';
  input!.dispatchEvent(new Event('input', {bubbles: true}));

  await waitFor(() => {
    expect(document.querySelectorAll('.autocomplete-dropdown li'))
        .toHaveLength(9);
  });
  const items = Array.from(
      document.querySelectorAll('.autocomplete-dropdown li'));
  const iconClasses = items.map((item) =>
    item.querySelector('i')!.className);

  expect(iconClasses[0]).toContain('fa-search');
  expect(iconClasses[1]).toContain('fa-hdd');
  expect(iconClasses[2]).toContain('fa-youtube');
  expect(iconClasses[3]).toContain('fa-youtube');
  expect(iconClasses[4]).toContain('fa-spotify');
  expect(iconClasses.slice(1, 5)).toEqual(iconClasses.slice(5, 9));
  expect(fetch).toHaveBeenCalledTimes(2);
});

function makeQueueSong(id: number) {
  return {
    id,
    queueKey: id,
    title: `Song ${id}`,
    artist: '',
    votes: 0,
    index: id,
    internalUrl: null,
    externalUrl: '',
    streamUrl: null,
    duration: 180,
    durationFormatted: '3:00',
    requestedBy: null,
    upvotes: [],
    downvotes: [],
  };
}

function makeState(songIds: number[]) {
  return {
    partymode: false,
    users: 0,
    fraudDetected: false,
    visitors: 0,
    defaultPlatform: 'local',
    playbackError: false,
    musiq: {
      fraudPrevention: 'None',
      currentSong: null,
      songQueue: songIds.map(makeQueueSong),
      progress: 0,
      paused: true,
      shuffle: false,
      repeat: false,
      autoplay: false,
      volume: 0.5,
      totalTimeFormatted: '0:00',
    },
  };
}

function queueSongKeys() {
  return Array.from(document.querySelectorAll('.queue-info-time'))
      .map((element) => buttons.keyOfElement(element));
}

test('key retrieval of songs', async () => {
  const ids = [14, 52, 59, 46, 73];
  await update.updateState({
    ...makeState([]),
    musiq: {
      ...makeState(ids.slice(1)).musiq,
      currentSong: {
        id: ids[0],
        queueKey: ids[0],
        title: 'Test song',
        artist: '',
        votes: 0,
        externalUrl: '',
        internalUrl: null,
        streamUrl: null,
        duration: 180,
        durationFormatted: '3:00',
        upvotes: [],
        downvotes: [],
      },
    },
  });
  expect(update.state!.currentSong!.queueKey).toEqual(ids[0]);
  expect(queueSongKeys()).toEqual(ids.slice(1));
});

test('queue updates after items are reordered', async () => {
  jest.useFakeTimers();
  await update.updateState(makeState([1, 2, 3, 4]));
  expect(queueSongKeys()).toEqual([1, 2, 3, 4]);

  await update.updateState(makeState([2, 3, 1, 4]));
  await jest.advanceTimersByTimeAsync(500);
  expect(queueSongKeys()).toEqual([2, 3, 1, 4]);

  await update.updateState(makeState([2, 1, 3, 4]));
  await jest.advanceTimersByTimeAsync(500);
  expect(queueSongKeys()).toEqual([2, 1, 3, 4]);
});

test('request random archived song', async () => {
  buttons.onReady();
  jest.spyOn(api, 'get').mockResolvedValue({
    suggestion: 'random suggestion',
    key: 54,
  });
  const post = jest.spyOn(api, 'post')
      .mockResolvedValue({message: 'Queued', key: 54});

  document.querySelector<HTMLElement>('#random-suggestion')!.click();
  await waitFor(() => {
    expect(    document.querySelector<HTMLInputElement>('#music-input')!.value)
        .toBe('random suggestion');
    expect(document.querySelector('#request-button-container'))
        .toHaveClass('morphed');
  });
  expect(document.querySelector('#request-archived-music')).toBeVisible();
  expect(document.querySelector('#request-new-music')).not.toBeVisible();

  document.querySelector<HTMLElement>('#request-archived-music')!.click();
  await waitFor(() => expect(post).toHaveBeenCalled());
  expect(post).toHaveBeenCalledWith(
      urls['musiq']['request-music'],
      expect.objectContaining({
        query: 'random suggestion',
        key: 54,
      }));
});

test('request new song', async () => {
  buttons.onReady();
  const input = document.querySelector<HTMLInputElement>('#music-input');
  input!.value = 'test';
  const post = jest.spyOn(api, 'post')
      .mockResolvedValue({message: 'Queued', key: 73});

  document.querySelector<HTMLElement>('#request-new-music')!.click();
  await waitFor(() => expect(post).toHaveBeenCalled());
  expect(post).toHaveBeenCalledWith(
      urls['musiq']['request-music'],
      expect.not.objectContaining({key: expect.anything()}));
  expect(post.mock.calls[0][1]).toMatchObject({query: 'test'});
});

test('additional song info', async () => {
  buttons.onReady();
  await update.updateState({
    ...makeState([]),
    musiq: {
      ...makeState([]).musiq,
      currentSong: {
        id: 1,
        queueKey: 1,
        title: 'test title',
        artist: '',
        externalUrl: 'testurl',
        internalUrl: null,
        streamUrl: null,
        durationFormatted: '3:00',
        duration: 180,
        votes: 0,
        requestedBy: null,
        upvotes: [],
        downvotes: [],
      },
    },
  });

  document.querySelector<HTMLElement>('#current-song-title')!.click();

  const modal = document.querySelector('#title-modal');
  await waitFor(() => expect(modal).toHaveClass('show'));
  expect(modal).toHaveTextContent('test title');
});
