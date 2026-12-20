import type { GuardConfig } from '../config.js';
import type { FileAnalysis } from './types.js';
export declare function analyzeSource(file: string, source: string, _config: GuardConfig): Promise<FileAnalysis>;
