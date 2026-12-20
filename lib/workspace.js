import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { languageFromPath } from './analysis/languages.js';
const manifests = new Set(['package.json', 'go.mod', 'Cargo.toml', 'pyproject.toml',
    'pom.xml', 'build.gradle', 'build.gradle.kts', 'CMakeLists.txt']);
export class Snapshot extends Map {
    manifests = [];
    issues = [];
    skip(file, message) {
        this.issues.push({ kind: 'skipped', file: file.replaceAll('\\', '/') || '.', line: 1, message });
    }
}
function excluded(rel, exclude) {
    const parts = rel.split(/[\\/]/);
    return parts.some(part => exclude.includes(part));
}
export async function snapshotWorkspace(root, exclude, signal) {
    const files = new Snapshot();
    async function walk(dir) {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            files.skip(path.relative(root, dir), '无法列出目录');
            return;
        }
        for (const entry of entries) {
            signal?.throwIfAborted();
            const full = path.join(dir, entry.name);
            const rel = path.relative(root, full).replaceAll('\\', '/');
            if (excluded(rel, exclude))
                continue;
            if (entry.isDirectory()) {
                await walk(full);
                continue;
            }
            if (!entry.isFile())
                continue;
            if (manifests.has(entry.name))
                files.manifests.push(rel);
            if (!languageFromPath(entry.name))
                continue;
            try {
                const info = await stat(full);
                if (info.size > 1_000_000) {
                    files.skip(rel, `文件超过 1,000,000 字节（${info.size}）`);
                    continue;
                }
                files.set(rel, await readFile(full, { encoding: 'utf8', signal }));
            }
            catch {
                signal?.throwIfAborted();
                files.skip(rel, '无法读取文件');
            }
        }
    }
    await walk(root);
    return files;
}
