import JSZip from 'jszip';
import { createWriteStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { verifyPortableArchive } from './verify-clean-package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.CAMPUSCUE_UNPACKED_DIR ? path.resolve(process.env.CAMPUSCUE_UNPACKED_DIR) : path.join(root, 'release', 'win-unpacked');
const { build } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const output = process.env.CAMPUSCUE_PORTABLE_OUTPUT
  ? path.resolve(process.env.CAMPUSCUE_PORTABLE_OUTPUT)
  : path.join(root, 'release', `CampusCue-${build.buildVersion}-x64-portable.zip`);
const zip = new JSZip();
let fileCount = 0;

async function addDirectory(directory, archiveDirectory = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'default_app.asar') continue;
    const absolute = path.join(directory, entry.name);
    const relative = archiveDirectory ? `${archiveDirectory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await addDirectory(absolute, relative);
    else if (entry.isFile()) {
      zip.file(relative, await readFile(absolute), { date: new Date('2026-01-01T00:00:00Z') });
      fileCount += 1;
      if (fileCount % 1000 === 0) console.log(`Added ${fileCount} files`);
    }
  }
}

await addDirectory(source);
zip.file('Start CampusCue.bat', '@echo off\r\nchcp 65001 >nul\r\nsetlocal\r\nset "PORTABLE_EXECUTABLE_DIR=%~dp0"\r\nstart "" "%~dp0CampusCue.exe"\r\n');
await pipeline(zip.generateNodeStream({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 }, streamFiles: true }), createWriteStream(output));
const info = await stat(output);
const verification = await verifyPortableArchive(output);
console.log(`Created ${output} (${(info.size / 1024 / 1024).toFixed(1)} MB, ${fileCount + 1} files)`);
console.log(`Clean portable package verified: ${JSON.stringify(verification)}`);
