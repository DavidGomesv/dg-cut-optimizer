import type { Project } from '../types';
import { optimize } from './optimize';

self.onmessage = (e: MessageEvent<Project>) => {
  self.postMessage(optimize(e.data));
};
