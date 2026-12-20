import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { languageFromPath } from './analysis/languages.js';
function excluded(rel, exclude) {
    const parts = rel.split(/[\\/]/);
    return parts.some(part => exclude.includes(part));
}
export async function snapshotWorkspace(root, exclude) {
    const files = new Map();
    async function walk(dir) {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            const rel = path.relative(root, full);
            if (excluded(rel, exclude))
                continue;
            if (entry.isDirectory()) {
                await walk(full);
                continue;
            }
            if (!entry.isFile() || !languageFromPath(entry.name))
                continue;
            try {
                const info = await stat(full);
                if (info.size > 1_000_000)
                    continue;
                files.set(rel.replaceAll('\\', '/'), await readFile(full, 'utf8'));
            }
            catch {
                // Skip unreadable files; the guard reports parse issues separately.
            }
        }
    }
    await walk(root);
    return files;
}
