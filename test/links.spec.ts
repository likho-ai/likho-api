import { describe, expect, it } from 'vitest';
import { browserLink } from '../src/common/links.js';

describe('browserLink', () => {
  it('drops the address of the gateway and keeps the path and the signature', () => {
    expect(browserLink('http://localhost:8080/media/m1/audio?expires=1&signature=abc')).toBe(
      '/media/m1/audio?expires=1&signature=abc',
    );
    expect(browserLink('https://likho.example.org/media/m1/peaks?expires=1&signature=a%2Bb')).toBe(
      '/media/m1/peaks?expires=1&signature=a%2Bb',
    );
  });

  it('leaves a link that is not to the media service, and a path, as it is', () => {
    expect(browserLink('https://cdn.example.org/audio/m1.mp3')).toBe('https://cdn.example.org/audio/m1.mp3');
    expect(browserLink('/media/m1/audio?x=1')).toBe('/media/m1/audio?x=1');
    expect(browserLink('not a link')).toBe('not a link');
  });
});
