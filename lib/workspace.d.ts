import type { Finding } from './analysis/types.js';
export declare class Snapshot extends Map<string, string> {
    manifests: string[];
    issues: Finding[];
    skip(file: string, message: string): void;
}
export declare function snapshotWorkspace(root: string, exclude: string[], signal?: AbortSignal): Promise<Snapshot>;
