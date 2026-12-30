/**
 * This Vite plugin writes the licenses of every package bundled into the renderer to one
 * file, which ships with the app. `electron.vite.config.ts` adds `recordPackages` to the page
 * and to its workers, and `writeLicenses` to the page.
 *
 * Vite has a `build.license` option, but it leaves out packages that only a worker uses.
 * React-pdf and its dependencies are bundled only into the PDF export worker.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

interface PackageManifest {
  name: string;
  version: string;
  license?: string;
  author?: string | { name?: string };
  homepage?: string;
}

interface LicensePluginOptions {
  /** The path of the written file, relative to the renderer's build folder. */
  fileName: string;
  /** Folders of packages used only through CSS imports, which are not bundled modules. */
  cssPackageFolders: string[];
}

const LICENSE_FILE_NAME = /^(licen[sc]e|copying|notice)/i;

/** The standard terms, for packages that name one of these licenses but include no file. */
const STANDARD_LICENSE_TERMS: Record<string, string> = {
  MIT: `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
  ISC: `Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.`,
};

export function createLicensePlugins({ fileName, cssPackageFolders }: LicensePluginOptions) {
  const packageFolders = new Set<string>(cssPackageFolders);

  const recordPackages = (): Plugin => ({
    name: 'mosaic:record-bundled-packages',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        for (const moduleId of output.moduleIds) {
          const folder = findPackageFolder(moduleId);
          if (folder) packageFolders.add(folder);
        }
      }
    },
  });

  // Vite finishes the workers before it generates the page's bundle. `order: 'post'` makes
  // this run after the page's own packages are recorded.
  const writeLicenses = (): Plugin => ({
    name: 'mosaic:write-third-party-licenses',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler() {
        this.emitFile({ type: 'asset', fileName, source: formatLicenses(packageFolders) });
      },
    },
  });

  return { recordPackages, writeLicenses };
}

/** Finds the folder of the package that a bundled module belongs to, if it has one. */
function findPackageFolder(moduleId: string): string | undefined {
  // Bundlers mark generated modules with a leading null character and a `?` suffix.
  const [filePath = ''] = moduleId.replace('\0', '').split('?');
  let folder = dirname(filePath);
  while (folder.includes('node_modules')) {
    // Some packages have inner package.json files that only set the module type.
    if (existsSync(join(folder, 'package.json')) && readManifest(folder).version) return folder;
    folder = dirname(folder);
  }
  return undefined;
}

function readManifest(folder: string): PackageManifest {
  return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as PackageManifest;
}

function formatLicenses(packageFolders: Set<string>): string {
  // Two copies of the same package version produce the same section, so the set keeps one.
  const sections = new Set([...packageFolders].map(formatPackageLicense));
  const sortedSections = [...sections].sort((a, b) => a.localeCompare(b, 'en'));
  return [
    '# Third-party licenses\n\nMosaic includes the following packages.\n',
    ...sortedSections,
  ].join('\n');
}

function formatPackageLicense(folder: string): string {
  const manifest = readManifest(folder);
  const heading = `## ${manifest.name} ${manifest.version} (${manifest.license ?? 'unknown license'})`;
  const texts = readdirSync(folder, { withFileTypes: true })
    .filter((file) => file.isFile() && LICENSE_FILE_NAME.test(file.name))
    .map((file) => readFileSync(join(folder, file.name), 'utf8').trim());
  if (texts.length === 0) texts.push(describeMissingLicense(manifest));
  return `${heading}\n\n${texts.join('\n\n')}\n`;
}

function describeMissingLicense(manifest: PackageManifest): string {
  const { name, license, author, homepage } = manifest;
  const terms = license && STANDARD_LICENSE_TERMS[license];
  if (!terms) {
    throw new Error(
      `Expected "${name}" to include a license file or name the MIT or ISC license, received "${license ?? 'no license'}"`
    );
  }
  const authorName = typeof author === 'string' ? author : author?.name;
  const details = [
    `This package does not include a license file. Its package.json names the ${license} license.`,
    authorName && `Author: ${authorName}`,
    homepage && `Homepage: ${homepage}`,
  ].filter(Boolean);
  return `${details.join('\n')}\n\n${terms}`;
}
