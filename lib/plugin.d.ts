import type { Context } from '@deepseek-ai/cordis';
import type { ContextFormed } from '@deepseek-ai/dsh-llm';
import z from '@deepseek-ai/schemastery';
import { type GuardConfig } from './config.js';
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'quality-guard': {
            kind: 'quality-guard';
        } & ContextFormed;
    }
}
export declare const name = "quality-guard";
export declare const inject: string[];
export interface Config extends Partial<GuardConfig> {
}
export declare const Config: z<Config>;
export declare function apply(ctx: Context, rawConfig: Config): void;
declare const _default: {
    name: string;
    inject: string[];
    apply: typeof apply;
    Config: z<Config>;
};
export default _default;
