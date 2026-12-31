import {act,cleanup,renderHook} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {noteLimit,useCooldown} from './cooldown';

afterEach(()=>{cleanup();vi.useRealTimers();});

it('refreshes a suspended tab on return and keeps review and sharing independent',()=>{
  vi.useFakeTimers();
  const {result}=renderHook(()=>[useCooldown('review','en'),useCooldown('exchange','en')]);
  act(()=>noteLimit('review',new Response(null,{status:429,headers:{'Retry-After':'4'}})));
  expect(result.current[0]).toContain('4s');
  expect(result.current[1]).toBe('');
  // Background tabs can sleep without firing timer callbacks.
  vi.setSystemTime(Date.now()+5000);
  act(()=>window.dispatchEvent(new Event('pageshow')));
  expect(result.current[0]).toBe('');
});
