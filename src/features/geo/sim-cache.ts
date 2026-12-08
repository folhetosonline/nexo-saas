import { simulate, type SimResult } from './lib/sim';
let cache: SimResult | null = null;
export const getSim = () => (cache ??= simulate());
